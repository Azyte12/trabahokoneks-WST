<?php

namespace Tests\Feature;

use App\Http\Requests\Api\V1\ReplaceWorkerSkillRequest;
use App\Http\Requests\Api\V1\StoreWorkerSkillRequest;
use App\Http\Requests\Api\V1\UpdateWorkerSkillRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

class LeastPrivilegeTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4)]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    public function test_skill_rules_can_be_inspected_without_authentication_and_never_allow_assigning_a_worker(): void
    {
        $worker = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $body = ['data' => ['attributes' => ['category_id' => $category->category_id], 'relationships' => ['worker' => ['data' => ['id' => $worker->worker_id]]]]];
        $request = StoreWorkerSkillRequest::create('/api/v1/worker-skills', 'POST', $body);
        $request->setUserResolver(fn () => null);

        $validator = Validator::make($body, $request->rules());

        $this->assertFalse($request->authorize());
        $this->assertTrue($validator->fails());
        $this->assertSame(['data.relationships.worker.data.id'], $validator->errors()->keys());
        foreach ([UpdateWorkerSkillRequest::class => 'PATCH', ReplaceWorkerSkillRequest::class => 'PUT'] as $class => $method) {
            $edit = $class::create('/api/v1/worker-skills/1', $method, $body);
            $edit->setUserResolver(fn () => null);
            $this->assertFalse($edit->authorize());
            $this->assertArrayHasKey('data.relationships', Validator::make($body, $edit->rules())->errors()->toArray());
        }
    }

    public function test_a_worker_with_a_forged_broad_claim_still_cannot_assign_another_worker(): void
    {
        $worker = WorkerProfile::factory()->create();
        $other = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $guard = Auth::guard('api');
        $token = $guard->claims(['abilities' => ['worker-skill:own:create', 'worker-skill:create']])->login($worker->user);
        $guard->claims([]);
        Auth::setDefaultDriver('web');
        $body = ['data' => ['attributes' => ['category_id' => $category->category_id], 'relationships' => ['worker' => ['data' => ['id' => $other->worker_id]]]]];

        $this->withToken($token)->postJson('/api/v1/worker-skills', $body)->assertUnprocessable()->assertJsonValidationErrors('data.relationships.worker.data.id');

        $this->assertDatabaseCount('worker_skills', 0);
        data_set($body, 'data.relationships.worker.data.id', $worker->worker_id);
        Auth::setDefaultDriver('web');
        $this->withToken($token)->postJson('/api/v1/worker-skills', $body)->assertCreated();
        $this->assertDatabaseHas('worker_skills', ['worker_id' => $worker->worker_id, 'category_id' => $category->category_id]);
    }

    public function test_an_admin_role_does_not_grant_unlisted_token_permissions_or_unknown_policy_actions(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $skill = WorkerSkill::factory()->create();
        $guard = Auth::guard('api');
        $token = $guard->claims(['abilities' => ['category:create']])->login($admin);
        $guard->claims([]);
        Auth::setDefaultDriver('web');

        $this->withToken($token)->postJson('/api/v1/worker-skills', ['data' => ['attributes' => ['category_id' => $skill->category_id],
            'relationships' => ['worker' => ['data' => ['id' => $skill->worker_id]]], 'meta' => ['reason' => 'No worker skill scope granted']]])->assertForbidden();

        $this->assertFalse(Gate::forUser($admin)->allows('forceDelete', $skill));
        $this->assertFalse(Gate::forUser($admin)->allows('restore', $skill));
        $this->assertDatabaseCount('worker_skills', 1);
        $this->assertDatabaseCount('audit_logs', 0);
    }
}
