<?php

namespace Tests\Feature;

use App\Models\Notification;
use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MessagingInboxTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function booking(?User $client = null, ?User $worker = null): ServiceRequest
    {
        $client ??= User::factory()->create(['role' => 'client']);
        $worker ??= User::factory()->create(['role' => 'worker']);

        return ServiceRequest::factory()->create(['client_id' => $client->clientProfile()->firstOrCreate()->client_id,
            'worker_id' => $worker->workerProfile()->firstOrCreate()->worker_id, 'category_id' => SkillCategory::factory()->create()->category_id,
            'job_description' => 'Repair the kitchen outlet', 'service_address' => 'Bongabong', 'scheduled_date' => '2026-11-15 01:00:00', 'status' => 'Pending', 'total_amount' => 500]);
    }

    private function message(ServiceRequest $booking, User $sender, string $body, string $time = '2026-10-30 02:00:00'): int
    {
        return DB::table('booking_messages')->insertGetId(['request_id' => $booking->request_id, 'sender_id' => $sender->user_id,
            'body' => $body, 'created_at' => $time, 'updated_at' => $time]);
    }

    private function receipt(User $recipient, ?ServiceRequest $booking = null, string $type = 'message'): Notification
    {
        return Notification::factory()->create(['user_id' => $recipient->user_id, 'related_request_id' => $booking?->request_id,
            'notification_type' => $type, 'title' => 'Booking update', 'message' => 'Please check your booking.', 'is_read' => false, 'read_at' => null]);
    }

    public function test_inbox_orders_recent_activity_and_only_counts_the_recipients_unread_messages(): void
    {
        $client = User::factory()->create();
        $worker = User::factory()->create(['role' => 'worker']);
        $older = $this->booking($client, $worker);
        $newer = $this->booking($client, $worker);
        $older->forceFill(['created_at' => '2026-10-01 00:00:00'])->save();
        $newer->forceFill(['created_at' => '2026-10-29 00:00:00'])->save();
        $this->message($older, $worker, 'First message', '2026-10-30 01:00:00');
        $this->message($older, $worker, 'Latest appointment update');
        $this->receipt($client, $older);
        $this->receipt($client, $older);
        $this->receipt($client, $older, 'request');
        $this->receipt($worker, $older);
        $this->receipt($client, $newer);
        $private = $this->booking();
        $this->message($private, $private->worker->user, 'Private outsider message', '2026-10-30 03:00:00');

        $response = $this->actingAs($client)->getJson('/api/conversations')->assertOk()->assertHeaderContains('Cache-Control', 'no-store');

        $response->assertJsonPath('total', 2)->assertJsonPath('data.0.request_id', $older->request_id)
            ->assertJsonPath('data.0.last_message', 'Latest appointment update')->assertJsonPath('data.0.unread_count', 2)
            ->assertJsonPath('data.1.last_message', null)->assertJsonPath('data.1.unread_count', 1);
        $this->assertStringNotContainsString('Private outsider message', $response->getContent());
        $this->actingAs($worker)->getJson('/api/conversations')->assertOk()->assertJsonPath('data.0.unread_count', 1);
    }

    public function test_inbox_pagination_is_stable_for_equal_activity_dates(): void
    {
        $client = User::factory()->create();
        $worker = User::factory()->create(['role' => 'worker']);
        $ids = [];
        for ($index = 0; $index < 11; $index++) {
            $booking = $this->booking($client, $worker);
            $booking->forceFill(['created_at' => '2026-10-30 00:00:00'])->save();
            $ids[] = $booking->request_id;
        }

        $page = $this->actingAs($client)->getJson('/api/conversations')->assertOk()->assertJsonPath('per_page', 10)->assertJsonCount(10, 'data');

        $this->assertSame(array_slice(array_reverse($ids), 0, 10), array_column($page->json('data'), 'request_id'));
        $this->getJson($page->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.request_id', $ids[0]);
    }

    public function test_message_history_is_paginated_and_fetching_it_does_not_mark_notifications_read(): void
    {
        $client = User::factory()->create();
        $booking = $this->booking($client);
        for ($index = 1; $index <= 31; $index++) {
            $this->message($booking, $booking->worker->user, 'Message '.$index);
        }
        $receipt = $this->receipt($client, $booking);

        $page = $this->actingAs($client)->getJson('/api/requests/'.$booking->request_id.'/messages')->assertOk();

        $page->assertJsonCount(30, 'data')->assertJsonPath('data.0.body', 'Message 31')->assertJsonPath('read_through_notification_id', $receipt->notification_id);
        $this->getJson($page->json('next_page_url'))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.body', 'Message 1');
        $this->assertFalse($receipt->fresh()->is_read);
    }

    public function test_read_acknowledgements_preserve_later_messages_other_recipients_and_other_notification_types(): void
    {
        $client = User::factory()->create();
        $booking = $this->booking($client);
        $seen = $this->receipt($client, $booking);
        $otherRecipient = $this->receipt($booking->worker->user, $booking);
        $otherBooking = $this->receipt($client, $this->booking($client));
        $statusUpdate = $this->receipt($client, $booking, 'request');
        $path = '/api/requests/'.$booking->request_id.'/messages';
        $cutoff = $this->actingAs($client)->getJson($path)->assertOk()->json('read_through_notification_id');
        $later = $this->receipt($client, $booking);

        $this->patchJson($path.'/read', ['through_notification_id' => $cutoff])->assertOk();

        $this->assertTrue($seen->fresh()->is_read);
        $readAt = $seen->fresh()->read_at->toIso8601String();
        foreach ([$otherRecipient, $otherBooking, $statusUpdate, $later] as $unread) {
            $this->assertFalse($unread->fresh()->is_read);
            $this->assertNull($unread->fresh()->read_at);
        }
        $this->travel(1)->minutes();
        $this->patchJson($path.'/read', ['through_notification_id' => $cutoff])->assertOk();
        $this->assertSame($readAt, $seen->fresh()->read_at->toIso8601String());
    }

    #[DataProvider('forbiddenRoles')]
    public function test_non_participants_cannot_mark_a_conversation_read(string $role): void
    {
        $booking = $this->booking();
        $receipt = $this->receipt($booking->client->user, $booking);
        $outsider = User::factory()->create(['role' => $role]);

        $this->actingAs($outsider)->patchJson('/api/requests/'.$booking->request_id.'/messages/read', ['through_notification_id' => $receipt->notification_id])->assertForbidden();

        $this->assertFalse($receipt->fresh()->is_read);
    }

    public function test_read_acknowledgements_require_authentication_a_valid_snapshot_and_an_existing_booking(): void
    {
        $client = User::factory()->create();
        $booking = $this->booking($client);
        $receipt = $this->receipt($client, $booking);
        $path = '/api/requests/'.$booking->request_id.'/messages/read';
        $this->patchJson($path, ['through_notification_id' => $receipt->notification_id])->assertUnauthorized();
        $this->actingAs($client);
        foreach ([[], ['through_notification_id' => -1], ['through_notification_id' => []], ['through_notification_id' => 'latest']] as $body) {
            $this->patchJson($path, $body)->assertUnprocessable()->assertJsonValidationErrors('through_notification_id');
        }
        $this->patchJson($path, ['through_notification_id' => 0])->assertOk();
        $this->assertFalse($receipt->fresh()->is_read);
        $this->patchJson('/api/requests/999999/messages/read', ['through_notification_id' => 1])->assertNotFound();
        $this->patchJson('/api/requests/not-a-booking/messages/read', ['through_notification_id' => 1])->assertNotFound();
        $this->getJson('/api/requests/not-a-booking/messages')->assertNotFound();
        $this->postJson('/api/requests/not-a-booking/messages', ['body' => 'Invalid request'])->assertNotFound();
    }

    public function test_notifications_include_the_owners_unread_total_across_pages(): void
    {
        $client = User::factory()->create();
        for ($index = 0; $index < 12; $index++) {
            $this->receipt($client);
        }
        Notification::where('user_id', $client->user_id)->orderBy('notification_id')->firstOrFail()->update(['is_read' => true, 'read_at' => now()]);
        $this->receipt(User::factory()->create());

        $page = $this->actingAs($client)->getJson('/api/notifications')->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('unread_count', 11)->assertJsonPath('total', 12);

        $this->getJson($page->json('next_page_url'))->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('unread_count', 11);
    }

    public static function forbiddenRoles(): array
    {
        return [['client'], ['worker'], ['admin']];
    }
}
