<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Symfony\Component\Process\Process;
use Symfony\Component\Yaml\Yaml;
use Tests\TestCase;

class ApiDocumentationTest extends TestCase
{
    public function test_documentation_link_does_not_require_scribe_at_runtime(): void
    {
        $this->get('/docs')->assertRedirect('/docs/index.html');

        foreach (['scribe.php', 'scribe_portal.php', 'scribe_mobile.php'] as $configuration) {
            $process = new Process([PHP_BINARY, '-r', 'echo json_encode(require $argv[1]);', config_path($configuration)]);
            $process->mustRun();
            $this->assertSame('[]', $process->getOutput(), 'The configuration must work without the development-package autoloader.');
        }
    }

    public function test_generation_covers_every_versioned_route_without_queries_or_external_requests(): void
    {
        $output = sys_get_temp_dir().'/hanaply-api-docs-'.bin2hex(random_bytes(8));
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null,
            'scribe.static.output_path' => $output, 'scribe.base_url' => 'http://localhost:8000']);
        DB::purge('sqlite');
        $queries = 0;
        DB::connection()->beforeExecuting(function () use (&$queries): void {
            $queries++;
            throw new \LogicException('Documentation must not access application data.');
        });
        Http::preventStrayRequests();

        $this->artisan('scribe:generate', ['--force' => true, '--no-interaction' => true])->assertSuccessful();

        $this->assertSame(0, $queries);
        Http::assertNothingSent();
        $this->assertFileExists($output.'/index.html');
        $spec = Yaml::parseFile($output.'/openapi.yaml');
        $collection = json_decode(file_get_contents($output.'/collection.json'), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame('Hanaply API Documentation', $spec['info']['title']);
        $this->assertCount(5, $collection['item']);

        $operationCount = 0;
        foreach (Route::getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/v1/')) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $operation = $spec['paths']['/'.$route->uri()][strtolower($method)] ?? null;
                $this->assertIsArray($operation, 'Undocumented route: '.$method.' '.$route->uri());
                $this->assertNotEmpty($operation['summary']);
                foreach ($route->parameterNames() as $parameterName) {
                    $parameters = array_column(array_merge($spec['paths']['/'.$route->uri()]['parameters'] ?? [], $operation['parameters'] ?? []), null, 'name');
                    $this->assertSame('path', $parameters[$parameterName]['in'] ?? null);
                    $this->assertTrue($parameters[$parameterName]['required']);
                }
                $this->assertArrayHasKey($method === 'POST' && in_array($route->getActionMethod(), ['register', 'store'], true) ? 201 : 200, $operation['responses']);
                $operationCount++;
            }
        }
        $this->assertSame(31, $operationCount);
        $this->assertSame(31, array_sum(array_map(fn (array $group): int => count($group['item']), $collection['item'])));
        $this->assertSame([], $spec['paths']['/api/v1/auth/login']['post']['security']);
        $this->assertNotEmpty($spec['paths']['/api/v1/users']['get']['responses'][403]);
        $this->assertNotEmpty($spec['paths']['/api/v1/skill-categories/{skillCategory}']['delete']['responses'][409]);
        $this->assertArrayNotHasKey('/api/webhooks/xendit', $spec['paths']);

        $html = file_get_contents($output.'/index.html');
        $this->assertStringContainsString('YOUR_JWT_TOKEN', $html);
        $this->assertStringContainsString('data.meta.reason', $html);
        $this->assertStringContainsString('Try it out', $html);
        $this->assertStringContainsString('fictional', $html);
    }
}
