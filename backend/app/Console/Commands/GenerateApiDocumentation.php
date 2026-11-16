<?php

namespace App\Console\Commands;

use App\Support\PortalApiDocumentation;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use Symfony\Component\Yaml\Yaml;

#[Signature('app:generate-api-documentation {--base-url= : API origin used in examples} {--output= : Output directory, defaults to public/docs}')]
#[Description('Generate all Hanaply API references and one complete Postman collection')]
class GenerateApiDocumentation extends Command
{
    public function handle(): int
    {
        $output = rtrim($this->option('output') ?: public_path('docs'), '/\\');
        $baseUrl = rtrim($this->option('base-url') ?: config('scribe.base_url'), '/');
        $references = ['scribe' => ['', 'Version 1 API'], 'scribe_portal' => ['/portal', 'Web portal API'], 'scribe_mobile' => ['/mobile', 'Android API']];
        $folders = [];
        foreach ($references as $configuration => [$suffix, $label]) {
            config([$configuration.'.base_url' => $baseUrl, $configuration.'.static.output_path' => $output.$suffix]);
            $this->components->info('Generating '.$label);
            if ($this->callSilently('scribe:generate', ['--config' => $configuration, '--force' => true, '--no-interaction' => true]) !== self::SUCCESS) {
                $this->error('Documentation generation failed for '.$label.'.');

                return self::FAILURE;
            }
            $file = $output.$suffix.'/collection.json';
            $collection = json_decode(File::get($file), true, flags: JSON_THROW_ON_ERROR);
            if ($configuration === 'scribe') {
                File::copy($file, $output.'/v1-collection.json');
            }
            $items = $this->prepareRequests($collection['item'], $configuration);
            $folders[] = ['name' => $label, 'item' => $items];
            // Individual downloads use the same explicit authentication as the complete collection.
            $collection['item'] = $items;
            $collection['auth'] = ['type' => 'noauth'];
            $collection['variable'] = $this->variables($baseUrl);
            $collection['event'] = $this->postmanEvents();
            $individualFile = $configuration === 'scribe' ? $output.'/v1-collection.json' : $file;
            File::put($individualFile, $this->json($collection));
            if ($configuration === 'scribe_portal') {
                $this->portalOpenApi($output.$suffix.'/openapi.yaml');
            }
        }
        $complete = [
            'info' => ['name' => 'Hanaply — Complete API', 'schema' => 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
                'description' => 'All 169 API operations. Set baseUrl to your backend. For portal requests, initialize /sanctum/csrf-cookie, then /login. Keep the Postman cookie jar enabled. For Version 1 or Android, use /api/v1/auth/login; its JWT is captured automatically. Use dedicated demonstration records. All response examples are fictional. Xendit is test mode only.'],
            'auth' => ['type' => 'noauth'], 'variable' => $this->variables($baseUrl), 'event' => $this->postmanEvents(), 'item' => $folders,
        ];
        File::put($output.'/collection.json', $this->json($complete));
        $inventory = $this->inventory();
        File::put($output.'/endpoints.json', $this->json($inventory));
        $documented = [];
        $this->collectRequests($folders, $documented);
        $expected = array_column($inventory, 'operation');
        sort($expected);
        sort($documented);
        if ($expected !== $documented) {
            $this->error('Generated collection does not match the registered API routes.');
            $this->line($this->json(['missing' => array_diff($expected, $documented), 'extra' => array_diff($documented, $expected)]));

            return self::FAILURE;
        }
        $this->components->info(count($inventory).' API operations documented in '.$output);

        return self::SUCCESS;
    }

    private function prepareRequests(array $items, string $configuration): array
    {
        foreach ($items as &$item) {
            if (isset($item['item'])) {
                $item['item'] = $this->prepareRequests($item['item'], $configuration);

                continue;
            }
            $request = &$item['request'];
            $path = $request['url']['path'];
            $path = is_array($path) ? implode('/', $path) : $path;
            $isPublic = ($request['auth']['type'] ?? null) === 'noauth';
            $request['header'] = array_values(array_filter($request['header'], fn (array $header): bool => $header['key'] !== 'Authorization'));
            if ($configuration === 'scribe_portal' || $isPublic) {
                $request['auth'] = ['type' => 'noauth'];
            } else {
                $request['auth'] = ['type' => 'bearer', 'bearer' => [['key' => 'token', 'value' => '{{jwt_token}}', 'type' => 'string']]];
            }
            foreach ($request['header'] as &$header) {
                $header['value'] = match ($header['key']) {
                    'X-XSRF-TOKEN' => '{{csrf_token}}',
                    'Origin' => '{{baseUrl}}',
                    'Referer' => '{{baseUrl}}/',
                    'x-callback-token' => '{{xendit_callback_token}}',
                    default => $header['value'],
                };
            }
            unset($header);
            if ($configuration === 'scribe_portal' && ! in_array($request['method'], ['GET', 'HEAD'], true) && $path !== 'api/webhooks/xendit') {
                $request['header'] = array_values(array_filter($request['header'], fn (array $header): bool => $header['key'] !== 'X-XSRF-TOKEN'));
                $request['header'][] = ['key' => 'X-XSRF-TOKEN', 'value' => '{{csrf_token}}'];
            }
            if (($request['body']['mode'] ?? null) === 'formdata') {
                $request['header'] = array_values(array_filter($request['header'], fn (array $header): bool => $header['key'] !== 'Content-Type'));
            }
            unset($request);
        }
        unset($item);

        return $items;
    }

    private function variables(string $baseUrl): array
    {
        return [
            ['key' => 'baseUrl', 'value' => $baseUrl, 'type' => 'string'],
            ['key' => 'jwt_token', 'value' => '', 'type' => 'string'],
            ['key' => 'csrf_token', 'value' => '', 'type' => 'string'],
            ['key' => 'xendit_callback_token', 'value' => '', 'type' => 'string'],
        ];
    }

    private function postmanEvents(): array
    {
        $script = <<<'JS'
            const cookies = pm.response.headers.all().filter(header => header.key.toLowerCase() === 'set-cookie');
            for (const cookie of cookies) {
                const match = cookie.value.match(/^XSRF-TOKEN=([^;]+)/);
                if (match) pm.collectionVariables.set('csrf_token', decodeURIComponent(match[1]));
            }
            try {
                const body = pm.response.json();
                if (pm.response.code >= 200 && pm.response.code < 300 && body.data && body.data.access_token) {
                    pm.collectionVariables.set('jwt_token', body.data.access_token);
                }
            } catch (error) {
                // Empty and binary responses do not contain JSON tokens.
            }
            JS;

        return [['listen' => 'test', 'script' => ['type' => 'text/javascript', 'exec' => explode("\n", $script)]]];
    }

    private function inventory(): array
    {
        $operations = [];
        foreach (Route::getRoutes() as $route) {
            $uri = $route->uri();
            if (! str_starts_with($uri, 'api/') && ! in_array($uri, ['login', 'logout', 'register', 'sanctum/csrf-cookie'], true)) {
                continue;
            }
            $reference = str_starts_with($uri, 'api/v1/') ? 'index.html' : (str_starts_with($uri, 'api/mobile/v1/') ? 'mobile/index.html' : 'portal/index.html');
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $operations[] = ['operation' => $method.' /'.$uri, 'method' => $method, 'path' => '/'.$uri, 'controller' => $route->getActionName(), 'reference' => $reference];
            }
        }

        return $operations;
    }

    private function portalOpenApi(string $file): void
    {
        $spec = Yaml::parseFile($file);
        $spec['components']['securitySchemes'] = [
            'sessionCookie' => ['type' => 'apiKey', 'in' => 'cookie', 'name' => config('session.cookie'), 'description' => 'Laravel session cookie saved by the browser or Postman cookie jar. Initialize cookies before portal login.'],
            'csrfToken' => ['type' => 'apiKey', 'in' => 'header', 'name' => 'X-XSRF-TOKEN', 'description' => 'URL-decoded XSRF-TOKEN cookie for portal writes.'],
            'xenditCallbackToken' => ['type' => 'apiKey', 'in' => 'header', 'name' => 'x-callback-token', 'description' => 'Provider callback verification token configured privately on the backend.'],
        ];
        foreach (Route::getRoutes() as $route) {
            $uri = '/'.$route->uri();
            if (! isset($spec['paths'][$uri])) {
                continue;
            }
            $contract = PortalApiDocumentation::forRoute($route);
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $operation = &$spec['paths'][$uri][strtolower($method)];
                $security = [];
                if ($contract['access'] !== 'Public') {
                    $security['sessionCookie'] = [];
                }
                if ($method !== 'GET') {
                    $security['csrfToken'] = [];
                }
                if ($route->uri() === 'api/webhooks/xendit') {
                    $security = ['xenditCallbackToken' => []];
                }
                $operation['security'] = $security ? [$security] : [];
                unset($operation);
            }
        }
        File::put($file, Yaml::dump($spec, 20, 2, Yaml::DUMP_MULTI_LINE_LITERAL_BLOCK));
    }

    private function collectRequests(array $items, array &$operations): void
    {
        foreach ($items as $item) {
            if (isset($item['item'])) {
                $this->collectRequests($item['item'], $operations);
            } else {
                $path = $item['request']['url']['path'];
                $path = is_array($path) ? implode('/', $path) : $path;
                $path = preg_replace('/(?<=\/):([a-zA-Z_][a-zA-Z_0-9]*)/', '{$1}', $path);
                $operations[] = $item['request']['method'].' /'.trim($path, '/');
            }
        }
    }

    private function json(array $data): string
    {
        return json_encode($data, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)."\n";
    }
}
