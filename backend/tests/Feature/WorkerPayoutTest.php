<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as ProviderRequest;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class WorkerPayoutTest extends TestCase
{
    private User $worker;

    private User $admin;

    private int $accountId;

    private int $paymentId;

    private int $requestId;

    private string $password = 'Example-password-123!';

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'xendit.secret_key' => 'xnd_development_fake', 'xendit.webhook_token' => 'test-webhook', 'xendit.livemode' => false, 'xendit.payouts.enabled' => true]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Http::preventStrayRequests();
        $this->worker = User::factory()->create(['role' => 'worker', 'full_name' => 'Alice Worker', 'password_hash' => Hash::make($this->password)]);
        $profile = $this->worker->workerProfile()->create(['verification_status' => 'Verified', 'is_available' => false]);
        $this->admin = User::factory()->create(['role' => 'admin', 'password_hash' => Hash::make($this->password)]);
        $client = User::factory()->create();
        $job = ServiceRequest::factory()->create(['client_id' => $client->clientProfile()->create()->client_id, 'worker_id' => $profile->worker_id,
            'category_id' => SkillCategory::factory()->create()->category_id, 'job_description' => 'Completed service for payout tests', 'service_address' => 'Bongabong', 'scheduled_date' => now(), 'status' => 'Completed', 'total_amount' => 500, 'quote_status' => 'Accepted']);
        $this->requestId = $job->request_id;
        $this->paymentId = DB::table('payments')->insertGetId(['request_id' => $job->request_id, 'payment_method' => 'online', 'payment_provider' => 'Xendit', 'payment_status' => 'Paid', 'amount' => 500, 'currency' => 'PHP', 'paid_at' => now(), 'created_at' => now(), 'updated_at' => now()], 'payment_id');
        DB::table('payment_checkouts')->insert(['provider' => 'Xendit', 'payment_id' => $this->paymentId, 'reference_number' => 'HAN-Paid', 'session_id' => 'cs_original', 'provider_payment_id' => 'pay_original', 'status' => 'paid', 'paid_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_transactions')->insert(['payment_id' => $this->paymentId, 'transaction_reference' => 'pay_original', 'transaction_type' => 'payment', 'amount' => 500, 'transaction_status' => 'Succeeded', 'processed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $this->accountId = DB::table('worker_payout_accounts')->insertGetId(['worker_id' => $profile->worker_id, 'provider' => 'GCash', 'street_line_1' => 'Barangay Anilao', 'city' => 'Bongabong', 'account_name' => 'Alice Worker', 'account_number' => Crypt::encryptString('09123456789'), 'revision' => 1, 'verification_status' => 'Verified', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function requestPayout(): int
    {
        return $this->actingAs($this->worker)->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertOk()->json('payout_id');
    }

    private function send(int $id): TestResponse
    {
        return $this->actingAs($this->admin)->postJson('/api/admin/payouts/'.$id.'/send', ['current_password' => $this->password, 'reason' => 'Review complete and test wallet funded', 'amount' => 1, 'account_number' => '09999999999']);
    }

    private function transfer(string $status = 'pending', string $id = 'po-11111111-1111-4111-8111-111111111111'): array
    {
        $attempt = DB::table('worker_payout_attempts')->latest('id')->first();

        return ['payout_id' => $id, 'business_id' => 'business_test', 'livemode' => false,
            'recipient' => json_decode(Crypt::decryptString($attempt->recipient_snapshot), true),
            'source_currency' => 'PHP', 'destination_currency' => 'PHP', 'destination_amount' => 50000,
            'reference_id' => $attempt->reference_number, 'status' => $status === 'pending' ? 'REQUESTED' : strtoupper($status), 'processor_reference' => 'ProviderRef001'];
    }

    private function provider(string $postStatus = 'pending', string $getStatus = 'succeeded'): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake(fn (ProviderRequest $request) => Http::response($this->transfer($request->method() === 'POST' ? $postStatus : $getStatus), $request->method() === 'POST' ? 201 : 200));
    }

    private function webhook(array $resource, string $signatureSecret = 'test-webhook'): TestResponse
    {
        return $this->postJson('/api/webhooks/xendit', ['event' => 'v3_payout.succeeded', 'data' => $resource], ['x-callback-token' => $signatureSecret]);
    }

    public function test_worker_receiving_account_is_encrypted_password_protected_and_versioned(): void
    {
        $this->putJson('/api/worker/payout-account', [])->assertUnauthorized();
        $this->actingAs($this->worker)->getJson('/api/worker/payout-account')->assertJsonPath('account.masked_number', '*******6789')->assertJsonPath('account.account_number', null);
        $data = ['account_name' => 'Alice Worker', 'street_line_1' => 'Barangay Anilao', 'city' => 'Bongabong', 'account_number' => '+639999999999', 'revision' => 1, 'current_password' => 'wrong'];
        $this->putJson('/api/worker/payout-account', $data)->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $data['current_password'] = $this->password;
        $this->putJson('/api/worker/payout-account', $data)->assertOk()->assertJsonPath('account.verification_status', 'Pending')->assertJsonPath('account.revision', 2);
        $stored = DB::table('worker_payout_accounts')->find($this->accountId);
        $this->assertNotSame('09999999999', $stored->account_number);
        $this->assertSame('09999999999', Crypt::decryptString($stored->account_number));
        $this->putJson('/api/worker/payout-account', $data)->assertConflict();
        Http::assertNothingSent();
    }

    public function test_payout_request_rejects_a_receiving_account_revision_the_worker_has_not_reviewed(): void
    {
        $path = '/api/worker/payments/'.$this->paymentId.'/payout';
        $this->actingAs($this->worker)->postJson($path, ['expected_account_revision' => 2])->assertConflict();
        $this->postJson($path, ['expected_account_revision' => 0])->assertUnprocessable();
        $this->assertDatabaseCount('worker_payouts', 0);
        $id = $this->postJson($path, ['expected_account_revision' => 1])->assertOk()->assertJsonPath('status', 'Requested')->json('payout_id');
        $this->postJson($path, ['expected_account_revision' => 1])->assertOk()->assertJsonPath('payout_id', $id);
        $this->assertDatabaseCount('worker_payouts', 1);
        $this->assertDatabaseCount('worker_payout_attempts', 0);
        Http::assertNothingSent();
    }

    public function test_admin_reviews_current_account_revision_and_other_roles_cannot_access_it(): void
    {
        $this->actingAs($this->worker)->getJson('/api/admin/payout-accounts')->assertForbidden();
        $this->getJson('/api/admin/payout-accounts/'.$this->accountId)->assertForbidden();
        $this->actingAs($this->admin)->getJson('/api/admin/payout-accounts')->assertJsonPath('data.0.masked_number', '*******6789')->assertJsonPath('data.0.account_number', null);
        $this->getJson('/api/admin/payout-accounts/'.$this->accountId)->assertOk()->assertJsonPath('account.account_number', '09123456789');
        $this->patchJson('/api/admin/payout-accounts/'.$this->accountId, ['decision' => 'Rejected', 'reason' => 'Wrong account owner', 'revision' => 2])->assertConflict();
        $this->patchJson('/api/admin/payout-accounts/'.$this->accountId, ['decision' => 'Rejected', 'reason' => 'Wrong account owner', 'revision' => 1])->assertOk();
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'payout_account_review']);
        $this->actingAs($this->worker)->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertUnprocessable();
    }

    public function test_payout_requests_are_owned_idempotent_and_require_verified_provider_payment(): void
    {
        $id = $this->requestPayout();
        $this->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertJsonPath('payout_id', $id);
        $this->assertDatabaseCount('worker_payouts', 1);
        $this->assertDatabaseCount('worker_payout_attempts', 0);
        $other = User::factory()->create(['role' => 'worker']);
        $other->workerProfile()->create();
        $this->actingAs($other)->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertNotFound();
        $this->getJson('/api/worker/payouts')->assertJsonCount(0, 'payouts.data');
        $this->postJson('/api/worker/payouts/'.$id.'/refresh')->assertNotFound();
        $this->getJson('/api/admin/payouts')->assertForbidden();
        $this->actingAs(User::factory()->create())->getJson('/api/worker/payouts')->assertForbidden();
        DB::table('payment_transactions')->delete();
        $this->actingAs($this->worker)->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertUnprocessable();
        Http::assertNothingSent();
    }

    public function test_sandbox_transfer_sends_full_amount_and_verified_webhook_confirms_receipt_once(): void
    {
        $id = $this->requestPayout();
        $this->provider();
        $this->send($id)->assertOk()->assertJsonPath('status', 'Processing');
        Http::assertSent(fn (ProviderRequest $request) => $request->method() === 'POST' && $request->url() === 'https://api.xendit.co/v3/payouts' && $request['payout_details']['source_amount'] === 50000 && $request['recipient']['account_details']['account_number'] === '09123456789' && $request->hasHeader('idempotency-key', DB::table('worker_payout_attempts')->first()->reference_number));
        $resource = ['payout_id' => 'po-11111111-1111-4111-8111-111111111111', 'status' => 'SUCCEEDED'];
        $this->webhook($resource)->assertOk();
        $this->webhook($resource)->assertOk();
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Succeeded']);
        $this->assertDatabaseHas('payments', ['payment_id' => $this->paymentId, 'payment_status' => 'Paid']);
        $this->assertDatabaseCount('worker_payout_attempts', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertDatabaseCount('payment_transactions', 1);
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'payout_succeeded']);
        $this->send($id)->assertConflict();
        $json = $this->actingAs($this->worker)->getJson('/api/worker/payouts')->assertJsonPath('payouts.data.0.status', 'Succeeded')->getContent();
        $this->assertStringNotContainsString('09123456789', $json);
        $this->assertStringNotContainsString('123456789012', $json);
    }

    public function test_a_signed_event_cannot_override_an_unconfirmed_provider_transfer(): void
    {
        $id = $this->requestPayout();
        $this->provider('pending', 'pending');
        $this->send($id)->assertOk();
        $resource = ['payout_id' => 'po-11111111-1111-4111-8111-111111111111', 'status' => 'SUCCEEDED'];
        $this->webhook($resource, 'wrong-secret')->assertUnauthorized();
        $this->webhook($resource)->assertOk();
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Processing']);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_timeout_blocks_retry_and_account_changes_until_admin_reconciles_the_same_transfer(): void
    {
        $id = $this->requestPayout();
        Http::fake(['*' => Http::failedConnection()]);
        $this->send($id)->assertStatus(502);
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Reconciliation Required']);
        $this->send($id)->assertConflict();
        $this->actingAs($this->worker)->putJson('/api/worker/payout-account', ['account_name' => 'Alice Worker', 'street_line_1' => 'Barangay Anilao', 'city' => 'Bongabong', 'account_number' => '09999999999', 'revision' => 1, 'current_password' => $this->password])->assertConflict();
        $this->postJson('/api/worker/payouts/'.$id.'/refresh')->assertConflict();
        $this->provider();
        $this->actingAs($this->admin)->postJson('/api/admin/payouts/'.$id.'/refresh', ['transfer_id' => 'po-11111111-1111-4111-8111-111111111111'])->assertOk()->assertJsonPath('status', 'Succeeded');
        $this->assertDatabaseCount('worker_payout_attempts', 1);
    }

    public function test_invalid_provider_details_and_live_responses_never_mark_worker_paid(): void
    {
        $id = $this->requestPayout();
        Http::fake(function () {
            $transfer = $this->transfer('succeeded');
            $transfer['livemode'] = true;

            return Http::response($transfer, 201);
        });
        $this->send($id)->assertStatus(502);
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Reconciliation Required']);
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake(function () {
            $transfer = $this->transfer('succeeded');
            $transfer['recipient']['account_details']['account_number'] = '09999999999';

            return Http::response($transfer);
        });
        $this->postJson('/api/admin/payouts/'.$id.'/refresh')->assertStatus(502);
        $this->assertDatabaseCount('notifications', 0);
        $this->send($id)->assertConflict();
    }

    public function test_provider_rejection_allows_new_attempt_without_duplicate_entitlement(): void
    {
        $id = $this->requestPayout();
        Http::fake(['*' => Http::response(['error_code' => 'INSUFFICIENT_BALANCE'], 422)]);
        $this->send($id)->assertUnprocessable();
        $reference = DB::table('worker_payout_attempts')->first()->reference_number;
        $this->provider('succeeded');
        $this->send($id)->assertOk()->assertJsonPath('status', 'Succeeded');
        $this->assertDatabaseCount('worker_payouts', 1);
        $this->assertDatabaseCount('worker_payout_attempts', 2);
        $this->assertNotSame($reference, DB::table('worker_payout_attempts')->latest('id')->first()->reference_number);
    }

    public function test_disabled_and_live_configuration_and_wrong_password_never_send_transfers(): void
    {
        $id = $this->requestPayout();
        $this->actingAs($this->worker)->postJson('/api/admin/payouts/'.$id.'/send', [])->assertForbidden();
        $this->actingAs($this->admin)->postJson('/api/admin/payouts/'.$id.'/send', ['current_password' => 'wrong', 'reason' => 'Not authorized'])->assertUnprocessable();
        config(['xendit.payouts.enabled' => false]);
        $this->send($id)->assertStatus(503);
        config(['xendit.payouts.enabled' => true, 'xendit.livemode' => true]);
        $this->send($id)->assertStatus(503);
        $this->assertDatabaseCount('worker_payout_attempts', 0);
        Http::assertNothingSent();
    }

    public function test_refund_and_changed_receiving_account_block_an_unsent_payout(): void
    {
        $id = $this->requestPayout();
        DB::table('payments')->where('payment_id', $this->paymentId)->update(['payment_status' => 'Refunded']);
        $this->send($id)->assertUnprocessable();
        DB::table('payments')->where('payment_id', $this->paymentId)->update(['payment_status' => 'Paid']);
        DB::table('worker_payout_accounts')->where('id', $this->accountId)->update(['revision' => 2]);
        $this->send($id)->assertConflict();
        $this->postJson('/api/admin/payouts/'.$id.'/cancel', ['reason' => 'Worker is updating their receiving account'])->assertOk();
        $this->requestPayout();
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Requested', 'account_revision' => 2]);
        Http::assertNothingSent();
    }

    public function test_reconciliation_command_only_checks_existing_transfers_and_never_sends_money(): void
    {
        $id = $this->requestPayout();
        $this->provider();
        $this->send($id)->assertOk();
        $this->artisan('payouts:reconcile')->assertExitCode(0);
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Succeeded']);
        Http::assertSentCount(2);
    }

    public function test_notification_failure_cannot_leave_a_falsely_completed_payout(): void
    {
        $id = $this->requestPayout();
        $this->provider('succeeded');
        DB::statement("CREATE TRIGGER reject_payout_notification BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'test failure'); END");
        $this->send($id)->assertStatus(500);
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Reconciliation Required']);
        $this->assertDatabaseCount('notifications', 0);
        $this->assertDatabaseMissing('worker_payout_attempts', ['status' => 'Succeeded']);
    }

    #[DataProvider('mismatchedTransfers')]
    public function test_mismatched_transfer_details_cannot_confirm_receipt(string $field, mixed $value): void
    {
        $id = $this->requestPayout();
        $this->provider();
        $this->send($id)->assertOk();
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake(function () use ($field, $value) {
            $transfer = $this->transfer('succeeded');
            data_set($transfer, $field, $value);

            return Http::response($transfer);
        });
        $this->postJson('/api/admin/payouts/'.$id.'/refresh')->assertStatus(502);
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Processing', 'received_at' => null]);
        $this->assertDatabaseCount('notifications', 0);
        $this->send($id)->assertConflict();
    }

    public static function mismatchedTransfers(): array
    {
        return [['destination_amount', 1], ['destination_amount', '50000'], ['source_currency', 'USD'], ['livemode', true], ['reference_id', 'differentReference'],
            ['payout_id', 'po-22222222-2222-4222-8222-222222222222'], ['business_id', 'other_business'], ['source_amount', 1],
            ['recipient.account_details.currency', 'USD'], ['recipient.account_details.account_number', '09999999999'],
            ['recipient.account_details.account_holder_name', 'Other Person'], ['recipient.account_details.routing_value_1', 'OTHERBANK'], ['status', 'unknown']];
    }

    public function test_duplicate_provider_response_is_unknown_and_cannot_be_retried(): void
    {
        $id = $this->requestPayout();
        Http::fake(['*' => Http::response(['error_code' => 'DUPLICATE_ERROR'], 422)]);
        $this->send($id)->assertStatus(502);
        $this->send($id)->assertConflict();
        Http::assertSentCount(1);
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Reconciliation Required']);
    }

    public function test_pending_client_payments_unverified_workers_and_oversized_payouts_are_rejected(): void
    {
        DB::table('payments')->where('payment_id', $this->paymentId)->update(['payment_status' => 'Processing']);
        $this->actingAs($this->worker)->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertUnprocessable();
        DB::table('payments')->where('payment_id', $this->paymentId)->update(['payment_status' => 'Paid']);
        $this->worker->workerProfile()->update(['verification_status' => 'Pending']);
        $this->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertUnprocessable();
        $this->worker->workerProfile()->update(['verification_status' => 'Verified']);
        DB::table('payments')->where('payment_id', $this->paymentId)->update(['amount' => 50001]);
        DB::table('payment_transactions')->where('payment_id', $this->paymentId)->update(['amount' => 50001]);
        $this->postJson('/api/worker/payments/'.$this->paymentId.'/payout')->assertUnprocessable();
        $this->assertDatabaseCount('worker_payouts', 0);
        Http::assertNothingSent();
    }

    public function test_open_reports_and_partial_refunds_hold_payouts_without_changing_client_payment(): void
    {
        $id = $this->requestPayout();
        $clientId = DB::table('service_requests')->where('request_id', $this->requestId)->value('client_id');
        $clientUserId = DB::table('client_profiles')->where('client_id', $clientId)->value('user_id');
        $reportId = DB::table('reports')->insertGetId(['request_id' => $this->requestId, 'reported_by' => $clientUserId, 'reported_user_id' => $this->worker->user_id,
            'report_category' => 'Payment issue', 'description' => 'The payment amount is under review.', 'report_status' => 'Open', 'created_at' => now(), 'updated_at' => now()], 'report_id');
        $this->send($id)->assertConflict();
        DB::table('reports')->where('report_id', $reportId)->update(['report_status' => 'Resolved']);
        DB::table('payment_transactions')->insert(['payment_id' => $this->paymentId, 'transaction_reference' => 'refund_partial', 'transaction_type' => 'refund', 'amount' => 100, 'transaction_status' => 'Succeeded', 'processed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $this->send($id)->assertConflict();
        $this->assertDatabaseHas('payments', ['payment_id' => $this->paymentId, 'payment_status' => 'Paid']);
        $this->assertDatabaseCount('worker_payout_attempts', 0);
        Http::assertNothingSent();
    }

    public function test_changing_a_receiving_account_preserves_the_previous_transfer_attempt_destination(): void
    {
        $id = $this->requestPayout();
        Http::fake(['*' => Http::response(['error_code' => 'INVALID_DESTINATION'], 422)]);
        $this->send($id)->assertUnprocessable();
        $oldAttempt = DB::table('worker_payout_attempts')->first();
        $this->actingAs($this->worker)->putJson('/api/worker/payout-account', ['account_name' => 'Alice Worker', 'street_line_1' => 'Barangay Anilao', 'city' => 'Bongabong', 'account_number' => '09999999999', 'revision' => 1, 'current_password' => $this->password])->assertOk();
        $this->actingAs($this->admin)->patchJson('/api/admin/payout-accounts/'.$this->accountId, ['decision' => 'Verified', 'reason' => 'Updated number checked with Worker', 'revision' => 2])->assertOk();
        $this->assertSame($id, $this->requestPayout());
        $this->assertSame('09123456789', Crypt::decryptString(DB::table('worker_payout_attempts')->find($oldAttempt->id)->destination_number));
        $this->assertSame('09999999999', Crypt::decryptString(DB::table('worker_payouts')->find($id)->account_number));
        $this->assertSame(50000, (int) $oldAttempt->amount_centavos);
    }

    public function test_live_secret_keys_are_rejected_even_if_live_mode_flag_is_false(): void
    {
        $id = $this->requestPayout();
        config(['xendit.secret_key' => 'xnd_production_forbidden']);
        $this->send($id)->assertStatus(503);
        $this->assertDatabaseCount('worker_payout_attempts', 0);
        Http::assertNothingSent();
    }

    public function test_reversed_payout_removes_receipt_and_never_allows_an_automatic_resend(): void
    {
        $id = $this->requestPayout();
        $this->provider('succeeded', 'reversed');
        $this->send($id)->assertOk()->assertJsonPath('status', 'Succeeded');
        $this->webhook(['payout_id' => 'po-11111111-1111-4111-8111-111111111111'])->assertOk();
        $this->assertDatabaseHas('worker_payouts', ['id' => $id, 'status' => 'Reversed', 'received_at' => null]);
        $this->send($id)->assertConflict();
        $this->assertDatabaseHas('payments', ['payment_status' => 'Paid']);
        $this->assertDatabaseCount('notifications', 2);
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'payout_reversed']);
    }

    public function test_receiving_address_changes_require_fresh_review_and_preserve_frozen_attempt(): void
    {
        $id = $this->requestPayout();
        DB::table('worker_payout_accounts')->where('id', $this->accountId)->update(['street_line_1' => null]);
        $this->send($id)->assertUnprocessable();
        $this->assertDatabaseCount('worker_payout_attempts', 0);
        $this->actingAs($this->admin)->patchJson('/api/admin/payout-accounts/'.$this->accountId,
            ['decision' => 'Verified', 'reason' => 'Must complete the recipient address', 'revision' => 1])->assertUnprocessable();
        Http::assertNothingSent();
    }
}
