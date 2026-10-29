<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class NestedWorkerSkillsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4)]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function api(string $method, string $uri, string $token, array $data = []): TestResponse
    {
        Auth::setDefaultDriver('web');

        return $this->json($method, $uri, $data, ['Authorization' => 'Bearer '.$token]);
    }

    private function token(User $user): string
    {
        Auth::setDefaultDriver('web');

        return $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'DemoOnly!ChangeMe2026'])->assertOk()->json('data.access_token');
    }

    public function test_nested_owner_crud_uses_the_parent_id_and_global_and_nested_reads_agree(): void
    {
        $worker = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $token = $this->token($worker->user);
        $path = '/api/v1/worker-profiles/'.$worker->worker_id.'/skills';
        $payload = ['data' => ['attributes' => ['category_id' => $category->category_id, 'years_experience' => 2]]];

        $response = $this->api('POST', $path, $token, $payload)->assertCreated();

        $id = $response->json('data.worker_skill_id');
        $response->assertJsonPath('data.worker_id', $worker->worker_id);
        $this->api('GET', $path.'/'.$id, $token)->assertOk()->assertJsonPath('data', $response->json('data'));
        $this->api('GET', '/api/v1/worker-skills/'.$id, $token)->assertOk()->assertJsonPath('data', $response->json('data'));
        $this->api('PATCH', $path.'/'.$id, $token, ['data' => ['attributes' => ['years_experience' => 5]]])->assertOk()->assertJsonPath('data.years_experience', 5);
        $this->api('DELETE', $path.'/'.$id, $token)->assertOk();
        $this->api('DELETE', $path.'/'.$id, $token)->assertNotFound();
        $this->assertDatabaseCount('worker_skills', 0);
    }

    #[DataProvider('childMethods')]
    public function test_wrong_parent_child_pairs_return_404_even_for_admins(string $method): void
    {
        $parent = WorkerProfile::factory()->create();
        $other = WorkerSkill::factory()->create(['years_experience' => 2]);
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = ['data' => ['attributes' => ['category_id' => $other->category_id, 'years_experience' => 9], 'meta' => ['reason' => 'Wrong parent must be refused']]];

        $this->api($method, '/api/v1/worker-profiles/'.$parent->worker_id.'/skills/'.$other->worker_skill_id, $token, $payload)->assertNotFound();

        $this->assertDatabaseHas('worker_skills', ['worker_skill_id' => $other->worker_skill_id, 'years_experience' => 2]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_nested_creation_cannot_target_another_worker_or_override_the_url_with_a_body_relationship(): void
    {
        $owner = WorkerProfile::factory()->create();
        $other = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $token = $this->token($owner->user);
        $payload = ['data' => ['attributes' => ['category_id' => $category->category_id]]];

        $this->api('POST', '/api/v1/worker-profiles/'.$other->worker_id.'/skills', $token, $payload)->assertUnprocessable()->assertJsonValidationErrors('worker');
        $payload['data']['relationships']['worker']['data']['id'] = $other->worker_id;
        $this->api('POST', '/api/v1/worker-profiles/'.$owner->worker_id.'/skills', $token, $payload)->assertUnprocessable()->assertJsonValidationErrors('data.relationships');
        $this->assertDatabaseCount('worker_skills', 0);
    }

    public function test_nested_lists_paginate_and_keep_filters_sort_and_ownership_scope(): void
    {
        $worker = WorkerProfile::factory()->create();
        for ($index = 1; $index <= 11; $index++) {
            WorkerSkill::factory()->create(['worker_id' => $worker->worker_id, 'years_experience' => $index]);
        }
        WorkerSkill::factory()->create(['years_experience' => 80]);
        $token = $this->token($worker->user);
        $path = '/api/v1/worker-profiles/'.$worker->worker_id.'/skills';

        $response = $this->api('GET', $path.'?sort=-years_experience&worker_id=999999', $token)->assertOk();

        $response->assertJsonPath('total', 11)->assertJsonCount(10, 'data')->assertJsonPath('data.0.years_experience', 11);
        $this->api('GET', $response->json('next_page_url'), $token)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.years_experience', 1);
        $categoryId = $response->json('data.0.category_id');
        $this->api('GET', $path.'?category_id='.$categoryId, $token)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.category_id', $categoryId);
        $this->api('GET', $path.'?category_id[]=1', $token)->assertUnprocessable()->assertJsonValidationErrors('category_id');
    }

    public function test_put_is_admin_only_and_requires_all_fields_while_patch_is_partial(): void
    {
        $skill = WorkerSkill::factory()->create(['years_experience' => 1]);
        $path = '/api/v1/worker-profiles/'.$skill->worker_id.'/skills/'.$skill->worker_skill_id;
        $workerToken = $this->token($skill->worker->user);
        $body = ['data' => ['attributes' => ['category_id' => $skill->category_id, 'years_experience' => 5], 'meta' => ['reason' => 'Replace the skill details']]];

        $this->api('PUT', $path, $workerToken, $body)->assertForbidden();
        $admin = User::factory()->create(['role' => 'admin']);
        $adminToken = $this->token($admin);
        $this->api('PUT', $path, $adminToken, ['data' => ['attributes' => ['category_id' => $skill->category_id], 'meta' => ['reason' => 'Incomplete replacement']]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.attributes.years_experience');
        $this->api('PUT', $path, $adminToken, $body)->assertOk()->assertJsonPath('data.years_experience', 5);
        $this->api('PUT', $path, $adminToken, $body)->assertOk();
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'target_id' => $skill->worker_skill_id]);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_skill_deletion_preserves_completed_bookings_and_disables_the_worker(): void
    {
        $worker = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $skill = WorkerSkill::factory()->create(['worker_id' => $worker->worker_id]);
        $client = User::factory()->create()->clientProfile()->create();
        $booking = ServiceRequest::factory()->create(['client_id' => $client->client_id, 'worker_id' => $worker->worker_id, 'category_id' => $skill->category_id,
            'job_description' => 'Completed repair', 'service_address' => 'Bongabong', 'scheduled_date' => '2026-10-01 09:00:00', 'status' => 'Completed', 'total_amount' => 500]);
        $token = $this->token($worker->user);

        $this->api('DELETE', '/api/v1/worker-profiles/'.$worker->worker_id.'/skills/'.$skill->worker_skill_id, $token)->assertOk();

        $this->assertModelExists($booking);
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Pending', 'is_available' => false]);
        $this->assertModelExists($skill->category);
    }

    public function test_other_workers_cannot_list_private_skill_records(): void
    {
        $worker = WorkerProfile::factory()->create();
        $token = $this->token(WorkerProfile::factory()->create()->user);

        $this->api('GET', '/api/v1/worker-profiles/'.$worker->worker_id.'/skills', $token)->assertForbidden();
    }

    public static function childMethods(): array
    {
        return [['GET'], ['PATCH'], ['PUT'], ['DELETE']];
    }
}
