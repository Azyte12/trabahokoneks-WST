<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class OptionalApiIncludesTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_default_worker_lists_do_not_load_optional_skills_or_account_records(): void
    {
        $client = User::factory()->create();
        $profile = WorkerProfile::factory()->create();
        $profile->skillCategories()->attach(SkillCategory::factory()->create());
        DB::enableQueryLog();

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles');

        $response->assertOk()->assertJsonMissingPath('data.0.user')->assertJsonMissingPath('data.0.skills');
        $this->assertCount(0, array_filter(DB::getQueryLog(), fn (array $query): bool => str_contains($query['query'], 'skill_categories')));
    }

    #[DataProvider('portalRoles')]
    public function test_included_worker_accounts_expose_only_public_identity_even_to_admins(string $role): void
    {
        $viewer = User::factory()->create(['role' => $role]);
        $owner = User::factory()->create(['role' => 'worker', 'full_name' => 'Worker Identity', 'email' => 'private@example.test']);
        $profile = WorkerProfile::factory()->for($owner, 'user')->create();

        $response = $this->actingAs($viewer)->getJson('/api/v1/worker-profiles/'.$profile->worker_id.'?include=user');

        $response->assertOk()->assertJsonPath('data.user', ['user_id' => $owner->user_id, 'full_name' => 'Worker Identity'])
            ->assertJsonMissingPath('data.skills')->assertJsonMissingPath('data.documents');
        $this->assertStringNotContainsString('private@example.test', $response->getContent());
    }

    #[DataProvider('nonAdminRoles')]
    public function test_included_skills_are_sorted_and_hide_inactive_categories_from_portal_accounts(string $role): void
    {
        $viewer = User::factory()->create(['role' => $role]);
        $profile = WorkerProfile::factory()->create();
        $plumbing = SkillCategory::factory()->create(['category_name' => 'Plumbing']);
        $carpentry = SkillCategory::factory()->create(['category_name' => 'Carpentry']);
        $inactive = SkillCategory::factory()->create(['category_name' => 'Inactive', 'is_active' => false]);
        $profile->skillCategories()->attach([$plumbing->category_id, $inactive->category_id, $carpentry->category_id]);

        $response = $this->actingAs($viewer)->getJson('/api/v1/worker-profiles/'.$profile->worker_id.'?include=skills');

        $response->assertOk()->assertJsonCount(2, 'data.skills')->assertJsonPath('data.skills.0.category_id', $carpentry->category_id)
            ->assertJsonPath('data.skills.1.category_id', $plumbing->category_id)->assertJsonMissingPath('data.user');
        $this->assertSame(['category_id', 'category_name', 'description', 'is_active'], array_keys($response->json('data.skills.0')));
    }

    public function test_admins_can_inspect_inactive_skills_and_empty_relationships_are_arrays(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $profile = WorkerProfile::factory()->create();

        $this->actingAs($admin)->getJson('/api/v1/worker-profiles/'.$profile->worker_id.'?include=skills')->assertOk()->assertJsonPath('data.skills', []);
        $profile->skillCategories()->attach(SkillCategory::factory()->create(['is_active' => false]));
        $this->getJson('/api/v1/worker-profiles/'.$profile->worker_id.'?include=skills')->assertOk()->assertJsonCount(1, 'data.skills')
            ->assertJsonPath('data.skills.0.is_active', false);
    }

    public function test_multiple_includes_accept_spaces_case_and_duplicates_and_survive_pagination_without_n_plus_one_queries(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create(['category_name' => 'Plumbing']);
        $profiles = WorkerProfile::factory()->count(11)->create();
        foreach ($profiles as $profile) {
            $profile->skillCategories()->attach($category);
        }
        DB::enableQueryLog();

        $response = $this->actingAs($client)->getJson('/api/v1/worker-profiles?include='.urlencode(' USER, skills,user '));

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonCount(1, 'data.9.skills')
            ->assertJsonPath('data.9.skills.0.category_name', 'Plumbing')->assertJsonStructure(['data' => [['user' => ['user_id', 'full_name']]]]);
        $this->assertCount(1, array_filter(DB::getQueryLog(), fn (array $query): bool => str_contains($query['query'], 'skill_categories')));
        $this->getJson($response->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.skills.0.category_name', 'Plumbing')->assertJsonStructure(['data' => [['user' => ['user_id', 'full_name']]]]);
    }

    #[DataProvider('invalidIncludes')]
    public function test_unsupported_nested_or_malformed_includes_return_422_without_exposing_data(string $query): void
    {
        $client = User::factory()->create();
        $profile = WorkerProfile::factory()->create();

        $this->actingAs($client)->getJson('/api/v1/worker-profiles?'.$query)->assertUnprocessable()->assertJsonValidationErrors('include');
        $this->getJson('/api/v1/worker-profiles/'.$profile->worker_id.'?'.$query)->assertUnprocessable()->assertJsonValidationErrors('include');

        $this->assertDatabaseCount('worker_profiles', 1);
    }

    public function test_empty_include_is_a_default_response_and_includes_do_not_bypass_hidden_profiles(): void
    {
        $client = User::factory()->create();
        $profile = WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'account_status' => 'suspended']), 'user')->create();

        $this->actingAs($client)->getJson('/api/v1/worker-profiles?include=')->assertOk()->assertJsonPath('data', []);
        $this->getJson('/api/v1/worker-profiles/'.$profile->worker_id.'?include=user,skills')->assertNotFound();
    }

    public static function portalRoles(): array
    {
        return [['client'], ['worker'], ['admin']];
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }

    public static function invalidIncludes(): array
    {
        return ['private documents' => ['include=documents'], 'nested relationship' => ['include=user.workerProfile.documents'],
            'query injection' => ['include='.urlencode('user); DROP TABLE users;--')], 'array' => ['include[]=user'],
            'empty item' => ['include=user,,skills'], 'oversized' => ['include='.str_repeat('u', 201)]];
    }
}
