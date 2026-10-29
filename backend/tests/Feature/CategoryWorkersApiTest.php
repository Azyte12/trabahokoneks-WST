<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Database\Eloquent\Factories\Sequence;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CategoryWorkersApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    #[DataProvider('portalRoles')]
    public function test_nested_lists_combine_filters_and_includes_without_leaving_the_category(string $role): void
    {
        $viewer = User::factory()->create(['role' => $role]);
        $category = SkillCategory::factory()->create();
        $otherCategory = SkillCategory::factory()->create();
        $match = WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Alice Match']), 'user')
            ->create(['verification_status' => 'Verified', 'is_available' => false, 'created_at' => '2026-10-31 23:59:59']);
        $wrongStatus = WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Alice Pending']), 'user')
            ->create(['verification_status' => 'Pending', 'is_available' => false, 'created_at' => '2026-10-31 23:59:59']);
        $outside = WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Alice Elsewhere']), 'user')
            ->create(['verification_status' => 'Verified', 'is_available' => false, 'created_at' => '2026-10-31 23:59:59']);
        $category->workers()->attach([$match->worker_id, $wrongStatus->worker_id]);
        $otherCategory->workers()->attach($outside);
        $path = '/api/v1/skill-categories/'.$category->category_id.'/worker-profiles';

        $response = $this->actingAs($viewer)->getJson($path.'?name=Alice*&verification_status=Verified&is_available=0&createdAt=2026-10-01,2026-10-31&include=user,skills&category_id='.$otherCategory->category_id);

        $response->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('total', 1)->assertJsonPath('data.0.worker_id', $match->worker_id)
            ->assertJsonPath('data.0.user.full_name', 'Alice Match')->assertJsonPath('data.0.skills.0.category_id', $category->category_id)
            ->assertJsonPath('data.0.links.self', url('/api/v1/worker-profiles/'.$match->worker_id))
            ->assertJsonMissingPath('data.0.pivot')->assertJsonMissingPath('data.0.bio')->assertJsonMissingPath('data.0.user.email');
        $this->assertDatabaseCount('worker_skills', 3);
    }

    public function test_nested_lists_paginate_ten_workers_and_keep_the_category_filters_and_includes(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create();
        $workers = User::factory()->count(11)->state(['role' => 'worker'])
            ->sequence(fn (Sequence $sequence): array => ['full_name' => sprintf('Trade %02d', $sequence->index + 1)])->create();
        foreach ($workers as $worker) {
            $category->workers()->attach(WorkerProfile::factory()->for($worker, 'user')->create(['verification_status' => 'Verified']));
        }
        WorkerProfile::factory()->for(User::factory()->state(['role' => 'worker', 'full_name' => 'Trade Elsewhere']), 'user')->create(['verification_status' => 'Verified']);
        $path = '/api/v1/skill-categories/'.$category->category_id.'/worker-profiles';

        $response = $this->actingAs($client)->getJson($path.'?name=Trade*&verification_status=Verified&include=user');

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)->assertJsonPath('data.0.full_name', 'Trade 01');
        $this->assertSame($path, parse_url($response->json('next_page_url'), PHP_URL_PATH));
        $this->getJson($response->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.full_name', 'Trade 11')->assertJsonPath('data.0.user.full_name', 'Trade 11');
    }

    #[DataProvider('nonAdminRoles')]
    public function test_inactive_categories_return_404_to_non_admins_before_applying_includes(string $role): void
    {
        $viewer = User::factory()->create(['role' => $role]);
        $category = SkillCategory::factory()->create(['is_active' => false]);
        $category->workers()->attach(WorkerProfile::factory()->create());

        $this->actingAs($viewer)->getJson('/api/v1/skill-categories/'.$category->category_id.'/worker-profiles?include=user,skills')->assertNotFound();
    }

    public function test_admins_can_inspect_inactive_categories_but_never_inactive_worker_accounts(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['is_active' => false]);
        $active = WorkerProfile::factory()->create();
        $category->workers()->attach($active);
        foreach ([['worker', 'suspended'], ['worker', 'inactive'], ['client', 'active'], ['admin', 'active']] as [$role, $status]) {
            $category->workers()->attach(WorkerProfile::factory()->for(User::factory()->state(['role' => $role, 'account_status' => $status]), 'user')->create());
        }

        $this->actingAs($admin)->getJson('/api/v1/skill-categories/'.$category->category_id.'/worker-profiles?include=skills')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.worker_id', $active->worker_id)->assertJsonPath('data.0.skills.0.is_active', false);
    }

    public function test_guests_receive_401_and_suspended_callers_receive_403(): void
    {
        $category = SkillCategory::factory()->create();
        $path = '/api/v1/skill-categories/'.$category->category_id.'/worker-profiles';

        $this->getJson($path)->assertUnauthorized();
        $this->actingAs(User::factory()->create(['account_status' => 'suspended']))->getJson($path)->assertForbidden();
    }

    public function test_unknown_categories_return_404_and_empty_categories_have_empty_pages(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create();

        $this->actingAs($client)->getJson('/api/v1/skill-categories/999999/worker-profiles')->assertNotFound();
        $this->getJson('/api/v1/skill-categories/not-a-category/worker-profiles')->assertNotFound();
        $this->getJson('/api/v1/skill-categories/'.$category->category_id.'/worker-profiles')->assertOk()
            ->assertJsonPath('total', 0)->assertJsonPath('data', [])->assertJsonPath('last_page', 1);
    }

    public function test_nested_lists_use_the_same_filter_and_include_validation_as_the_directory(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create();
        $path = '/api/v1/skill-categories/'.$category->category_id.'/worker-profiles';

        $this->actingAs($client)->getJson($path.'?createdAt=2026-10-31,2026-10-01')->assertUnprocessable()->assertJsonValidationErrors('createdAt')
            ->assertJsonPath('errors.createdAt.0', 'The createdAt filter must be a date or an ordered date range in YYYY-MM-DD format.');
        $this->getJson($path.'?include=documents')->assertUnprocessable()->assertJsonValidationErrors('include');
    }

    public function test_nested_lists_are_read_only_and_cannot_attach_workers_or_verify_them(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create();
        $profile = WorkerProfile::factory()->create(['verification_status' => 'Pending', 'is_available' => false]);

        $this->actingAs($admin)->postJson('/api/v1/skill-categories/'.$category->category_id.'/worker-profiles',
            ['worker_id' => $profile->worker_id, 'verification_status' => 'Verified'])->assertMethodNotAllowed();

        $this->assertDatabaseCount('worker_skills', 0);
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
}
