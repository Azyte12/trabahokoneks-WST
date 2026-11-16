<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Knuckles\Scribe\ScribeServiceProvider;
use Symfony\Component\Yaml\Yaml;
use Tests\TestCase;

class SystemApiDocumentationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        ScribeServiceProvider::$customTranslationLayerLoaded = false;
    }

    protected function tearDown(): void
    {
        ScribeServiceProvider::$customTranslationLayerLoaded = false;
        parent::tearDown();
    }

    public function test_all_api_routes_are_documented_without_database_or_provider_access(): void
    {
        $output = sys_get_temp_dir().'/hanaply-system-docs-'.bin2hex(random_bytes(8));
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        DB::connection()->beforeExecuting(fn () => throw new \LogicException('Documentation must not read marketplace data.'));
        Http::preventStrayRequests();
        $this->artisan('app:generate-api-documentation', ['--output' => $output, '--base-url' => 'http://localhost:8000', '--no-interaction' => true])->assertSuccessful();
        Http::assertNothingSent();

        $collection = json_decode(file_get_contents($output.'/collection.json'), true, flags: JSON_THROW_ON_ERROR);
        $inventory = json_decode(file_get_contents($output.'/endpoints.json'), true, flags: JSON_THROW_ON_ERROR);
        $requests = $this->requests($collection['item']);
        $this->assertCount(3, $collection['item']);
        $this->assertCount(169, $inventory);
        $this->assertCount(169, $requests);
        foreach ($inventory as $operation) {
            $this->assertArrayHasKey($operation['operation'], $requests);
        }
        foreach (Route::getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/') && ! in_array($route->uri(), ['login', 'logout', 'register', 'sanctum/csrf-cookie'], true)) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $this->assertArrayHasKey($method.' /'.$route->uri(), $requests);
            }
        }
        $portal = Yaml::parseFile($output.'/portal/openapi.yaml');
        $mobile = Yaml::parseFile($output.'/mobile/openapi.yaml');
        $this->assertCount(82, array_filter($inventory, fn (array $row): bool => $row['reference'] === 'portal/index.html'));
        $this->assertCount(56, array_filter($inventory, fn (array $row): bool => $row['reference'] === 'mobile/index.html'));
        $this->assertArrayHasKey('sessionCookie', $portal['paths']['/api/me']['get']['security'][0]);
        $this->assertArrayHasKey('csrfToken', $portal['paths']['/api/worker/onboarding']['put']['security'][0]);
        $this->assertSame([['xenditCallbackToken' => []]], $portal['paths']['/api/webhooks/xendit']['post']['security']);
        $this->assertSame([], $mobile['paths']['/api/mobile/v1/push/disable']['post']['security']);

        foreach (['POST /login', 'PUT /api/worker/onboarding', 'POST /api/worker/documents'] as $operation) {
            $request = $requests[$operation];
            $this->assertSame('noauth', $request['auth']['type']);
            $headers = array_column($request['header'], 'value', 'key');
            $this->assertSame('{{csrf_token}}', $headers['X-XSRF-TOKEN']);
            $this->assertSame('{{baseUrl}}', $headers['Origin']);
        }
        foreach (['GET /api/mobile/v1/worker/onboarding', 'GET /api/v1/auth/me'] as $operation) {
            $this->assertSame('bearer', $requests[$operation]['auth']['type']);
            $this->assertSame('{{jwt_token}}', $requests[$operation]['auth']['bearer'][0]['value']);
        }
        $upload = $requests['POST /api/mobile/v1/worker/documents'];
        $this->assertSame('formdata', $upload['body']['mode']);
        $this->assertArrayNotHasKey('Content-Type', array_column($upload['header'], 'value', 'key'));
        $this->assertSame('file', array_column($upload['body']['formdata'], 'type', 'key')['file']);
        $review = $portal['paths']['/api/admin/verifications/{workerId}/review']['post'];
        $this->assertContains('review_version', $review['requestBody']['content']['application/json']['schema']['required']);
        $this->assertArrayHasKey(409, $review['responses']);
        $this->assertArrayHasKey(204, $portal['paths']['/sanctum/csrf-cookie']['get']['responses']);
        $this->assertSame(201, $requests['POST /api/admin/categories']['response'][0]['code']);
        $this->assertArrayNotHasKey(401, $portal['paths']['/login']['post']['responses']);
        $this->assertArrayHasKey(422, $portal['paths']['/login']['post']['responses']);
        $this->assertStringContainsString('Sign in separately', $portal['paths']['/register']['post']['description']);
        $this->assertSame('noauth', $requests['POST /api/mobile/v1/push/disable']['auth']['type']);
        $this->assertSame('', array_column($collection['variable'], 'value', 'key')['jwt_token']);
        $this->assertStringContainsString('pm.collectionVariables.set', implode("\n", $collection['event'][0]['script']['exec']));
        foreach (['index.html', 'portal/index.html', 'mobile/index.html', 'v1-collection.json'] as $file) {
            $this->assertFileExists($output.'/'.$file);
        }
        $this->assertStringContainsString('portal/index.html', file_get_contents($output.'/index.html'));
        $this->assertStringContainsString('X-XSRF-TOKEN', file_get_contents($output.'/portal/index.html'));
    }

    private function requests(array $items): array
    {
        $requests = [];
        foreach ($items as $item) {
            if (isset($item['item'])) {
                $requests += $this->requests($item['item']);
            } else {
                $path = $item['request']['url']['path'];
                $path = is_array($path) ? implode('/', $path) : $path;
                $path = preg_replace('/(?<=\/):([a-zA-Z_][a-zA-Z_0-9]*)/', '{$1}', $path);
                $requests[$item['request']['method'].' /'.$path] = $item['request'] + ['response' => $item['response']];
            }
        }

        return $requests;
    }
}
