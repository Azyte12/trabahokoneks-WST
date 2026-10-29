<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class JwtAuthenticationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4), 'jwt.ttl' => 60,
            'jwt.blacklist_enabled' => true, 'jwt.blacklist_grace_period' => 0]);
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
        return $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => $password])
            ->assertOk()->assertJsonPath('data.token_type', 'bearer')->assertJsonPath('data.expires_in', 3600)
            ->json('data.access_token');
    }

    #[DataProvider('registrationRoles')]
    public function test_registration_issues_a_token_and_creates_the_correct_profile(string $role): void
    {
        $response = $this->api('POST', '/api/v1/auth/register', data: [
            'full_name' => 'New API Account', 'email' => 'new@example.test', 'contact_number' => '09123456789',
            'role' => $role, 'password' => 'TestingPassword123', 'password_confirmation' => 'TestingPassword123',
            'account_status' => 'suspended', 'api_token_version' => 500,
        ]);

        $response->assertCreated()->assertJsonPath('data.token_type', 'bearer')->assertHeaderContains('Cache-Control', 'no-store');
        $user = User::where('email', 'new@example.test')->firstOrFail();
        $this->assertTrue(Hash::check('TestingPassword123', $user->password_hash));
        $this->assertSame('active', $user->account_status);
        $this->assertSame(0, $user->api_token_version);
        $this->assertDatabaseHas($role === 'worker' ? 'worker_profiles' : 'client_profiles', ['user_id' => $user->user_id]);
        if ($role === 'worker') {
            $this->assertDatabaseHas('worker_profiles', ['user_id' => $user->user_id, 'verification_status' => 'Pending', 'is_available' => false]);
        }
        $this->api('GET', '/api/v1/auth/me', $response->json('data.access_token'))->assertOk()
            ->assertJsonPath('data.user_id', $user->user_id)->assertJsonMissingPath('data.password_hash')
            ->assertJsonMissingPath('data.api_token_version');
    }

    public function test_registration_rejects_admin_roles_and_password_mismatches_without_saving_accounts(): void
    {
        $payload = ['full_name' => 'Invalid Account', 'email' => 'invalid@example.test', 'contact_number' => '09123456789',
            'role' => 'admin', 'password' => 'TestingPassword123', 'password_confirmation' => 'DifferentPassword123'];

        $this->api('POST', '/api/v1/auth/register', data: $payload)->assertUnprocessable()->assertJsonValidationErrors(['role', 'password']);

        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('worker_profiles', 0);
        $this->assertDatabaseCount('client_profiles', 0);
    }

    public function test_duplicate_registration_returns_422_without_creating_a_second_profile(): void
    {
        $user = User::factory()->create();

        $this->api('POST', '/api/v1/auth/register', data: ['full_name' => 'Duplicate Account', 'email' => $user->email,
            'contact_number' => '09123456789', 'role' => 'client', 'password' => 'TestingPassword123', 'password_confirmation' => 'TestingPassword123'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('client_profiles', 0);
    }

    public function test_login_uses_the_existing_password_hash_and_recovers_a_missing_worker_profile(): void
    {
        $worker = User::factory()->create(['role' => 'worker']);
        $category = SkillCategory::factory()->create();

        $token = $this->token($worker);

        $this->api('GET', '/api/v1/auth/me', $token)->assertOk()->assertJsonPath('data.user_id', $worker->user_id);
        $this->api('GET', '/api/v1/skill-categories', $token)->assertOk()->assertJsonPath('data.0.category_id', $category->category_id);
        $this->assertDatabaseHas('worker_profiles', ['user_id' => $worker->user_id, 'verification_status' => 'Pending', 'is_available' => false]);
    }

    public function test_bearer_tokens_can_read_worker_profiles_and_request_only_their_own_profile_on_me(): void
    {
        $worker = User::factory()->create(['role' => 'worker', 'full_name' => 'Current Worker']);
        $own = WorkerProfile::factory()->for($worker, 'user')->create(['bio' => 'My own service profile']);
        $other = WorkerProfile::factory()->create(['bio' => 'Another workers profile']);
        $token = $this->token($worker);

        $this->api('GET', '/api/v1/worker-profiles?include=user,skills', $token)->assertOk()->assertJsonCount(2, 'data');
        $this->api('GET', '/api/v1/worker-profiles/'.$other->worker_id.'?include=user', $token)->assertOk()
            ->assertJsonMissingPath('data.user.email');
        $this->api('GET', '/api/v1/auth/me?include=worker_profile&user_id='.$other->user_id, $token)->assertOk()
            ->assertHeaderContains('Cache-Control', 'no-store')->assertJsonPath('data.worker_profile.worker_id', $own->worker_id)
            ->assertJsonPath('data.worker_profile.full_name', 'Current Worker')->assertJsonPath('data.worker_profile.bio', 'My own service profile')
            ->assertJsonMissingPath('data.worker_profile.user')->assertJsonMissingPath('data.worker_profile.documents');
        $this->api('GET', '/api/v1/auth/me', $token)->assertOk()->assertJsonMissingPath('data.worker_profile');
    }

    public function test_bearer_tokens_can_filter_the_directory_and_category_workers_without_bypassing_the_parent(): void
    {
        $category = SkillCategory::factory()->create();
        $match = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => false]);
        $category->workers()->attach($match);
        WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => false]);
        $token = $this->token(User::factory()->create());

        $this->api('GET', '/api/v1/worker-profiles?verification_status=Verified&is_available=0&include=user', $token)
            ->assertOk()->assertJsonCount(2, 'data');
        $this->api('GET', '/api/v1/skill-categories/'.$category->category_id.'/worker-profiles?verification_status=Verified&is_available=0&include=user,skills', $token)
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.worker_id', $match->worker_id)->assertJsonPath('data.0.skills.0.category_id', $category->category_id)
            ->assertJsonMissingPath('data.0.user.email');
    }

    public function test_me_includes_return_null_for_accounts_without_worker_profiles_and_reject_private_relationships(): void
    {
        $token = $this->token(User::factory()->create());

        $this->api('GET', '/api/v1/auth/me?include=worker_profile', $token)->assertOk()->assertJsonPath('data.worker_profile', null);
        $this->api('GET', '/api/v1/auth/me?include=documents', $token)->assertUnprocessable()->assertJsonValidationErrors('include');
        $this->api('GET', '/api/v1/auth/me?include[]=worker_profile', $token)->assertUnprocessable()->assertJsonValidationErrors('include');
    }

    public function test_invalid_passwords_and_suspended_accounts_receive_401_without_tokens(): void
    {
        $user = User::factory()->create();

        $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'WrongPassword123'])->assertUnauthorized()->assertJsonMissingPath('data.access_token');
        $user->update(['account_status' => 'suspended']);
        $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'DemoOnly!ChangeMe2026'])->assertUnauthorized()->assertJsonMissingPath('data.access_token');
    }

    public function test_account_payload_uses_explicit_fields_without_passwords_or_internal_metadata(): void
    {
        $user = User::factory()->create(['full_name' => 'API Client', 'email' => 'client@example.test', 'contact_number' => '09123456789']);
        $token = $this->token($user);

        $response = $this->api('GET', '/api/v1/auth/me', $token);

        $response->assertOk()->assertHeaderContains('Cache-Control', 'no-store')->assertExactJson([
            'data' => ['user_id' => $user->user_id, 'full_name' => 'API Client', 'email' => 'client@example.test',
                'contact_number' => '09123456789', 'role' => 'client', 'account_status' => 'active'],
            'message' => 'User retrieved.', 'status' => 200,
        ]);
    }

    public function test_missing_malformed_and_tampered_tokens_receive_401(): void
    {
        $user = User::factory()->create();
        $parts = explode('.', $this->token($user));
        $parts[2] = ($parts[2][0] === 'a' ? 'b' : 'a').substr($parts[2], 1);

        $this->api('GET', '/api/v1/auth/me')->assertUnauthorized();
        $this->api('GET', '/api/v1/auth/me', 'not-a-valid-token')->assertUnauthorized();
        $this->api('GET', '/api/v1/auth/me', implode('.', $parts))->assertUnauthorized();
    }

    public function test_expired_tokens_receive_401(): void
    {
        $this->freezeTime();
        $token = $this->token(User::factory()->create());
        $this->travel(61)->minutes();

        $this->api('GET', '/api/v1/auth/me', $token)->assertUnauthorized();
    }

    public function test_tokens_in_query_parameters_cannot_authenticate_requests(): void
    {
        $token = $this->token(User::factory()->create());

        $this->api('GET', '/api/v1/auth/me?token='.urlencode($token))->assertUnauthorized();
        $this->api('GET', '/api/v1/skill-categories?token='.urlencode($token))->assertUnauthorized();
    }

    public function test_current_account_status_is_checked_on_every_token_request(): void
    {
        $user = User::factory()->create();
        $token = $this->token($user);
        DB::table('users')->where('user_id', $user->user_id)->update(['account_status' => 'suspended']);

        $this->api('GET', '/api/v1/auth/me', $token)->assertForbidden();
    }

    public function test_refresh_rotates_the_token_and_rejects_the_original(): void
    {
        $user = User::factory()->create();
        $original = $this->token($user);

        $response = $this->api('POST', '/api/v1/auth/refresh', $original)->assertOk();

        $replacement = $response->json('data.access_token');
        $this->assertNotSame($original, $replacement);
        $this->api('GET', '/api/v1/auth/me', $original)->assertUnauthorized();
        $this->api('GET', '/api/v1/auth/me', $replacement)->assertOk()->assertJsonPath('data.user_id', $user->user_id);
    }

    public function test_logout_revokes_only_the_supplied_token(): void
    {
        $first = $this->token(User::factory()->create());
        $second = $this->token(User::factory()->create());

        $this->api('POST', '/api/v1/auth/logout', $first)->assertOk();

        $this->api('GET', '/api/v1/auth/me', $first)->assertUnauthorized();
        $this->api('GET', '/api/v1/auth/me', $second)->assertOk();
    }

    public function test_session_login_still_works_and_invalid_bearer_tokens_cannot_fall_back_to_it(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user, 'web');

        $this->api('GET', '/api/me')->assertOk()->assertJsonPath('user.user_id', $user->user_id);
        $this->api('GET', '/api/v1/skill-categories')->assertOk();
        $this->api('GET', '/api/v1/skill-categories', 'invalid-token')->assertUnauthorized();
        $this->api('GET', '/api/v1/auth/me')->assertUnauthorized();
    }

    public function test_jwt_alone_does_not_authenticate_legacy_portal_endpoints(): void
    {
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('GET', '/api/me', $token)->assertUnauthorized();
        $this->api('GET', '/api/admin/accounts', $token)->assertUnauthorized();
    }

    public function test_token_login_and_rotation_do_not_require_a_portal_csrf_cookie(): void
    {
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $token = $this->token(User::factory()->create());

        $response = $this->api('POST', '/api/v1/auth/refresh', $token)->assertOk();

        $this->api('POST', '/api/v1/auth/logout', $response->json('data.access_token'))->assertOk();
    }

    public function test_password_changes_revoke_existing_tokens(): void
    {
        $user = User::factory()->create();
        $token = $this->token($user);
        $this->actingAs($user, 'web');

        $this->api('POST', '/api/account/password', data: ['current_password' => 'DemoOnly!ChangeMe2026',
            'password' => 'NewTestingPassword123', 'password_confirmation' => 'NewTestingPassword123'])->assertOk();

        $this->api('GET', '/api/v1/auth/me', $token)->assertUnauthorized();
        $replacement = $this->token($user, 'NewTestingPassword123');
        $this->api('GET', '/api/v1/auth/me', $replacement)->assertOk();
    }

    public function test_admin_suspension_and_reactivation_do_not_restore_old_tokens(): void
    {
        $user = User::factory()->create();
        $token = $this->token($user);
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'web');

        $this->api('PATCH', '/api/admin/accounts/'.$user->user_id.'/status', data: ['account_status' => 'suspended', 'reason' => 'Account under review'])->assertOk();
        $this->api('GET', '/api/v1/auth/me', $token)->assertUnauthorized();
        $this->api('PATCH', '/api/admin/accounts/'.$user->user_id.'/status', data: ['account_status' => 'active', 'reason' => 'Account review complete'])->assertOk();

        $this->api('GET', '/api/v1/auth/me', $token)->assertUnauthorized();
        $replacement = $this->token($user);
        $this->api('GET', '/api/v1/auth/me', $replacement)->assertOk()->assertJsonPath('data.user_id', $user->user_id);
    }

    public function test_login_attempts_are_throttled(): void
    {
        $user = User::factory()->create();

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'WrongPassword123'])->assertUnauthorized();
        }
        $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'WrongPassword123'])->assertTooManyRequests();
    }

    public function test_missing_signing_configuration_returns_503_without_creating_an_account(): void
    {
        config(['jwt.secret' => null]);

        $this->api('POST', '/api/v1/auth/register', data: ['full_name' => 'No Signing Key', 'email' => 'no-key@example.test',
            'contact_number' => '09123456789', 'role' => 'client', 'password' => 'TestingPassword123', 'password_confirmation' => 'TestingPassword123'])->assertServiceUnavailable();

        $this->assertDatabaseCount('users', 0);
    }

    public static function registrationRoles(): array
    {
        return [['client'], ['worker']];
    }
}
