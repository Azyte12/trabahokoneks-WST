<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SkillCategoryApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_guests_receive_401_for_category_lists_and_details(): void
    {
        $category = SkillCategory::factory()->create();

        $this->getJson('/api/skill-categories')->assertUnauthorized();
        $this->getJson('/api/skill-categories/'.$category->category_id)->assertUnauthorized();
    }

    #[DataProvider('nonAdminRoles')]
    public function test_active_categories_are_sorted_and_paginated_for_portal_accounts(string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        SkillCategory::factory()->count(11)->sequence(fn ($sequence) => ['category_name' => sprintf('Service %02d', $sequence->index + 1)])->create();
        SkillCategory::factory()->create(['category_name' => 'Hidden service', 'is_active' => false]);

        $response = $this->actingAs($user)->getJson('/api/skill-categories');

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)
            ->assertJsonPath('data.0.category_name', 'Service 01')->assertJsonPath('data.0.is_active', true);
        $this->assertStringContainsString('/api/skill-categories?page=2', $response->json('next_page_url'));
        $this->getJson('/api/skill-categories?page=2')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.category_name', 'Service 11');
    }

    public function test_category_details_use_the_existing_primary_key_and_return_catalog_fields(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create(['category_name' => 'Plumbing', 'description' => 'Pipe repairs']);

        $response = $this->actingAs($client)->getJson('/api/skill-categories/'.$category->category_id);

        $response->assertOk()->assertExactJson([
            'data' => ['category_id' => $category->category_id, 'category_name' => 'Plumbing', 'description' => 'Pipe repairs', 'is_active' => true],
            'message' => 'Service category retrieved.', 'status' => 200,
        ]);
    }

    public function test_admins_can_list_and_inspect_inactive_categories(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['is_active' => false]);

        $this->actingAs($admin)->getJson('/api/skill-categories')->assertOk()->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.is_active', false);
        $this->getJson('/api/skill-categories/'.$category->category_id)->assertOk()->assertJsonPath('data.is_active', false);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_inactive_and_unknown_categories_return_404_for_portal_accounts(string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        $category = SkillCategory::factory()->create(['is_active' => false]);

        $this->actingAs($user)->getJson('/api/skill-categories/'.$category->category_id)->assertNotFound();
        $this->getJson('/api/skill-categories/999999')->assertNotFound();
        $this->getJson('/api/skill-categories/not-a-category')->assertNotFound();
    }

    public function test_suspended_accounts_receive_403_for_lists_and_details(): void
    {
        $user = User::factory()->create(['account_status' => 'suspended']);
        $category = SkillCategory::factory()->create();

        $this->actingAs($user)->getJson('/api/skill-categories')->assertForbidden();
        $this->getJson('/api/skill-categories/'.$category->category_id)->assertForbidden();
    }

    public function test_catalog_routes_do_not_allow_unaudited_writes(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        $this->actingAs($admin)->postJson('/api/skill-categories', ['category_name' => 'Unauthorized shortcut'])->assertMethodNotAllowed();

        $this->assertDatabaseCount('skill_categories', 0);
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }
}
