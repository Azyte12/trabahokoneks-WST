<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class WorkerOnboardingTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Storage::fake('local');
    }

    public function test_registration_creates_pending_unavailable_worker_and_client_profile(): void
    {
        foreach (['worker', 'client'] as $role) {
            $this->postJson('/register', [
                'full_name' => 'New '.$role, 'email' => $role.'@example.test', 'contact_number' => '09123456789',
                'password' => 'TestingPassword123', 'password_confirmation' => 'TestingPassword123', 'role' => $role,
            ])->assertCreated()->assertJsonMissingPath('user.password_hash');
        }
        $worker = User::where('role', 'worker')->firstOrFail();
        $this->assertDatabaseHas('worker_profiles', ['user_id' => $worker->user_id, 'verification_status' => 'Pending', 'is_available' => false]);
        $this->assertNotNull(User::where('role', 'client')->firstOrFail()->clientProfile);
    }

    public function test_legacy_worker_recovery_is_idempotent_and_role_restricted(): void
    {
        $worker = User::factory()->create(['role' => 'worker']);
        $this->actingAs($worker)->getJson('/api/worker/onboarding')->assertOk()->assertJsonPath('worker.is_available', false);
        $this->getJson('/api/worker/onboarding')->assertOk();
        $this->assertDatabaseCount('worker_profiles', 1);
        $this->actingAs(User::factory()->create())->getJson('/api/worker/onboarding')->assertForbidden();
    }

    public function test_repair_command_preserves_existing_worker_profiles(): void
    {
        $legacy = User::factory()->create(['role' => 'worker']);
        $existing = User::factory()->create(['role' => 'worker']);
        $existing->workerProfile()->create(['verification_status' => 'Verified', 'is_available' => true, 'base_rate' => 750]);
        $this->artisan('workers:repair-profiles')->assertExitCode(0);
        $this->artisan('workers:repair-profiles')->assertExitCode(0);
        $this->assertDatabaseCount('worker_profiles', 2);
        $this->assertDatabaseHas('worker_profiles', ['user_id' => $legacy->user_id, 'verification_status' => 'Pending', 'is_available' => false]);
        $this->assertDatabaseHas('worker_profiles', ['user_id' => $existing->user_id, 'verification_status' => 'Verified', 'is_available' => true, 'base_rate' => 750]);
    }

    public function test_worker_can_complete_onboarding_receive_verification_and_be_booked(): void
    {
        $worker = User::factory()->create(['role' => 'worker']);
        $admin = User::factory()->create(['role' => 'admin']);
        $client = User::factory()->create();
        $client->clientProfile()->create();
        $category = SkillCategory::factory()->create();
        $this->actingAs($worker)->getJson('/api/worker/onboarding')->assertOk();
        $profile = $worker->workerProfile()->firstOrFail();
        $this->patchJson('/api/worker/availability', ['is_available' => true])->assertUnprocessable();
        $this->actingAs($admin)->patchJson('/api/admin/verifications/'.$profile->worker_id, [
            'verification_status' => 'Verified', 'reason' => 'Identity inspected',
        ])->assertUnprocessable();
        $details = ['bio' => 'Reliable local electrician', 'base_rate' => 500, 'operating_radius_km' => 10,
            'years_experience' => 2, 'latitude' => 12.75, 'longitude' => 121.49, 'skills' => [$category->category_id]];
        $this->actingAs($worker)->putJson('/api/worker/onboarding', $details)->assertOk();
        $this->postJson('/api/worker/documents', ['document_type' => 'Government ID', 'file' => UploadedFile::fake()->create('identity.pdf', 50, 'application/pdf')])->assertCreated();
        $document = $profile->documents()->firstOrFail();
        Storage::disk('local')->assertExists($document->file_path);
        $this->get('/api/documents/'.$document->document_id.'/download')->assertOk();
        $this->actingAs($client)->get('/api/documents/'.$document->document_id.'/download')->assertForbidden();
        $this->patchJson('/api/admin/documents/'.$document->document_id, ['review_status' => 'Approved', 'reason' => 'Identity checked'])->assertForbidden();
        $this->actingAs($admin)->get('/api/documents/'.$document->document_id.'/download')->assertOk();
        $this->patchJson('/api/admin/documents/'.$document->document_id, ['review_status' => 'Approved', 'reason' => 'Identity checked'])->assertOk();
        $this->patchJson('/api/admin/verifications/'.$profile->worker_id, ['verification_status' => 'Verified', 'reason' => 'Identity and services reviewed'])->assertOk();
        $this->actingAs($worker)->patchJson('/api/worker/availability', ['is_available' => true])->assertOk();
        $this->actingAs($client)->getJson('/api/workers')->assertOk()->assertJsonFragment(['worker_id' => $profile->worker_id, 'is_available' => true]);
        $booking = ['worker_id' => $profile->worker_id, 'category_id' => $category->category_id,
            'job_description' => 'Repair kitchen electrical outlet', 'service_address' => 'Bongabong', 'scheduled_date' => now()->addDay()->toDateTimeString()];
        $this->postJson('/api/client/requests', $booking)->assertCreated();
        $this->actingAs($worker)->putJson('/api/worker/onboarding', $details)->assertOk();
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $profile->worker_id, 'verification_status' => 'Verified', 'is_available' => true]);
        $this->putJson('/api/worker/onboarding', [...$details, 'base_rate' => 600])->assertOk();
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $profile->worker_id, 'verification_status' => 'Pending', 'is_available' => false]);
        $this->actingAs($client)->postJson('/api/client/requests', $booking)->assertUnprocessable();
        $this->assertDatabaseCount('audit_logs', 2);
    }

    public function test_onboarding_rejects_invalid_locations_inactive_skills_and_unsafe_uploads(): void
    {
        $worker = User::factory()->create(['role' => 'worker']);
        $category = SkillCategory::factory()->create(['is_active' => false]);
        $this->actingAs($worker)->putJson('/api/worker/onboarding', [
            'bio' => 'Services', 'base_rate' => 0, 'operating_radius_km' => 10, 'years_experience' => 0,
            'latitude' => 91, 'longitude' => 181, 'skills' => [$category->category_id],
        ])->assertUnprocessable()->assertJsonValidationErrors(['base_rate', 'latitude', 'longitude', 'skills.0']);
        $this->postJson('/api/worker/documents', ['document_type' => 'Government ID', 'file' => UploadedFile::fake()->create('script.html', 20, 'text/html')])->assertUnprocessable();
        $this->assertDatabaseCount('worker_documents', 0);
    }

    public function test_changing_worker_identity_requires_reverification(): void
    {
        $worker = User::factory()->create(['role' => 'worker']);
        $worker->workerProfile()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $this->actingAs($worker)->patchJson('/api/account/profile', ['full_name' => 'Changed identity', 'contact_number' => '09123456789'])->assertOk();
        $this->assertDatabaseHas('worker_profiles', ['user_id' => $worker->user_id, 'verification_status' => 'Pending', 'is_available' => false]);
    }

    public function test_unverified_worker_has_null_ranking_until_admin_verifies_background_check_and_custom_other_skills(): void
    {
        $worker = User::factory()->create(['role' => 'worker', 'full_name' => 'Custom Skill Worker']);
        $admin = User::factory()->create(['role' => 'admin']);
        $client = User::factory()->create();
        $client->clientProfile()->create();

        $this->actingAs($worker)->putJson('/api/worker/onboarding', [
            'bio' => 'Specialist in solar and CCTV installation',
            'base_rate' => 650,
            'operating_radius_km' => 15,
            'years_experience' => 3,
            'latitude' => 12.75,
            'longitude' => 121.49,
            'skills' => [],
            'other_skills' => ['Solar Panel Installation', 'CCTV Setup'],
        ])->assertOk();

        $profile = $worker->workerProfile()->firstOrFail();
        $this->assertDatabaseHas('skill_categories', ['category_name' => 'Solar Panel Installation', 'is_active' => 1]);
        $this->assertDatabaseHas('skill_categories', ['category_name' => 'CCTV Setup', 'is_active' => 1]);

        $this->postJson('/api/worker/documents', [
            'document_type' => 'Government ID',
            'file' => UploadedFile::fake()->create('id.pdf', 50, 'application/pdf'),
        ])->assertCreated();
        $this->postJson('/api/worker/documents', [
            'document_type' => 'Background clearance',
            'file' => UploadedFile::fake()->create('clearance.pdf', 50, 'application/pdf'),
        ])->assertCreated();

        // Before Admin verification, ranking_score and background_check_score must be null.
        $unverifiedListing = $this->actingAs($client)->getJson('/api/workers')->assertOk()->json('data.0');
        $this->assertNull($unverifiedListing['ranking_score']);
        $this->assertNull($unverifiedListing['background_check_score']);

        // Admin approves documents and verifies worker.
        $url = '/api/admin/verifications/'.$profile->worker_id;
        $version = $this->actingAs($admin)->getJson($url)->assertOk()->json('review_version');
        $this->postJson($url.'/review', [
            'verification_status' => 'Verified',
            'reason' => 'Approved identity, background clearance, and custom skills.',
            'review_version' => $version,
        ])->assertOk();

        // After Admin verification, worker receives their automatic background-check starting rank.
        $verifiedListing = $this->actingAs($client)->getJson('/api/workers')->assertOk()->json('data.0');
        $this->assertNotNull($verifiedListing['ranking_score']);
        $this->assertGreaterThanOrEqual(70, $verifiedListing['ranking_score']);
        $this->assertSame(86, (int) $verifiedListing['background_check_score']);
        $this->assertTrue($verifiedListing['starting_rank_applied']);
    }
}
