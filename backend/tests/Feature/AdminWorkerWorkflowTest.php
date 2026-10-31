<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AdminWorkerWorkflowTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function participants(): array
    {
        $client = User::factory()->create();
        $client->clientProfile()->create();
        $worker = User::factory()->create(['role' => 'worker']);
        $profile = $worker->workerProfile()->create(['verification_status' => 'Verified', 'is_available' => true, 'bio' => 'Electrical services',
            'base_rate' => 500, 'years_experience' => 2, 'latitude' => 12.75, 'longitude' => 121.49]);
        $category = SkillCategory::factory()->create();
        $profile->skillCategories()->attach($category->category_id);

        return [$client, $worker, $profile, $category];
    }

    private function requestData(int $workerId, int $categoryId): array
    {
        return ['worker_id' => $workerId, 'category_id' => $categoryId, 'job_description' => 'Repair the electrical outlet.',
            'service_address' => 'Bongabong, Oriental Mindoro', 'scheduled_date' => CarbonImmutable::now('Asia/Manila')->addWeeks(2)->startOfWeek()->setTime(9, 0)->toIso8601String()];
    }

    public function test_admin_can_moderate_accounts_with_audit_and_suspended_sessions_are_blocked(): void
    {
        [, $worker, $profile] = $this->participants();
        $admin = User::factory()->create(['role' => 'admin']);
        DB::table('sessions')->insert(['id' => 'existing-session', 'user_id' => $worker->user_id, 'payload' => '', 'last_activity' => time()]);
        $this->actingAs($admin)->getJson('/api/admin/accounts?role=worker')->assertOk()->assertJsonCount(1, 'data');
        $this->patchJson('/api/admin/accounts/'.$worker->user_id.'/status', ['account_status' => 'suspended', 'reason' => 'Identity needs investigation.'])->assertOk();
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $profile->worker_id, 'is_available' => false]);
        $this->assertDatabaseMissing('sessions', ['id' => 'existing-session']);
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'account_status', 'target_id' => $worker->user_id]);
        $this->actingAs($worker->fresh())->getJson('/api/worker/requests')->assertForbidden();
        $this->getJson('/api/me')->assertForbidden();
        $this->actingAs($admin)->patchJson('/api/admin/accounts/'.$worker->user_id.'/status', ['account_status' => 'active', 'reason' => 'Investigation complete.'])->assertOk();
        $this->actingAs($worker->fresh())->getJson('/api/worker/requests')->assertOk();
        $this->actingAs($admin)->patchJson('/api/admin/accounts/'.$admin->user_id.'/status', ['account_status' => 'suspended', 'reason' => 'Invalid self moderation'])->assertForbidden();
    }

    public function test_admin_can_manage_categories_without_removing_existing_skills(): void
    {
        [$client, , $profile, $category] = $this->participants();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->postJson('/api/admin/categories', ['category_name' => 'Gardening', 'description' => 'Garden care', 'is_active' => true, 'reason' => 'Add local service'])->assertCreated();
        $this->postJson('/api/admin/categories', ['category_name' => 'Gardening', 'is_active' => true, 'reason' => 'Duplicate category'])->assertUnprocessable();
        $this->putJson('/api/admin/categories/'.$category->category_id, ['category_name' => $category->category_name, 'description' => 'Temporarily closed', 'is_active' => false, 'reason' => 'Paused for review'])->assertOk();
        $this->assertDatabaseHas('worker_skills', ['worker_id' => $profile->worker_id, 'category_id' => $category->category_id]);
        $this->actingAs($client)->postJson('/api/client/requests', $this->requestData($profile->worker_id, $category->category_id))->assertUnprocessable();
        $this->postJson('/api/admin/categories', ['category_name' => 'Unauthorized', 'is_active' => true, 'reason' => 'Should be forbidden'])->assertForbidden();
    }

    public function test_ranking_settings_validate_totals_preserve_history_and_never_expose_secrets(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        config(['xendit.secret_key' => 'xnd_development_never_return_this', 'xendit.webhook_token' => 'never-return-webhook']);
        $this->actingAs($admin)->getJson('/api/admin/settings')->assertOk()->assertJsonPath('payments.mode', 'test')->assertDontSee('never_return_this')->assertDontSee('never-return-webhook');
        $weights = ['rating_weight' => 50, 'distance_weight' => 25, 'completed_jobs_weight' => 15, 'experience_weight' => 10, 'reason' => 'Adjust discovery priorities'];
        $this->putJson('/api/admin/settings', [...$weights, 'rating_weight' => 90])->assertUnprocessable();
        $this->putJson('/api/admin/settings', $weights)->assertOk();
        $this->putJson('/api/admin/settings', [...$weights, 'rating_weight' => 40, 'distance_weight' => 35])->assertOk();
        $this->assertDatabaseCount('ranking_settings', 2);
        $this->assertSame(1, DB::table('ranking_settings')->where('is_active', true)->count());
        $this->assertDatabaseCount('audit_logs', 2);
        $this->actingAs(User::factory()->create())->putJson('/api/admin/settings', $weights)->assertForbidden();
    }

    public function test_worker_hours_are_validated_and_bookings_respect_local_time(): void
    {
        [$client, $worker, $profile, $category] = $this->participants();
        $slots = [['day_of_week' => 1, 'start_time' => '08:00', 'end_time' => '17:00']];
        $this->actingAs($worker)->putJson('/api/worker/schedule', ['availability' => [...$slots, ['day_of_week' => 1, 'start_time' => '10:00', 'end_time' => '18:00']]])->assertUnprocessable();
        $this->putJson('/api/worker/schedule', ['availability' => [['day_of_week' => 7, 'start_time' => '17:00', 'end_time' => '08:00']]])->assertUnprocessable();
        $this->putJson('/api/worker/schedule', ['availability' => $slots])->assertOk();
        $booking = $this->requestData($profile->worker_id, $category->category_id);
        $outside = CarbonImmutable::parse($booking['scheduled_date'])->setTime(20, 0)->toIso8601String();
        $this->actingAs($client)->postJson('/api/client/requests', [...$booking, 'scheduled_date' => $outside])->assertUnprocessable();
        $id = $this->postJson('/api/client/requests', $booking)->assertCreated()->json('request_id');
        $this->assertDatabaseHas('service_requests', ['request_id' => $id, 'scheduled_date' => CarbonImmutable::parse($booking['scheduled_date'])->utc()->toDateTimeString()]);
        $month = CarbonImmutable::parse($booking['scheduled_date'])->format('Y-m');
        $this->actingAs($worker)->getJson('/api/worker/calendar?month='.$month)->assertOk()->assertJsonCount(1, 'jobs');
        $this->actingAs(User::factory()->create(['role' => 'worker']))->getJson('/api/worker/calendar?month='.$month)->assertOk()->assertJsonCount(0, 'jobs');
        $this->actingAs($client)->putJson('/api/worker/schedule', ['availability' => []])->assertForbidden();
    }

    public function test_quote_acceptance_and_worker_job_transitions_enforce_ownership_and_approval(): void
    {
        [$client, $worker, $profile, $category] = $this->participants();
        $id = $this->actingAs($client)->postJson('/api/client/requests', $this->requestData($profile->worker_id, $category->category_id))->assertCreated()->json('request_id');
        $this->actingAs($worker)->patchJson('/api/worker/requests/'.$id.'/status', ['status' => 'Completed'])->assertUnprocessable();
        $this->patchJson('/api/worker/requests/'.$id.'/status', ['status' => 'Accepted'])->assertOk();
        $this->patchJson('/api/worker/requests/'.$id.'/status', ['status' => 'In Progress'])->assertUnprocessable();
        $this->putJson('/api/worker/requests/'.$id.'/quote', ['quoted_amount' => 750, 'quote_notes' => 'Outlet repair including materials'])->assertOk();
        $this->actingAs(User::factory()->create())->postJson('/api/client/requests/'.$id.'/quote/accept', ['quote_version' => 1])->assertForbidden();
        $this->actingAs($client)->postJson('/api/client/requests/'.$id.'/quote/accept', ['quote_version' => 2])->assertUnprocessable();
        $this->postJson('/api/client/requests/'.$id.'/quote/accept', ['quote_version' => 1])->assertOk();
        $this->assertDatabaseHas('service_requests', ['request_id' => $id, 'total_amount' => 750, 'quote_status' => 'Accepted']);
        $this->actingAs($worker)->patchJson('/api/worker/requests/'.$id.'/status', ['status' => 'In Progress'])->assertOk();
        $this->putJson('/api/worker/requests/'.$id.'/quote', ['quoted_amount' => 900, 'quote_notes' => 'Cannot change started work'])->assertUnprocessable();
        $this->patchJson('/api/worker/requests/'.$id.'/status', ['status' => 'Completed'])->assertOk();
        $this->actingAs($client)->postJson('/api/client/requests/'.$id.'/review', ['rating_score' => 5, 'review_comment' => 'Excellent service'])->assertCreated();
        $this->postJson('/api/client/requests/'.$id.'/review', ['rating_score' => 5])->assertUnprocessable();
        $this->getJson('/api/client/requests')->assertOk()->assertJsonPath('data.0.submitted_rating', 5);
        $this->actingAs($worker)->getJson('/api/worker/reviews')->assertOk()->assertJsonPath('data.0.rating_score', 5);
    }

    public function test_worker_active_filter_is_applied_before_pagination_and_cannot_double_book(): void
    {
        [$client, $worker, $profile, $category] = $this->participants();
        $booking = $this->requestData($profile->worker_id, $category->category_id);
        $first = $this->actingAs($client)->postJson('/api/client/requests', $booking)->assertCreated()->json('request_id');
        $second = $this->postJson('/api/client/requests', $booking)->assertCreated()->json('request_id');
        $this->actingAs($worker)->patchJson('/api/worker/requests/'.$first.'/status', ['status' => 'Accepted'])->assertOk();
        $this->patchJson('/api/worker/requests/'.$second.'/status', ['status' => 'Accepted'])->assertUnprocessable();
        $this->getJson('/api/worker/requests?view=active')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.request_id', $first);
        $this->getJson('/api/worker/requests?view=requests')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.request_id', $second);
        $this->actingAs($client)->postJson('/api/client/requests', $booking)->assertUnprocessable();
    }

    public function test_account_settings_password_and_client_address_work_without_affecting_other_accounts(): void
    {
        [$client, $worker] = $this->participants();
        $this->actingAs($client)->patchJson('/api/account/profile', ['full_name' => $client->full_name, 'contact_number' => '09123456789'])->assertOk();
        $this->patchJson('/api/account/profile', ['full_name' => $client->full_name, 'contact_number' => null])->assertUnprocessable();
        $this->postJson('/api/account/password', ['current_password' => 'WrongPassword', 'password' => 'NewTestingPassword123', 'password_confirmation' => 'NewTestingPassword123'])->assertUnprocessable();
        $this->postJson('/api/account/password', ['current_password' => 'DemoOnly!ChangeMe2026', 'password' => 'NewTestingPassword123', 'password_confirmation' => 'NewTestingPassword123'])->assertOk();
        $this->assertTrue(Hash::check('NewTestingPassword123', $client->fresh()->password_hash));
        $address = ['address_details' => 'Main Street', 'barangay' => 'Poblacion', 'municipality' => 'Bongabong', 'province' => 'Oriental Mindoro', 'latitude' => 12.75, 'longitude' => 121.49];
        $this->putJson('/api/client/address', $address)->assertOk();
        $this->putJson('/api/client/address', [...$address, 'address_details' => 'Updated address'])->assertOk();
        $this->assertDatabaseCount('service_locations', 1);
        $this->getJson('/api/client/address')->assertJsonPath('location.address_details', 'Updated address');
        $this->getJson('/api/workers')->assertJsonPath('origin.label', 'Saved service location');
        $this->actingAs($worker)->getJson('/api/client/address')->assertForbidden();
        $other = User::factory()->create();
        $other->clientProfile()->create();
        $this->actingAs($other)->getJson('/api/client/address')->assertJsonPath('location', null);
    }

    public function test_quote_revision_invalidates_prior_approval_and_notifications_remain_private(): void
    {
        [$client, $worker, $profile, $category] = $this->participants();
        $id = $this->actingAs($client)->postJson('/api/client/requests', $this->requestData($profile->worker_id, $category->category_id))->assertCreated()->json('request_id');
        $quote = ['quoted_amount' => 700, 'quote_notes' => 'Service and materials'];
        $this->actingAs($worker)->putJson('/api/worker/requests/'.$id.'/quote', $quote)->assertOk();
        $this->actingAs($client)->postJson('/api/client/requests/'.$id.'/quote/accept', ['quote_version' => 1])->assertOk();
        $this->actingAs($worker)->putJson('/api/worker/requests/'.$id.'/quote', [...$quote, 'quoted_amount' => 800])->assertOk();
        $this->assertDatabaseHas('service_requests', ['request_id' => $id, 'quote_status' => 'Proposed', 'quote_version' => 2]);
        $this->actingAs($client)->postJson('/api/client/requests/'.$id.'/quote/accept', ['quote_version' => 1])->assertUnprocessable();
        $this->postJson('/api/client/requests/'.$id.'/quote/accept', ['quote_version' => 2])->assertOk();
        $this->patchJson('/api/notifications/read-all')->assertOk();
        $this->assertSame(0, DB::table('notifications')->where('user_id', $client->user_id)->where('is_read', false)->count());
        $this->assertGreaterThan(0, DB::table('notifications')->where('user_id', $worker->user_id)->where('is_read', false)->count());
    }

    public function test_only_admin_can_cancel_unstarted_bookings_with_a_recorded_reason(): void
    {
        [$client, , $profile, $category] = $this->participants();
        $id = $this->actingAs($client)->postJson('/api/client/requests', $this->requestData($profile->worker_id, $category->category_id))->assertCreated()->json('request_id');
        $this->postJson('/api/admin/requests/'.$id.'/cancel', ['reason' => 'Unauthorized cancellation'])->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'admin']))->postJson('/api/admin/requests/'.$id.'/cancel', ['reason' => 'Both participants requested cancellation'])->assertOk();
        $this->assertDatabaseHas('service_requests', ['request_id' => $id, 'status' => 'Cancelled']);
        $this->assertDatabaseHas('audit_logs', ['action_type' => 'booking_cancellation', 'target_id' => $id]);
        $this->assertSame(2, DB::table('notifications')->where('title', 'Booking cancelled by Admin')->count());
        $this->postJson('/api/admin/requests/'.$id.'/cancel', ['reason' => 'Repeat cancellation'])->assertUnprocessable();
    }
}
