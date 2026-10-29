<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Database\Eloquent\Factories\Sequence;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class WorkerProfileFilterTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_status_lists_and_availability_filters_combine_without_treating_zero_as_empty(): void
    {
        $client = User::factory()->create();
        $verified = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => false]);
        $review = WorkerProfile::factory()->create(['verification_status' => 'Needs Review', 'is_available' => true]);
        WorkerProfile::factory()->create(['verification_status' => 'Pending', 'is_available' => false]);

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?verification_status='.urlencode('Verified, Needs Review'));

        $response->assertOk()->assertJsonCount(2, 'data');
        $this->assertEqualsCanonicalizing([$verified->worker_id, $review->worker_id], array_column($response->json('data'), 'worker_id'));
        $this->getJson('/api/v1/worker-profiles?verification_status=Verified,Needs%20Review&is_available=0')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.worker_id', $verified->worker_id)->assertJsonPath('data.0.is_available', false);
        $this->getJson('/api/v1/worker-profiles?is_available=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.worker_id', $review->worker_id);
    }

    #[DataProvider('namePatterns')]
    public function test_name_filters_use_only_star_as_a_wildcard_and_bind_search_values(string $pattern, array $expected): void
    {
        $client = User::factory()->create();
        foreach (['Alice Repairs', 'Alice 100%', 'Alice_A', 'AliceXA', 'Bob Repairs', "O'Brien ! Handyman"] as $name) {
            WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => $name]), 'user')->create();
        }

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?name='.urlencode($pattern));

        $response->assertOk()->assertJsonCount(count($expected), 'data');
        $this->assertEqualsCanonicalizing($expected, array_column($response->json('data'), 'full_name'));
    }

    #[DataProvider('dateFields')]
    public function test_date_filters_include_the_entire_last_day_and_support_single_days(string $parameter, string $column): void
    {
        $client = User::factory()->create();
        WorkerProfile::factory()->create([$column => '2026-09-30 23:59:59']);
        $start = WorkerProfile::factory()->create([$column => '2026-10-01 00:00:00']);
        $end = WorkerProfile::factory()->create([$column => '2026-10-31 23:59:59']);
        WorkerProfile::factory()->create([$column => '2026-11-01 00:00:00']);

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?'.$parameter.'=2026-10-01,2026-10-31');

        $response->assertOk()->assertJsonCount(2, 'data');
        $this->assertEqualsCanonicalizing([$start->worker_id, $end->worker_id], array_column($response->json('data'), 'worker_id'));
        $this->getJson('/api/v1/worker-profiles?'.$parameter.'=2026-10-31')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.worker_id', $end->worker_id);
    }

    public function test_combined_filters_and_includes_survive_pagination(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create();
        $users = User::factory()->count(11)->state(['role' => 'worker'])
            ->sequence(fn (Sequence $sequence): array => ['full_name' => sprintf('Match %02d', $sequence->index + 1)])->create();
        foreach ($users as $user) {
            WorkerProfile::factory()->for($user, 'user')->create(['verification_status' => 'Verified'])->skillCategories()->attach($category);
        }
        WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Match rejected']), 'user')->create(['verification_status' => 'Rejected']);
        WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Other verified']), 'user')->create(['verification_status' => 'Verified']);

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?name=Match*&verification_status=Verified&include=user,skills');

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)->assertJsonPath('data.0.full_name', 'Match 01');
        $this->getJson($response->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.full_name', 'Match 11')
            ->assertJsonPath('data.0.user.full_name', 'Match 11')->assertJsonPath('data.0.skills.0.category_id', $category->category_id);
    }

    public function test_filters_do_not_reveal_suspended_workers_or_non_worker_accounts(): void
    {
        $client = User::factory()->create();
        foreach ([['worker', 'suspended'], ['worker', 'inactive'], ['client', 'active'], ['admin', 'active']] as [$role, $status]) {
            WorkerProfile::factory()->for(User::factory()->state(['role' => $role, 'account_status' => $status, 'full_name' => 'Hidden Account']), 'user')
                ->create(['verification_status' => 'Verified']);
        }

        $this->actingAs($client)->getJson('/api/v1/worker-profiles?name=Hidden*&verification_status=Verified&include=user,skills&account_status=active')
            ->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_only_allowlisted_query_parameters_run_filters_and_get_bodies_do_not_filter(): void
    {
        $client = User::factory()->create();
        $profile = WorkerProfile::factory()->create(['verification_status' => 'Pending']);
        $query = http_build_query(['apply' => ['invalid'], '__construct' => ['invalid'], 'rules' => 'invalid',
            'text' => 'invalid', 'dateRange' => 'invalid', 'loadIncludes' => 'documents', 'user_id' => 999999, 'password_hash' => '*']);

        $this->actingAs($client)->json('GET', '/api/v1/worker-profiles?'.$query, ['verification_status' => 'Rejected'])
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.worker_id', $profile->worker_id)
            ->assertJsonMissingPath('data.0.user')->assertJsonMissingPath('data.0.password_hash');

        $this->assertDatabaseCount('worker_profiles', 1);
    }

    #[DataProvider('invalidFilters')]
    public function test_invalid_filters_return_422_with_a_validation_error(string $query, string $field): void
    {
        $client = User::factory()->create();

        $this->actingAs($client)->getJson('/api/v1/worker-profiles?'.$query)->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertDatabaseCount('worker_profiles', 0);
    }

    public static function namePatterns(): array
    {
        return ['contains' => ['*Repairs*', ['Alice Repairs', 'Bob Repairs']], 'prefix' => ['Alice*', ['Alice Repairs', 'Alice 100%', 'Alice_A', 'AliceXA']],
            'exact' => ['Alice Repairs', ['Alice Repairs']], 'percent is literal' => ['*100%*', ['Alice 100%']],
            'underscore is literal' => ['Alice_A', ['Alice_A']], 'quote and escape character' => ["O'Brien !*", ["O'Brien ! Handyman"]],
            'sql injection' => ["' OR 1=1 --", []]];
    }

    public static function dateFields(): array
    {
        return [['createdAt', 'created_at'], ['updatedAt', 'updated_at']];
    }

    public static function invalidFilters(): array
    {
        return ['name array' => ['name[]=Alice', 'name'], 'oversized name' => ['name='.str_repeat('a', 151), 'name'],
            'unknown status' => ['verification_status=Anything', 'verification_status'], 'status array' => ['verification_status[]=Verified', 'verification_status'],
            'status empty item' => ['verification_status=Verified,,Pending', 'verification_status'], 'boolean text' => ['is_available=true', 'is_available'],
            'boolean array' => ['is_available[]=1', 'is_available'], 'date array' => ['createdAt[]=2026-10-01', 'createdAt'],
            'invalid calendar date' => ['createdAt=2026-02-30', 'createdAt'], 'wrong format' => ['createdAt=10-01-2026', 'createdAt'],
            'reversed range' => ['createdAt=2026-10-31,2026-10-01', 'createdAt'], 'too many dates' => ['updatedAt=2026-01-01,2026-02-01,2026-03-01', 'updatedAt']];
    }
}
