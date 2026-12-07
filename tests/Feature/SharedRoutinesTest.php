<?php

namespace Tests\Feature;

use App\Models\PracticeRoutine;
use App\Models\SharedRoutine;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SharedRoutinesTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_shared_link_survives_a_plan_downgrade(): void
    {
        $owner = User::factory()->create(['plan' => 'pro']);
        $routine = $owner->practiceRoutines()->create(['name' => 'Picking', 'position' => 0, 'is_default' => true]);

        $this->actingAs($owner)->post(route('shared.store', $routine))->assertRedirect();
        $publication = SharedRoutine::firstOrFail();

        $owner->update(['plan' => 'free']);
        $this->get(route('shared.show', ['locale' => 'en', 'token' => $publication->token]))->assertOk();

        $this->actingAs($owner)->patch(route('shared.toggle', $publication))->assertRedirect();
        $this->get(route('shared.show', ['locale' => 'en', 'token' => $publication->token]))->assertNotFound();
        $this->actingAs($owner)->patch(route('shared.toggle', $publication))->assertRedirect();
        $this->get(route('shared.show', ['locale' => 'en', 'token' => $publication->token]))->assertOk();
    }

    public function test_descriptive_and_legacy_links_resolve_to_same_routine(): void
    {
        $owner = User::factory()->create(['plan' => 'pro']);
        $routine = $owner->practiceRoutines()->create([
            'name' => 'Alternate Picking Workout', 'position' => 0, 'is_default' => true,
        ]);

        $this->actingAs($owner)->post(route('shared.store', $routine))->assertRedirect();
        $share = SharedRoutine::firstOrFail();

        $this->assertStringStartsWith('alternate-picking-workout-', $share->slug);
        $this->get($share->publicUrl('en'))->assertOk();
        $this->get(route('shared.show', ['locale' => 'en', 'token' => $share->token]))->assertOk();

        $routine->update(['name' => 'Renamed Workout']);
        $this->assertSame($share->slug, $share->fresh()->slug);
        $this->get($share->publicUrl('en'))->assertOk();
    }

    public function test_deleting_original_does_not_delete_imported_copy(): void
    {
        $owner = User::factory()->create(['plan' => 'pro']);
        $consumer = User::factory()->create(['plan' => 'pro']);
        $source = $owner->practiceRoutines()->create(['name' => 'Source', 'position' => 0, 'is_default' => true]);
        $publication = new SharedRoutine();
        $publication->user_id = $owner->id;
        $publication->practice_routine_id = $source->id;
        $publication->token = str_repeat('a', 48);
        $publication->slug = 'source-routine-aaaaaaaaaa';
        $publication->is_active = true;
        $publication->save();

        $copy = $consumer->practiceRoutines()->create([
            'name' => 'Personal copy', 'position' => 0,
            'is_default' => true, 'shared_routine_id' => $publication->id,
        ]);
        $source->delete();
        $this->assertDatabaseHas('practice_routines', ['id' => $copy->id, 'shared_routine_id' => null]);
        $this->assertDatabaseMissing('shared_routines', ['id' => $publication->id]);
    }
    public function test_my_routines_groups_owned_routines_regardless_of_share_status(): void
    {
        $owner = User::factory()->create(['plan' => 'pro']);
        $plain = $owner->practiceRoutines()->create(['name' => 'Never Shared', 'position' => 0, 'is_default' => true]);
        $published = $owner->practiceRoutines()->create(['name' => 'Published Routine', 'position' => 1, 'is_default' => false]);
        $disabled = $owner->practiceRoutines()->create(['name' => 'Previously Shared', 'position' => 2, 'is_default' => false]);

        $this->actingAs($owner)->post(route('shared.store', $published))->assertRedirect();
        $this->actingAs($owner)->post(route('shared.store', $disabled))->assertRedirect();
        $this->actingAs($owner)->patch(route('shared.toggle', $disabled->sharedPublication))->assertRedirect();

        $response = $this->actingAs($owner)->get(route('account.my-routines'));
        $response->assertOk()
            ->assertSee('My Routines')
            ->assertSee('Imported Routines')
            ->assertSee('Never Shared')
            ->assertSee('Published Routine')
            ->assertSee('Previously Shared')
            ->assertDontSee('Shared by me')
            ->assertDontSee('Share a routine');
    }

    public function test_empty_routines_page_explains_pro_storage_to_free_users(): void
    {
        $user = User::factory()->create(['plan' => 'free']);
        $this->actingAs($user)->get(route('account.my-routines'))->assertOk()
            ->assertSeeText('Your saved routines will appear here with Dorelog Pro.')
            ->assertSeeText('Explore Pro')
            ->assertSee('href="'.route('billing.index').'"', false)
            ->assertDontSeeText("You haven't created any routines yet.");
    }

    public function test_empty_routines_page_retains_normal_message_for_paid_users(): void
    {
        $user = User::factory()->create(['plan' => 'pro']);
        $this->actingAs($user)->get(route('account.my-routines'))->assertOk()
            ->assertSeeText("You haven't created any routines yet.")
            ->assertDontSeeText('Your saved routines will appear here with Dorelog Pro.');
    }

    public function test_sharing_actions_use_a_single_responsive_menu(): void
    {
        $owner = User::factory()->create(['plan' => 'pro']);
        $routine = $owner->practiceRoutines()->create([
            'name' => 'Menu routine', 'position' => 0, 'is_default' => true,
        ]);

        $this->actingAs($owner)->post(route('shared.store', $routine))->assertRedirect();
        $publication = $routine->fresh()->sharedPublication;

        $response = $this->get(route('account.my-routines'));
        $response->assertOk()
            ->assertSee('action-menu--inline-desktop', false)
            ->assertSee('aria-label="Sharing actions for Menu routine"', false)
            ->assertSee('action="'.route('shared.toggle', $publication).'"', false)
            ->assertSeeText('Copy link')
            ->assertSeeText('Unshare');

        $this->assertSame(1, substr_count(
            $response->getContent(),
            'action="'.route('shared.toggle', $publication).'"'
        ));
    }

}
