<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AdminVerificationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Storage::fake('local');
    }

    private function application(): WorkerProfile
    {
        $worker = User::factory()->create(['role' => 'worker'])->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false,
            'bio' => 'Experienced local electrician', 'base_rate' => 500, 'operating_radius_km' => 10, 'years_experience' => 2, 'latitude' => 12.75, 'longitude' => 121.49]);
        $worker->skillCategories()->attach(SkillCategory::factory()->create()->category_id);
        foreach (['Government ID', 'Training certificate'] as $index => $type) {
            $path = 'worker-documents/'.$worker->worker_id.'/'.$index.'.pdf';
            Storage::disk('local')->put($path, '%PDF-1.4 test');
            $worker->documents()->create(['document_type' => $type, 'file_path' => $path, 'review_status' => 'Pending']);
        }

        return $worker;
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin']);
    }

    public function test_queue_has_ten_rows_per_page_and_supports_search_and_status_filter(): void
    {
        for ($i = 0; $i < 11; $i++) {
            User::factory()->create(['role' => 'worker', 'full_name' => 'Applicant '.$i])->workerProfile()->create(['is_available' => false]);
        }
        $this->actingAs($this->admin())->getJson('/api/admin/verifications?per_page=100')->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)->assertJsonPath('per_page', 10);
        $this->getJson('/api/admin/verifications?page=2')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/verifications?search=Applicant%2010&status=Pending')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/verifications?status=Verified')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/accounts?role=worker')->assertJsonPath('per_page', 10);
    }

    public function test_detail_and_combined_approval_are_admin_only_and_exclude_private_paths(): void
    {
        $worker = $this->application();
        $url = '/api/admin/verifications/'.$worker->worker_id;
        $this->actingAs($worker->user)->getJson($url)->assertForbidden();
        $this->postJson($url.'/review', [])->assertForbidden();
        $this->actingAs($this->admin())->getJson($url)->assertOk()->assertJsonCount(2, 'documents')->assertJsonCount(1, 'skills')
            ->assertJsonPath('is_complete', true)->assertJsonPath('documents.0.file_available', true)->assertJsonMissingPath('documents.0.file_path')->assertDontSee('password_hash');
        $this->getJson('/api/admin/verifications/9999')->assertNotFound();
    }

    public function test_one_approval_saves_all_documents_and_profile_with_audit_and_one_notification(): void
    {
        $worker = $this->application();
        $url = '/api/admin/verifications/'.$worker->worker_id;
        $version = $this->actingAs($this->admin())->getJson($url)->json('review_version');
        $this->postJson($url.'/review', ['verification_status' => 'Verified', 'reason' => 'Identity and service documents inspected.', 'review_version' => $version])->assertOk();
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Verified', 'is_available' => false]);
        $this->assertSame(2, $worker->documents()->where('review_status', 'Approved')->whereNotNull('reviewed_at')->count());
        $this->assertDatabaseCount('audit_logs', 3);
        $this->assertDatabaseCount('notifications', 1);
        $this->postJson($url.'/review', ['verification_status' => 'Rejected', 'reason' => 'Stale form cannot override approval.', 'review_version' => $version])->assertConflict();
        $this->assertDatabaseCount('audit_logs', 3);
    }

    public function test_approval_failure_does_not_partially_approve_documents(): void
    {
        $worker = $this->application();
        $worker->update(['bio' => null]);
        $url = '/api/admin/verifications/'.$worker->worker_id;
        $version = $this->actingAs($this->admin())->getJson($url)->json('review_version');
        $this->postJson($url.'/review', ['verification_status' => 'Verified', 'reason' => 'Incomplete application', 'review_version' => $version])->assertUnprocessable();
        $this->assertSame(2, $worker->documents()->where('review_status', 'Pending')->count());
        $this->assertDatabaseCount('audit_logs', 0);
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Pending']);
    }

    public function test_missing_identity_or_unreadable_files_prevent_approval(): void
    {
        $worker = $this->application();
        Storage::disk('local')->delete($worker->documents()->first()->file_path);
        $url = '/api/admin/verifications/'.$worker->worker_id;
        $version = $this->actingAs($this->admin())->getJson($url)->json('review_version');
        $this->postJson($url.'/review', ['verification_status' => 'Verified', 'reason' => 'Unreadable document should fail', 'review_version' => $version])->assertUnprocessable();
        $worker->documents()->where('document_type', 'Government ID')->update(['document_type' => 'Other supporting document']);
        $version = $this->getJson($url)->json('review_version');
        $this->postJson($url.'/review', ['verification_status' => 'Verified', 'reason' => 'Missing identity should fail', 'review_version' => $version])->assertUnprocessable();
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_profile_or_document_changes_require_the_admin_to_reload(): void
    {
        $worker = $this->application();
        $url = '/api/admin/verifications/'.$worker->worker_id;
        $version = $this->actingAs($this->admin())->getJson($url)->json('review_version');
        $worker->update(['base_rate' => 700]);
        $this->postJson($url.'/review', ['verification_status' => 'Verified', 'reason' => 'Old form should not approve changed rate', 'review_version' => $version])->assertConflict();
        $version = $this->getJson($url)->json('review_version');
        $worker->documents()->first()->update(['review_status' => 'Needs Review']);
        $this->postJson($url.'/review', ['verification_status' => 'Verified', 'reason' => 'Old form should not approve changed documents', 'review_version' => $version])->assertConflict();
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_rejection_and_request_changes_update_the_whole_application_and_disable_availability(): void
    {
        $worker = $this->application();
        $worker->update(['verification_status' => 'Verified', 'is_available' => true]);
        $url = '/api/admin/verifications/'.$worker->worker_id;
        $this->actingAs($this->admin());
        foreach (['Needs Review', 'Rejected'] as $status) {
            $version = $this->getJson($url)->json('review_version');
            $this->postJson($url.'/review', ['verification_status' => $status, 'reason' => 'Identification requires correction.', 'review_version' => $version])->assertOk();
            $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => $status, 'is_available' => false]);
            $this->assertSame(2, $worker->documents()->where('review_status', $status)->count());
        }
    }
}
