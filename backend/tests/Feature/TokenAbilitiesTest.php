<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPOpenSourceSaver\JWTAuth\Claims\Claim;
use PHPOpenSourceSaver\JWTAuth\Manager;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TokenAbilitiesTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4), 'jwt.blacklist_enabled' => true, 'jwt.blacklist_grace_period' => 0]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function api(string $method, string $uri, ?string $token = null, array $data = []): TestResponse
    {
        Auth::setDefaultDriver('web');

        return $this->json($method, $uri, $data, $token === null ? [] : ['Authorization' => 'Bearer '.$token]);
    }

    private function login(User $user, array $extra = []): string
    {
        return $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'DemoOnly!ChangeMe2026'] + $extra)
            ->assertOk()->json('data.access_token');
    }

    private function signedToken(User $user, mixed $abilities): string
    {
        $guard = Auth::guard('api');
        $token = $guard->claims(['abilities' => $abilities])->login($user);
        $guard->claims([]);

        return $token;
    }

    private function abilities(string $token): mixed
    {
        $guard = Auth::guard('api');
        $guard->factory()->emptyClaims();

        return $guard->forgetUser()->setToken($token)->payload()->get('abilities');
    }

    private function payload(): array
    {
        return ['data' => ['type' => 'skill-categories', 'attributes' => ['category_name' => 'Allowed category', 'description' => null, 'is_active' => false],
            'meta' => ['reason' => 'Verify the signed token ability']]];
    }

    #[DataProvider('roleAbilities')]
    public function test_login_issues_server_chosen_abilities_for_the_existing_role(string $role, array $expected): void
    {
        $user = User::factory()->create(['role' => $role]);

        $token = $this->login($user, ['abilities' => ['*'], 'claims' => ['abilities' => ['category:delete']]]);

        $this->assertSame($expected, $this->abilities($token));
        $this->api('GET', '/api/v1/auth/me', $token)->assertOk();
    }

    public function test_registration_cannot_assign_category_abilities_or_admin_status(): void
    {
        $response = $this->api('POST', '/api/v1/auth/register', data: ['full_name' => 'API Client', 'email' => 'ability-client@example.test',
            'contact_number' => '09123456789', 'password' => 'TestingPassword123', 'password_confirmation' => 'TestingPassword123', 'role' => 'client',
            'abilities' => ['category:create'], 'is_manager' => true]);

        $response->assertCreated();
        $token = $response->json('data.access_token');
        $this->assertSame([], $this->abilities($token));
        $this->api('POST', '/api/v1/skill-categories', $token, $this->payload())->assertForbidden();
        $this->assertDatabaseHas('users', ['email' => 'ability-client@example.test', 'role' => 'client']);
        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('isolatedAbilities')]
    public function test_a_restricted_admin_token_allows_only_its_named_write_operation(string $method, string $ability, int $status): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->signedToken($admin, [$ability]);
        foreach (array_diff(['POST', 'PATCH', 'PUT', 'DELETE'], [$method]) as $deniedMethod) {
            $deniedPath = $deniedMethod === 'POST' ? '/api/v1/skill-categories' : '/api/v1/skill-categories/'.$category->category_id;
            $this->api($deniedMethod, $deniedPath, $token, $this->payload())->assertForbidden();
        }
        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
        $path = $method === 'POST' ? '/api/v1/skill-categories' : '/api/v1/skill-categories/'.$category->category_id;

        $this->api($method, $path, $token, $this->payload())->assertStatus($status);

        $this->assertDatabaseCount('audit_logs', 1);
        $this->assertDatabaseCount('skill_categories', $method === 'POST' ? 2 : ($method === 'DELETE' ? 0 : 1));
    }

    #[DataProvider('malformedAbilities')]
    public function test_empty_malformed_and_wildcard_claims_cannot_authorize_a_write(mixed $abilities): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->signedToken(User::factory()->create(['role' => 'admin']), $abilities);

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_refresh_preserves_restrictions_and_does_not_restore_all_admin_abilities(): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->signedToken(User::factory()->create(['role' => 'admin']), ['category:update']);

        $response = $this->api('POST', '/api/v1/auth/refresh', $token)->assertOk();

        $replacement = $response->json('data.access_token');
        $this->assertSame(['category:update'], $this->abilities($replacement));
        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $replacement, $this->payload())->assertOk();
        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $replacement)->assertForbidden();
        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertUnauthorized();
        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_tokens_cannot_gain_permissions_after_promotion_until_a_new_login(): void
    {
        $user = User::factory()->create(['role' => 'client']);
        $category = SkillCategory::factory()->create();
        $token = $this->login($user);
        $user->update(['role' => 'admin']);
        $replacement = $this->api('POST', '/api/v1/auth/refresh', $token)->assertOk()->json('data.access_token');

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $replacement, $this->payload())->assertForbidden();

        $this->assertSame([], $this->abilities($replacement));
        $fresh = $this->login($user);
        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $fresh, $this->payload())->assertOk();
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_refreshed_tokens_still_expire_when_used_on_a_later_request(): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->signedToken(User::factory()->create(['role' => 'admin']), ['category:update']);
        $replacement = $this->api('POST', '/api/v1/auth/refresh', $token)->assertOk()->json('data.access_token');
        $this->travel(61)->minutes();

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $replacement, $this->payload())->assertUnauthorized();

        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_role_downgrades_prevent_old_admin_tokens_from_writing_even_after_refresh(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->login($admin);
        $admin->update(['role' => 'worker']);

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertForbidden();
        $replacement = $this->api('POST', '/api/v1/auth/refresh', $token)->assertOk()->json('data.access_token');
        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $replacement, $this->payload())->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_non_admin_roles_cannot_use_write_claims_even_if_present_in_a_signed_token(): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->signedToken(User::factory()->create(), ['category:update']);

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertForbidden();

        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_abilities_are_bound_to_the_token_subject_and_do_not_leak_into_session_requests(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $other = User::factory()->create(['role' => 'admin']);
        $token = $this->login($admin);
        $this->api('GET', '/api/v1/auth/me', $token)->assertOk();

        $this->assertTrue($admin->tokenCan('category:update'));
        $this->assertFalse($other->tokenCan('category:update'));
        Auth::setDefaultDriver('web');
        $this->assertFalse($admin->tokenCan('category:update'));
        $this->actingAs($admin, 'web')->postJson('/api/admin/categories', ['category_name' => 'Portal category', 'is_active' => true, 'reason' => 'Existing session workflow'])
            ->assertCreated();
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_a_token_without_abilities_does_not_inherit_claims_from_an_earlier_token(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->login($admin);
        $guard = Auth::guard('api');
        $claims = $guard->setToken($token)->payload()->getClaims()->reject(static fn (Claim $claim): bool => $claim->getName() === 'abilities');
        $legacy = app(Manager::class)->encode($guard->factory()->withClaims($claims))->get();
        $this->api('GET', '/api/v1/auth/me', $token)->assertOk();

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $legacy, $this->payload())->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
        $replacement = $this->api('POST', '/api/v1/auth/refresh', $legacy)->assertOk()->json('data.access_token');
        $this->assertNull($this->abilities($replacement));
        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $replacement, $this->payload())->assertForbidden();
    }

    public static function roleAbilities(): array
    {
        return ['admin' => ['admin', ['category:create', 'category:update', 'category:replace', 'category:delete', 'worker-skill:create', 'worker-skill:update', 'worker-skill:replace', 'worker-skill:delete', 'user:read', 'user:create', 'user:update', 'user:replace', 'user:delete']],
            'client' => ['client', []], 'worker' => ['worker', ['worker-skill:own:create', 'worker-skill:own:update', 'worker-skill:own:delete']]];
    }

    public static function isolatedAbilities(): array
    {
        return [['POST', 'category:create', 201], ['PATCH', 'category:update', 200], ['PUT', 'category:replace', 200], ['DELETE', 'category:delete', 200]];
    }

    public static function malformedAbilities(): array
    {
        return ['empty' => [[]], 'null' => [null], 'string' => ['category:update'], 'object' => [['update' => 'category:update']],
            'mixed values' => [['category:update', 1]], 'wildcard' => [['*']]];
    }
}
