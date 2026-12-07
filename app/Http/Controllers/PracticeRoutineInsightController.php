<?php

namespace App\Http\Controllers;

use App\Models\PracticeRoutine;
use App\Models\PracticeRoutineInsight;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PracticeRoutineInsightController extends Controller
{
    public function index(Request $request, PracticeRoutine $practiceRoutine): JsonResponse
    {
        $this->authorizeRoutine($request, $practiceRoutine);

        return response()->json($this->payload($practiceRoutine))->header('Cache-Control', 'private, no-store');
    }

    public function store(Request $request, PracticeRoutine $practiceRoutine): JsonResponse
    {
        $this->authorizeRoutine($request, $practiceRoutine);
        DB::transaction(function () use ($request, $practiceRoutine) {
            // Serialize writes for this routine, including concurrent general-note creation.
            PracticeRoutine::query()->whereKey($practiceRoutine->id)->lockForUpdate()->firstOrFail();
            $attributes = $this->attributes($request, $practiceRoutine);
            $this->ensureGeneralNoteIsUnique($practiceRoutine, $attributes);
            $practiceRoutine->insights()->create($attributes);
        });

        return response()->json($this->payload($practiceRoutine), 201);
    }

    public function update(Request $request, PracticeRoutine $practiceRoutine, int $insight): JsonResponse
    {
        $this->authorizeRoutine($request, $practiceRoutine);
        DB::transaction(function () use ($request, $practiceRoutine, $insight) {
            PracticeRoutine::query()->whereKey($practiceRoutine->id)->lockForUpdate()->firstOrFail();
            $note = $practiceRoutine->insights()->lockForUpdate()->findOrFail($insight);
            $attributes = $this->attributes($request, $practiceRoutine);
            $this->ensureGeneralNoteIsUnique($practiceRoutine, array_replace([
                'practice_routine_step_id' => $note->practice_routine_step_id,
                'exercise_name' => $note->exercise_name,
            ], $attributes), $note->id);
            $note->update($attributes);
        });

        return response()->json($this->payload($practiceRoutine));
    }

    public function destroy(Request $request, PracticeRoutine $practiceRoutine, int $insight): JsonResponse
    {
        $this->authorizeRoutine($request, $practiceRoutine);
        $practiceRoutine->insights()->findOrFail($insight)->delete();

        return response()->json($this->payload($practiceRoutine));
    }

    private function authorizeRoutine(Request $request, PracticeRoutine $routine): void
    {
        abort_unless((int) $routine->user_id === (int) $request->user()->id, 404);
    }

    private function attributes(Request $request, PracticeRoutine $routine): array
    {
        $data = $request->validate([
            'content' => ['required', 'string', 'max:5000'],
            'step_id' => ['sometimes', 'nullable', 'integer'],
        ]);

        $attributes = ['content' => $data['content']];

        // Omission preserves the original context, including deleted exercises.
        if (array_key_exists('step_id', $data)) {
            $step = $data['step_id'] === null ? null
                : $routine->steps()->lockForUpdate()->find($data['step_id']);

            if ($data['step_id'] !== null && ! $step) {
                throw ValidationException::withMessages([
                    'step_id' => 'Choose an exercise from this routine.',
                ]);
            }

            $attributes['practice_routine_step_id'] = $step?->id;
            $attributes['exercise_name'] = $step?->name;
        }

        return $attributes;
    }

    private function ensureGeneralNoteIsUnique(PracticeRoutine $routine, array $attributes, ?int $except = null): void
    {
        // A removed exercise retains its name and is not a general note.
        if (($attributes['practice_routine_step_id'] ?? null) !== null
            || ($attributes['exercise_name'] ?? null) !== null) {
            return;
        }

        $existing = $routine->insights()
            ->whereNull('practice_routine_step_id')
            ->whereNull('exercise_name')
            ->when($except !== null, fn ($query) => $query->where('id', '!=', $except))
            ->exists();

        if ($existing) {
            throw ValidationException::withMessages([
                'step_id' => 'This routine already has a general insight. Edit the existing insight instead.',
            ]);
        }
    }

    private function payload(PracticeRoutine $routine): array
    {
        $steps = $routine->steps()->get(['id', 'name', 'position']);
        $insights = $routine->insights()->with('step:id,name')
            ->latest('created_at')->orderByDesc('id')->get()
            ->map(fn (PracticeRoutineInsight $insight) => [
                'id' => $insight->id,
                'step_id' => $insight->practice_routine_step_id,
                'exercise_name' => $insight->step?->name ?? $insight->exercise_name,
                'content' => $insight->content,
                'created_at' => $insight->created_at->toIso8601String(),
                'url' => route('account.routine-insights.update', [$routine, $insight->id]),
            ])->values();

        return [
            'steps' => $steps,
            'insights' => $insights,
        ];
    }
}
