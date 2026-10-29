<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Sequence;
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

    #[DataProvider('catalogPaths')]
    public function test_guests_receive_401_for_category_lists_and_details(string $basePath): void
    {
        $category = SkillCategory::factory()->create();

        $this->getJson($basePath)->assertUnauthorized();
        $this->getJson($basePath.'/'.$category->category_id)->assertUnauthorized();
    }

    #[DataProvider('nonAdminRoles')]
    public function test_active_categories_are_sorted_and_paginated_for_portal_accounts(string $basePath, string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        SkillCategory::factory()->count(11)->sequence(fn (Sequence $sequence): array => ['category_name' => sprintf('Service %02d', $sequence->index + 1)])->create();
        SkillCategory::factory()->create(['category_name' => 'Hidden service', 'is_active' => false]);

        $response = $this->actingAs($user)->getJson($basePath);

        $response->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('total', 11)
            ->assertJsonPath('data.0.category_name', 'Service 01')->assertJsonPath('data.0.is_active', true);
        $this->assertSame(['category_id', 'category_name', 'description', 'is_active'], array_keys($response->json('data.0')));
        $this->assertStringContainsString($basePath.'?page=2', $response->json('next_page_url'));
        $this->getJson($basePath.'?page=2')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.category_name', 'Service 11');
    }

    #[DataProvider('catalogPaths')]
    public function test_category_details_use_the_existing_primary_key_and_return_catalog_fields(string $basePath): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create(['category_name' => 'Plumbing', 'description' => 'Pipe repairs']);

        $response = $this->actingAs($client)->getJson($basePath.'/'.$category->category_id);

        $response->assertOk()->assertExactJson([
            'data' => ['category_id' => $category->category_id, 'category_name' => 'Plumbing', 'description' => 'Pipe repairs', 'is_active' => true],
            'message' => 'Service category retrieved.', 'status' => 200,
        ]);
    }

    #[DataProvider('catalogPaths')]
    public function test_admins_can_list_and_inspect_inactive_categories(string $basePath): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['is_active' => false]);

        $this->actingAs($admin)->getJson($basePath)->assertOk()->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.is_active', false);
        $this->getJson($basePath.'/'.$category->category_id)->assertOk()->assertJsonPath('data.is_active', false);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_inactive_and_unknown_categories_return_404_for_portal_accounts(string $basePath, string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        $category = SkillCategory::factory()->create(['is_active' => false]);

        $this->actingAs($user)->getJson($basePath.'/'.$category->category_id)->assertNotFound();
        $this->getJson($basePath.'/999999')->assertNotFound();
        $this->getJson($basePath.'/not-a-category')->assertNotFound();
    }

    #[DataProvider('catalogPaths')]
    public function test_suspended_accounts_receive_403_for_lists_and_details(string $basePath): void
    {
        $user = User::factory()->create(['account_status' => 'suspended']);
        $category = SkillCategory::factory()->create();

        $this->actingAs($user)->getJson($basePath)->assertForbidden();
        $this->getJson($basePath.'/'.$category->category_id)->assertForbidden();
    }

    #[DataProvider('catalogWritePaths')]
    public function test_portal_sessions_cannot_create_categories_through_catalog_routes(string $basePath, int $status): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        $this->actingAs($admin)->postJson($basePath, ['category_name' => 'Unauthorized shortcut'])->assertStatus($status);

        $this->assertDatabaseCount('skill_categories', 0);
    }

    public static function nonAdminRoles(): array
    {
        $cases = [];
        foreach (self::catalogPaths() as $version => [$path]) {
            foreach (['client', 'worker'] as $role) {
                $cases[$version.' '.$role] = [$path, $role];
            }
        }

        return $cases;
    }

    public static function catalogPaths(): array
    {
        return [
            'unversioned' => ['/api/skill-categories'],
            'v1' => ['/api/v1/skill-categories'],
        ];
    }

    public static function catalogWritePaths(): array
    {
        return ['legacy remains read only' => ['/api/skill-categories', 405], 'v1 requires a bearer token' => ['/api/v1/skill-categories', 401]];
    }
}
