<?php

namespace Tests\Feature;

use App\Models\Notification;
use App\Models\User;
use App\Support\MobilePushDelivery;
use App\Support\MobilePushRegistry;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class MobilePushTest extends TestCase
{
    private string $project = 'e535393c-38b2-451e-9453-d15ad683ea28';

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('mobile-push-test-signing-', 4), 'mobile-push.enabled' => true, 'mobile-push.project_id' => $this->project]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Http::preventStrayRequests();
    }

    private function user(): User
    {
        return User::factory()->create(['role' => 'client'])->fresh();
    }

    private function data(?object $device = null): array
    {
        return ['installation_id' => $device?->installation_id ?? (string) Str::uuid(), 'installation_secret' => str_repeat('a', 64),
            'expected_binding_id' => $device?->binding_id, 'registration_id' => (string) Str::uuid(), 'project_id' => $this->project,
            'expo_push_token' => 'ExpoPushToken['.Str::random(22).']'];
    }

    private function register(User $user, ?array $data = null): object
    {
        return app(MobilePushRegistry::class)->register($user, $data ?? $this->data());
    }

    private function disable(object $device): void
    {
        app(MobilePushRegistry::class)->disable(['installation_id' => $device->installation_id, 'installation_secret' => str_repeat('a', 64), 'binding_ids' => [$device->binding_id]]);
    }

    private function notification(User $user, bool $read = false): Notification
    {
        return Notification::create(['user_id' => $user->user_id, 'notification_type' => 'system', 'title' => 'Private booking update', 'message' => 'Private message and address', 'is_read' => $read]);
    }

    private function api(string $method, string $path, ?User $user = null, array $body = []): TestResponse
    {
        $token = $user ? Auth::guard('api')->login($user) : null;
        Auth::setDefaultDriver('web');

        return $this->json($method, '/api/mobile/v1'.$path, $body, $token ? ['Authorization' => 'Bearer '.$token] : []);
    }

    public function test_registration_requires_authentication_project_and_installation_proof(): void
    {
        $user = $this->user();
        $data = $this->data();
        $this->api('POST', '/push/devices', body: $data)->assertUnauthorized();
        $this->api('POST', '/push/devices', $user, array_replace($data, ['project_id' => (string) Str::uuid()]))->assertUnprocessable();
        $binding = $this->api('POST', '/push/devices', $user, $data)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->json('binding_id');
        $row = DB::table('mobile_push_devices')->first();
        $this->assertNotSame($data['expo_push_token'], $row->expo_token);
        $this->assertSame($data['expo_push_token'], Crypt::decryptString($row->expo_token));
        $this->assertSame(hash('sha256', $data['installation_secret']), $row->installation_secret_hash);
        $this->api('POST', '/push/devices/inspect', $user, ['installation_id' => $data['installation_id'], 'installation_secret' => str_repeat('b', 64)])->assertConflict();
        $this->api('POST', '/push/devices/inspect', $user, $data)->assertOk()->assertExactJson(['binding_id' => $binding]);
        $this->api('GET', '/push/configuration', $user)->assertExactJson(['ready' => true, 'project_id' => $this->project]);
        Http::assertNothingSent();
    }

    public function test_account_switch_and_delayed_logout_cannot_disable_the_new_owner(): void
    {
        $alice = $this->user();
        $azure = $this->user();
        $first = $this->register($alice);
        $notice = $this->notification($alice);
        app(MobilePushDelivery::class)->prepare();
        $data = $this->data($first);
        $second = $this->register($azure, $data);
        $this->assertNotSame($first->binding_id, $second->binding_id);
        $this->assertDatabaseHas('mobile_push_deliveries', ['notification_id' => $notice->notification_id, 'status' => 'Cancelled']);
        $this->disable($first);
        $this->assertDatabaseHas('mobile_push_devices', ['id' => $second->id, 'user_id' => $azure->user_id, 'binding_id' => $second->binding_id, 'enabled' => true]);
        $this->api('POST', '/push/devices', $alice, $data)->assertConflict();
        $this->api('GET', '/notifications/'.$notice->notification_id, $azure)->assertNotFound();
        $this->api('GET', '/notifications/'.$notice->notification_id, $alice)->assertOk()->assertJsonPath('notification.is_read', false);
    }

    public function test_lost_response_can_be_disabled_without_session_and_stale_register_cannot_restore_it(): void
    {
        $user = $this->user();
        $data = $this->data();
        $device = $this->register($user, $data);
        $this->api('POST', '/push/disable', body: ['installation_id' => $data['installation_id'], 'installation_secret' => $data['installation_secret'], 'binding_ids' => [$data['registration_id']]])->assertOk();
        $this->assertDatabaseHas('mobile_push_devices', ['id' => $device->id, 'enabled' => false]);
        $this->assertNotSame($device->binding_id, DB::table('mobile_push_devices')->value('binding_id'));
        $this->api('POST', '/push/devices', $user, $this->data($device))->assertConflict();
        $this->api('POST', '/push/disable', body: ['installation_id' => $data['installation_id'], 'installation_secret' => str_repeat('b', 64), 'binding_ids' => [$data['registration_id']]])->assertOk();
    }

    public function test_logout_arriving_before_first_registration_prevents_a_late_subscription(): void
    {
        $data = $this->data();
        $this->api('POST', '/push/disable', body: ['installation_id' => $data['installation_id'], 'installation_secret' => $data['installation_secret'], 'binding_ids' => [$data['registration_id']]])->assertOk();
        $this->api('POST', '/push/devices', $this->user(), $data)->assertConflict();
        $this->assertDatabaseCount('mobile_push_devices', 0);
        Http::assertNothingSent();
    }

    public function test_silent_registration_preserves_unread_baseline_and_queued_delivery(): void
    {
        $user = $this->user();
        $history = $this->notification($user);
        $data = $this->data();
        $device = $this->register($user, $data);
        $new = $this->notification($user);
        app(MobilePushDelivery::class)->prepare();
        $repeat = $this->register($user, array_replace($data, ['expected_binding_id' => $device->binding_id, 'registration_id' => (string) Str::uuid()]));
        $this->assertSame($device->binding_id, $repeat->binding_id);
        $this->assertSame($history->notification_id, (int) $repeat->baseline_notification_id);
        $this->assertDatabaseHas('mobile_push_deliveries', ['notification_id' => $new->notification_id, 'status' => 'Pending']);
        $this->assertDatabaseCount('mobile_push_deliveries', 1);
    }

    public function test_unread_updates_are_sent_once_per_device_with_generic_content_and_receipts(): void
    {
        $user = $this->user();
        $this->notification($user);
        $this->register($user);
        $this->register($user);
        $new = $this->notification($user);
        $this->notification($user, true);
        $this->notification($this->user());
        Http::fake(['*/push/send' => fn () => Http::response(['data' => ['status' => 'ok', 'id' => (string) Str::uuid()]]),
            '*/push/getReceipts' => fn ($request) => Http::response(['data' => array_fill_keys($request['ids'], ['status' => 'ok'])])]);
        $delivery = app(MobilePushDelivery::class);
        $delivery->run();
        $delivery->run();
        Http::assertSentCount(2);
        Http::assertSent(fn ($request) => $request['title'] === 'Hanaply' && $request['body'] === 'You have an update. Open Hanaply to view it.' && $request['data']['notification_id'] === $new->notification_id && ! str_contains($request->body(), 'Private'));
        $this->assertDatabaseCount('mobile_push_deliveries', 2);
        $this->travel(16)->minutes();
        $delivery->run();
        $this->assertSame(2, DB::table('mobile_push_deliveries')->where('status', 'Confirmed')->count());
        $this->assertFalse($new->fresh()->is_read);
        $this->assertDatabaseCount('payments', 0);
        Http::assertSentCount(3);
    }

    public function test_read_password_changed_suspended_and_disabled_subscriptions_cancel_sends(): void
    {
        foreach (['read', 'password', 'suspended', 'disabled'] as $reason) {
            $user = $this->user();
            $device = $this->register($user);
            $notice = $this->notification($user);
            $delivery = app(MobilePushDelivery::class);
            $delivery->prepare();
            if ($reason === 'read') {
                $notice->update(['is_read' => true]);
            }
            if ($reason === 'password') {
                $user->increment('api_token_version');
            }
            if ($reason === 'suspended') {
                $user->update(['account_status' => 'suspended']);
            }
            if ($reason === 'disabled') {
                $this->disable($device);
            }
            $delivery->run();
            $this->assertDatabaseHas('mobile_push_deliveries', ['notification_id' => $notice->notification_id, 'status' => 'Cancelled']);
        }
        Http::assertNothingSent();
    }

    public function test_invalid_tokens_disable_subscriptions_and_ambiguous_sends_are_not_retried(): void
    {
        $user = $this->user();
        $device = $this->register($user);
        $notice = $this->notification($user);
        Http::fake(['*/push/send' => Http::response(['data' => ['status' => 'error', 'details' => ['error' => 'DeviceNotRegistered']]])]);
        $delivery = app(MobilePushDelivery::class);
        $delivery->run();
        $this->assertDatabaseHas('mobile_push_devices', ['id' => $device->id, 'enabled' => false]);
        $this->assertDatabaseHas('mobile_push_deliveries', ['notification_id' => $notice->notification_id, 'status' => 'Failed', 'last_error' => 'DeviceNotRegistered']);
        $other = $this->user();
        $this->register($other);
        $this->notification($other);
        Http::fake(['*/push/send' => Http::failedConnection()]);
        $delivery->run();
        $delivery->run();
        $this->assertSame(1, DB::table('mobile_push_deliveries')->where('status', 'Uncertain')->count());
    }

    public function test_rate_limits_have_bounded_retries_and_stale_receipts_cannot_disable_new_owner(): void
    {
        $user = $this->user();
        $device = $this->register($user);
        $notice = $this->notification($user);
        Http::fake(['*/push/send' => Http::response([], 429)]);
        $delivery = app(MobilePushDelivery::class);
        $delivery->run();
        $this->travel(31)->seconds();
        $delivery->run();
        $this->travel(61)->seconds();
        $delivery->run();
        $this->assertDatabaseHas('mobile_push_deliveries', ['notification_id' => $notice->notification_id, 'attempts' => 3, 'status' => 'Failed']);
        $this->notification($user);
        Http::fake(['*/push/send' => Http::response(['data' => ['status' => 'ok', 'id' => (string) Str::uuid()]])]);
        $delivery->run();
        $ticket = DB::table('mobile_push_deliveries')->where('status', 'Ticketed')->first();
        Http::fake(['*/push/getReceipts' => function () use ($device, $ticket) {
            $this->register($this->user(), $this->data($device));

            return Http::response(['data' => [$ticket->ticket_id => ['status' => 'error', 'details' => ['error' => 'DeviceNotRegistered']]]]);
        }]);
        $this->travel(16)->minutes();
        $delivery->run();
        $this->assertDatabaseHas('mobile_push_devices', ['id' => $device->id, 'enabled' => true]);
    }

    public function test_disabled_configuration_sends_nothing_and_duplicate_tickets_are_not_reused(): void
    {
        $user = $this->user();
        $this->register($user);
        $this->notification($user);
        $this->notification($user);
        config(['mobile-push.enabled' => false]);
        $this->artisan('push:dispatch')->assertExitCode(0);
        Http::assertNothingSent();
        config(['mobile-push.enabled' => true]);
        Http::fake(['*/push/send' => Http::response(['data' => ['status' => 'ok', 'id' => (string) Str::uuid()]])]);
        app(MobilePushDelivery::class)->run();
        $this->assertSame(1, DB::table('mobile_push_deliveries')->where('status', 'Ticketed')->count());
        $this->assertDatabaseHas('mobile_push_deliveries', ['status' => 'Uncertain', 'last_error' => 'DuplicateTicket']);
    }
}
