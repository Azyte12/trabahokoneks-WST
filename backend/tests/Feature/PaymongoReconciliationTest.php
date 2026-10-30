<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PaymongoReconciliationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'paymongo.secret_key' => 'sk_test_fake', 'paymongo.webhook_secret' => 'test-webhook-secret', 'paymongo.livemode' => false]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Http::preventStrayRequests();
    }

    private function checkout(bool $withPayment = true): ServiceRequest
    {
        $client = User::factory()->create();
        $booking = ServiceRequest::factory()->create(['client_id' => $client->clientProfile()->create()->client_id,
            'worker_id' => WorkerProfile::factory()->create()->worker_id, 'category_id' => SkillCategory::factory()->create()->category_id,
            'job_description' => 'Test completed service', 'service_address' => 'Bongabong', 'scheduled_date' => now(),
            'status' => 'Completed', 'total_amount' => 500]);
        $this->actingAs($client);
        if ($withPayment) {
            $paymentId = DB::table('payments')->insertGetId(['request_id' => $booking->request_id, 'payment_method' => 'online', 'payment_provider' => 'PayMongo',
                'amount' => 500, 'currency' => 'PHP', 'payment_status' => 'Processing', 'created_at' => now(), 'updated_at' => now()], 'payment_id');
            DB::table('paymongo_checkouts')->insert(['payment_id' => $paymentId, 'reference_number' => 'HAN-test-reference', 'session_id' => 'cs_test_existing',
                'checkout_url' => 'https://checkout.paymongo.com/cs_test_existing', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        }

        return $booking;
    }

    private function providerSession(): array
    {
        return ['id' => 'cs_test_existing', 'attributes' => ['livemode' => false, 'reference_number' => 'HAN-test-reference', 'status' => 'active',
            'payments' => [['id' => 'pay_test_confirmed', 'attributes' => ['status' => 'paid', 'amount' => 50000, 'currency' => 'PHP', 'livemode' => false]]]]];
    }

    private function provider(array $session): void
    {
        Http::fake(['api.paymongo.com/v1/checkout_sessions/*' => Http::response(['data' => $session])]);
    }

    public function test_server_verification_recovers_a_missed_webhook_and_repeated_checks_do_not_duplicate_transactions(): void
    {
        $booking = $this->checkout();
        $this->provider($this->providerSession());
        $path = '/api/client/requests/'.$booking->request_id.'/payment-status';

        $this->postJson($path)->assertOk()->assertJsonPath('payment_status', 'Paid');
        $this->postJson($path)->assertOk()->assertJsonPath('payment_status', 'Paid');

        Http::assertSentCount(1);
        Http::assertSent(fn ($request): bool => $request->method() === 'GET' && $request->url() === 'https://api.paymongo.com/v1/checkout_sessions/cs_test_existing');
        $this->assertDatabaseHas('payments', ['request_id' => $booking->request_id, 'payment_status' => 'Paid']);
        $this->assertDatabaseHas('paymongo_checkouts', ['status' => 'paid', 'provider_payment_id' => 'pay_test_confirmed']);
        $this->assertDatabaseHas('payment_transactions', ['transaction_reference' => 'pay_test_confirmed', 'recorded_by' => $booking->client->user_id, 'transaction_status' => 'Succeeded']);
        $this->assertDatabaseCount('payment_transactions', 1);
        $this->assertDatabaseCount('notifications', 2);

        $event = ['data' => ['attributes' => ['type' => 'checkout_session.payment.paid', 'livemode' => false, 'data' => $this->providerSession()]]];
        $body = json_encode($event);
        $time = time();
        $signature = hash_hmac('sha256', $time.'.'.$body, 'test-webhook-secret');
        $this->call('POST', '/api/webhooks/paymongo', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
            'HTTP_PAYMONGO_SIGNATURE' => 't='.$time.',te='.$signature], $body)->assertOk();
        $this->assertDatabaseCount('payment_transactions', 1);
        $this->assertDatabaseCount('notifications', 2);
    }

    public function test_an_unpaid_provider_session_and_forged_browser_status_cannot_mark_a_payment_paid(): void
    {
        $booking = $this->checkout();
        $session = $this->providerSession();
        data_set($session, 'attributes.payments', []);
        $this->provider($session);

        $this->postJson('/api/client/requests/'.$booking->request_id.'/payment-status', ['payment_status' => 'Paid', 'checkout' => 'returned', 'amount' => 50000])
            ->assertOk()->assertJsonPath('payment_status', 'Processing');

        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseHas('paymongo_checkouts', ['status' => 'active']);
        $this->assertDatabaseCount('payment_transactions', 0);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_recovery_preserves_the_payment_date_reported_by_paymongo(): void
    {
        $booking = $this->checkout();
        $session = $this->providerSession();
        data_set($session, 'attributes.payments.0.attributes.paid_at', strtotime('2026-10-25 10:00:00 UTC'));
        $this->provider($session);

        $this->postJson('/api/client/requests/'.$booking->request_id.'/payment-status')->assertOk()->assertJsonPath('payment_status', 'Paid');

        $this->assertDatabaseHas('payments', ['paid_at' => '2026-10-25 10:00:00']);
        $this->assertDatabaseHas('payment_transactions', ['processed_at' => '2026-10-25 10:00:00']);
    }

    #[DataProvider('mismatches')]
    public function test_mismatched_provider_details_never_confirm_or_replace_a_payment(string $field, mixed $value, int $status): void
    {
        $booking = $this->checkout();
        $session = $this->providerSession();
        data_set($session, $field, $value);
        $this->provider($session);

        $this->postJson('/api/client/requests/'.$booking->request_id.'/payment-status')->assertStatus($status);

        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseHas('paymongo_checkouts', ['status' => 'active']);
        $this->assertDatabaseCount('paymongo_checkouts', 1);
        $this->assertDatabaseCount('payment_transactions', 0);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_only_a_provider_verified_expiry_releases_the_checkout_for_another_attempt(): void
    {
        $booking = $this->checkout();
        $session = $this->providerSession();
        data_set($session, 'attributes.payments', []);
        data_set($session, 'attributes.status', 'expired');
        Http::fake(['api.paymongo.com/v1/checkout_sessions/*' => Http::response(['data' => $session]),
            'api.paymongo.com/v2/checkout_sessions' => Http::response(['data' => ['id' => 'cs_test_replacement',
                'attributes' => ['livemode' => false, 'checkout_url' => 'https://checkout.paymongo.com/cs_test_replacement']]])]);

        $this->postJson('/api/client/requests/'.$booking->request_id.'/payment-status')->assertOk()->assertJsonPath('payment_status', 'Pending');

        $this->assertDatabaseHas('paymongo_checkouts', ['session_id' => 'cs_test_existing', 'status' => 'expired']);
        $this->assertDatabaseCount('paymongo_checkouts', 1);
        $this->postJson('/api/client/requests/'.$booking->request_id.'/checkout')->assertOk();
        $this->assertDatabaseCount('paymongo_checkouts', 2);
        Http::assertSent(fn ($request): bool => $request->method() === 'POST' && str_contains($request['data']['attributes']['success_url'], 'request_id='.$booking->request_id));
    }

    #[DataProvider('deniedRoles')]
    public function test_other_accounts_cannot_reconcile_a_clients_payment(string $role, int $status): void
    {
        $booking = $this->checkout();
        $outsider = User::factory()->create(['role' => $role]);
        if ($role === 'client') {
            $outsider->clientProfile()->create();
        }

        $this->actingAs($outsider)->postJson('/api/client/requests/'.$booking->request_id.'/payment-status')->assertStatus($status);

        Http::assertNothingSent();
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
    }

    public function test_unsigned_access_live_configuration_and_unknown_creation_outcomes_are_not_automatically_reconciled(): void
    {
        $this->postJson('/api/client/requests/1/payment-status')->assertUnauthorized();
        $booking = $this->checkout();
        $path = '/api/client/requests/'.$booking->request_id.'/payment-status';
        config(['paymongo.livemode' => true]);
        $this->postJson($path)->assertStatus(503);
        config(['paymongo.livemode' => false, 'paymongo.secret_key' => 'sk_live_fake']);
        $this->postJson($path)->assertStatus(503);
        config(['paymongo.secret_key' => 'sk_test_fake']);
        DB::table('paymongo_checkouts')->update(['status' => 'creating', 'session_id' => null]);
        $this->postJson($path)->assertConflict();

        Http::assertNothingSent();
        $this->assertDatabaseCount('paymongo_checkouts', 1);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_provider_errors_and_timeouts_preserve_the_existing_checkout_for_reconciliation(): void
    {
        $booking = $this->checkout();
        $path = '/api/client/requests/'.$booking->request_id.'/payment-status';
        Http::fake(['api.paymongo.com/*' => Http::response([], 500)]);
        $this->postJson($path)->assertStatus(502);
        Http::fake(['api.paymongo.com/*' => Http::failedConnection()]);
        $this->postJson($path)->assertStatus(502);

        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseHas('paymongo_checkouts', ['status' => 'active']);
        $this->assertDatabaseCount('paymongo_checkouts', 1);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_new_bookings_without_checkout_are_not_given_payment_records_by_a_status_check(): void
    {
        $booking = $this->checkout(false);

        $this->postJson('/api/client/requests/'.$booking->request_id.'/payment-status')->assertOk()->assertJsonPath('payment_status', 'Pending');

        Http::assertNothingSent();
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_refunded_and_historical_cash_records_are_preserved(): void
    {
        $booking = $this->checkout();
        $path = '/api/client/requests/'.$booking->request_id;
        DB::table('payments')->update(['payment_status' => 'Refunded']);
        $this->postJson($path.'/payment-status')->assertOk()->assertJsonPath('payment_status', 'Refunded');
        $this->postJson($path.'/checkout')->assertConflict();
        DB::table('payments')->update(['payment_method' => 'cash']);
        $this->postJson($path.'/payment-status')->assertConflict();

        Http::assertNothingSent();
        $this->assertDatabaseHas('payments', ['payment_status' => 'Refunded', 'payment_method' => 'cash']);
    }

    public function test_failed_notification_insert_rolls_back_confirmation_and_transaction_creation(): void
    {
        $booking = $this->checkout();
        $this->provider($this->providerSession());
        DB::unprepared("CREATE TRIGGER reject_payment_notification BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'Notifications unavailable'); END");
        Exceptions::fake();

        $this->postJson('/api/client/requests/'.$booking->request_id.'/payment-status')->assertInternalServerError();

        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->assertDatabaseHas('paymongo_checkouts', ['status' => 'active']);
        $this->assertDatabaseCount('payment_transactions', 0);
        $this->assertDatabaseCount('notifications', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public static function mismatches(): array
    {
        return [['id', 'cs_other_session', 502], ['attributes.livemode', true, 502], ['attributes.reference_number', 'other-reference', 502],
            ['attributes.payments', 'invalid', 502], ['attributes.payments.0.id', 'other-id', 422],
            ['attributes.payments.0.attributes.amount', 49999, 422], ['attributes.payments.0.attributes.amount', '50000', 422],
            ['attributes.payments.0.attributes.currency', 'USD', 422], ['attributes.payments.0.attributes.livemode', true, 422]];
    }

    public static function deniedRoles(): array
    {
        return [['client', 404], ['worker', 403], ['admin', 403]];
    }
}
