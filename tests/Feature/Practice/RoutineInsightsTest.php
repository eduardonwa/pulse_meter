<?php

namespace Tests\Feature\Practice;

use App\Models\PracticeRoutine;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RoutineInsightsTest extends TestCase
{
    use RefreshDatabase;

    private function routine(User $user): PracticeRoutine
    {
        return $user->practiceRoutines()->create([
            'name' => 'Picking', 'position' => 0, 'is_default' => true,
        ]);
    }

    private function step(PracticeRoutine $routine)
    {
        return $routine->steps()->create(['name' => '3NPS', 'bpm' => 100, 'mode' => 'classic']);
    }

    public function test_paid_user_can_create_edit_and_delete_routine_and_exercise_insights(): void
    {
        $user = User::factory()->create(['plan' => 'pro']);
        $routine = $this->routine($user);
        $step = $this->step($routine);
        $url = route('account.routine-insights.index', $routine);

        $this->actingAs($user)->postJson($url, ['content' => 'General note'])->assertCreated();
        $this->postJson($url, ['content' => 'Forearm motion', 'step_id' => $step->id])->assertCreated();
        $note = $routine->insights()->where('content', 'Forearm motion')->firstOrFail();
        $this->getJson($url)->assertOk()->assertJsonCount(2, 'insights');
        $this->patchJson(route('account.routine-insights.update', [$routine, $note->id]), [
            'content' => 'Updated note',
        ])->assertOk();
        $this->assertSame($step->id, $note->fresh()->practice_routine_step_id);
        $this->deleteJson(route('account.routine-insights.destroy', [$routine, $note->id]))
            ->assertOk()->assertJsonCount(1, 'insights');
        $this->assertModelMissing($note);
    }

    public function test_only_one_insight_per_routine_and_per_exercise_is_allowed(): void
    {
        $user = User::factory()->create(['plan' => 'pro']);
        $routine = $this->routine($user);
        $step = $this->step($routine);
        $url = route('account.routine-insights.index', $routine);

        $this->actingAs($user)->postJson($url, ['content' => 'General'])->assertCreated();
        $general = $routine->insights()->firstOrFail();
        $this->postJson($url, ['content' => 'Duplicate', 'step_id' => null])
            ->assertUnprocessable()->assertJsonValidationErrors('step_id');
        $this->postJson($url, ['content' => 'Exercise A', 'step_id' => $step->id])->assertCreated();
        $this->postJson($url, ['content' => 'Duplicate exercise', 'step_id' => $step->id])
            ->assertUnprocessable()->assertJsonValidationErrors('step_id');
        $otherStep = $this->step($routine);
        $this->postJson($url, ['content' => 'Exercise B', 'step_id' => $otherStep->id])->assertCreated();
        $exercise = $routine->insights()->where('content', 'Exercise A')->firstOrFail();
        $this->patchJson(route('account.routine-insights.update', [$routine, $exercise->id]), [
            'content' => 'Duplicate general', 'step_id' => null,
        ])->assertUnprocessable()->assertJsonValidationErrors('step_id');
        $this->patchJson(route('account.routine-insights.update', [$routine, $exercise->id]), [
            'content' => 'Duplicate exercise', 'step_id' => $otherStep->id,
        ])->assertUnprocessable()->assertJsonValidationErrors('step_id');
        $this->patchJson(route('account.routine-insights.update', [$routine, $exercise->id]), [
            'content' => 'Updated exercise',
        ])->assertOk()->assertJsonCount(3, 'insights');
        $this->patchJson(route('account.routine-insights.update', [$routine, $general->id]), [
            'content' => 'Updated general',
        ])->assertOk()->assertJsonCount(3, 'insights');
        $step->delete();
        $this->assertSame(3, $routine->insights()->count());
        $this->assertSame(1, $routine->insights()->whereNull('exercise_name')->count());
    }

    public function test_deleting_an_exercise_preserves_its_insight_and_name(): void
    {
        $user = User::factory()->create(['plan' => 'pro']);
        $routine = $this->routine($user);
        $step = $this->step($routine);
        $url = route('account.routine-insights.index', $routine);
        $this->actingAs($user)->postJson($url, ['content' => 'Sync hands', 'step_id' => $step->id])->assertCreated();
        $step->delete();
        $note = $routine->insights()->firstOrFail();
        $this->assertNull($note->practice_routine_step_id);
        $this->assertSame('3NPS', $note->exercise_name);
        $this->patchJson(route('account.routine-insights.update', [$routine, $note->id]), [
            'content' => 'Sync both hands',
        ])->assertOk()->assertJsonPath('insights.0.exercise_name', '3NPS');
    }

    public function test_free_user_sees_upsell_but_cannot_read_or_write_insights(): void
    {
        $user = User::factory()->create(['plan' => 'pro']);
        $routine = $this->routine($user);
        $note = $routine->insights()->create(['content' => 'Private discovery']);
        $user->update(['plan' => 'free']);
        $url = route('account.routine-insights.index', $routine);

        $this->actingAs($user)->get(route('account.my-routines'))->assertOk()
            ->assertSee('Add insight')->assertSee('Explore Pro')->assertDontSee('Private discovery');
        $this->getJson($url)->assertForbidden();
        $this->postJson($url, ['content' => 'Blocked'])->assertForbidden();
        $this->patchJson(route('account.routine-insights.update', [$routine, $note->id]), ['content' => 'Blocked'])->assertForbidden();
        $this->deleteJson(route('account.routine-insights.destroy', [$routine, $note->id]))->assertForbidden();
        $this->assertDatabaseHas('practice_routine_insights', ['id' => $note->id, 'content' => 'Private discovery']);
    }

    public function test_paid_user_cannot_access_other_routines_or_attach_foreign_steps(): void
    {
        $user = User::factory()->create(['plan' => 'pro']);
        $other = User::factory()->create(['plan' => 'pro']);
        $routine = $this->routine($user);
        $foreign = $this->routine($other);
        $step = $this->step($foreign);
        $note = $foreign->insights()->create(['content' => 'Private']);
        $this->actingAs($user)->getJson(route('account.routine-insights.index', $foreign))->assertNotFound();
        $this->postJson(route('account.routine-insights.store', $routine), [
            'content' => 'Invalid', 'step_id' => $step->id,
        ])->assertUnprocessable()->assertJsonValidationErrors('step_id');
        $this->patchJson(route('account.routine-insights.update', [$routine, $note->id]), [
            'content' => 'Invalid',
        ])->assertNotFound();
        $this->deleteJson(route('account.routine-insights.destroy', [$routine, $note->id]))->assertNotFound();
    }
}
