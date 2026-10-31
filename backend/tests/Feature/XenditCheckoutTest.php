<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as ProviderRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class XenditCheckoutTest extends TestCase
{
    private User $client;

    private int $requestId;

    private string $sessionId = 'ps-11111111-1111-4111-8111-111111111111';

    private string $paymentId = 'py-11111111-1111-4111-8111-111111111111';

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'xendit.secret_key' => 'xnd_development_fake', 'xendit.webhook_token' => 'test-webhook', 'xendit.livemode' => false,
            'xendit.frontend_url' => 'http://localhost:3000']);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Http::preventStrayRequests();
        $this->client = User::factory()->create();
        $worker = User::factory()->create(['role' => 'worker'])->workerProfile()->create();
        $job = ServiceRequest::factory()->create(['client_id' => $this->client->clientProfile()->create()->client_id,
            'worker_id' => $worker->worker_id, 'category_id' => SkillCategory::factory()->create()->category_id,
            'job_description' => 'Sandbox service', 'service_address' => 'Bongabong', 'scheduled_date' => now(),
            'status' => 'Completed', 'quote_status' => 'Accepted', 'total_amount' => 500]);
        $this->requestId = $job->request_id;
        $this->actingAs($this->client);
    }

    private function path(string $action): string
    {
        return '/api/client/requests/'.$this->requestId.'/'.$action;
    }

    private function providerSession(string $status = 'ACTIVE'): array
    {
        $checkout = DB::table('payment_checkouts')->latest('id')->first();

        return ['payment_session_id' => $this->sessionId, 'reference_id' => $checkout->reference_number,
            'business_id' => 'business_test', 'session_type' => 'PAY', 'mode' => 'PAYMENT_LINK',
            'currency' => 'PHP', 'country' => 'PH', 'amount' => 500, 'status' => $status,
            'payment_link_url' => 'https://checkout-staging.xendit.co/sessions/'.$this->sessionId,
            'payment_id' => $status === 'COMPLETED' ? $this->paymentId : null, 'payment_request_id' => 'pr-original-request'];
    }

    private function payment(): array
    {
        return ['payment_id' => $this->paymentId, 'business_id' => 'business_test', 'type' => 'PAY',
            'payment_request_id' => 'pr-original-request', 'currency' => 'PHP', 'country' => 'PH',
            'status' => 'SUCCEEDED', 'request_amount' => 500,
            'captures' => [['capture_id' => 'cap-original', 'capture_amount' => 500, 'capture_timestamp' => '2026-10-25T10:00:00Z']]];
    }

    private function provider(string $status = 'ACTIVE', array $sessionChanges = [], array $proofChanges = []): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake(function (ProviderRequest $request) use ($status, $sessionChanges, $proofChanges) {
            if (str_contains($request->url(), '/v3/payments/')) {
                $proof = $this->payment();
                foreach ($proofChanges as $field => $value) {
                    data_set($proof, $field, $value);
                }

                return Http::response($proof);
            }
            $session = $this->providerSession($request->method() === 'POST' ? 'ACTIVE' : $status);
            foreach ($sessionChanges as $field => $value) {
                data_set($session, $field, $value);
            }

            return Http::response($session, $request->method() === 'POST' ? 201 : 200);
        });
    }

    private function create(): void
    {
        $this->provider();
        $this->postJson($this->path('checkout'))->assertOk();
    }

    public function test_checkout_uses_pesos_reuses_verified_session_and_never_accepts_browser_amount(): void
    {
        $this->provider();
        $this->postJson($this->path('checkout'), ['amount' => 1, 'payment_status' => 'Paid'])->assertOk();
        $this->postJson($this->path('checkout'))->assertOk();
        Http::assertSentCount(2);
        Http::assertSent(fn (ProviderRequest $request): bool => $request->method() === 'POST'
            && $request->url() === 'https://api.xendit.co/sessions' && $request['amount'] === 500.0
            && $request['session_type'] === 'PAY' && $request['mode'] === 'PAYMENT_LINK'
            && ! isset($request['success_return_url']));
        $this->assertDatabaseCount('payment_checkouts', 1);
        $this->assertDatabaseHas('payments', ['payment_provider' => 'Xendit', 'payment_status' => 'Processing']);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_verified_webhooks_and_repeated_refresh_confirm_exactly_one_payment_and_two_notifications(): void
    {
        $this->create();
        $this->provider('COMPLETED');
        $event = ['event' => 'payment_session.completed', 'data' => ['payment_session_id' => $this->sessionId]];
        $this->postJson('/api/webhooks/xendit', $event, ['x-callback-token' => 'test-webhook'])->assertOk();
        $this->postJson('/api/webhooks/xendit', $event, ['x-callback-token' => 'test-webhook'])->assertOk();
        $this->postJson($this->path('payment-status'))->assertOk()->assertJsonPath('payment_status', 'Paid');
        Http::assertSentCount(2);
        $this->assertDatabaseHas('payment_checkouts', ['status' => 'paid', 'provider_payment_id' => $this->paymentId]);
        $this->assertDatabaseHas('payments', ['payment_status' => 'Paid', 'paid_at' => '2026-10-25 10:00:00']);
        $this->assertDatabaseCount('payment_transactions', 1);
        $this->assertDatabaseCount('notifications', 2);
    }

    public function test_refresh_recovers_missed_webhook_and_records_the_client_actor(): void
    {
        $this->create();
        $this->provider('COMPLETED');
        $this->postJson($this->path('payment-status'))->assertOk()->assertJsonPath('payment_status', 'Paid');
        $this->assertDatabaseHas('payment_transactions', ['recorded_by' => $this->client->user_id, 'provider_response_reference' => $this->sessionId]);
        $this->postJson($this->path('checkout'))->assertConflict();
    }

    public function test_redirects_and_authenticated_but_unconfirmed_callbacks_cannot_mark_paid(): void
    {
        $this->create();
        $this->provider();
        $this->postJson($this->path('payment-status'), ['checkout' => 'returned', 'payment_status' => 'Paid'])->assertOk()->assertJsonPath('payment_status', 'Processing');
        $this->postJson('/api/webhooks/xendit', ['event' => 'payment_session.completed',
            'data' => ['payment_session_id' => $this->sessionId, 'status' => 'COMPLETED', 'payment_id' => $this->paymentId]], ['x-callback-token' => 'test-webhook'])->assertOk();
        $this->assertDatabaseCount('payment_transactions', 0);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_missing_invalid_tokens_and_live_events_are_rejected_before_provider_calls(): void
    {
        $event = ['event' => 'payment_session.completed', 'data' => ['payment_session_id' => $this->sessionId]];
        $this->postJson('/api/webhooks/xendit', $event)->assertUnauthorized();
        $this->postJson('/api/webhooks/xendit', $event, ['x-callback-token' => 'wrong'])->assertUnauthorized();
        $this->postJson('/api/webhooks/xendit', $event + ['livemode' => true], ['x-callback-token' => 'test-webhook'])->assertStatus(400);
        config(['xendit.webhook_token' => '']);
        $this->postJson('/api/webhooks/xendit', $event)->assertStatus(503);
        Http::assertNothingSent();
    }

    #[DataProvider('sessionMismatches')]
    public function test_mismatched_checkout_responses_cannot_confirm_payment(string $field, mixed $value): void
    {
        $this->create();
        $this->provider('COMPLETED', [$field => $value]);
        $this->postJson($this->path('payment-status'))->assertStatus(502);
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseCount('payment_transactions', 0);
        $this->assertDatabaseCount('notifications', 0);
    }

    public static function sessionMismatches(): array
    {
        return [['payment_session_id', 'ps-different-session'], ['reference_id', 'other-reference'], ['business_id', 'other_business'],
            ['amount', 499.99], ['amount', '500'], ['currency', 'USD'], ['country', 'SG'], ['livemode', true],
            ['session_type', 'SAVE'], ['status', 'unknown'], ['payment_id', null], ['mode', 'COMPONENTS']];
    }

    #[DataProvider('proofMismatches')]
    public function test_completed_session_alone_is_insufficient_without_matching_captured_payment(string $field, mixed $value): void
    {
        $this->create();
        $this->provider('COMPLETED', [], [$field => $value]);
        $this->postJson($this->path('payment-status'))->assertStatus(502);
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseHas('payment_checkouts', ['status' => 'active']);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public static function proofMismatches(): array
    {
        return [['payment_id', 'py-other-payment'], ['business_id', 'other_business'], ['payment_request_id', 'pr-other'],
            ['status', 'PENDING'], ['type', 'REFUND'], ['currency', 'USD'], ['country', 'SG'], ['request_amount', 1],
            ['request_amount', '500'], ['captures', []], ['captures.0.capture_amount', 499.99], ['livemode', true]];
    }

    public function test_expiry_allows_new_checkout_but_does_not_erase_the_original_record(): void
    {
        $this->create();
        $this->provider('EXPIRED');
        $this->postJson($this->path('payment-status'))->assertOk()->assertJsonPath('payment_status', 'Pending');
        $this->assertDatabaseHas('payment_checkouts', ['session_id' => $this->sessionId, 'status' => 'expired']);
        $this->sessionId = 'ps-22222222-2222-4222-8222-222222222222';
        $this->postJson($this->path('checkout'))->assertOk();
        $this->assertDatabaseCount('payment_checkouts', 2);
    }

    public function test_creation_timeout_and_server_errors_block_duplicate_checkout_creation(): void
    {
        Http::fake(['api.xendit.co/*' => Http::failedConnection()]);
        $this->postJson($this->path('checkout'))->assertStatus(502);
        $this->postJson($this->path('checkout'))->assertConflict();
        $this->assertDatabaseHas('payment_checkouts', ['status' => 'creating', 'session_id' => null]);
        $this->assertDatabaseCount('payment_checkouts', 1);
        Http::assertSentCount(1);
    }

    public function test_definite_validation_rejection_can_be_retried(): void
    {
        Http::fake(['api.xendit.co/*' => Http::response(['error_code' => 'API_VALIDATION_ERROR'], 400)]);
        $this->postJson($this->path('checkout'))->assertStatus(502);
        $this->assertDatabaseHas('payment_checkouts', ['status' => 'failed']);
        $this->provider();
        $this->postJson($this->path('checkout'))->assertOk();
        $this->assertDatabaseCount('payment_checkouts', 2);
    }

    public function test_non_sandbox_checkout_links_are_rejected_without_releasing_uncertain_attempt(): void
    {
        $this->provider(sessionChanges: ['payment_link_url' => 'https://checkout.xendit.co/live']);
        $this->postJson($this->path('checkout'))->assertStatus(502);
        $this->postJson($this->path('checkout'))->assertConflict();
        $this->assertDatabaseCount('payment_checkouts', 1);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_account_ownership_roles_quote_and_live_guards_preserve_booking(): void
    {
        $this->actingAs(User::factory()->create())->postJson($this->path('checkout'))->assertForbidden();
        $other = User::factory()->create();
        $other->clientProfile()->create();
        $this->actingAs($other)->postJson($this->path('payment-status'))->assertNotFound();
        $worker = User::factory()->create(['role' => 'worker']);
        $this->actingAs($worker)->postJson($this->path('checkout'))->assertForbidden();
        $this->actingAs($this->client);
        config(['xendit.livemode' => true]);
        $this->postJson($this->path('checkout'))->assertStatus(503);
        config(['xendit.livemode' => false, 'xendit.secret_key' => 'xnd_production_forbidden']);
        $this->postJson($this->path('checkout'))->assertStatus(503);
        config(['xendit.secret_key' => 'xnd_development_fake']);
        DB::table('service_requests')->where('request_id', $this->requestId)->update(['quote_status' => 'Proposed']);
        $this->postJson($this->path('checkout'))->assertUnprocessable();
        DB::table('service_requests')->where('request_id', $this->requestId)->update(['quote_status' => 'Accepted', 'total_amount' => 0]);
        $this->postJson($this->path('checkout'))->assertUnprocessable();
        DB::table('service_requests')->where('request_id', $this->requestId)->update(['total_amount' => 500, 'status' => 'Accepted']);
        $this->postJson($this->path('checkout'))->assertUnprocessable();
        $this->assertDatabaseCount('payments', 0);
        Http::assertNothingSent();
    }

    public function test_historical_paid_records_are_preserved_and_unresolved_old_checkouts_cannot_be_recharged(): void
    {
        $id = DB::table('payments')->insertGetId(['request_id' => $this->requestId, 'payment_method' => 'online', 'payment_provider' => 'PayMongo',
            'payment_status' => 'Paid', 'amount' => 500, 'currency' => 'PHP', 'created_at' => now(), 'updated_at' => now()], 'payment_id');
        $this->postJson($this->path('payment-status'))->assertOk()->assertJsonPath('payment_status', 'Paid');
        $this->postJson($this->path('checkout'))->assertConflict();
        DB::table('payments')->where('payment_id', $id)->update(['payment_status' => 'Processing']);
        DB::table('payment_checkouts')->insert(['provider' => 'PayMongo', 'payment_id' => $id,
            'reference_number' => 'legacy-reference', 'session_id' => 'cs_legacy', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $this->postJson($this->path('checkout'))->assertConflict();
        $this->postJson($this->path('payment-status'))->assertConflict();
        $this->assertDatabaseHas('payments', ['payment_id' => $id, 'payment_provider' => 'PayMongo', 'payment_status' => 'Processing']);
        Http::assertNothingSent();
    }

    public function test_configuration_changes_cannot_reuse_a_checkout_with_a_different_test_account(): void
    {
        $this->create();
        config(['xendit.secret_key' => 'xnd_development_different']);
        $this->postJson($this->path('checkout'))->assertConflict();
        $this->postJson($this->path('payment-status'))->assertConflict();
        Http::assertSentCount(1);
    }

    public function test_provider_errors_leave_existing_status_unchanged(): void
    {
        $this->create();
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake(['api.xendit.co/*' => Http::response([], 500)]);
        $this->postJson($this->path('payment-status'))->assertStatus(502);
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_notification_failure_rolls_back_payment_confirmation(): void
    {
        $this->create();
        $this->provider('COMPLETED');
        DB::unprepared("CREATE TRIGGER reject_payment_notification BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'Notifications unavailable'); END");
        $this->postJson($this->path('payment-status'))->assertInternalServerError();
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseHas('payment_checkouts', ['status' => 'active']);
        $this->assertDatabaseCount('payment_transactions', 0);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_new_status_checks_and_unknown_webhooks_do_not_create_financial_records(): void
    {
        $this->postJson($this->path('payment-status'))->assertOk()->assertJsonPath('payment_status', 'Pending');
        $this->postJson('/api/webhooks/xendit', ['event' => 'payment_session.completed',
            'data' => ['payment_session_id' => 'ps-unknown-session']], ['x-callback-token' => 'test-webhook'])->assertOk();
        $this->assertDatabaseCount('payments', 0);
        Http::assertNothingSent();
    }

    public function test_scheduled_reconciliation_only_retrieves_existing_payments(): void
    {
        $this->create();
        $this->provider('COMPLETED');
        $this->artisan('payments:reconcile')->assertExitCode(0);
        Http::assertSentCount(2);
        Http::assertNotSent(fn (ProviderRequest $request): bool => $request->method() === 'POST');
        $this->assertDatabaseHas('payments', ['payment_status' => 'Paid']);
        $this->assertDatabaseCount('payment_transactions', 1);
        $this->artisan('payments:reconcile')->assertExitCode(0);
        $this->assertDatabaseCount('payment_transactions', 1);
    }
}
