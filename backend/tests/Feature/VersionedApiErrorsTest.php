<?php

namespace Tests\Feature;

use App\Http\Responses\ApiErrorResponse;
use App\Models\User;
use App\Models\WorkerSkill;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class VersionedApiErrorsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'cache.default' => 'array', 'jwt.secret' => str_repeat('test-only-signing-key-', 4)]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
    }

    private function token(string $role = 'client'): string
    {
        $token = Auth::guard('api')->login(User::factory()->create(['role' => $role]));
        Auth::setDefaultDriver('web');

        return $token;
    }

    public function test_validation_errors_name_each_field_and_use_the_same_http_status(): void
    {
        $response = $this->postJson('/api/v1/auth/login', []);

        $response->assertUnprocessable()->assertApiValidationErrors(['email', 'password'])
            ->assertJsonPath('status', 422)->assertJsonPath('errors.0.status', 422)->assertHeaderContains('Cache-Control', 'no-store');
        $this->assertSame(['status', 'message', 'source'], array_keys($response->json('errors.0')));
        $this->assertSame('The email field is required.', $response->json('errors.0.message'));
        $this->assertSame(422, $response->json('errors.1.status'));
    }

    public function test_explicit_controller_errors_use_the_same_envelope(): void
    {
        $this->postJson('/api/v1/auth/login', ['email' => 'absent@example.test', 'password' => 'TestingPassword123'])
            ->assertUnauthorized()->assertExactJson(['errors' => [['status' => 401, 'message' => 'Invalid email or password.', 'source' => '']],
                'message' => 'Invalid email or password.', 'status' => 401]);
    }

    public function test_missing_or_malformed_bearer_tokens_return_json_401_even_when_html_is_requested(): void
    {
        $this->get('/api/v1/auth/me', ['Accept' => 'text/html'])->assertUnauthorized()->assertHeader('Content-Type', 'application/json')
            ->assertJsonPath('errors.0.status', 401)->assertJsonPath('errors.0.message', 'Unauthenticated.');
        $this->withToken('malformed.token')->getJson('/api/v1/auth/me')->assertUnauthorized()->assertJsonPath('errors.0.status', 401);
    }

    public function test_policy_denials_are_403_without_exposing_implementation_details(): void
    {
        $this->withToken($this->token())->getJson('/api/v1/users')->assertForbidden()->assertExactJson([
            'errors' => [['status' => 403, 'message' => 'You are not authorized to perform this action.', 'source' => '']],
            'message' => 'You are not authorized to perform this action.', 'status' => 403]);
    }

    #[DataProvider('missingPaths')]
    public function test_missing_routes_and_models_return_the_same_404(string $path): void
    {
        $this->withToken($this->token())->getJson($path)->assertNotFound()->assertExactJson([
            'errors' => [['status' => 404, 'message' => 'The resource cannot be found.', 'source' => '']],
            'message' => 'The resource cannot be found.', 'status' => 404]);
    }

    public function test_method_errors_preserve_the_allow_header_and_405_status(): void
    {
        $this->postJson('/api/v1/worker-profiles')->assertStatus(405)->assertHeaderContains('Allow', 'GET')->assertJsonPath('errors.0.status', 405);
    }

    public function test_rate_limit_errors_preserve_retry_headers(): void
    {
        Route::get('/api/v1/__tests/limited', fn () => response()->json(['ready' => true]))->middleware('throttle:1,1');
        $this->getJson('/api/v1/__tests/limited')->assertOk();

        $response = $this->getJson('/api/v1/__tests/limited')->assertStatus(429)->assertHeader('Retry-After')->assertJsonPath('errors.0.status', 429);

        $this->assertGreaterThan(0, (int) $response->headers->get('Retry-After'));
    }

    public function test_business_conflicts_are_structured_and_preserve_history(): void
    {
        $skill = WorkerSkill::factory()->create();

        $this->withToken($this->token('admin'))->deleteJson('/api/v1/skill-categories/'.$skill->category_id)->assertConflict()
            ->assertJsonPath('errors.0.message', 'This category is in use. Deactivate it instead.')->assertJsonPath('errors.0.status', 409);

        $this->assertModelExists($skill);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    #[DataProvider('debugModes')]
    public function test_unexpected_errors_are_reported_but_never_expose_secrets_paths_or_traces(bool $debug): void
    {
        config(['app.debug' => $debug]);
        Route::get('/api/v1/__tests/failure', function () {
            throw new RuntimeException('database_password=private-fixture; SELECT secret FROM users');
        });
        Exceptions::fake();

        $response = $this->getJson('/api/v1/__tests/failure')->assertInternalServerError()->assertExactJson([
            'errors' => [['status' => 500, 'message' => 'Internal Server Error', 'source' => '']], 'message' => 'Internal Server Error', 'status' => 500]);

        $this->assertStringNotContainsString('private-fixture', $response->getContent());
        $this->assertStringNotContainsString('VersionedApiErrorsTest', $response->getContent());
        Exceptions::assertReported(RuntimeException::class);
    }

    public function test_legacy_portal_validation_remains_a_field_map_and_other_api_versions_are_not_changed(): void
    {
        Route::post('/api/__tests/validation', fn (Request $request) => $request->validate(['name' => ['required']]));

        $this->postJson('/api/__tests/validation')->assertUnprocessable()->assertJsonValidationErrors('name')
            ->assertJsonPath('errors.name.0', 'The name field is required.');
        $this->getJson('/api/v10/absent')->assertNotFound()->assertJsonMissingPath('status')->assertJsonMissingPath('errors');
    }

    public function test_invalid_statuses_and_empty_error_lists_still_return_a_valid_500_response(): void
    {
        Route::get('/api/v1/__tests/invalid-status', fn () => ApiErrorResponse::make([], 999));

        $this->getJson('/api/v1/__tests/invalid-status')->assertInternalServerError()->assertJsonPath('status', 500)
            ->assertJsonPath('errors.0.message', 'Internal Server Error');
    }

    public static function missingPaths(): array
    {
        return [['/api/v1/no-such-route'], ['/api/v1/worker-profiles/999999'], ['/api/v1/skill-categories/999999']];
    }

    public static function debugModes(): array
    {
        return [[false], [true]];
    }
}
