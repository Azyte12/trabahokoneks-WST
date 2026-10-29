<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ReplaceSkillCategoryApiTest extends TestCase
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

    private function payload(): array
    {
        return ['data' => ['type' => 'skill-categories', 'attributes' => ['category_name' => 'Garden care', 'description' => null, 'is_active' => false],
            'meta' => ['reason' => 'Replace the category details']]];
    }

    public function test_put_replaces_all_editable_fields_without_changing_identity_or_worker_links(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Gardening', 'description' => 'Old description', 'is_active' => true,
            'created_at' => '2026-10-01 08:00:00']);
        $worker = WorkerProfile::factory()->create();
        $category->workers()->attach($worker);
        $token = $this->token($admin);
        $payload = $this->payload();
        $payload['data']['attributes'] += ['category_id' => 999999, 'created_at' => '2000-01-01 00:00:00', 'admin_id' => 999999];
        $payload['data']['meta']['admin_id'] = 999999;
        $path = '/api/v1/skill-categories/'.$category->category_id;

        $response = $this->api('PUT', $path, $token, $payload);

        $response->assertOk()->assertExactJson(['data' => ['category_id' => $category->category_id, 'category_name' => 'Garden care', 'description' => null, 'is_active' => false],
            'message' => 'Service category replaced.', 'status' => 200]);
        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Garden care', 'description' => null,
            'is_active' => false, 'created_at' => '2026-10-01 08:00:00']);
        $this->assertDatabaseHas('worker_skills', ['category_id' => $category->category_id, 'worker_id' => $worker->worker_id]);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'target_id' => $category->category_id, 'action_type' => 'service_category',
            'description' => 'Replaced Garden care; Replace the category details']);
        $this->assertDatabaseCount('skill_categories', 1);
        $this->api('GET', $path, $token)->assertOk()->assertJsonPath('data', $response->json('data'));
        $clientToken = $this->token(User::factory()->create());
        $this->api('GET', $path, $clientToken)->assertNotFound();
    }

    public function test_identical_puts_keep_the_same_resource_timestamp_and_single_audit_entry(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-10-29 08:00:00', 'UTC'));
        $category = SkillCategory::factory()->create(['category_name' => 'Before replacement']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $path = '/api/v1/skill-categories/'.$category->category_id;
        $first = $this->api('PUT', $path, $token, $this->payload())->assertOk();
        $this->travel(1)->minutes();

        $this->api('PUT', $path, $token, $this->payload())->assertOk()->assertExactJson($first->json());

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'updated_at' => '2026-10-29 08:00:00']);
        $this->assertDatabaseCount('skill_categories', 1);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_put_requires_every_editable_field_and_does_not_change_partial_payloads(): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Original', 'description' => 'Keep this', 'is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = ['data' => ['type' => 'skill-categories', 'attributes' => ['is_active' => false], 'meta' => ['reason' => 'Incomplete replacement']]];

        $this->api('PUT', '/api/v1/skill-categories/'.$category->category_id, $token, $payload)->assertUnprocessable()
            ->assertJsonValidationErrors(['data.attributes.category_name', 'data.attributes.description']);

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original', 'description' => 'Keep this', 'is_active' => true]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_keeping_the_current_name_is_allowed_but_another_category_name_is_rejected(): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Garden care']);
        $other = SkillCategory::factory()->create(['category_name' => 'Plumbing']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $path = '/api/v1/skill-categories/'.$category->category_id;
        $this->api('PUT', $path, $token, $this->payload())->assertOk();
        $payload = $this->payload();
        $payload['data']['attributes']['category_name'] = $other->category_name;
        $payload['data']['attributes']['category_id'] = $other->category_id;

        $this->api('PUT', $path, $token, $payload)->assertUnprocessable()->assertJsonValidationErrors('data.attributes.category_name');

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Garden care']);
        $this->assertModelExists($other);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_non_admin_tokens_receive_403_without_replacing_the_category(string $role): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->token(User::factory()->create(['role' => $role]));

        $this->api('PUT', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_admin_session_only_and_invalid_tokens_receive_401_and_suspended_admins_receive_403(): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $path = '/api/v1/skill-categories/'.$category->category_id;
        $this->api('PUT', $path, data: $this->payload())->assertUnauthorized();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'web');
        $this->api('PUT', $path, data: $this->payload())->assertUnauthorized();
        $this->api('PUT', $path, 'invalid-token', $this->payload())->assertUnauthorized();
        $token = $this->token($admin);
        $admin->update(['account_status' => 'suspended']);
        $this->api('PUT', $path, $token, $this->payload())->assertForbidden();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('invalidFields')]
    public function test_invalid_put_fields_return_422_and_preserve_the_category(string $field, mixed $value): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Original']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload();
        data_set($payload, $field, $value);

        $this->api('PUT', '/api/v1/skill-categories/'.$category->category_id, $token, $payload)->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_missing_records_return_404_and_patch_is_not_treated_as_put(): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('PUT', '/api/v1/skill-categories/999999', $token, $this->payload())->assertNotFound();
        $this->api('PATCH', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertMethodNotAllowed();

        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_audit_failure_rolls_back_all_replacement_fields(): void
    {
        $category = SkillCategory::factory()->create(['category_name' => 'Original', 'description' => 'Keep this', 'is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::unprepared("CREATE TRIGGER reject_category_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit storage unavailable'); END");
        Exceptions::fake();

        $this->api('PUT', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertInternalServerError();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Original', 'description' => 'Keep this', 'is_active' => true]);
        $this->assertDatabaseCount('audit_logs', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public function test_browser_origin_jwt_can_replace_without_a_csrf_cookie(): void
    {
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('PUT', '/api/v1/skill-categories/'.$category->category_id, $token, $this->payload())->assertOk();

        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'category_name' => 'Garden care', 'description' => null, 'is_active' => false]);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }

    public static function invalidFields(): array
    {
        return ['wrong type' => ['data.type', 'workers'], 'attributes array required' => ['data.attributes', 'Invalid'],
            'name required' => ['data.attributes.category_name', null], 'name array' => ['data.attributes.category_name', ['Invalid']],
            'long name' => ['data.attributes.category_name', str_repeat('a', 101)], 'long description' => ['data.attributes.description', str_repeat('a', 2001)],
            'boolean required' => ['data.attributes.is_active', null], 'invalid boolean' => ['data.attributes.is_active', 'maybe'],
            'short reason' => ['data.meta.reason', 'No'], 'long reason' => ['data.meta.reason', str_repeat('a', 1001)]];
    }
}
