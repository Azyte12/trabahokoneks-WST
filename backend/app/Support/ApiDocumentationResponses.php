<?php

namespace App\Support;

use Illuminate\Pagination\LengthAwarePaginator;
use Knuckles\Camel\Extraction\ExtractedEndpointData;
use Knuckles\Scribe\Extracting\Strategies\Strategy;

/** Fictional examples for Scribe, generated without endpoint calls or database access. */
class ApiDocumentationResponses extends Strategy
{
    public function __invoke(ExtractedEndpointData $endpointData, array $routeRules = []): array
    {
        if (! str_starts_with($endpointData->route->uri(), 'api/v1/')) {
            return [];
        }
        [$controller, $action] = explode('@', $endpointData->route->getActionName());
        $controller = class_basename($controller);
        $status = in_array($action, ['register', 'store'], true) ? 201 : 200;
        $resource = match ($controller) {
            'SkillCategoryController' => 'category',
            'UserController', 'AuthController' => 'user',
            'WorkerProfileController', 'CategoryWorkersController' => 'profile',
            default => 'skill',
        };
        $example = $this->resource($resource);

        if ($controller === 'AuthController') {
            $message = match ($action) {
                'register' => 'Registration successful', 'login' => 'Login successful',
                'refresh' => 'Token refreshed.', 'logout' => 'Successfully logged out.',
                default => 'User retrieved.',
            };
            $data = match ($action) {
                'register', 'login', 'refresh' => ['access_token' => 'EXAMPLE_JWT_REPLACE_WITH_YOUR_LOGIN_TOKEN', 'token_type' => 'bearer', 'expires_in' => 3600],
                'logout' => null,
                default => $example,
            };
            $body = compact('data', 'message', 'status');
        } elseif ($action === 'index') {
            $path = rtrim($this->config->get('base_url'), '/').'/'.preg_replace('/\{[^}]+\}/', '1', $endpointData->uri);
            $body = (new LengthAwarePaginator([$example], 1, 10, 1, ['path' => $path]))->toArray();
        } else {
            $noun = match ($resource) {
                'category' => 'Service category', 'profile' => 'Worker profile', 'skill' => 'Worker skill', default => 'User',
            };
            $verb = match ($action) {
                'store' => 'created', 'replace' => 'replaced', 'update' => 'updated', 'destroy' => 'deleted', default => 'retrieved',
            };
            $data = $action === 'destroy' ? null : $example;
            if ($resource === 'profile') {
                $data += ['bio' => 'Example local repair services.', 'operating_radius_km' => '10.00', 'latitude' => '12.75000000', 'longitude' => '121.49000000'];
            }
            $message = $noun.' '.$verb.'.';
            $body = compact('data', 'message', 'status');
        }

        $responses = [$this->example($status, $body, 'Illustrative success; not a live database response')];
        if ($endpointData->metadata->authenticated || $action === 'login') {
            $responses[] = $this->error(401, $action === 'login' ? 'Invalid email or password.' : 'Unauthenticated.');
        }
        if ($endpointData->metadata->authenticated) {
            $responses[] = $this->error(403, 'You are not authorized to perform this action.');
        }
        if ($endpointData->urlParameters !== []) {
            $responses[] = $this->error(404, 'The resource cannot be found.');
        }
        if ($endpointData->bodyParameters !== [] || $endpointData->queryParameters !== []) {
            $responses[] = $this->error(422, 'The supplied field is invalid.', array_key_first($endpointData->bodyParameters ?: $endpointData->queryParameters));
        }
        if ($action === 'destroy' && in_array($resource, ['user', 'category'], true)) {
            $responses[] = $this->error(409, $resource === 'category' ? 'This category is in use. Deactivate it instead.' : 'This account has saved data or history. Deactivate it instead.');
        }
        if (in_array($action, ['login', 'register', 'refresh'], true)) {
            $responses[] = $this->error(429, 'Too Many Attempts.');
        }

        return $responses;
    }

    /** @return array<string, mixed> */
    private function resource(string $type): array
    {
        return match ($type) {
            'category' => ['category_id' => 1, 'category_name' => 'Carpentry', 'description' => 'Woodwork and repairs.', 'is_active' => true],
            'skill' => ['worker_skill_id' => 1, 'worker_id' => 1, 'category_id' => 1, 'years_experience' => 3],
            'profile' => ['worker_id' => 1, 'user_id' => 2, 'full_name' => 'Example Worker', 'base_rate' => '250.00', 'years_experience' => 3, 'verification_status' => 'Pending', 'is_available' => false, 'links' => ['self' => rtrim($this->config->get('base_url'), '/').'/api/v1/worker-profiles/1']],
            default => ['user_id' => 1, 'full_name' => 'Example Client', 'email' => 'client@example.test', 'contact_number' => '09123456789', 'role' => 'client', 'account_status' => 'active'],
        };
    }

    /** @return array{status: int, content: string, description: string} */
    private function error(int $status, string $message, string $source = ''): array
    {
        return $this->example($status, ['errors' => [compact('status', 'message', 'source')], 'message' => $message, 'status' => $status], $message);
    }

    /** @param array<string, mixed> $body
     * @return array{status: int, content: string, description: string}
     */
    private function example(int $status, array $body, string $description): array
    {
        return ['status' => $status, 'content' => json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), 'description' => $description];
    }
}
