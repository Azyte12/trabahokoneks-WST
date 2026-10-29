<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class UserManagementApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4)]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function api(string $method, string $uri, ?string $token = null, array $data = []): TestResponse
    {
        Auth::setDefaultDriver('web');

        return $this->json($method, $uri, $data, $token === null ? [] : ['Authorization' => 'Bearer '.$token]);
    }

    private function token(User $user, string $password = 'DemoOnly!ChangeMe2026'): string
    {
        return $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => $password])->assertOk()->json('data.access_token');
    }

    private function payload(array $attributes = []): array
    {
        return ['data' => ['attributes' => $attributes + ['full_name' => 'Managed account', 'email' => 'managed@example.test', 'contact_number' => '09123456789',
            'role' => 'client', 'account_status' => 'active', 'password' => 'TestingPassword123', 'password_confirmation' => 'TestingPassword123'],
            'meta' => ['reason' => 'Manage the local service account']]];
    }

    #[DataProvider('accountRoles')]
    public function test_admin_creates_profiles_and_can_delete_only_unused_accounts(string $role, string $table): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);

        $response = $this->api('POST', '/api/v1/users', $token, $this->payload(['role' => $role]))->assertCreated();

        $id = $response->json('data.user_id');
        $response->assertHeader('Location', url('/api/v1/users/'.$id))->assertJsonMissingPath('data.password_hash')->assertJsonMissingPath('data.api_token_version');
        $user = User::findOrFail($id);
        $this->assertTrue(Hash::check('TestingPassword123', $user->password_hash));
        $this->assertDatabaseHas($table, ['user_id' => $id]);
        $this->api('GET', '/api/v1/users/'.$id, $token)->assertOk()->assertHeaderContains('Cache-Control', 'no-store');
        DB::table('sessions')->insert(['id' => 'unused-session', 'user_id' => $id, 'payload' => '', 'last_activity' => 1]);
        $this->api('DELETE', '/api/v1/users/'.$id, $token)->assertOk();
        $this->assertDatabaseMissing('users', ['user_id' => $id]);
        $this->assertDatabaseMissing($table, ['user_id' => $id]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'target_type' => 'user', 'target_id' => $id, 'description' => 'Deleted Managed account; Unused account removed through the management API']);
        $this->api('GET', '/api/v1/users/'.$id, $token)->assertNotFound();
        $this->api('DELETE', '/api/v1/users/'.$id, $token)->assertNotFound();
        $this->assertDatabaseCount('audit_logs', 2);
    }

    public function test_user_lists_are_private_paginated_filtered_sorted_and_do_not_expose_credentials(): void
    {
        for ($index = 1; $index <= 11; $index++) {
            User::factory()->create(['role' => 'client', 'full_name' => sprintf('Client %02d', $index)]);
        }
        User::factory()->create(['role' => 'worker', 'full_name' => 'Client outside role']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $response = $this->api('GET', '/api/v1/users?role=client&full_name=Client*&sort=-full_name', $token)->assertOk();

        $response->assertJsonPath('total', 11)->assertJsonCount(10, 'data')->assertJsonPath('data.0.full_name', 'Client 11');
        $this->assertSame(['user_id', 'full_name', 'email', 'contact_number', 'role', 'account_status'], array_keys($response->json('data.0')));
        $this->api('GET', $response->json('next_page_url'), $token)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.full_name', 'Client 01');
        $this->api('GET', '/api/v1/users?role[]=client', $token)->assertUnprocessable()->assertJsonValidationErrors('role');
    }

    public function test_admin_user_details_can_include_a_worker_profile_without_documents_or_hashes(): void
    {
        $worker = WorkerProfile::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('GET', '/api/v1/users/'.$worker->user_id.'?include=worker_profile', $token)->assertOk()
            ->assertJsonPath('data.worker_profile.worker_id', $worker->worker_id)->assertJsonMissingPath('data.worker_profile.documents')
            ->assertJsonMissingPath('data.password_hash');
        $this->api('GET', '/api/v1/users/'.$worker->user_id.'?include=documents', $token)->assertUnprocessable();
    }

    public function test_password_and_email_changes_revoke_old_tokens_and_sessions_without_leaking_passwords(): void
    {
        $target = User::factory()->create();
        $old = $this->token($target);
        $adminToken = $this->token(User::factory()->create(['role' => 'admin']));
        DB::table('sessions')->insert(['id' => 'old-session', 'user_id' => $target->user_id, 'payload' => '', 'last_activity' => 1]);
        $payload = ['data' => ['attributes' => ['email' => 'changed@example.test', 'password' => 'ChangedPassword123', 'password_confirmation' => 'ChangedPassword123'],
            'meta' => ['reason' => 'Reset account credentials']]];

        $response = $this->api('PATCH', '/api/v1/users/'.$target->user_id, $adminToken, $payload)->assertOk();

        $response->assertJsonPath('data.email', 'changed@example.test')->assertJsonMissingPath('data.password_hash');
        $this->assertStringNotContainsString('ChangedPassword123', $response->getContent());
        $this->assertTrue(Hash::check('ChangedPassword123', $target->fresh()->password_hash));
        $this->assertDatabaseHas('users', ['user_id' => $target->user_id, 'email_verified_at' => null, 'api_token_version' => 1]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $target->user_id]);
        $this->api('GET', '/api/v1/auth/me', $old)->assertUnauthorized();
        $fresh = $this->token($target->fresh(), 'ChangedPassword123');
        $this->api('GET', '/api/v1/auth/me', $fresh)->assertOk();
        $this->assertDatabaseCount('audit_logs', 1);
        $this->assertStringNotContainsString('ChangedPassword123', DB::table('audit_logs')->value('description'));
    }

    public function test_worker_name_and_status_changes_require_reverification_and_never_auto_enable_bookings(): void
    {
        $worker = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $old = $this->token($worker->user);
        $admin = $this->token(User::factory()->create(['role' => 'admin']));
        $path = '/api/v1/users/'.$worker->user_id;
        $payload = ['data' => ['attributes' => ['full_name' => 'Updated worker identity', 'account_status' => 'suspended'], 'meta' => ['reason' => 'Identity needs review']]];

        $this->api('PATCH', $path, $admin, $payload)->assertOk();

        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Pending', 'is_available' => false]);
        $this->api('GET', '/api/v1/auth/me', $old)->assertUnauthorized();
        $this->api('PATCH', $path, $admin, ['data' => ['attributes' => ['account_status' => 'active'], 'meta' => ['reason' => 'Allow onboarding again']]])->assertOk();
        $this->api('GET', '/api/v1/auth/me', $old)->assertUnauthorized();
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'is_available' => false]);
        $this->assertDatabaseCount('notifications', 2);
    }

    public function test_put_requires_full_data_and_identical_replacements_preserve_the_hash_and_timestamp(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-10-29 08:00:00', 'UTC'));
        $target = User::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $path = '/api/v1/users/'.$target->user_id;
        $body = $this->payload(['email' => $target->email]);
        $this->api('PUT', $path, $token, ['data' => ['attributes' => ['full_name' => 'Partial'], 'meta' => ['reason' => 'Incomplete replacement']]])->assertUnprocessable();
        $first = $this->api('PUT', $path, $token, $body)->assertOk();
        $hash = $target->fresh()->password_hash;
        $this->travel(1)->minutes();

        $this->api('PUT', $path, $token, $body)->assertOk()->assertExactJson($first->json());

        $this->assertSame($hash, $target->fresh()->password_hash);
        $this->assertDatabaseHas('users', ['user_id' => $target->user_id, 'updated_at' => '2026-10-29 08:00:00']);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_client_and_worker_tokens_cannot_read_or_manage_accounts(string $role): void
    {
        $target = User::factory()->create();
        $token = $this->token(User::factory()->create(['role' => $role]));

        $this->api('GET', '/api/v1/users', $token)->assertForbidden();
        $this->api('GET', '/api/v1/users/'.$target->user_id, $token)->assertForbidden();
        $this->api('POST', '/api/v1/users', $token, $this->payload())->assertForbidden();
        foreach (['PATCH', 'PUT', 'DELETE'] as $method) {
            $this->api($method, '/api/v1/users/'.$target->user_id, $token, $this->payload())->assertForbidden();
        }
        $this->assertModelExists($target);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_admin_accounts_are_protected_and_roles_cannot_be_switched_or_created_as_admin(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $otherAdmin = User::factory()->create(['role' => 'admin']);
        $client = User::factory()->create();
        $token = $this->token($admin);
        foreach ([$admin, $otherAdmin] as $protected) {
            foreach (['PATCH', 'PUT', 'DELETE'] as $method) {
                $this->api($method, '/api/v1/users/'.$protected->user_id, $token, $this->payload())->assertForbidden();
            }
        }
        $this->api('POST', '/api/v1/users', $token, $this->payload(['role' => 'admin']))->assertUnprocessable()->assertJsonValidationErrors('data.attributes.role');
        $this->api('PATCH', '/api/v1/users/'.$client->user_id, $token, ['data' => ['attributes' => ['role' => 'worker'], 'meta' => ['reason' => 'Role transfer is unsupported']]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.attributes.role');
        $this->assertDatabaseHas('users', ['user_id' => $client->user_id, 'role' => 'client']);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_read_and_write_abilities_are_independent_and_admin_sessions_alone_do_not_authorize_user_api_access(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $target = User::factory()->create();
        $this->actingAs($admin, 'web');
        $this->api('GET', '/api/v1/users')->assertUnauthorized();
        $guard = Auth::guard('api');
        $readOnly = $guard->claims(['abilities' => ['user:read']])->login($admin);
        $guard->claims([]);
        $this->api('GET', '/api/v1/users', $readOnly)->assertOk();
        $this->api('PATCH', '/api/v1/users/'.$target->user_id, $readOnly, ['data' => ['attributes' => ['full_name' => 'Denied'], 'meta' => ['reason' => 'Read only token']]])->assertForbidden();
        $createOnly = $guard->claims(['abilities' => ['user:create']])->login($admin);
        $guard->claims([]);
        $this->api('GET', '/api/v1/users', $createOnly)->assertForbidden();
        $this->api('POST', '/api/v1/users', $createOnly, $this->payload())->assertCreated();
    }

    public function test_documents_block_deletion_and_the_private_file_is_preserved(): void
    {
        Storage::fake('local');
        $target = User::factory()->create(['role' => 'worker']);
        $worker = $target->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
        $worker->documents()->create(['document_type' => 'Government ID', 'file_path' => 'worker-documents/protected.pdf', 'review_status' => 'Pending']);
        Storage::disk('local')->put('worker-documents/protected.pdf', 'Private fixture');
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('DELETE', '/api/v1/users/'.$target->user_id, $token)->assertConflict();

        $this->assertModelExists($target);
        $this->assertDatabaseCount('worker_documents', 1);
        Storage::disk('local')->assertExists('worker-documents/protected.pdf');
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_saved_working_hours_block_account_deletion(): void
    {
        $target = User::factory()->create(['role' => 'worker']);
        $worker = $target->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
        $hours = $worker->availabilitySchedules()->create(['day_of_week' => 1, 'start_time' => '08:00', 'end_time' => '17:00', 'is_active' => true]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('DELETE', '/api/v1/users/'.$target->user_id, $token)->assertConflict();

        $this->assertModelExists($target);
        $this->assertModelExists($hours);
        $this->assertSame(1, $worker->availabilitySchedules()->count());
    }

    public function test_completed_booking_history_blocks_account_deletion(): void
    {
        $target = User::factory()->create();
        $client = $target->clientProfile()->create();
        $booking = ServiceRequest::factory()->create(['client_id' => $client->client_id, 'worker_id' => WorkerProfile::factory()->create()->worker_id,
            'category_id' => SkillCategory::factory()->create()->category_id, 'job_description' => 'Historical repair', 'service_address' => 'Bongabong',
            'scheduled_date' => '2026-10-01 09:00:00', 'status' => 'Completed', 'total_amount' => 500]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('DELETE', '/api/v1/users/'.$target->user_id, $token)->assertConflict();

        $this->assertModelExists($target);
        $this->assertModelExists($booking);
    }

    #[DataProvider('invalidFields')]
    public function test_invalid_user_fields_return_422_without_creating_accounts(string $field, mixed $value): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload();
        data_set($payload, $field, $value);

        $error = $field === 'data.attributes.password_confirmation' ? 'data.attributes.password' : $field;
        $this->api('POST', '/api/v1/users', $token, $payload)->assertUnprocessable()->assertJsonValidationErrors($error);

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_duplicate_emails_unknown_fields_and_confirmation_only_patches_are_rejected(): void
    {
        $target = User::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $this->api('POST', '/api/v1/users', $token, $this->payload(['email' => $target->email]))->assertUnprocessable()->assertJsonValidationErrors('data.attributes.email');
        $path = '/api/v1/users/'.$target->user_id;
        $this->api('PATCH', $path, $token, ['data' => ['attributes' => ['api_token_version' => 999], 'meta' => ['reason' => 'Cannot forge token versions']]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.attributes');
        $this->api('PATCH', $path, $token, ['data' => ['attributes' => ['password_confirmation' => 'TestingPassword123'], 'meta' => ['reason' => 'No actual editable field']]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.attributes');
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_audit_failures_roll_back_account_creation_and_profile_creation(): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::unprepared("CREATE TRIGGER reject_user_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit unavailable'); END");
        Exceptions::fake();

        $this->api('POST', '/api/v1/users', $token, $this->payload(['role' => 'worker']))->assertInternalServerError();

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('worker_profiles', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public function test_audit_failure_rolls_back_status_notifications_sessions_and_token_revocation(): void
    {
        $target = User::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::table('sessions')->insert(['id' => 'kept-session', 'user_id' => $target->user_id, 'payload' => '', 'last_activity' => 1]);
        DB::unprepared("CREATE TRIGGER reject_user_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit unavailable'); END");
        Exceptions::fake();

        $this->api('PATCH', '/api/v1/users/'.$target->user_id, $token, ['data' => ['attributes' => ['account_status' => 'suspended'], 'meta' => ['reason' => 'Audit must persist']]])->assertInternalServerError();

        $this->assertDatabaseHas('users', ['user_id' => $target->user_id, 'account_status' => 'active', 'api_token_version' => 0]);
        $this->assertDatabaseHas('sessions', ['id' => 'kept-session']);
        $this->assertDatabaseCount('notifications', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public function test_unknown_users_return_404_and_browser_origin_jwt_writes_do_not_require_cookies(): void
    {
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('GET', '/api/v1/users/999999', $token)->assertNotFound();
        $this->api('POST', '/api/v1/users', $token, $this->payload())->assertCreated();
    }

    public static function accountRoles(): array
    {
        return [['client', 'client_profiles'], ['worker', 'worker_profiles']];
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }

    public static function invalidFields(): array
    {
        return [['data.attributes.full_name', ''], ['data.attributes.email', 'invalid'], ['data.attributes.contact_number', str_repeat('1', 21)],
            ['data.attributes.password', 'short'], ['data.attributes.password_confirmation', 'MismatchPassword'], ['data.attributes.account_status', 'other']];
    }
}
