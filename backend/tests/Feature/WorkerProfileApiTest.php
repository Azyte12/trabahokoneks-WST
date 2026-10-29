<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Database\Eloquent\Factories\Sequence;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class WorkerProfileApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_guests_receive_401_for_worker_lists_and_details(): void
    {
        $profile = WorkerProfile::factory()->create();

        $this->getJson('/api/v1/worker-profiles')->assertUnauthorized();
        $this->getJson('/api/v1/worker-profiles/'.$profile->worker_id)->assertUnauthorized();
    }

    #[DataProvider('portalRoles')]
    public function test_worker_summaries_are_sorted_and_paginated_without_detail_or_account_fields(string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        $workers = User::factory()->count(11)->state(['role' => 'worker'])
            ->sequence(fn (Sequence $sequence): array => ['full_name' => sprintf('Worker %02d', $sequence->index + 1)])->create();
        foreach ($workers as $worker) {
            WorkerProfile::factory()->for($worker, 'user')->create();
        }

        $response = $this->actingAs($user)->getJson('/api/v1/worker-profiles');

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)
            ->assertJsonPath('data.0.full_name', 'Worker 01');
        $this->assertSame(['worker_id', 'user_id', 'full_name', 'base_rate', 'years_experience', 'verification_status', 'is_available', 'links'], array_keys($response->json('data.0')));
        $this->getJson($response->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.full_name', 'Worker 11');
    }

    #[DataProvider('nonAdminRoles')]
    public function test_worker_details_include_service_information_without_administrative_fields(string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        $profile = WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Local Electrician']), 'user')
            ->create(['bio' => 'Electrical repairs in Bongabong.', 'base_rate' => 500, 'years_experience' => 3,
                'operating_radius_km' => 10, 'latitude' => 12.75, 'longitude' => 121.49, 'is_available' => false]);

        $this->actingAs($user)->getJson('/api/v1/worker-profiles/'.$profile->worker_id)->assertOk()->assertExactJson([
            'data' => ['worker_id' => $profile->worker_id, 'user_id' => $profile->user_id, 'full_name' => 'Local Electrician',
                'base_rate' => '500.00', 'years_experience' => 3, 'verification_status' => 'Pending', 'is_available' => false,
                'bio' => 'Electrical repairs in Bongabong.', 'operating_radius_km' => '10.00', 'latitude' => '12.75000000', 'longitude' => '121.49000000',
                'links' => ['self' => url('/api/v1/worker-profiles/'.$profile->worker_id)]],
            'message' => 'Worker profile retrieved.', 'status' => 200,
        ]);
    }

    public function test_admin_worker_details_include_record_dates(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $profile = WorkerProfile::factory()->create(['created_at' => '2026-10-01 08:00:00', 'updated_at' => '2026-10-02 09:00:00']);

        $this->actingAs($admin)->getJson('/api/v1/worker-profiles/'.$profile->worker_id)->assertOk()
            ->assertJsonPath('data.created_at', '2026-10-01T08:00:00.000000Z')->assertJsonPath('data.updated_at', '2026-10-02T09:00:00.000000Z')
            ->assertJsonMissingPath('data.email')->assertJsonMissingPath('data.documents');
    }

    #[DataProvider('hiddenAccounts')]
    public function test_profiles_of_inactive_accounts_and_non_workers_are_omitted_and_return_404(string $role, string $status): void
    {
        $client = User::factory()->create();
        $profile = WorkerProfile::factory()->for(User::factory()->state(['role' => $role, 'account_status' => $status]), 'user')->create();

        $this->actingAs($client)->getJson('/api/v1/worker-profiles')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/worker-profiles/'.$profile->worker_id)->assertNotFound();
    }

    public function test_suspended_callers_receive_403_and_unknown_workers_return_404(): void
    {
        $user = User::factory()->create(['account_status' => 'suspended']);
        $profile = WorkerProfile::factory()->create();
        $this->actingAs($user)->getJson('/api/v1/worker-profiles')->assertForbidden();
        $this->getJson('/api/v1/worker-profiles/'.$profile->worker_id)->assertForbidden();

        $user->update(['account_status' => 'active']);
        $this->getJson('/api/v1/worker-profiles/999999')->assertNotFound();
    }

    public function test_worker_directory_cannot_bypass_onboarding_or_admin_verification(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $profile = WorkerProfile::factory()->create(['verification_status' => 'Pending', 'is_available' => false]);

        $this->actingAs($admin)->postJson('/api/v1/worker-profiles', ['user_id' => $admin->user_id])->assertMethodNotAllowed();
        $this->patchJson('/api/v1/worker-profiles/'.$profile->worker_id, ['verification_status' => 'Verified', 'is_available' => true])->assertMethodNotAllowed();

        $this->assertDatabaseCount('worker_profiles', 1);
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $profile->worker_id, 'verification_status' => 'Pending', 'is_available' => false]);
    }

    public static function portalRoles(): array
    {
        return [['client'], ['worker'], ['admin']];
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }

    public static function hiddenAccounts(): array
    {
        return ['suspended worker' => ['worker', 'suspended'], 'inactive worker' => ['worker', 'inactive'],
            'client' => ['client', 'active'], 'admin' => ['admin', 'active']];
    }
}
