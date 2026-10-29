<?php

namespace Tests\Feature;

use App\Models\ServiceRequest;
use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerProfile;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class DeleteSkillCategoryApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4), 'jwt.blacklist_enabled' => true]);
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

    #[DataProvider('categoryStates')]
    public function test_admin_can_delete_an_unused_category_and_repeated_delete_returns_404(bool $active): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $category = SkillCategory::factory()->create(['category_name' => 'Unused category', 'is_active' => $active]);
        $other = SkillCategory::factory()->create();
        $token = $this->token($admin);
        $path = '/api/v1/skill-categories/'.$category->category_id;

        $this->api('DELETE', $path, $token)->assertOk()->assertExactJson(['data' => null, 'message' => 'Service category deleted.', 'status' => 200]);

        $this->assertDatabaseMissing('skill_categories', ['category_id' => $category->category_id]);
        $this->assertModelExists($other);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'action_type' => 'service_category', 'target_type' => 'skill_category',
            'target_id' => $category->category_id, 'description' => 'Deleted Unused category']);
        $this->api('GET', $path, $token)->assertNotFound();
        $this->api('DELETE', $path, $token)->assertNotFound();
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_categories_linked_to_worker_skills_return_409_without_removing_any_data(): void
    {
        $category = SkillCategory::factory()->create();
        $worker = WorkerProfile::factory()->create();
        $category->workers()->attach($worker);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token)->assertConflict()
            ->assertJsonPath('message', 'This category is in use. Deactivate it instead.');

        $this->assertModelExists($category);
        $this->assertDatabaseHas('worker_skills', ['worker_id' => $worker->worker_id, 'category_id' => $category->category_id]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_categories_used_only_by_historical_bookings_return_409_and_keep_the_history(): void
    {
        $category = SkillCategory::factory()->create(['is_active' => false]);
        $client = User::factory()->create()->clientProfile()->create();
        $worker = WorkerProfile::factory()->create();
        $booking = ServiceRequest::factory()->create(['client_id' => $client->client_id, 'worker_id' => $worker->worker_id,
            'category_id' => $category->category_id, 'job_description' => 'Completed repair', 'service_address' => 'Bongabong',
            'scheduled_date' => '2026-10-01 09:00:00', 'status' => 'Completed', 'total_amount' => 500, 'completed_at' => '2026-10-01 10:00:00']);
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token)->assertConflict();

        $this->assertModelExists($category);
        $this->assertModelExists($booking);
        $this->assertDatabaseCount('worker_skills', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('nonAdminRoles')]
    public function test_non_admin_tokens_receive_403_without_deleting_the_category(string $role): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => $role]));

        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token)->assertForbidden();

        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_missing_invalid_and_session_only_credentials_receive_401_and_suspended_admins_receive_403(): void
    {
        $category = SkillCategory::factory()->create();
        $path = '/api/v1/skill-categories/'.$category->category_id;
        $this->api('DELETE', $path)->assertUnauthorized();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'web');
        $this->api('DELETE', $path)->assertUnauthorized();
        $this->api('DELETE', $path, 'invalid-token')->assertUnauthorized();
        $token = $this->token($admin);
        $admin->update(['account_status' => 'suspended']);
        $this->api('DELETE', $path, $token)->assertForbidden();

        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_missing_categories_return_404_and_body_ids_cannot_redirect_deletion(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $token = $this->token($admin);
        $category = SkillCategory::factory()->create();
        $other = SkillCategory::factory()->create();

        $this->api('DELETE', '/api/v1/skill-categories/999999', $token)->assertNotFound();
        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token, ['category_id' => $other->category_id, 'admin_id' => 999999])->assertOk();

        $this->assertModelExists($other);
        $this->assertDatabaseMissing('skill_categories', ['category_id' => $category->category_id]);
        $this->assertDatabaseHas('audit_logs', ['admin_id' => $admin->user_id, 'target_id' => $category->category_id]);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_a_late_foreign_key_reference_returns_409_instead_of_a_server_error(): void
    {
        $category = SkillCategory::factory()->create();
        $worker = WorkerProfile::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::unprepared('CREATE TRIGGER link_before_delete BEFORE DELETE ON skill_categories BEGIN INSERT INTO worker_skills (worker_id, category_id) VALUES ('.$worker->worker_id.', OLD.category_id); END');

        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token)->assertConflict();

        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_audit_write_failure_rolls_back_the_deletion(): void
    {
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));
        DB::unprepared("CREATE TRIGGER reject_category_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit storage unavailable'); END");
        Exceptions::fake();

        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token)->assertInternalServerError();

        $this->assertModelExists($category);
        $this->assertDatabaseCount('audit_logs', 0);
        Exceptions::assertReported(QueryException::class);
    }

    public function test_browser_origin_admin_jwt_can_delete_without_a_csrf_cookie(): void
    {
        $this->app->instance('env', 'local');
        $this->withHeader('Origin', 'http://localhost:3000');
        $category = SkillCategory::factory()->create();
        $token = $this->token(User::factory()->create(['role' => 'admin']));

        $this->api('DELETE', '/api/v1/skill-categories/'.$category->category_id, $token)->assertOk();

        $this->assertDatabaseMissing('skill_categories', ['category_id' => $category->category_id]);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public static function categoryStates(): array
    {
        return ['active' => [true], 'inactive' => [false]];
    }

    public static function nonAdminRoles(): array
    {
        return [['client'], ['worker']];
    }
}
