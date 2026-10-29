<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class UpdateSkillCategoryApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4), 'jwt.blacklist_enabled' => true]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function api(string $method, string $uri, ?string $token = null, array $data = []): TestResponse
    {
        Auth::setDefaultDriver('web');

        return $this->json($method, $uri, $data, $token === null ? [] : ['Authorization' => 'Bearer '.$token]);
    }

    private function token(User $user): string
    {
        return $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'DemoOnly!ChangeMe2026'])
            ->assertOk()->json('data.access_token');
    }

    private function payload(array $attributes): array
    {
        return ['data' => ['attributes' => $attributes, 'meta' => ['reason' => 'Update category information']]];
    }

    #[DataProvider('partialUpdates')]
    public function test_patch_changes_only_sent_fields_and_records_the_actual_admin(array $attributes, array $expected): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Gardening', 'description' => 'Garden care', 'is_active' => true]);
        $token = $this->token($admin);

        $response = $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload($attributes));

        $response->assertOk()->assertExactJson(['data' => ['category_id' => $category->category_id] + $expected,
            'message' => 'Service category updated.', 'status' => 200]);
        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id] + $expected);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'target_id' => $category->category_id, 'action_type' => 'service_category']);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_identical_patches_preserve_timestamp_and_do_not_duplicate_audits(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-10-29 08:00:00', 'UTC'));
        $category = SkillCategory::factory()->create(['is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $path = '/api/v1/skill-categories/'.$category->category_id;
        $payload = $this->payload(['is_active' => false]);
        $first = $this->api('PATCH', $path, $token, $payload)->assertOk();
        $this->travel(1)->minutes();

        $this->api('PATCH', $path, $token, $payload)->assertOk()->assertExactJson($first->json());

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'updated_at' => '2026-10-29 08:00:00']);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_the_same_partial_payload_is_accepted_by_patch_and_rejected_by_put(): void
    {
        $category = SkillCategory::factory()->create(['is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload(['is_active' => false]);
        $payload['data']['type'] = 'skill-categories';
        $path = '/api/v1/skill-categories/'.$category->category_id;

        $this->api('PUT', $path, $token, $payload)->assertUnprocessable()->assertJsonValidationErrors(['data.attributes.category_name', 'data.attributes.description']);
        $this->api('PATCH', $path, $token, $payload)->assertOk()->assertJsonPath('data.is_active', false);

        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_duplicate_names_are_rejected_but_the_current_name_is_allowed(): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Gardening']);
        SkillCategory::factory()->create(['category_name' => 'Plumbing']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $path = '/api/v1/skill-categories/'.$category->category_id;

        $this->api('PATCH', $path, $token, $this->payload(['category_name' => 'Plumbing']))->assertUnprocessable()->assertJsonValidationErrors('data.attributes.category_name');
        $this->api('PATCH', $path, $token, $this->payload(['category_name' => 'Gardening']))->assertOk();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Gardening']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_non_admin_tokens_cannot_patch_categories(string $role): void
    {
        $category = SkillCategory::factory()->create(['is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => $role]));

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload(['is_active' => false]))->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'is_active' => true]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_missing_session_only_invalid_and_suspended_credentials_cannot_patch(): void
    {
        $category = SkillCategory::factory()->create(['is_active' => true]);
        $path = '/api/v1/skill-categories/'.$category->category_id;
        $payload = $this->payload(['is_active' => false]);
        $this->api('PATCH', $path, data: $payload)->assertUnauthorized();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'web');
        $this->api('PATCH', $path, data: $payload)->assertUnauthorized();
        $this->api('PATCH', $path, 'invalid-token', $payload)->assertUnauthorized();
        $token = $this->token($admin);
        $admin->update(['account_status' => 'suspended']);
        $this->api('PATCH', $path, $token, $payload)->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'is_active' => true]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('invalidAttributes')]
    public function test_invalid_or_unknown_patch_fields_return_422_without_changes(array $attributes, string $field): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Gardening']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload($attributes))->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Gardening']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_patch_requires_an_audit_reason_and_missing_records_return_404(): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, ['data' => ['attributes' => ['is_active' => false]]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.meta.reason');
        $this->api('PATCH', '/api/v1/skill-categories/999999', $token, $this->payload(['is_active' => false]))->assertNotFound();

        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_audit_failure_rolls_back_the_partial_update(): void
    {
        $category = SkillCategory::factory()->create(['is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::unprepared("CREATE TRIGGER reject_category_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit storage unavailable'); END");
        Exceptions::fake();

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload(['is_active' => false]))->assertInternalServerError();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'is_active' => true]);
        $this->assertDatabaseCount('audit_logs', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public function test_browser_origin_jwt_can_patch_without_a_csrf_cookie(): void
    {
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $category = SkillCategory::factory()->create(['is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload(['is_active' => false]))->assertOk();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'is_active' => false]);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public static function partialUpdates(): array
    {
        return ['name' => [['category_name' => 'Garden services'], ['category_name' => 'Garden services', 'description' => 'Garden care', 'is_active' => true]],
            'description' => [['description' => 'Updated description'], ['category_name' => 'Gardening', 'description' => 'Updated description', 'is_active' => true]],
            'clear description' => [['description' => null], ['category_name' => 'Gardening', 'description' => null, 'is_active' => true]],
            'status' => [['is_active' => false], ['category_name' => 'Gardening', 'description' => 'Garden care', 'is_active' => false]]];
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }

    public static function invalidAttributes(): array
    {
        return ['empty' => [[], 'data.attributes'], 'unknown' => [['category_id' => 999999], 'data.attributes'],
            'empty name' => [['category_name' => ''], 'data.attributes.category_name'], 'long name' => [['category_name' => str_repeat('a', 101)], 'data.attributes.category_name'],
            'name array' => [['category_name' => ['Invalid']], 'data.attributes.category_name'], 'null boolean' => [['is_active' => null], 'data.attributes.is_active'],
            'invalid boolean' => [['is_active' => 'maybe'], 'data.attributes.is_active'], 'description array' => [['description' => ['Invalid']], 'data.attributes.description'],
            'long description' => [['description' => str_repeat('a', 2001)], 'data.attributes.description']];
    }
}
