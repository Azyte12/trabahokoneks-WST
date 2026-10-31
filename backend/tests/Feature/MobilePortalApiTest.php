<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MobilePortalApiTest extends TestCase
{
    private string $password = 'Mobile-password-123!';

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('mobile-test-signing-key-', 4), 'jwt.ttl' => 60,
            'jwt.blacklist_enabled' => true, 'jwt.blacklist_grace_period' => 0]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Http::preventStrayRequests();
    }

    private function user(string $role = 'client'): User
    {
        $user = User::factory()->create(['role' => $role, 'password_hash' => Hash::make($this->password)]);
        if ($role === 'client') {
            $user->clientProfile()->create();
        } elseif ($role === 'worker') {
            WorkerProfile::factory()->for($user, 'user')->create(['verification_status' => 'Verified', 'is_available' => true, 'base_rate' => 500]);
        }

        return $user;
    }

    private function callApi(string $method, string $path, ?string $token = null, array $body = []): TestResponse
    {
        Auth::setDefaultDriver('web');

        return $this->json($method, $path, $body, $token ? ['Authorization' => 'Bearer '.$token] : []);
    }

    private function token(User $user): string
    {
        return $this->callApi('POST', '/api/v1/auth/login', body: ['email' => $user->email, 'password' => $this->password])
            ->assertOk()->json('data.access_token');
    }

    private function booking(User $client, User $worker, string $status = 'Pending'): ServiceRequest
    {
        return ServiceRequest::factory()->create(['client_id' => $client->clientProfile->client_id, 'worker_id' => $worker->workerProfile->worker_id,
            'category_id' => SkillCategory::factory()->create()->category_id, 'job_description' => 'Mobile test service request', 'service_address' => 'Bongabong',
            'scheduled_date' => now()->addDays(2), 'status' => $status, 'quote_status' => 'Accepted', 'total_amount' => 500]);
    }

    #[DataProvider('protectedPaths')]
    public function test_mobile_routes_require_a_bearer_token(string $path): void
    {
        $this->callApi('GET', '/api/mobile/v1'.$path)->assertUnauthorized();
        Http::assertNothingSent();
    }

    public static function protectedPaths(): array
    {
        return array_map(fn (string $path): array => [$path], ['/account/profile', '/workers', '/portal/overview',
            '/notifications', '/conversations', '/requests/1/messages', '/client/address', '/client/saved-workers',
            '/client/requests', '/client/payments', '/client/payable-requests', '/worker/onboarding', '/worker/requests',
            '/worker/calendar', '/worker/reviews', '/worker/payments', '/worker/payout-account', '/worker/payouts',
            '/documents/1/download', '/profile-photos/1', '/reports']);
    }

    public function test_mobile_tokens_do_not_change_the_existing_portal_session_contract(): void
    {
        $client = $this->user();
        $token = $this->token($client);
        $this->callApi('GET', '/api/mobile/v1/account/profile', $token)->assertOk()->assertJsonPath('user.user_id', $client->user_id);
        $this->callApi('GET', '/api/me', $token)->assertUnauthorized();
        $this->actingAs($client, 'web')->getJson('/api/me')->assertOk();
        $this->callApi('GET', '/api/mobile/v1/account/profile')->assertUnauthorized();
        $this->callApi('GET', '/api/mobile/v1/account/profile', 'invalid-token')->assertUnauthorized();
        $this->callApi('GET', '/api/mobile/v1/account/profile?token='.urlencode($token))->assertUnauthorized();
    }

    public function test_clients_reuse_directory_rankings_and_cannot_access_worker_or_admin_operations(): void
    {
        $client = $this->user();
        $this->user('worker');
        $token = $this->token($client);
        $mobile = $this->callApi('GET', '/api/mobile/v1/workers', $token)->assertOk()->json();
        $web = $this->actingAs($client, 'web')->getJson('/api/workers')->assertOk()->json();
        $this->assertSame($web['data'], $mobile['data']);
        $this->assertSame($web['ranking'], $mobile['ranking']);
        $this->callApi('GET', '/api/mobile/v1/worker/requests', $token)->assertForbidden();
        $this->callApi('GET', '/api/mobile/v1/worker/payout-account', $token)->assertForbidden();
        $this->callApi('GET', '/api/mobile/v1/admin/accounts', $token)->assertNotFound();
        $this->callApi('GET', '/api/mobile/v1/account/profile', $this->token($this->user('admin')))->assertForbidden();
    }

    public function test_native_booking_is_visible_to_its_worker_and_other_accounts_cannot_change_it(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $category = SkillCategory::factory()->create();
        $worker->workerProfile->skillCategories()->attach($category);
        $clientToken = $this->token($client);
        $workerToken = $this->token($worker);
        $id = $this->callApi('POST', '/api/mobile/v1/client/requests', $clientToken, [
            'worker_id' => $worker->workerProfile->worker_id, 'category_id' => $category->category_id, 'scheduled_date' => now()->addDays(2)->toIso8601String(),
            'service_address' => 'Barangay Anilao, Bongabong', 'job_description' => 'Repair the kitchen electrical outlet',
        ])->assertCreated()->json('request_id');
        $this->callApi('GET', '/api/mobile/v1/worker/requests', $workerToken)->assertOk()->assertJsonPath('data.0.request_id', $id);
        $this->callApi('PATCH', '/api/mobile/v1/worker/requests/'.$id.'/status', $this->token($this->user('worker')), ['status' => 'Accepted'])->assertForbidden();
        $this->callApi('POST', '/api/mobile/v1/client/requests/'.$id.'/cancel', $this->token($this->user()))->assertForbidden();
        $this->callApi('PATCH', '/api/mobile/v1/worker/requests/'.$id.'/status', $workerToken, ['status' => 'Accepted'])->assertOk();
        $this->assertDatabaseHas('service_requests', ['request_id' => $id, 'status' => 'Accepted', 'quote_status' => 'Awaiting quote']);
        $this->callApi('PATCH', '/api/mobile/v1/worker/requests/'.$id.'/status', $workerToken, ['status' => 'In Progress'])->assertUnprocessable();
        Http::assertNothingSent();
    }

    public function test_bearer_mutations_work_without_csrf_while_portal_cookie_mutations_remain_protected(): void
    {
        $client = $this->user();
        $token = $this->token($client);
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $body = ['full_name' => 'Mobile Client', 'contact_number' => '09123456789'];
        $this->callApi('PATCH', '/api/mobile/v1/account/profile', $token, $body)->assertOk();
        $this->actingAs($client, 'web')->patchJson('/api/account/profile', $body)->assertStatus(419);
        $this->assertDatabaseHas('users', ['user_id' => $client->user_id, 'full_name' => 'Mobile Client']);
    }

    public function test_messages_are_shared_between_mobile_and_web_and_stay_private(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $booking = $this->booking($client, $worker);
        $path = '/api/mobile/v1/requests/'.$booking->request_id.'/messages';
        $this->callApi('POST', $path, $this->token($client), ['body' => 'Can you confirm the appointment?'])->assertCreated();
        $this->callApi('GET', $path, $this->token($worker))->assertOk()->assertJsonPath('data.0.body', 'Can you confirm the appointment?');
        $this->callApi('GET', $path, $this->token($this->user()))->assertForbidden();
        $this->actingAs($worker, 'web')->getJson('/api/requests/'.$booking->request_id.'/messages')->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseCount('booking_messages', 1);
    }

    public function test_private_photos_use_mobile_routes_and_tokens_and_never_expose_storage_paths(): void
    {
        Storage::fake('local');
        $worker = $this->user('worker');
        $path = UploadedFile::fake()->image('profile.png')->store('profile-photos', 'local');
        $worker->forceFill(['profile_photo_path' => $path])->save();
        $token = $this->token($worker);
        $url = $this->callApi('GET', '/api/mobile/v1/account/profile', $token)->assertOk()->assertJsonMissingPath('user.profile_photo_path')->json('user.avatar_url');
        $this->assertStringContainsString('/api/mobile/v1/profile-photos/'.$worker->user_id, $url);
        $this->callApi('GET', parse_url($url, PHP_URL_PATH), $token)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->callApi('GET', parse_url($url, PHP_URL_PATH))->assertUnauthorized();
        $clientToken = $this->token($this->user());
        $directory = $this->callApi('GET', '/api/mobile/v1/workers', $clientToken)->assertOk()->json('data.0');
        $this->assertStringContainsString('/api/mobile/v1/profile-photos/', $directory['avatar_url']);
        $this->assertArrayNotHasKey('email', $directory);
        $this->assertArrayNotHasKey('profile_photo_path', $directory);
    }

    public function test_saved_workers_persist_between_mobile_and_web(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $token = $this->token($client);
        $id = $worker->workerProfile->worker_id;
        $this->callApi('PUT', '/api/mobile/v1/client/saved-workers/'.$id, $token)->assertOk();
        $this->actingAs($client, 'web')->getJson('/api/client/saved-workers')->assertOk()->assertJsonPath('worker_ids.0', $id);
        $this->callApi('DELETE', '/api/mobile/v1/client/saved-workers/'.$id, $token)->assertOk();
        $this->callApi('GET', '/api/mobile/v1/client/saved-workers', $token)->assertJsonCount(0, 'worker_ids');
    }

    public function test_mobile_payments_are_owner_scoped_and_cannot_trust_browser_payment_status(): void
    {
        config(['xendit.secret_key' => 'xnd_development_test', 'xendit.livemode' => false]);
        $client = $this->user();
        $worker = $this->user('worker');
        $job = $this->booking($client, $worker, 'Completed');
        $token = $this->token($client);
        $this->callApi('GET', '/api/mobile/v1/client/payable-requests', $token)->assertOk()->assertJsonPath('data.0.request_id', $job->request_id);
        $this->callApi('GET', '/api/mobile/v1/client/payable-requests', $this->token($this->user()))->assertJsonCount(0, 'data');
        $this->callApi('POST', '/api/mobile/v1/client/requests/'.$job->request_id.'/payment-status', $token, ['payment_status' => 'Paid'])
            ->assertOk()->assertJsonPath('payment_status', 'Pending');
        $this->callApi('POST', '/api/mobile/v1/client/requests/'.$job->request_id.'/checkout', $this->token($this->user()))->assertNotFound();
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseCount('payment_transactions', 0);
        Http::assertNothingSent();
    }

    public function test_worker_account_setup_and_unverified_availability_rules_are_shared_with_web(): void
    {
        $worker = $this->user('worker');
        $token = $this->token($worker);
        $this->callApi('GET', '/api/mobile/v1/worker/onboarding', $token)->assertOk();
        $this->callApi('PUT', '/api/mobile/v1/worker/payout-account', $token, ['account_name' => 'Alice Worker', 'account_number' => '09123456789',
            'street_line_1' => 'Barangay Anilao', 'city' => 'Bongabong', 'revision' => 0, 'current_password' => $this->password])->assertOk()->assertJsonPath('account.verification_status', 'Pending');
        $this->actingAs($worker, 'web')->getJson('/api/worker/payout-account')->assertJsonPath('account.masked_number', '*******6789');
        $worker->workerProfile()->update(['verification_status' => 'Pending', 'is_available' => false]);
        $this->callApi('PATCH', '/api/mobile/v1/worker/availability', $token, ['is_available' => true])->assertUnprocessable();
        $this->callApi('GET', '/api/mobile/v1/client/requests', $token)->assertForbidden();
        $this->assertDatabaseCount('worker_payout_attempts', 0);
    }

    public function test_logout_password_change_and_suspension_revoke_mobile_access(): void
    {
        $client = $this->user();
        $token = $this->token($client);
        $this->callApi('POST', '/api/mobile/v1/account/password', $token, ['current_password' => $this->password,
            'password' => 'New-mobile-password-123!', 'password_confirmation' => 'New-mobile-password-123!'])->assertOk();
        $this->callApi('GET', '/api/mobile/v1/account/profile', $token)->assertUnauthorized();
        $worker = $this->user('worker');
        $workerToken = $this->token($worker);
        $this->callApi('POST', '/api/v1/auth/logout', $workerToken)->assertOk();
        $this->callApi('GET', '/api/mobile/v1/worker/onboarding', $workerToken)->assertUnauthorized();
        $nextToken = $this->token($worker);
        DB::table('users')->where('user_id', $worker->user_id)->update(['account_status' => 'suspended']);
        $this->callApi('GET', '/api/mobile/v1/worker/onboarding', $nextToken)->assertForbidden();
    }
}
