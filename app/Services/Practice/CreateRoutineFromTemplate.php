<?php

namespace App\Services\Practice;

use App\Models\PracticeRoutine;
use App\Models\RoutineTemplate;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class CreateRoutineFromTemplate
{
    public function create(
        User $user,
        RoutineTemplate $routineTemplate,
        string $name,
        array $steps
    ): PracticeRoutine {
        return DB::transaction(function () use (
            $routineTemplate,
            $user,
            $name,
            $steps,
        ) {
            $lockedUser = User::query()
                ->lockForUpdate()
                ->findOrFail($user->id);

            abort_unless($lockedUser->hasProAccess(), 403);
            abort_if($lockedUser->hasReachedRoutineLimit(), 422, 'Your routine limit has been reached.');
            abort_if(count($steps) > $lockedUser->exerciseLimit(), 422, 'Your exercise limit has been reached.');

            $lastPosition = $lockedUser
                ->practiceRoutines()
                ->max('position');

            $routine = $lockedUser
                ->practiceRoutines()
                ->create([
                    'routine_template_id' => $routineTemplate->id,
                    'name' => $name,
                    'position' => $lastPosition === null
                        ? 0
                        : $lastPosition + 1,
                    'is_default' => false,
                ]);

            $templateSteps = $routineTemplate
                ->steps()
                ->orderBy('position')
                ->get()
                ->values();

            $routine->steps()->createMany(
                collect($steps)
                    ->values()
                    ->map(fn ($step, $position) => [
                        'name' => trim($step['name']),
                        'bpm' => (int) $step['bpm'],
                        'mode' => $step['mode'] === 'timer' ? 'drill' : $step['mode'],

                        'duration_seconds' =>
                            in_array($step['mode'], ['timer', 'drill'], true)
                                ? (int) $step['duration_seconds']
                                : null,

                        'alpha_tex' =>
                            $templateSteps
                                ->get($position)
                                ?->alpha_tex,

                        'tab_source' => filled($templateSteps->get($position)?->alpha_tex) ? 'template' : null,
                        'position' => $position,
                        'origin' => 'custom',
                    ])
                    ->all()
            );

            return $routine;
        });
    }
}