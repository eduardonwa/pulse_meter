<?php
namespace App\Http\Controllers;

use App\Models\PracticeRoutine;
use App\Models\SharedRoutine;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class SharedRoutineController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $canUseInsights = $user->hasPaidProAccess();
        $routines = $user->practiceRoutines()->withCount($canUseInsights ? ['insights'] : []);

        return view('shared.index', [
            'canPublish' => $canUseInsights,
            'canUseInsights' => $canUseInsights,
            'myRoutines' => (clone $routines)->whereNull('shared_routine_id')->with(['sharedPublication', 'steps'])->orderBy('position')->get()
                ->sortByDesc(fn (PracticeRoutine $routine) => (int) ($routine->sharedPublication?->is_active ?? false))->values(),
            'imported' => (clone $routines)->whereNotNull('shared_routine_id')->with('importedFrom')->get(),
        ]);
    }

    public function store(Request $request, PracticeRoutine $practiceRoutine)
    {
        abort_unless($request->user()->hasPaidProAccess(), 403);
        abort_unless($practiceRoutine->user_id === $request->user()->id, 404);
        SharedRoutine::firstOrCreate(
            ['practice_routine_id' => $practiceRoutine->id],
            ['user_id' => $request->user()->id, 'token' => Str::random(48), 'slug' => Str::slug($practiceRoutine->name) . '-' . Str::lower(Str::random(10)), 'is_active' => true]
        );
        return redirect()->route('account.my-routines');
    }

    public function toggle(Request $request, SharedRoutine $sharedRoutine)
    {
        abort_unless($sharedRoutine->user_id === $request->user()->id, 404);
        $sharedRoutine->is_active = ! $sharedRoutine->is_active;
        $sharedRoutine->save();
        return redirect()->route('account.my-routines');
    }

    public function show(Request $request, string $locale, string $token)
    {
        $publication = SharedRoutine::where(fn ($query) => $query->where('slug', $token)->orWhere('token', $token))->where('is_active', true)
            ->with(['routine.steps', 'user'])->firstOrFail();
        $original = $publication->routine;
        abort_unless($original && $original->user_id === $publication->user_id, 404);
        $user = $request->user();
        $viewerType = match (true) {
            ! $user => 'guest',
            $user->hasLifetimePro() => 'lifetime',
            $user->isPro() => 'pro',
            $user->hasActiveTrial() => 'trial',
            default => 'free',
        };
        $queue = $original->steps->take(10)->map(fn ($s) => [
            'id' => $s->id, 'name' => $s->name, 'bpm' => $s->bpm,
            'mode' => $s->mode, 'duration_seconds' => $s->duration_seconds,
            'time_signature_numerator' => $s->time_signature_numerator,
            'time_signature_denominator' => $s->time_signature_denominator,
            'alpha_tex' => $s->alpha_tex, 'musicxml_source' => $s->musicxml_source,
                'guitarpro_source' => $s->guitarpro_source,
            'position' => $s->position,
            'origin' => $s->origin,
        ])->all();
        return view('shared.show', [
            'publication' => $publication, 'original' => $original,
            'routine' => (object) ['title' => $original->name],
            'template' => $original, 'isShared' => true,
            'publicSteps' => $original->steps->take(10),
            'viewerType' => $viewerType,
            'viewerHasTemplate' => $user ? $user->practiceRoutines()->where('shared_routine_id', $publication->id)->exists() : false,
            'practiceContext' => ['mode' => 'routine', 'persistence' => 'template',
                'active_routine' => null, 'active_playlist' => null,
                'groups' => [], 'queue' => $queue,
                'limits' => [
                    'exercise_duration_seconds' => $user?->exerciseDurationLimit() ?? \App\Models\User::FREE_EXERCISE_DURATION_LIMIT,
                    'practice_preview_seconds' => in_array($viewerType, ['guest', 'free'], true) ? \App\Models\User::ROUTINE_PREVIEW_DURATION_LIMIT : null,
                ]],
            'pulsePresets' => \App\Models\PulsePreset::whereNull('user_id')->orderBy('id')->get(),
            'coverUrl' => null, 'initialStepName' => $original->steps->first()?->name ?? 'Exercise',
        ]);
    }

    public function saveCopy(Request $request, SharedRoutine $sharedRoutine)
    {
        $user = $request->user();
        abort_unless($user->hasProAccess(), 403);
        abort_unless($sharedRoutine->is_active, 404);
        $original = $sharedRoutine->routine()->with('steps')->firstOrFail();
        abort_unless($original->user_id === $sharedRoutine->user_id, 404);
        abort_if($original->user_id === $user->id, 422);
        abort_if($original->steps->isEmpty(), 422);
        $routine = \Illuminate\Support\Facades\DB::transaction(function () use ($user, $sharedRoutine, $original) {
            $locked = $user->newQuery()->lockForUpdate()->findOrFail($user->id);
            abort_unless($locked->hasProAccess(), 403);
            abort_if($locked->hasReachedRoutineLimit(), 422, 'Your routine limit has been reached.');
            abort_if($original->steps->take(10)->contains(fn ($step) => $step->mode === 'drill' && $step->duration_seconds > $locked->exerciseDurationLimit()), 422, 'An exercise exceeds your duration limit.');
            $position = $locked->practiceRoutines()->max('position');
            $copy = $locked->practiceRoutines()->create([
                'name' => $original->name, 'position' => $position === null ? 0 : $position + 1,
                'is_default' => false, 'shared_routine_id' => $sharedRoutine->id,
            ]);
            $copy->steps()->createMany($original->steps->take(10)->values()->map(fn ($s, $i) => [
                'name' => $s->name, 'bpm' => $s->bpm, 'mode' => $s->mode,
                'duration_seconds' => $s->duration_seconds,
                'time_signature_numerator' => $s->time_signature_numerator,
                'time_signature_denominator' => $s->time_signature_denominator,
                'alpha_tex' => $s->alpha_tex,
                'musicxml_source' => $s->musicxml_source,
                'guitarpro_source' => $s->guitarpro_source,
                'tab_source' => filled($s->alpha_tex) || filled($s->musicxml_source) || filled($s->guitarpro_source) ? 'template' : null,
                'position' => $i, 'origin' => 'custom',
            ])->all());
            return $copy;
        });
        return response()->json([
            'status' => 'saved', 'routine_id' => $routine->id,
            'redirect_url' => route('welcome', ['routine' => $routine->id]),
        ]);
    }
}
