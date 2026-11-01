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
            '/notifications', '/conversations', '/requests/1', '/requests/1/messages', '/client/address', '/client/saved-workers',
            '/client/requests', '/client/payments', '/client/payable-requests', '/worker/onboarding', '/worker/requests',
            '/worker/calendar', '/worker/reviews', '/worker/payments', '/worker/payout-account', '/worker/payouts',
            '/documents/1/download', '/profile-photos/1', '/reports']);
    }

    public function test_worker_payment_qr_only_identifies_an_owned_completed_payable_booking(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $booking = $this->booking($client, $worker, 'Completed');
        $clientToken = $this->token($client);
        $workerToken = $this->token($worker);
        $workerPath = '/api/mobile/v1/worker/requests/'.$booking->request_id.'/payment-qr';
        $clientPath = '/api/mobile/v1/client/payable-requests/'.$booking->request_id;
        $this->callApi('GET', $workerPath, $workerToken)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('value', 'hanaply://payments?requestId='.$booking->request_id.'&v=1')->assertJsonPath('currency', 'PHP');
        $this->callApi('GET', $clientPath.'?amount=1&payment_status=Paid', $clientToken)->assertOk()->assertJsonPath('request.total_amount', 500);
        $this->callApi('GET', $workerPath, $this->token($this->user('worker')))->assertNotFound();
        $this->callApi('GET', $clientPath, $this->token($this->user()))->assertNotFound();
        $this->callApi('GET', $workerPath, $clientToken)->assertForbidden();
        $this->callApi('GET', $clientPath, $workerToken)->assertForbidden();
        $booking->update(['status' => 'In Progress']);
        $this->callApi('GET', $workerPath, $workerToken)->assertUnprocessable();
        $this->callApi('GET', $clientPath, $clientToken)->assertUnprocessable();
        $booking->forceFill(['status' => 'Completed', 'quote_status' => 'Awaiting quote'])->save();
        $this->callApi('GET', $workerPath, $workerToken)->assertUnprocessable();
        $booking->forceFill(['quote_status' => 'Accepted', 'total_amount' => 0])->save();
        $this->callApi('GET', $workerPath, $workerToken)->assertUnprocessable();
        $this->assertDatabaseCount('payments', 0);
        Http::assertNothingSent();
    }

    public function test_worker_payment_qr_rejects_settled_and_historical_payment_records(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $token = $this->token($worker);
        foreach ([['Paid', 'online', 'Xendit'], ['Refunded', 'online', 'Xendit'], ['Pending', 'cash', null], ['Processing', 'online', 'PayMongo']] as [$status, $method, $provider]) {
            $job = $this->booking($client, $worker, 'Completed');
            DB::table('payments')->insert(['request_id' => $job->request_id, 'amount' => 500, 'payment_status' => $status, 'payment_method' => $method, 'payment_provider' => $provider, 'created_at' => now(), 'updated_at' => now()]);
            $this->callApi('GET', '/api/mobile/v1/worker/requests/'.$job->request_id.'/payment-qr', $token)->assertConflict();
        }
        Http::assertNothingSent();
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

    public function test_request_details_are_private_and_return_the_current_quote_and_timezone(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $job = $this->booking($client, $worker);
        $path = '/api/mobile/v1/requests/'.$job->request_id;
        foreach ([$client, $worker] as $participant) {
            $response = $this->callApi('GET', $path, $this->token($participant))->assertOk()
                ->assertJsonPath('request.worker_name', $worker->full_name)->assertJsonPath('request.client_name', $client->full_name)
                ->assertJsonPath('request.quote_status', 'Accepted')->assertJsonPath('request.submitted_rating', null);
            $this->assertStringEndsWith('+00:00', $response->json('request.scheduled_date'));
            $this->assertArrayNotHasKey('email', $response->json('request'));
            $this->assertArrayNotHasKey('password_hash', $response->json('request'));
        }
        $this->callApi('GET', $path, $this->token($this->user()))->assertNotFound();
        $this->callApi('GET', $path, $this->token($this->user('worker')))->assertNotFound();
        $this->callApi('GET', $path, $this->token($this->user('admin')))->assertForbidden();
    }

    public function test_mobile_quote_revision_and_approval_must_match_the_reviewed_version(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $job = $this->booking($client, $worker, 'Accepted');
        $job->update(['quote_status' => 'Awaiting quote', 'quote_version' => 0]);
        $workerToken = $this->token($worker);
        $clientToken = $this->token($client);
        $quotePath = '/api/mobile/v1/worker/requests/'.$job->request_id.'/quote';
        $proposal = ['quoted_amount' => 700, 'quote_notes' => 'Repair including materials', 'expected_quote_version' => 0];
        $this->callApi('PUT', $quotePath, $workerToken, $proposal)->assertOk();
        $this->callApi('PUT', $quotePath, $workerToken, $proposal)->assertUnprocessable();
        $this->callApi('PUT', $quotePath, $workerToken, array_replace($proposal, ['quoted_amount' => 800, 'expected_quote_version' => 1]))->assertOk();
        $acceptPath = '/api/mobile/v1/client/requests/'.$job->request_id.'/quote/accept';
        $this->callApi('POST', $acceptPath, $clientToken, ['quote_version' => 1])->assertUnprocessable();
        $this->callApi('GET', '/api/mobile/v1/requests/'.$job->request_id, $clientToken)->assertJsonPath('request.quote_version', 2);
        $this->callApi('POST', $acceptPath, $clientToken, ['quote_version' => 2])->assertOk();
        $this->assertDatabaseHas('service_requests', ['request_id' => $job->request_id, 'total_amount' => 800, 'quote_status' => 'Accepted']);
        $statusPath = '/api/mobile/v1/worker/requests/'.$job->request_id.'/status';
        $this->callApi('PATCH', $statusPath, $workerToken, ['status' => 'In Progress'])->assertOk();
        $this->callApi('PATCH', $statusPath, $workerToken, ['status' => 'Completed'])->assertOk();
        $this->callApi('POST', '/api/mobile/v1/client/requests/'.$job->request_id.'/review', $clientToken, ['rating_score' => 5, 'review_comment' => 'Excellent service'])->assertCreated();
        $this->callApi('GET', '/api/mobile/v1/requests/'.$job->request_id, $clientToken)->assertJsonPath('request.submitted_rating', 5);
        Http::assertNothingSent();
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

    public function test_mobile_message_retries_create_one_message_and_one_notification(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $job = $this->booking($client, $worker);
        $path = '/api/mobile/v1/requests/'.$job->request_id.'/messages';
        $token = $this->token($client);
        $body = ['body' => 'Please confirm our appointment.', 'client_message_id' => 'e268170a-afbc-4ca4-b22e-05b42b8329a3'];
        $id = $this->callApi('POST', $path, $token, $body)->assertCreated()->json('data.message_id');
        $this->callApi('POST', $path, $token, $body)->assertOk()->assertJsonPath('data.message_id', $id);
        $this->assertDatabaseCount('booking_messages', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertDatabaseHas('notifications', ['user_id' => $worker->user_id, 'notification_type' => 'message', 'is_read' => false]);
        $this->callApi('POST', $path, $token, array_replace($body, ['body' => 'Different text']))->assertConflict();
        $this->callApi('POST', $path, $token, array_replace($body, ['client_message_id' => 'not-a-uuid']))->assertUnprocessable();
        $this->callApi('POST', $path, $this->token($this->user()), $body)->assertForbidden();
        $this->callApi('GET', $path, $this->token($worker))->assertJsonPath('data.0.sender_id', $client->user_id);
        $this->callApi('POST', $path, $this->token($worker), $body)->assertCreated();
        $other = $this->booking($client, $worker);
        $this->callApi('POST', '/api/mobile/v1/requests/'.$other->request_id.'/messages', $token, $body)->assertCreated();
        $this->assertDatabaseCount('booking_messages', 3);
        Http::assertNothingSent();
    }

    public function test_mobile_read_acknowledgement_preserves_later_and_other_notifications(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $job = $this->booking($client, $worker);
        $clientToken = $this->token($client);
        $workerToken = $this->token($worker);
        $path = '/api/mobile/v1/requests/'.$job->request_id.'/messages';
        $this->callApi('POST', $path, $workerToken, ['body' => 'First message'])->assertCreated();
        $cutoff = $this->callApi('GET', $path, $clientToken)->assertOk()->json('read_through_notification_id');
        $this->callApi('POST', $path, $workerToken, ['body' => 'Later message'])->assertCreated();
        $this->callApi('POST', $path, $clientToken, ['body' => 'Reply to Worker'])->assertCreated();
        $this->callApi('PATCH', $path.'/read', $clientToken, ['through_notification_id' => $cutoff])->assertOk();
        $this->callApi('GET', '/api/mobile/v1/notifications', $clientToken)->assertJsonPath('unread_count', 1);
        $this->callApi('GET', '/api/mobile/v1/notifications', $workerToken)->assertJsonPath('unread_count', 1);
        $this->assertDatabaseHas('notifications', ['notification_id' => $cutoff, 'is_read' => true]);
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

    public function test_native_payment_tables_have_stable_ten_row_pages_and_preserve_web_defaults(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        for ($index = 0; $index < 11; $index++) {
            $this->booking($client, $worker, 'Completed');
        }
        $this->booking($this->user(), $this->user('worker'), 'Completed');
        $clientToken = $this->token($client);
        $workerToken = $this->token($worker);
        foreach ([['client', $clientToken], ['worker', $workerToken]] as [$role, $token]) {
            $path = '/api/mobile/v1/'.$role.'/payments';
            $first = $this->callApi('GET', $path.'?per_page=10', $token)->assertOk()->assertHeaderContains('Cache-Control', 'no-store')->assertJsonPath('total', 11)->assertJsonCount(10, 'data')->json('data');
            $last = $this->callApi('GET', $path.'?per_page=10&page=2', $token)->assertOk()->assertJsonCount(1, 'data')->json('data.0.request_id');
            $this->assertNotContains($last, array_column($first, 'request_id'));
            $this->callApi('GET', $path, $token)->assertOk()->assertJsonPath('per_page', 20);
            $this->callApi('GET', $path.'?per_page=51', $token)->assertUnprocessable();
        }
        $this->callApi('GET', '/api/mobile/v1/client/payable-requests', $clientToken)->assertOk()->assertHeaderContains('Cache-Control', 'no-store')->assertJsonCount(10, 'data');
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

    public function test_mobile_profile_edits_reject_stale_snapshots(): void
    {
        $worker = $this->user('worker');
        $category = SkillCategory::factory()->create();
        $token = $this->token($worker);
        $path = '/api/mobile/v1/worker/onboarding';
        $revision = $this->callApi('GET', $path, $token)->assertOk()->assertHeaderContains('Cache-Control', 'no-store')->json('profile_revision');
        $body = ['bio' => 'Local electrical repairs', 'base_rate' => 700, 'operating_radius_km' => 10, 'years_experience' => 2,
            'latitude' => 12.75, 'longitude' => 121.49, 'skills' => [$category->category_id], 'expected_revision' => $revision];
        $this->callApi('PUT', $path, $token, $body)->assertOk();
        $this->callApi('PUT', $path, $token, array_replace($body, ['base_rate' => 900]))->assertConflict();
        $latest = $this->callApi('GET', $path, $token)->assertOk()->assertJsonPath('worker.base_rate', '700.00')->assertJsonPath('worker.is_available', false)->json('profile_revision');
        $this->assertNotSame($revision, $latest);
        $this->callApi('PUT', $path, $token, array_replace($body, ['expected_revision' => $latest, 'latitude' => 91]))->assertUnprocessable();
    }

    public function test_native_account_edits_preserve_service_details_and_reject_stale_changes(): void
    {
        $worker = $this->user('worker');
        $token = $this->token($worker);
        $path = '/api/mobile/v1/account/profile';
        $revision = $this->callApi('GET', $path, $token)->assertOk()->assertHeaderContains('Cache-Control', 'no-store')->json('profile_revision');
        $body = ['full_name' => $worker->full_name, 'contact_number' => '09123456789', 'expected_revision' => $revision];
        $this->callApi('PATCH', $path, $token, $body)->assertOk();
        $this->assertSame('Verified', $worker->workerProfile->fresh()->verification_status);
        $this->callApi('PATCH', $path, $token, array_replace($body, ['full_name' => 'Stale Name']))->assertConflict();
        $latest = $this->callApi('GET', $path, $token)->json('profile_revision');
        $this->callApi('PATCH', $path, $token, array_replace($body, ['full_name' => 'Reviewed New Name', 'expected_revision' => $latest]))->assertOk();
        $this->assertSame('Pending', $worker->workerProfile->fresh()->verification_status);
        $this->assertFalse($worker->workerProfile->fresh()->is_available);
        $this->assertEquals(500, $worker->workerProfile->fresh()->base_rate);
    }

    public function test_native_address_and_working_hours_forms_reject_stale_saves(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $clientToken = $this->token($client);
        $workerToken = $this->token($worker);
        $addressPath = '/api/mobile/v1/client/address';
        $revision = $this->callApi('GET', $addressPath, $clientToken)->json('address_revision');
        $body = ['address_details' => 'Test street', 'barangay' => 'Anilao', 'municipality' => 'Bongabong', 'province' => 'Oriental Mindoro', 'latitude' => 0, 'longitude' => 0, 'expected_revision' => $revision];
        $this->callApi('PUT', $addressPath, $clientToken, $body)->assertOk();
        $this->callApi('PUT', $addressPath, $clientToken, array_replace($body, ['address_details' => 'Stale address']))->assertConflict();
        $this->callApi('GET', $addressPath, $clientToken)->assertJsonPath('location.address_details', 'Test street');
        $calendar = '/api/mobile/v1/worker/calendar?month=2026-11';
        $revision = $this->callApi('GET', $calendar, $workerToken)->json('availability_revision');
        $hours = ['availability' => [['day_of_week' => 1, 'start_time' => '08:00', 'end_time' => '17:00']], 'expected_revision' => $revision];
        $this->callApi('PUT', '/api/mobile/v1/worker/schedule', $workerToken, $hours)->assertOk();
        $this->callApi('PUT', '/api/mobile/v1/worker/schedule', $workerToken, ['availability' => [], 'expected_revision' => $revision])->assertConflict();
        $this->callApi('GET', $calendar, $workerToken)->assertJsonCount(1, 'availability');
        $this->callApi('PUT', '/api/mobile/v1/worker/schedule', $workerToken, ['availability' => [['day_of_week' => 2, 'start_time' => '08:00', 'end_time' => '17:00', 'worker_id' => 999]]])->assertUnprocessable();
        $this->callApi('GET', $calendar, $workerToken)->assertJsonCount(1, 'availability');
        $job = $this->booking($client, $worker);
        $job->update(['scheduled_date' => '2026-10-31 16:15:00']);
        $this->callApi('GET', $calendar, $workerToken)->assertJsonCount(1, 'jobs')->assertJsonPath('jobs.0.request_id', $job->request_id);
        $this->callApi('GET', '/api/mobile/v1/worker/calendar?month=2026-10', $workerToken)->assertJsonCount(0, 'jobs');
    }

    public function test_native_password_change_revokes_current_and_other_tokens(): void
    {
        $client = $this->user();
        $first = $this->token($client);
        $second = $this->token($client);
        $this->callApi('POST', '/api/mobile/v1/account/password', $first, ['current_password' => 'incorrect', 'password' => 'Replacement-password-123!', 'password_confirmation' => 'Replacement-password-123!'])->assertUnprocessable();
        $this->callApi('POST', '/api/mobile/v1/account/password', $first, ['current_password' => $this->password, 'password' => 'Replacement-password-123!', 'password_confirmation' => 'Replacement-password-123!'])->assertOk();
        foreach ([$first, $second] as $token) {
            $this->callApi('GET', '/api/mobile/v1/account/profile', $token)->assertUnauthorized();
        }
        $this->callApi('POST', '/api/v1/auth/login', body: ['email' => $client->email, 'password' => $this->password])->assertUnauthorized();
        $this->callApi('POST', '/api/v1/auth/login', body: ['email' => $client->email, 'password' => 'Replacement-password-123!'])->assertOk();
    }

    public function test_native_reviews_and_support_history_are_private_and_paginated(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $admin = $this->user('admin');
        $outsider = $this->user('worker');
        $clientToken = $this->token($client);
        $workerToken = $this->token($worker);
        for ($index = 0; $index < 11; $index++) {
            $job = $this->booking($client, $worker, 'Completed');
            DB::table('ratings_reviews')->insert(['request_id' => $job->request_id, 'client_id' => $job->client_id, 'worker_id' => $job->worker_id, 'rating_score' => 4, 'review_comment' => 'Mobile review', 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->callApi('GET', '/api/mobile/v1/worker/reviews?per_page=10', $workerToken)->assertOk()->assertJsonPath('total', 11)->assertJsonCount(10, 'data');
        $this->callApi('GET', '/api/mobile/v1/worker/reviews?per_page=10&page=2', $workerToken)->assertJsonCount(1, 'data');
        $this->callApi('GET', '/api/mobile/v1/worker/reviews?per_page=10', $this->token($outsider))->assertJsonCount(0, 'data');
        $this->callApi('GET', '/api/mobile/v1/worker/reviews', $clientToken)->assertForbidden();
        $body = ['request_id' => $job->request_id, 'report_category' => 'Service issue', 'description' => 'Please review the service provided.'];
        $this->callApi('POST', '/api/mobile/v1/reports', $this->token($outsider), $body)->assertNotFound();
        $this->callApi('POST', '/api/mobile/v1/reports', $clientToken, $body)->assertCreated();
        $this->callApi('GET', '/api/mobile/v1/reports', $clientToken)->assertJsonCount(1, 'data');
        $this->callApi('GET', '/api/mobile/v1/reports', $workerToken)->assertJsonCount(0, 'data');
        $this->assertSame(1, DB::table('notifications')->where('user_id', $admin->user_id)->where('notification_type', 'support')->count());
    }

    public function test_a_failed_support_notification_does_not_leave_a_partial_report(): void
    {
        $client = $this->user();
        $worker = $this->user('worker');
        $this->user('admin');
        $job = $this->booking($client, $worker);
        $token = $this->token($client);
        DB::statement("CREATE TRIGGER reject_support BEFORE INSERT ON notifications WHEN NEW.notification_type = 'support' BEGIN SELECT RAISE(ABORT, 'simulated notification failure'); END");
        $this->callApi('POST', '/api/mobile/v1/reports', $token, ['request_id' => $job->request_id, 'report_category' => 'Other', 'description' => 'Please review this service issue.'])->assertStatus(500);
        $this->assertDatabaseCount('reports', 0);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_mobile_document_retries_preserve_admin_decisions_and_private_files(): void
    {
        Storage::fake('local');
        $this->user('admin');
        $worker = $this->user('worker');
        $token = $this->token($worker);
        $uploadId = '0926e4b7-583d-49cc-bf89-47fc1a1307fe';
        $upload = function (string $contents = "%PDF-1.4\nIdentity document\n%%EOF\n") use ($token, $uploadId): TestResponse {
            Auth::setDefaultDriver('web');

            return $this->withHeaders(['Authorization' => 'Bearer '.$token, 'Accept' => 'application/json'])->post('/api/mobile/v1/worker/documents', [
                'document_type' => 'Government ID', 'client_upload_id' => $uploadId, 'file' => UploadedFile::fake()->createWithContent('identity.pdf', $contents)]);
        };
        $id = $upload()->assertCreated()->json('document_id');
        $worker->workerProfile()->update(['verification_status' => 'Verified', 'is_available' => true]);
        DB::table('worker_documents')->where('document_id', $id)->update(['review_status' => 'Approved']);
        $upload()->assertOk()->assertJsonPath('document_id', $id);
        $upload("%PDF-1.4\nDifferent document\n%%EOF\n")->assertConflict();
        $this->assertDatabaseCount('worker_documents', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertCount(1, Storage::disk('local')->allFiles());
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->workerProfile->worker_id, 'verification_status' => 'Verified', 'is_available' => true]);
        $response = $this->callApi('GET', '/api/mobile/v1/worker/onboarding', $token)->assertOk();
        foreach (['file_path', 'upload_sha256', 'client_upload_id'] as $field) {
            $this->assertArrayNotHasKey($field, $response->json('documents.0'));
        }
        $this->callApi('GET', '/api/mobile/v1/documents/'.$id.'/download', $this->token($this->user('worker')))->assertForbidden();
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
