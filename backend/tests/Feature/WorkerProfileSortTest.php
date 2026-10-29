<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class WorkerProfileSortTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    #[DataProvider('sortCases')]
    public function test_allowed_sort_columns_and_directions_determine_worker_order(string $sort, array $expected): void
    {
        $client = User::factory()->create();
        WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Alice']), 'user')
            ->create(['base_rate' => 900, 'years_experience' => 8, 'verification_status' => 'Verified', 'is_available' => true,
                'created_at' => '2026-10-01 00:00:00', 'updated_at' => '2026-10-03 00:00:00']);
        WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Bob']), 'user')
            ->create(['base_rate' => 300, 'years_experience' => 2, 'verification_status' => 'Pending', 'is_available' => false,
                'created_at' => '2026-10-03 00:00:00', 'updated_at' => '2026-10-02 00:00:00']);
        WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Carol']), 'user')
            ->create(['base_rate' => 300, 'years_experience' => 5, 'verification_status' => 'Verified', 'is_available' => true,
                'created_at' => '2026-10-02 00:00:00', 'updated_at' => '2026-10-01 00:00:00']);

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?sort='.urlencode($sort));

        $response->assertOk()->assertJsonCount(3, 'data');
        $this->assertSame($expected, array_column($response->json('data'), 'full_name'));
    }

    public function test_nested_sorting_keeps_filters_includes_and_parent_scope_across_ten_row_pages(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create();
        for ($index = 1; $index <= 11; $index++) {
            $worker = WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => sprintf('Trade %02d', $index)]), 'user')
                ->create(['base_rate' => $index * 100, 'verification_status' => 'Verified']);
            $category->workers()->attach($worker);
        }
        WorkerProfile::factory()->create(['base_rate' => 9999, 'verification_status' => 'Verified']);
        $path = '/api/v1/skill-categories/'.$category->category_id.'/worker-profiles';

        $response = $this->actingAs($client)->getJson($path.'?sort=-base_rate&verification_status=Verified&include=user');

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)->assertJsonPath('data.0.full_name', 'Trade 11')
            ->assertJsonPath('data.9.full_name', 'Trade 02');
        $this->getJson($response->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.user.full_name', 'Trade 01');
    }

    public function test_equal_sort_values_use_worker_ids_for_stable_pagination(): void
    {
        $client = User::factory()->create();
        $workers = User::factory()->count(11)->create(['role' => 'worker', 'full_name' => 'Same Name']);
        $ids = [];
        foreach ($workers as $worker) {
            $ids[] = WorkerProfile::factory()->for($worker, 'user')->create(['base_rate' => 500])->worker_id;
        }

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?sort=base_rate');

        $response->assertOk()->assertJsonCount(10, 'data');
        $this->assertSame(array_slice($ids, 0, 10), array_column($response->json('data'), 'worker_id'));
        $this->getJson($response->json('next_page_url'))->assertOk()->assertJsonPath('data.0.worker_id', $ids[10]);
    }

    #[DataProvider('invalidSorts')]
    public function test_malformed_sort_parameters_return_422(string $query): void
    {
        $client = User::factory()->create();

        $this->actingAs($client)->getJson('/api/v1/worker-profiles?'.$query)->assertUnprocessable()->assertJsonValidationErrors('sort');

        $this->assertDatabaseCount('worker_profiles', 0);
    }

    public static function sortCases(): array
    {
        return ['name descending' => ['-name', ['Carol', 'Bob', 'Alice']], 'rate ascending' => ['base_rate', ['Bob', 'Carol', 'Alice']],
            'rate descending' => ['-base_rate', ['Alice', 'Bob', 'Carol']], 'experience' => ['years_experience', ['Bob', 'Carol', 'Alice']],
            'status' => ['verification_status', ['Bob', 'Alice', 'Carol']], 'availability' => ['is_available', ['Bob', 'Alice', 'Carol']],
            'created alias' => ['-createdAt', ['Bob', 'Carol', 'Alice']], 'updated alias' => ['updatedAt', ['Carol', 'Bob', 'Alice']],
            'several columns' => ['base_rate,-name', ['Carol', 'Bob', 'Alice']], 'spaces and duplicates' => [' base_rate, -base_rate, -name ', ['Carol', 'Bob', 'Alice']],
            'private field ignored' => ['password_hash', ['Alice', 'Bob', 'Carol']], 'raw column ignored' => ['worker_profiles.created_at', ['Alice', 'Bob', 'Carol']],
            'unknown mixed with allowed' => ['email,-name', ['Carol', 'Bob', 'Alice']], 'sql injection ignored' => ['name desc; DROP TABLE users;--', ['Alice', 'Bob', 'Carol']],
            'empty sort' => ['', ['Alice', 'Bob', 'Carol']]];
    }

    public static function invalidSorts(): array
    {
        return ['array' => ['sort[]=name'], 'too long' => ['sort='.str_repeat('x', 201)]];
    }
}
