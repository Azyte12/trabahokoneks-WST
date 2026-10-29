<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SkillCategoryPolicyTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4)]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    #[DataProvider('rolesAndStatuses')]
    public function test_policy_enforces_role_and_account_status_for_category_actions(string $role, string $status, bool $read, bool $write): void
    {
        $user = User::factory()->make(['role' => $role, 'account_status' => $status]);
        $category = SkillCategory::factory()->make(['is_active' => true]);
        $gate = Gate::forUser($user);

        $this->assertSame($read, $gate->allows('viewAny', SkillCategory::class));
        $this->assertSame($read, $gate->allows('view', $category));
        $this->assertSame($write, $gate->allows('create', SkillCategory::class));
        $this->assertSame($write, $gate->allows('update', $category));
        $this->assertSame($write, $gate->allows('replace', $category));
        $this->assertSame($write, $gate->allows('delete', $category));
        $this->assertFalse($gate->allows('restore', $category));
        $this->assertFalse($gate->allows('forceDelete', $category));
    }

    public function test_inactive_categories_are_hidden_by_policy_from_clients_and_workers_but_visible_to_admins(): void
    {
        $category = SkillCategory::factory()->make(['is_active' => false]);

        foreach (['client', 'worker'] as $role) {
            $decision = Gate::forUser(User::factory()->make(['role' => $role]))->inspect('view', $category);
            $this->assertTrue($decision->denied());
            $this->assertSame(404, $decision->status());
        }
        $this->assertTrue(Gate::forUser(User::factory()->make(['role' => 'admin']))->allows('view', $category));
    }

    #[DataProvider('writeActions')]
    public function test_write_endpoints_honor_policy_denials_even_for_an_admin(string $method, string $ability): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->postJson('/api/v1/auth/login', ['email' => $admin->email, 'password' => 'DemoOnly!ChangeMe2026'])->assertOk()->json('data.access_token');
        Auth::setDefaultDriver('web');
        Gate::before(static fn (User $user, string $action): ?bool => $action === $ability ? false : null);
        $path = $method === 'POST' ? '/api/v1/skill-categories' : '/api/v1/skill-categories/'.$category->category_id;
        $payload = ['data' => ['type' => 'skill-categories', 'attributes' => ['category_name' => 'Changed', 'description' => null, 'is_active' => false],
            'meta' => ['reason' => 'This policy denies the operation']]];

        $this->json($method, $path, $payload, ['Authorization' => 'Bearer '.$token])->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('skill_categories', 1);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_catalog_and_nested_read_endpoints_honor_policy_denials(): void
    {
        $client = User::factory()->create();
        $category = SkillCategory::factory()->create();
        Gate::before(static fn (User $user, string $ability): ?bool => in_array($ability, ['viewAny', 'view'], true) ? false : null);

        $this->actingAs($client)->getJson('/api/v1/skill-categories')->assertForbidden();
        $this->getJson('/api/v1/skill-categories/'.$category->category_id)->assertForbidden();
        $this->getJson('/api/v1/skill-categories/'.$category->category_id.'/worker-profiles')->assertForbidden();
    }

    public static function rolesAndStatuses(): array
    {
        return ['active client' => ['client', 'active', true, false], 'active worker' => ['worker', 'active', true, false],
            'active admin' => ['admin', 'active', true, true], 'suspended client' => ['client', 'suspended', false, false],
            'suspended worker' => ['worker', 'suspended', false, false], 'suspended admin' => ['admin', 'suspended', false, false],
            'inactive client' => ['client', 'inactive', false, false], 'inactive worker' => ['worker', 'inactive', false, false],
            'inactive admin' => ['admin', 'inactive', false, false]];
    }

    public static function writeActions(): array
    {
        return [['POST', 'create'], ['PATCH', 'update'], ['PUT', 'replace'], ['DELETE', 'delete']];
    }
}
