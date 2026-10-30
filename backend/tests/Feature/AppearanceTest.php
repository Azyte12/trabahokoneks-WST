<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\AppearancePalette;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AppearanceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function payload(): array
    {
        return ['palette' => array_replace(AppearancePalette::DEFAULTS, ['primary' => '#6543ab']), 'revision' => 0, 'reason' => 'Update the system colors'];
    }

    public function test_public_palette_has_safe_defaults_and_only_admins_can_change_it(): void
    {
        $this->getJson('/api/appearance')->assertOk()->assertExactJson(['palette' => AppearancePalette::DEFAULTS, 'revision' => 0]);
        $this->assertDatabaseCount('platform_appearance', 0);
        $this->putJson('/api/admin/appearance', $this->payload())->assertUnauthorized();
        foreach (['client', 'worker'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]))->putJson('/api/admin/appearance', $this->payload())->assertForbidden();
        }
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->putJson('/api/admin/appearance', $this->payload())->assertOk()->assertJsonPath('revision', 1);
        $this->getJson('/api/appearance')->assertExactJson(['palette' => $this->payload()['palette'], 'revision' => 1]);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'action_type' => 'appearance', 'target_id' => 1]);
        $this->putJson('/api/admin/appearance', $this->payload())->assertConflict();
        $this->putJson('/api/admin/appearance', array_replace($this->payload(), ['revision' => 1]))->assertOk()->assertJsonPath('revision', 1);
        $this->assertDatabaseCount('audit_logs', 1);
        $this->assertDatabaseCount('platform_appearance', 1);
    }

    public function test_palette_rejects_missing_unknown_invalid_and_unreadable_colors(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        foreach ([['primary' => 'red; background:url(https://example.test)'], ['text' => '#ffffff'], ['muted' => '#eeeeee'], ['sidebar_text' => '#10292c'], ['extra' => '#123456']] as $invalid) {
            $payload = $this->payload();
            $payload['palette'] = array_replace($payload['palette'], $invalid);
            $this->putJson('/api/admin/appearance', $payload)->assertUnprocessable();
        }
        $payload = $this->payload();
        unset($payload['palette']['surface']);
        $this->putJson('/api/admin/appearance', $payload)->assertUnprocessable();
        $this->putJson('/api/admin/appearance', array_replace($this->payload(), ['reason' => '']))->assertUnprocessable();
        $this->assertDatabaseCount('platform_appearance', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_readable_dark_palette_is_supported_and_failed_audit_rolls_back_colors(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload();
        $payload['palette'] = array_replace($payload['palette'], ['background' => '#151820', 'surface' => '#202530', 'text' => '#f4f6fc', 'muted' => '#b7c0d0']);
        $this->putJson('/api/admin/appearance', $payload)->assertOk();
        DB::statement("CREATE TRIGGER reject_appearance_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'test failure'); END");
        $this->putJson('/api/admin/appearance', array_replace($this->payload(), ['revision' => 1]))->assertStatus(500);
        $this->getJson('/api/appearance')->assertJsonPath('palette.surface', '#202530')->assertJsonPath('revision', 1);
    }
}
