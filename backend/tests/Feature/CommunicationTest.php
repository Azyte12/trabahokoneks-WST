<?php

namespace Tests\Feature;

use App\Models\Notification;
use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CommunicationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_only_booking_participants_can_message_and_only_recipient_can_read_notification(): void
    {
        $client = User::factory()->create();
        $worker = User::factory()->create(['role' => 'worker']);
        $outsider = User::factory()->create();
        $clientProfile = $client->clientProfile()->create();
        $workerProfile = $worker->workerProfile()->create(['is_available' => false]);
        $category = SkillCategory::factory()->create();
        $id = DB::table('service_requests')->insertGetId([
            'client_id' => $clientProfile->client_id, 'worker_id' => $workerProfile->worker_id, 'category_id' => $category->category_id,
            'job_description' => 'Test booking', 'service_address' => 'Bongabong', 'scheduled_date' => now(),
            'status' => 'Pending', 'total_amount' => 500, 'created_at' => now(), 'updated_at' => now(),
        ], 'request_id');
        $url = '/api/requests/'.$id.'/messages';
        $this->actingAs($client)->postJson($url, ['body' => 'Can you confirm the appointment?'])->assertCreated()
            ->assertExactJson(['data' => null, 'message' => 'Message sent.', 'status' => 201]);
        $this->getJson('/api/conversations')->assertOk()->assertJsonCount(1, 'data');
        $this->actingAs($worker)->getJson($url)->assertOk()->assertJsonPath('data.0.body', 'Can you confirm the appointment?');
        $this->getJson('/api/notifications')->assertOk()->assertJsonCount(1, 'data');
        $notification = DB::table('notifications')->first();
        $this->actingAs($outsider)->getJson($url)->assertForbidden();
        $this->postJson($url, ['body' => 'Intrusion'])->assertForbidden();
        $this->getJson('/api/conversations')->assertJsonCount(0, 'data');
        $this->getJson('/api/notifications')->assertJsonCount(0, 'data');
        $this->patchJson('/api/notifications/'.$notification->notification_id.'/read')->assertNotFound();
        $this->actingAs($worker)->patchJson('/api/notifications/'.$notification->notification_id.'/read')->assertOk()
            ->assertExactJson(['data' => null, 'message' => 'Notification marked as read.', 'status' => 200]);
        $this->patchJson('/api/notifications/'.$notification->notification_id.'/read')->assertOk();
        $this->assertDatabaseHas('notifications', ['notification_id' => $notification->notification_id, 'is_read' => true]);
        $this->postJson($url, ['body' => '   '])->assertUnprocessable();
        $this->postJson($url, ['body' => str_repeat('x', 3001)])->assertUnprocessable();
        $this->assertDatabaseCount('booking_messages', 1);
    }

    public function test_mark_all_as_read_returns_the_response_envelope_and_only_updates_own_notifications(): void
    {
        $recipient = User::factory()->create();
        $otherUser = User::factory()->create();
        $notification = Notification::factory()->create([
            'user_id' => $recipient->user_id, 'notification_type' => 'message',
            'title' => 'New message', 'message' => 'A booking message is waiting.',
            'is_read' => false, 'read_at' => null,
        ]);
        $otherNotification = Notification::factory()->create([
            'user_id' => $otherUser->user_id, 'notification_type' => 'message',
            'title' => 'Other message', 'message' => 'A private message for another user.',
            'is_read' => false, 'read_at' => null,
        ]);

        $response = $this->actingAs($recipient)->patchJson('/api/notifications/read-all');

        $response->assertOk()->assertExactJson([
            'data' => null, 'message' => 'Notifications marked as read.', 'status' => 200,
        ]);
        $this->assertDatabaseHas('notifications', ['notification_id' => $notification->notification_id, 'is_read' => true]);
        $this->assertDatabaseHas('notifications', ['notification_id' => $otherNotification->notification_id, 'is_read' => false, 'read_at' => null]);
    }
}
