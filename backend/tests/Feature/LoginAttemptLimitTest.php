<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class LoginAttemptLimitTest extends TestCase
{
    use RefreshDatabase;

    public function test_configured_limit_blocks_only_unsuccessful_jwt_login_attempts(): void
    {
        DB::table('login_security_settings')->insert([
            'login_attempt_limit' => 2,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $user = User::factory()->create();

        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'WrongPassword123'])->assertUnauthorized();
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'WrongPassword123'])->assertUnauthorized();
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'WrongPassword123'])
            ->assertTooManyRequests()
            ->assertJsonPath('retry_after', 900);
    }

    public function test_admin_can_change_the_login_attempt_limit(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        $this->actingAs($admin)->putJson('/api/admin/settings', [
            'login_attempt_limit' => 8,
            'reason' => 'Allow more recovery attempts.',
        ])->assertOk()->assertJsonPath('message', 'Login security settings saved.');

        $this->actingAs($admin)->getJson('/api/admin/settings')
            ->assertOk()
            ->assertJsonPath('login_security.attempt_limit', 8)
            ->assertJsonPath('login_security.lockout_minutes', 15);
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'login_security_settings']);
    }
}
