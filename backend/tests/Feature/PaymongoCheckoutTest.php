<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class PaymongoCheckoutTest extends TestCase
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

    private function booking(): int
    {
        $client = User::factory()->create();
        $clientProfile = $client->clientProfile()->create();
        $worker = User::factory()->create(['role' => 'worker'])->workerProfile()->create(['is_available' => false]);
        $category = SkillCategory::factory()->create();
        $this->actingAs($client);

        return DB::table('service_requests')->insertGetId([
            'client_id' => $clientProfile->client_id, 'worker_id' => $worker->worker_id, 'category_id' => $category->category_id,
            'job_description' => 'Test service', 'service_address' => 'Bongabong', 'scheduled_date' => now(),
            'status' => 'Completed', 'total_amount' => 500, 'created_at' => now(), 'updated_at' => now(),
        ], 'request_id');
    }

    private function provider(): void
    {
        Http::fake(['api.paymongo.com/*' => Http::response(['data' => ['id' => 'cs_test_session', 'attributes' => [
            'livemode' => false, 'checkout_url' => 'https://checkout.paymongo.com/cs_test_session',
        ]]])]);
    }

    private function event(array $changes = []): array
    {
        $checkout = DB::table('paymongo_checkouts')->first();

        return ['data' => ['attributes' => ['type' => 'checkout_session.payment.paid', 'livemode' => false, 'data' => [
            'id' => 'cs_test_session', 'attributes' => ['reference_number' => $checkout->reference_number,
                'payments' => [['id' => 'pay_test_payment', 'attributes' => array_replace([
                    'status' => 'paid', 'amount' => 50000, 'currency' => 'PHP', 'livemode' => false,
                ], $changes)]],
            ],
        ]]]];
    }

    private function webhook(array $event, ?int $timestamp = null, bool $valid = true): TestResponse
    {
        $payload = json_encode($event);
        $timestamp ??= time();
        $signature = $valid ? hash_hmac('sha256', $timestamp.'.'.$payload, 'test-webhook-secret') : 'invalid';

        return $this->call('POST', '/api/webhooks/paymongo', [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json', 'HTTP_PAYMONGO_SIGNATURE' => 't='.$timestamp.',te='.$signature,
        ], $payload);
    }

    public function test_checkout_reuses_session_and_only_valid_webhook_marks_paid_once(): void
    {
        $id = $this->booking();
        $this->provider();
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertOk();
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertOk();
        Http::assertSentCount(1);
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $event = $this->event();
        $this->webhook($event, valid: false)->assertUnauthorized();
        $this->webhook($event, time() - 600)->assertUnauthorized();
        $this->webhook($this->event(['amount' => 1]))->assertUnprocessable();
        $this->webhook($this->event(['currency' => 'USD']))->assertUnprocessable();
        $this->webhook($this->event(['livemode' => true]))->assertUnprocessable();
        $this->assertDatabaseHas('payments', ['payment_status' => 'Processing']);
        $this->webhook($event)->assertOk();
        $this->webhook($event)->assertOk();
        $this->webhook(['data' => ['type' => 'checkout_session.payment.paid', 'livemode' => false, 'data' => $event['data']['attributes']['data']]])->assertOk();
        $differentPayment = $event;
        $differentPayment['data']['attributes']['data']['attributes']['payments'][0]['id'] = 'pay_other_payment';
        $this->webhook($differentPayment)->assertConflict();
        $this->assertDatabaseCount('payment_transactions', 1);
        $this->assertDatabaseCount('notifications', 2);
        $this->assertDatabaseHas('payments', ['payment_status' => 'Paid']);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertConflict();
    }

    public function test_checkout_rejects_wrong_owner_noncompleted_amount_and_live_configuration(): void
    {
        $id = $this->booking();
        config(['paymongo.livemode' => true]);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertStatus(503);
        config(['paymongo.livemode' => false]);
        DB::table('service_requests')->where('request_id', $id)->update(['total_amount' => 0]);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertUnprocessable();
        $this->assertDatabaseCount('paymongo_checkouts', 0);
        DB::table('service_requests')->where('request_id', $id)->update(['total_amount' => 500, 'status' => 'Pending']);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertUnprocessable();
        $this->actingAs(User::factory()->create())->postJson('/api/client/requests/'.$id.'/checkout')->assertForbidden();
        Http::assertNothingSent();
    }

    public function test_definite_provider_rejection_can_retry_but_timeout_cannot_duplicate_checkout(): void
    {
        $id = $this->booking();
        Http::fake(['api.paymongo.com/*' => Http::response([], 422)]);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertStatus(502);
        $this->assertDatabaseHas('paymongo_checkouts', ['status' => 'failed']);
        Http::fake(['api.paymongo.com/*' => Http::failedConnection()]);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertStatus(502);
        $this->postJson('/api/client/requests/'.$id.'/checkout')->assertConflict();
        $this->assertDatabaseCount('paymongo_checkouts', 2);
    }
}
