<?php

use App\Models\Notification;
use App\Models\SkillCategory;
use App\Models\User;
use App\Support\XenditClient;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
if (getenv('HANAPLY_BROWSER_TEST') !== '1' || config('database.default') !== 'sqlite' || ! str_contains(config('database.connections.sqlite.database'), 'hanaply-browser-')) {
    throw new RuntimeException('Browser fixtures require a dedicated temporary SQLite database.');
}
if (! getenv('LARAVEL_STORAGE_PATH') || realpath(storage_path()) !== realpath(getenv('LARAVEL_STORAGE_PATH'))
    || ! str_contains(storage_path(), 'hanaply-browser-')) {
    throw new RuntimeException('Browser fixtures require a dedicated temporary storage directory.');
}
if (($argv[1] ?? '') === 'cleanup') {
    foreach (DB::table('worker_documents')->pluck('file_path') as $filePath) {
        Storage::disk('local')->delete($filePath);
    }
    exit(0);
}
Artisan::call('migrate', ['--force' => true]);
foreach (['admin', 'worker', 'client'] as $role) {
    $user = User::factory()->create(['full_name' => 'Browser '.ucfirst($role), 'email' => $role.'@browser.example.test', 'role' => $role,
        'password_hash' => Hash::make(getenv('HANAPLY_BROWSER_PASSWORD'))]);
    if ($role === 'worker') {
        $user->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
    } elseif ($role === 'client') {
        $user->clientProfile()->create();
    }
}
SkillCategory::factory()->create(['category_name' => 'Electrical Repair']);
if (getenv('HANAPLY_BROWSER_MOBILE') === '1') {
    for ($index = 1; $index <= 3; $index++) {
        $worker = User::factory()->create(['role' => 'worker', 'full_name' => 'Mobile Tradesperson '.$index,
            'email' => 'mobile-worker-'.$index.'@browser.example.test', 'password_hash' => Hash::make(getenv('HANAPLY_BROWSER_PASSWORD'))])->workerProfile()->create([
                'verification_status' => 'Verified', 'is_available' => true, 'base_rate' => 350 + $index * 100,
                'latitude' => 12.75 + $index / 100, 'longitude' => 121.49 + $index / 100, 'years_experience' => $index,
            ]);
        DB::table('worker_skills')->insert(['worker_id' => $worker->worker_id, 'category_id' => SkillCategory::firstOrFail()->category_id,
            'years_experience' => $index, 'created_at' => now(), 'updated_at' => now()]);
        if ($index === 1) {
            for ($jobIndex = 1; $jobIndex <= 11; $jobIndex++) {
                DB::table('service_requests')->insert(['worker_id' => $worker->worker_id, 'client_id' => User::where('role', 'client')->firstOrFail()->clientProfile->client_id,
                    'category_id' => SkillCategory::firstOrFail()->category_id, 'job_description' => 'Historical mobile service '.$jobIndex,
                    'service_address' => 'Bongabong', 'scheduled_date' => now()->subDays($jobIndex), 'completed_at' => now()->subDays($jobIndex),
                    'status' => 'Completed', 'quote_status' => 'Legacy', 'total_amount' => 400, 'created_at' => now()->subDays($jobIndex), 'updated_at' => now()->subDays($jobIndex)]);
            }
        }
    }
    if (getenv('HANAPLY_BROWSER_MOBILE_BOOKINGS') === '1') {
        $worker = User::where('email', 'mobile-worker-1@browser.example.test')->firstOrFail()->workerProfile;
        foreach (['Client cancellation fixture', 'Worker decline fixture'] as $description) {
            DB::table('service_requests')->insert(['worker_id' => $worker->worker_id, 'client_id' => User::where('role', 'client')->firstOrFail()->clientProfile->client_id,
                'category_id' => SkillCategory::firstOrFail()->category_id, 'job_description' => $description, 'service_address' => 'Bongabong',
                'scheduled_date' => now()->addDays(10), 'status' => 'Pending', 'quote_status' => 'Awaiting quote', 'total_amount' => 450,
                'created_at' => now(), 'updated_at' => now()]);
        }
    }
}
if (getenv('HANAPLY_BROWSER_MOBILE_ONBOARDING') === '1') {
    $worker = User::where('email', 'worker@browser.example.test')->firstOrFail()->workerProfile;
    for ($index = 1; $index <= 11; $index++) {
        DB::table('worker_documents')->insert(['worker_id' => $worker->worker_id, 'document_type' => 'Other supporting document',
            'file_path' => 'browser-history/document-'.$index.'.pdf', 'review_status' => 'Pending', 'created_at' => now(), 'updated_at' => now()]);
    }
}
if (getenv('HANAPLY_BROWSER_MOBILE_SETTINGS') === '1') {
    $client = User::where('email', 'client@browser.example.test')->firstOrFail();
    $worker = User::where('email', 'mobile-worker-1@browser.example.test')->firstOrFail();
    for ($index = 1; $index <= 11; $index++) {
        DB::table('service_requests')->where('request_id', $index)->update(['scheduled_date' => now('Asia/Manila')->startOfMonth()->subDays($index)->utc()]);
        DB::table('ratings_reviews')->insert(['request_id' => $index, 'client_id' => $client->clientProfile->client_id, 'worker_id' => $worker->workerProfile->worker_id,
            'rating_score' => 4, 'review_comment' => 'Review history '.$index, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('reports')->insert(['request_id' => $index, 'reported_by' => $client->user_id, 'reported_user_id' => $worker->user_id,
            'report_category' => 'Other', 'description' => 'Resolved report history '.$index, 'report_status' => 'Resolved', 'resolution_notes' => 'Historical fixture resolved', 'resolved_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    }
    $scheduled = now('Asia/Manila')->startOfMonth()->addDays(14)->setTime(10, 0)->utc();
    for ($index = 1; $index <= 12; $index++) {
        DB::table('service_requests')->insert(['worker_id' => $worker->workerProfile->worker_id, 'client_id' => $client->clientProfile->client_id,
            'category_id' => SkillCategory::firstOrFail()->category_id, 'job_description' => 'Calendar appointment '.$index, 'service_address' => 'Bongabong',
            'scheduled_date' => $scheduled, 'status' => 'Pending', 'quote_status' => 'Awaiting quote', 'total_amount' => 450, 'created_at' => now(), 'updated_at' => now()]);
    }
}
if (getenv('HANAPLY_BROWSER_MOBILE_PAYMENTS') === '1') {
    foreach ([9 => ['cash', null, 'Pending'], 10 => ['online', 'PayMongo', 'Processing'], 8 => ['online', 'Xendit', 'Refunded']] as $requestId => [$method, $provider, $status]) {
        DB::table('payments')->insert(['request_id' => $requestId, 'payment_method' => $method, 'payment_provider' => $provider,
            'payment_status' => $status, 'amount' => 400, 'currency' => 'PHP', 'created_at' => now(), 'updated_at' => now()]);
    }
}
if (getenv('HANAPLY_BROWSER_MOBILE_MESSAGING') === '1') {
    $client = User::where('email', 'client@browser.example.test')->firstOrFail();
    $worker = User::where('email', 'mobile-worker-1@browser.example.test')->firstOrFail();
    for ($index = 1; $index <= 31; $index++) {
        DB::table('booking_messages')->insert(['request_id' => 1, 'sender_id' => $worker->user_id, 'body' => 'History message '.str_pad((string) $index, 2, '0', STR_PAD_LEFT),
            'created_at' => now()->subMinutes(40)->addSeconds($index), 'updated_at' => now()]);
        Notification::create(['user_id' => $client->user_id, 'notification_type' => 'message', 'title' => 'New booking message', 'message' => 'A message for request #1.', 'related_request_id' => 1]);
    }
    for ($index = 1; $index <= 12; $index++) {
        Notification::create(['user_id' => $client->user_id, 'notification_type' => 'request_status', 'title' => 'Booking status '.$index,
            'message' => 'A service status update.', 'related_request_id' => (($index - 1) % 11) + 1]);
    }
    $outsider = User::factory()->create(['role' => 'client']);
    $privateId = DB::table('service_requests')->insertGetId(['worker_id' => User::where('email', 'mobile-worker-2@browser.example.test')->firstOrFail()->workerProfile->worker_id,
        'client_id' => $outsider->clientProfile()->create()->client_id, 'category_id' => SkillCategory::firstOrFail()->category_id,
        'job_description' => 'Outside private booking', 'service_address' => 'Bongabong', 'scheduled_date' => now()->addDays(3), 'status' => 'Pending', 'total_amount' => 500,
        'created_at' => now(), 'updated_at' => now()], 'request_id');
    DB::table('booking_messages')->insert(['request_id' => $privateId, 'sender_id' => $outsider->user_id, 'body' => 'Outside private text', 'created_at' => now(), 'updated_at' => now()]);
    Notification::create(['user_id' => $outsider->user_id, 'notification_type' => 'message', 'title' => 'Outside private alert', 'message' => 'Private update', 'related_request_id' => $privateId]);
}
if (getenv('HANAPLY_BROWSER_PAYOUTS') === '1' || getenv('HANAPLY_BROWSER_CHECKOUT') === '1') {
    $worker = User::where('role', 'worker')->firstOrFail()->workerProfile;
    $worker->update(['verification_status' => 'Verified']);
    $requestId = DB::table('service_requests')->insertGetId(['worker_id' => $worker->worker_id, 'client_id' => User::where('role', 'client')->firstOrFail()->clientProfile->client_id,
        'category_id' => SkillCategory::firstOrFail()->category_id, 'job_description' => 'Completed sandbox payout service', 'service_address' => 'Bongabong',
        'scheduled_date' => now(), 'completed_at' => now(), 'status' => 'Completed', 'quote_status' => 'Accepted', 'total_amount' => getenv('HANAPLY_BROWSER_CHECKOUT') === '1' ? 100 : 500, 'created_at' => now(), 'updated_at' => now()], 'request_id');
    if (getenv('HANAPLY_BROWSER_CHECKOUT') === '1') {
        if (! app(XenditClient::class)->configured()) {
            throw new RuntimeException('A development key is required for the explicit sandbox checkout test.');
        }
        $existingSession = getenv('HANAPLY_BROWSER_SESSION');
        if ($existingSession) {
            if (! preg_match('/^ps-[a-zA-Z0-9-]{10,100}$/', $existingSession)) {
                throw new RuntimeException('Invalid sandbox session ID.');
            }
            $response = app(XenditClient::class)->client()->get('https://api.xendit.co/sessions/'.rawurlencode($existingSession));
            if (! $response->successful() || $response->json('currency') !== 'PHP' || (float) $response->json('amount') !== 100.0
                || $response->json('session_type') !== 'PAY' || ! app(XenditClient::class)->checkoutUrl($response->json('payment_link_url'))) {
                throw new RuntimeException('The existing session must be a PHP 100 sandbox checkout.');
            }
            $paymentId = DB::table('payments')->insertGetId(['request_id' => $requestId, 'payment_method' => 'online', 'payment_provider' => 'Xendit',
                'payment_status' => 'Processing', 'amount' => 100, 'currency' => 'PHP', 'created_at' => now(), 'updated_at' => now()], 'payment_id');
            DB::table('payment_checkouts')->insert(['payment_id' => $paymentId, 'provider' => 'Xendit',
                'session_id' => $existingSession, 'reference_number' => $response->json('reference_id'), 'business_id' => $response->json('business_id'),
                'api_key_fingerprint' => app(XenditClient::class)->fingerprint(), 'checkout_url' => $response->json('payment_link_url'),
                'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        }
        echo 'Isolated Xendit checkout fixtures ready.'.PHP_EOL;
        exit(0);
    }
    $paymentId = DB::table('payments')->insertGetId(['request_id' => $requestId, 'payment_method' => 'online', 'payment_provider' => 'Xendit', 'payment_status' => 'Paid',
        'amount' => 500, 'currency' => 'PHP', 'paid_at' => now(), 'created_at' => now(), 'updated_at' => now()], 'payment_id');
    DB::table('payment_checkouts')->insert(['provider' => 'Xendit', 'payment_id' => $paymentId, 'reference_number' => 'HANBrowserPaid', 'session_id' => 'cs_browserPaid', 'provider_payment_id' => 'pay_browserPaid',
        'status' => 'paid', 'paid_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    DB::table('payment_transactions')->insert(['payment_id' => $paymentId, 'transaction_reference' => 'pay_browserPaid', 'transaction_type' => 'payment', 'amount' => 500,
        'transaction_status' => 'Succeeded', 'processed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
}
if (getenv('HANAPLY_BROWSER_PAGINATION') === '1') {
    for ($index = 1; $index <= 10; $index++) {
        User::factory()->create(['role' => 'worker', 'full_name' => 'Queue Applicant '.$index])->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
    }
}
echo 'Browser fixtures ready.'.PHP_EOL;
