<?php

namespace Tests\Feature\Account;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AccountNavigationTest extends TestCase
{
    use RefreshDatabase;

    public function test_profile_page_links_to_billing(): void
    {
        $user = User::factory()->create([
            'email_verified_at' => now(),
        ]);

        $this->actingAs($user)
            ->get(route('profile.edit'))
            ->assertOk()
            ->assertSeeText('Profile')
            ->assertSeeText('Plans & billing')
            ->assertSee(
                'href="'.route('billing.index').'"',
                false
            );
    }

    public function test_billing_page_links_to_profile(): void
    {
        $user = User::factory()->create([
            'email_verified_at' => now(),
        ]);

        $this->actingAs($user)
            ->get(route('billing.index'))
            ->assertOk()
            ->assertSeeText('Profile')
            ->assertSeeText('Plans & billing')
            ->assertSee(
                'href="'.route('profile.edit').'"',
                false
            );
    }

    public function test_account_pages_use_shared_panel_and_active_navigation(): void
    {
        $user = User::factory()->create([
            'email_verified_at' => now(),
        ]);

        foreach (['account.my-routines', 'profile.edit', 'billing.index'] as $route) {
            $this->actingAs($user)
                ->get(route($route))
                ->assertOk()
                ->assertSeeInOrder([
                    'class="account-page__shell"',
                    'class="account-page__sidebar"',
                    'class="account-page__panel"',
                ], false)
                ->assertSee('aria-current="page"', false)
                ->assertSee('href="'.route($route).'"', false);
        }
    }

    public function test_old_profile_url_returns_not_found(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get('/profile')
            ->assertNotFound();
    }

    public function test_old_billing_url_returns_not_found(): void
    {
        $user = User::factory()->create([
            'email_verified_at' => now(),
        ]);

        $this->actingAs($user)
            ->get('/billing')
            ->assertNotFound();
    }
}