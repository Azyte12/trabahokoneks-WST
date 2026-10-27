<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PortalTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_saved_workers_are_persistent_idempotent_and_private(): void
    {
        $client = User::factory()->create();
        $worker = User::factory()->create(['role' => 'worker']);
        $profile = $worker->workerProfile()->create(['is_available' => false]);
        $this->actingAs($client)->putJson('/api/client/saved-workers/'.$profile->worker_id)->assertOk();
        $this->putJson('/api/client/saved-workers/'.$profile->worker_id)->assertOk();
        $this->getJson('/api/client/saved-workers')->assertJsonPath('worker_ids.0', $profile->worker_id);
        $this->assertDatabaseCount('saved_workers', 1);
        $this->actingAs(User::factory()->create())->getJson('/api/client/saved-workers')->assertJsonCount(0, 'worker_ids');
        $this->actingAs($worker)->getJson('/api/client/saved-workers')->assertForbidden();
        $this->actingAs($client)->deleteJson('/api/client/saved-workers/'.$profile->worker_id)->assertOk();
        $this->assertDatabaseCount('saved_workers', 0);
    }

    public function test_dashboard_is_scoped_and_support_decisions_are_audited(): void
    {
        $client = User::factory()->create();
        $worker = User::factory()->create(['role' => 'worker']);
        $admin = User::factory()->create(['role' => 'admin']);
        $clientProfile = $client->clientProfile()->create();
        $workerProfile = $worker->workerProfile()->create(['is_available' => false]);
        $category = SkillCategory::factory()->create();
        $id = DB::table('service_requests')->insertGetId([
            'client_id' => $clientProfile->client_id, 'worker_id' => $workerProfile->worker_id, 'category_id' => $category->category_id,
            'job_description' => 'Test booking', 'service_address' => 'Bongabong', 'scheduled_date' => now(),
            'status' => 'Pending', 'total_amount' => 500, 'created_at' => now(), 'updated_at' => now(),
        ], 'request_id');
        $this->actingAs($worker)->getJson('/api/portal/overview')->assertOk()->assertJsonPath('counts.Pending', 1);
        $this->getJson('/api/worker/reviews')->assertOk();
        $this->getJson('/api/admin/records/clients')->assertForbidden();
        $this->actingAs($client)->postJson('/api/reports', ['request_id' => $id, 'report_category' => 'Service issue', 'description' => 'Appointment was missed.'])->assertCreated();
        $report = DB::table('reports')->first();
        $outsider = User::factory()->create();
        $this->actingAs($outsider)->postJson('/api/reports', ['request_id' => $id, 'report_category' => 'Other', 'description' => 'Not my appointment.'])->assertNotFound();
        $this->getJson('/api/reports')->assertJsonCount(0, 'data');
        $this->getJson('/api/portal/overview')->assertOk()->assertJsonPath('counts', []);
        $this->actingAs($admin)->getJson('/api/admin/records/reports')->assertOk()->assertJsonCount(1, 'data');
        $this->patchJson('/api/admin/reports/'.$report->report_id, ['report_status' => 'Resolved', 'resolution_notes' => 'Resolved with both parties.'])->assertOk();
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'report_review', 'target_id' => $report->report_id]);
        $this->assertDatabaseHas('notifications', ['user_id' => $client->user_id, 'notification_type' => 'report']);
        $this->actingAs($worker)->patchJson('/api/admin/reports/'.$report->report_id, ['report_status' => 'Dismissed', 'resolution_notes' => 'Unauthorized change.'])->assertForbidden();
    }
}
