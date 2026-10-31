<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Support\WorkerPayoutService;
use App\Support\XenditCheckoutService;
use App\Support\XenditClient;
use App\Support\XenditTransfers;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class XenditSandboxConnectionTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        if (getenv('HANAPLY_RUN_XENDIT_SANDBOX') !== '1') {
            $this->markTestSkipped('Real sandbox requests require explicit opt-in.');
        }
        $this->assertTrue(app(XenditClient::class)->configured(), 'A development key and disabled live mode are required.');
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_configured_key_can_create_and_retrieve_a_real_sandbox_checkout(): void
    {
        $client = User::factory()->create();
        $job = ServiceRequest::factory()->create(['client_id' => $client->clientProfile()->create()->client_id,
            'worker_id' => User::factory()->create(['role' => 'worker'])->workerProfile()->create()->worker_id,
            'category_id' => SkillCategory::factory()->create()->category_id, 'job_description' => 'Isolated sandbox connection check',
            'service_address' => 'Bongabong', 'scheduled_date' => now(), 'status' => 'Completed', 'quote_status' => 'Accepted', 'total_amount' => 100]);
        $service = app(XenditCheckoutService::class);
        Http::record();
        try {
            $url = $service->checkout((object) $job->getAttributes());
        } catch (HttpException $exception) {
            $pair = Http::recorded()->last();
            $response = $pair[1] ?? null;
            $details = json_encode(['http_status' => $response?->status(), 'error_code' => $response?->json('error_code'),
                'message' => $response?->json('message')]);
            $this->fail('Sandbox checkout rejected: '.substr(str_replace((string) config('xendit.secret_key'), '[redacted]', $details), 0, 1000));
        }
        $this->assertTrue(app(XenditClient::class)->checkoutUrl($url));
        $paymentId = DB::table('payments')->where('request_id', $job->request_id)->value('payment_id');
        $this->assertSame('Processing', $service->refresh($paymentId));
        $this->assertDatabaseHas('payment_checkouts', ['provider' => 'Xendit', 'status' => 'active']);
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_configured_key_can_verify_an_existing_real_sandbox_payout(): void
    {
        $id = getenv('HANAPLY_XENDIT_PAYOUT_ID');
        if (! is_string($id) || ! preg_match('/^po-[a-fA-F0-9-]{36}$/', $id)) {
            $this->markTestSkipped('An existing sandbox payout ID is required for this read-only check.');
        }
        $response = app(XenditTransfers::class)->retrieve($id);
        $this->assertSame(200, $response->status(), 'The provider must accept the configured development key and payout API version.');
        $this->assertSame($id, $response->json('payout_id'));
        $this->assertSame('SUCCEEDED', $response->json('status'));
        $this->assertSame('PHP', $response->json('destination_currency'));
    }

    public function test_worker_service_can_submit_and_retrieve_a_real_virtual_payout(): void
    {
        $worker = User::factory()->create(['role' => 'worker']);
        $profile = $worker->workerProfile()->create(['verification_status' => 'Verified']);
        $client = User::factory()->create();
        $job = ServiceRequest::factory()->create(['client_id' => $client->clientProfile()->create()->client_id, 'worker_id' => $profile->worker_id,
            'category_id' => SkillCategory::factory()->create()->category_id, 'job_description' => 'Isolated virtual payout connection check',
            'service_address' => 'Bongabong', 'scheduled_date' => now(), 'status' => 'Completed', 'total_amount' => 100]);
        $paymentId = DB::table('payments')->insertGetId(['request_id' => $job->request_id, 'payment_method' => 'online', 'payment_provider' => 'Xendit',
            'payment_status' => 'Paid', 'amount' => 100, 'currency' => 'PHP', 'paid_at' => now(), 'created_at' => now(), 'updated_at' => now()], 'payment_id');
        DB::table('payment_checkouts')->insert(['payment_id' => $paymentId, 'provider' => 'Xendit', 'reference_number' => 'isolated-test-payment-proof',
            'provider_payment_id' => 'isolated-test-payment-proof', 'status' => 'paid', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_transactions')->insert(['payment_id' => $paymentId, 'transaction_reference' => 'isolated-test-payment-proof',
            'transaction_type' => 'payment', 'transaction_status' => 'Succeeded', 'amount' => 100, 'processed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('worker_payout_accounts')->insert(['worker_id' => $profile->worker_id, 'provider' => 'GCash', 'account_name' => 'Maria Santos',
            'account_number' => Crypt::encryptString('09171234567'), 'street_line_1' => '123 Rizal Avenue', 'city' => 'Manila',
            'verification_status' => 'Verified', 'revision' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $service = app(WorkerPayoutService::class);
        $payout = $service->request($paymentId, $profile->worker_id);
        $sent = $service->send($payout->id, User::factory()->create(['role' => 'admin']), 'Explicit opt-in sandbox integration check');
        $this->assertContains($sent->status, ['Processing', 'Succeeded']);
        $verified = $service->refresh($payout->id);
        $this->assertContains($verified->status, ['Processing', 'Succeeded']);
        $attempt = DB::table('worker_payout_attempts')->first();
        $this->assertMatchesRegularExpression('/^po-[a-fA-F0-9-]{36}$/', $attempt->transfer_id);
        $this->assertSame('Xendit', $attempt->provider);
        file_put_contents(storage_path('app/xendit-sandbox-payout-check.json'), json_encode([
            'payout_id' => $attempt->transfer_id, 'reference_id' => $attempt->reference_number, 'status' => $verified->status,
            'amount_centavos' => 10000, 'currency' => 'PHP', 'isolated_test' => true]));
    }
}
