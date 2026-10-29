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

class StoreSkillCategoryApiTest extends TestCase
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
        return ['data' => ['type' => 'skill-categories', 'attributes' => ['category_name' => 'Gardening', 'description' => 'Garden care', 'is_active' => true],
            'meta' => ['reason' => 'Add a local service category']]];
    }

    public function test_admin_jwt_creates_a_category_with_201_location_and_an_audit_record(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);

        $response = $this->api('POST', '/api/v1/skill-categories', $token, $this->payload());

        $response->assertCreated()->assertJsonPath('message', 'Service category created.')->assertJsonPath('status', 201);
        $id = $response->json('data.category_id');
        $response->assertExactJson(['data' => ['category_id' => $id, 'category_name' => 'Gardening', 'description' => 'Garden care', 'is_active' => true],
            'message' => 'Service category created.', 'status' => 201])->assertHeader('Location', url('/api/v1/skill-categories/'.$id));
        $this->assertDatabaseHas('skill_categories', ['category_id' => $id, 'category_name' => 'Gardening', 'description' => 'Garden care', 'is_active' => true]);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'action_type' => 'service_category', 'target_type' => 'skill_category',
            'target_id' => $id, 'description' => 'Created Gardening; Add a local service category']);
        $this->assertDatabaseCount('skill_categories', 1);
        $this->assertDatabaseCount('audit_logs', 1);
        $this->api('GET', $response->headers->get('Location'), $token)->assertOk()->assertJsonPath('data', $response->json('data'));
    }

    public function test_omitted_description_is_null_and_inactive_categories_remain_hidden_from_clients(): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload();
        unset($payload['data']['attributes']['description']);
        $payload['data']['attributes']['is_active'] = false;

        $response = $this->api('POST', '/api/v1/skill-categories', $token, $payload);

        $response->assertCreated()->assertJsonPath('data.description', null)->assertJsonPath('data.is_active', false);
        $this->assertDatabaseHas('skill_categories', ['category_id' => $response->json('data.category_id'), 'description' => null, 'is_active' => false]);
        $this->assertDatabaseCount('audit_logs', 1);
        $clientToken = $this->token(User::factory()->create());
        $this->api('GET', '/api/v1/skill-categories/'.$response->json('data.category_id'), $clientToken)->assertNotFound();
    }

    public function test_only_mapped_attributes_are_saved_and_audit_identity_comes_from_the_token(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-10-29 08:00:00', 'UTC'));
        $admin = User::factory()->create(['role' => 'admin']);
        $other = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);
        $payload = $this->payload();
        $payload['data']['attributes'] += ['category_id' => 999999, 'created_at' => '2000-01-01 00:00:00', 'updated_at' => '2000-01-01 00:00:00', 'admin_id' => $other->user_id];
        $payload['data']['meta']['admin_id'] = $other->user_id;
        $payload['data']['relationships']['user']['data']['id'] = $other->user_id;

        $response = $this->api('POST', '/api/v1/skill-categories', $token, $payload);

        $response->assertCreated();
        $id = $response->json('data.category_id');
        $this->assertNotSame(999999, $id);
        $this->assertDatabaseHas('skill_categories', ['category_id' => $id, 'created_at' => '2026-10-29 08:00:00', 'updated_at' => '2026-10-29 08:00:00']);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'target_id' => $id]);
        $this->assertDatabaseMissing('audit_logs', ['admin_id' => $other->user_id]);
    }

    public function test_guest_and_admin_session_without_a_bearer_token_receive_401(): void
    {
        $this->api('POST', '/api/v1/skill-categories', data: $this->payload())->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'web');
        $this->api('POST', '/api/v1/skill-categories', data: $this->payload())->assertUnauthorized();

        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_client_and_worker_tokens_receive_403_before_payload_validation(string $role): void
    {
        $token = $this->token(User::factory()->create(['role' => $role]));

        $this->api('POST', '/api/v1/skill-categories', $token)->assertForbidden();

        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_suspended_admin_tokens_receive_403_and_invalid_tokens_cannot_fall_back_to_sessions(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);
        $admin->update(['account_status' => 'suspended']);

        $this->api('POST', '/api/v1/skill-categories', $token, $this->payload())->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'web');
        $this->api('POST', '/api/v1/skill-categories', 'invalid-token', $this->payload())->assertUnauthorized();

        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_missing_fields_return_422_and_an_invalid_boolean_has_a_clear_message(): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('POST', '/api/v1/skill-categories', $token)->assertUnprocessable()
            ->assertApiValidationErrors(['data.type', 'data.attributes.category_name', 'data.attributes.is_active', 'data.meta.reason']);
        $payload = $this->payload();
        $payload['data']['attributes']['is_active'] = 'maybe';
        $this->api('POST', '/api/v1/skill-categories', $token, $payload)->assertUnprocessable()
            ->assertJsonPath('errors', [['status' => 422, 'message' => 'Choose true or false for the category status.', 'source' => 'data.attributes.is_active']]);

        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_duplicate_names_return_422_without_changing_existing_records_or_creating_audits(): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $category = SkillCategory::factory()->create(['category_name' => 'Gardening', 'description' => 'Original service']);

        $this->api('POST', '/api/v1/skill-categories', $token, $this->payload())->assertUnprocessable()->assertApiValidationErrors('data.attributes.category_name');

        $this->assertDatabaseCount('skill_categories', 1);
        $this->assertDatabaseHas('skill_categories', ['category_id' => $category->category_id, 'description' => 'Original service']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('invalidFields')]
    public function test_invalid_nested_fields_return_422_without_saving_anything(string $field, mixed $value): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload();
        data_set($payload, $field, $value);

        $this->api('POST', '/api/v1/skill-categories', $token, $payload)->assertUnprocessable()->assertApiValidationErrors($field);

        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_audit_failure_rolls_back_category_creation(): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::unprepared("CREATE TRIGGER reject_category_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit storage unavailable'); END");
        Exceptions::fake();

        $this->api('POST', '/api/v1/skill-categories', $token, $this->payload())->assertInternalServerError();

        $this->assertDatabaseCount('skill_categories', 0);
        $this->assertDatabaseCount('audit_logs', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public function test_browser_origin_jwt_posts_work_without_csrf_cookies_and_portal_posts_still_require_csrf(): void
    {
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $admin = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);

        $this->api('POST', '/api/v1/skill-categories', $token, $this->payload())->assertCreated()->assertHeader('Access-Control-Expose-Headers', 'Location');
        $this->actingAs($admin, 'web');
        $this->api('POST', '/api/admin/categories', data: ['category_name' => 'Portal category', 'is_active' => true, 'reason' => 'Missing csrf token'])
            ->assertStatus(419);

        $this->assertDatabaseCount('skill_categories', 1);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }

    public static function invalidFields(): array
    {
        return ['wrong resource type' => ['data.type', 'users'], 'attributes array required' => ['data.attributes', 'Gardening'],
            'name array' => ['data.attributes.category_name', ['Gardening']], 'long name' => ['data.attributes.category_name', str_repeat('a', 101)],
            'long description' => ['data.attributes.description', str_repeat('a', 2001)], 'short reason' => ['data.meta.reason', 'No'],
            'long reason' => ['data.meta.reason', str_repeat('a', 1001)], 'metadata array required' => ['data.meta', 'Reason']];
    }
}
