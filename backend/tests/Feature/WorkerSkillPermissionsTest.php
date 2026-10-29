<?php

namespace Tests\Feature;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class WorkerSkillPermissionsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4)]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function api(string $method, string $uri, ?string $token = null, array $data = []): TestResponse
    {
        Auth::setDefaultDriver('web');

        return $this->json($method, $uri, $data, $token === null ? [] : ['Authorization' => 'Bearer '.$token]);
    }

    private function token(User $user): string
    {
        return $this->api('POST', '/api/v1/auth/login', data: ['email' => $user->email, 'password' => 'DemoOnly!ChangeMe2026'])
            ->assertOk()->json('data.access_token');
    }

    private function payload(int $workerId, int $categoryId): array
    {
        return ['data' => ['attributes' => ['category_id' => $categoryId, 'years_experience' => 2], 'relationships' => ['worker' => ['data' => ['id' => $workerId]]]]];
    }

    public function test_worker_can_create_and_edit_only_their_own_skill_and_changes_require_verification(): void
    {
        $worker = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $category = SkillCategory::factory()->create();
        $token = $this->token($worker->user);

        $response = $this->api('POST', '/api/v1/worker-skills', $token, $this->payload($worker->worker_id, $category->category_id));

        $response->assertCreated();
        $id = $response->json('data.worker_skill_id');
        $response->assertExactJson(['data' => ['worker_skill_id' => $id, 'worker_id' => $worker->worker_id, 'category_id' => $category->category_id, 'years_experience' => 2],
            'message' => 'Worker skill created.', 'status' => 201])->assertHeader('Location', url('/api/v1/worker-skills/'.$id));
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Pending', 'is_available' => false]);
        $this->api('PATCH', '/api/v1/worker-skills/'.$id, $token, ['data' => ['attributes' => ['years_experience' => 4]]])
            ->assertOk()->assertJsonPath('data.years_experience', 4)->assertJsonPath('data.category_id', $category->category_id);
        $this->api('GET', '/api/v1/worker-skills/'.$id, $token)->assertOk();
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_a_worker_cannot_create_a_skill_for_someone_else_or_edit_their_skill(): void
    {
        $worker = WorkerProfile::factory()->create();
        $other = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $skill = WorkerSkill::factory()->create(['worker_id' => $other->worker_id, 'category_id' => $category->category_id, 'years_experience' => 3]);
        $token = $this->token($worker->user);

        $this->api('POST', '/api/v1/worker-skills', $token, $this->payload($other->worker_id, $category->category_id))
            ->assertUnprocessable()->assertJsonValidationErrors('data.relationships.worker.data.id');
        $this->api('PATCH', '/api/v1/worker-skills/'.$skill->worker_skill_id, $token, ['data' => ['attributes' => ['years_experience' => 9]]])->assertForbidden();
        $this->api('GET', '/api/v1/worker-skills/'.$skill->worker_skill_id, $token)->assertForbidden();
        $this->assertDatabaseHas('worker_skills', ['worker_skill_id' => $skill->worker_skill_id, 'years_experience' => 3]);
        $this->assertDatabaseCount('worker_skills', 1);
    }

    public function test_ownership_and_verification_cannot_be_changed_in_patch_payloads(): void
    {
        $skill = WorkerSkill::factory()->create();
        $token = $this->token($skill->worker->user);

        $this->api('PATCH', '/api/v1/worker-skills/'.$skill->worker_skill_id, $token,
            ['data' => ['attributes' => ['years_experience' => 2], 'relationships' => ['worker' => ['data' => ['id' => 999999]]]]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.relationships');
        $this->api('PATCH', '/api/v1/worker-skills/'.$skill->worker_skill_id, $token,
            ['data' => ['attributes' => ['verification_status' => 'Verified', 'is_available' => true]]])
            ->assertUnprocessable()->assertJsonValidationErrors('data.attributes');
        $this->assertDatabaseHas('worker_skills', ['worker_skill_id' => $skill->worker_skill_id, 'worker_id' => $skill->worker_id]);
    }

    public function test_admins_can_manage_other_workers_skills_with_an_audit_reason(): void
    {
        $worker = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $admin = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);
        $payload = $this->payload($worker->worker_id, $category->category_id);
        $this->api('POST', '/api/v1/worker-skills', $token, $payload)->assertUnprocessable()->assertJsonValidationErrors('data.meta.reason');
        $payload['data']['meta']['reason'] = 'Correct the service listing';

        $response = $this->api('POST', '/api/v1/worker-skills', $token, $payload)->assertCreated();

        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'action_type' => 'worker_skill', 'target_id' => $response->json('data.worker_skill_id')]);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_duplicates_and_inactive_categories_are_rejected_without_resetting_verification(): void
    {
        $worker = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $skill = WorkerSkill::factory()->create(['worker_id' => $worker->worker_id]);
        $inactive = SkillCategory::factory()->create(['is_active' => false]);
        $token = $this->token($worker->user);

        $this->api('POST', '/api/v1/worker-skills', $token, $this->payload($worker->worker_id, $skill->category_id))->assertUnprocessable();
        $this->api('POST', '/api/v1/worker-skills', $token, $this->payload($worker->worker_id, $inactive->category_id))->assertUnprocessable();
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Verified', 'is_available' => true]);
        $this->assertDatabaseCount('worker_skills', 1);
    }

    public function test_identical_edits_leave_verified_workers_available(): void
    {
        $worker = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $skill = WorkerSkill::factory()->create(['worker_id' => $worker->worker_id, 'years_experience' => 2]);
        $token = $this->token($worker->user);

        $this->api('PATCH', '/api/v1/worker-skills/'.$skill->worker_skill_id, $token, ['data' => ['attributes' => ['years_experience' => 2]]])->assertOk();

        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Verified', 'is_available' => true]);
    }

    public function test_client_tokens_sessions_and_tokens_without_the_ability_cannot_write(): void
    {
        $worker = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $payload = $this->payload($worker->worker_id, $category->category_id);
        $this->api('POST', '/api/v1/worker-skills', data: $payload)->assertUnauthorized();
        $this->actingAs($worker->user, 'web');
        $this->api('POST', '/api/v1/worker-skills', data: $payload)->assertUnauthorized();
        $clientToken = $this->token(User::factory()->create());
        $this->api('POST', '/api/v1/worker-skills', $clientToken, $payload)->assertForbidden();
        $guard = Auth::guard('api');
        $restricted = $guard->claims(['abilities' => []])->login($worker->user);
        $guard->claims([]);
        $this->api('POST', '/api/v1/worker-skills', $restricted, $payload)->assertForbidden();
        $this->assertDatabaseCount('worker_skills', 0);
    }

    #[DataProvider('invalidFields')]
    public function test_invalid_skill_fields_return_422(string $path, mixed $value): void
    {
        $worker = WorkerProfile::factory()->create();
        $category = SkillCategory::factory()->create();
        $token = $this->token($worker->user);
        $payload = $this->payload($worker->worker_id, $category->category_id);
        data_set($payload, $path, $value);

        $this->api('POST', '/api/v1/worker-skills', $token, $payload)->assertUnprocessable()->assertJsonValidationErrors($path);

        $this->assertDatabaseCount('worker_skills', 0);
    }

    public function test_audit_failure_rolls_back_admin_skill_changes_and_profile_flags(): void
    {
        $worker = WorkerProfile::factory()->create(['verification_status' => 'Verified', 'is_available' => true]);
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload($worker->worker_id, $category->category_id);
        $payload['data']['meta']['reason'] = 'Audit must be available';
        DB::unprepared("CREATE TRIGGER reject_skill_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit unavailable'); END");
        Exceptions::fake();

        $this->api('POST', '/api/v1/worker-skills', $token, $payload)->assertInternalServerError();

        $this->assertDatabaseCount('worker_skills', 0);
        $this->assertDatabaseHas('worker_profiles', ['worker_id' => $worker->worker_id, 'verification_status' => 'Verified', 'is_available' => true]);
        Exceptions::assertReported(QueryException::class);
    }

    public static function invalidFields(): array
    {
        return [['data.relationships.worker.data.id', 999999], ['data.relationships.worker.data.id', []],
            ['data.attributes.category_id', 999999], ['data.attributes.years_experience', -1], ['data.attributes.years_experience', 81]];
    }
}
