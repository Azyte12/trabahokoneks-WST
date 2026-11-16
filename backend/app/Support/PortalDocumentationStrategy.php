<?php

namespace App\Support;

use Illuminate\Pagination\LengthAwarePaginator;
use Knuckles\Camel\Extraction\ExtractedEndpointData;
use Knuckles\Scribe\Extracting\Strategies\Strategy;

class PortalDocumentationStrategy extends Strategy
{
    public function __invoke(ExtractedEndpointData $endpointData, array $settings = []): ?array
    {
        if (str_starts_with($endpointData->route->uri(), 'api/v1/')) {
            return null;
        }
        $contract = PortalApiDocumentation::forRoute($endpointData->route);

        return match ($settings['section']) {
            'metadata' => $this->metadata($endpointData, $contract),
            'headers' => $this->headers($endpointData),
            'bodyParameters' => $this->parameters($contract['body']),
            'queryParameters' => $this->queryParameters($contract),
            'responses' => $this->responses($endpointData, $contract),
        };
    }

    private function metadata(ExtractedEndpointData $endpoint, array $contract): array
    {
        $uri = $endpoint->route->uri();
        $mobile = str_starts_with($uri, 'api/mobile/v1/');
        $access = $contract['access'];
        if (str_contains($uri, '/admin/')) {
            $access = 'Admin';
        } elseif ($mobile && str_contains($uri, '/client/')) {
            $access = 'Client';
        } elseif ($mobile && (str_contains($uri, '/worker/') || str_contains($uri, '/documents/'))) {
            $access = 'Worker';
        } elseif ($mobile && $access === 'All active accounts') {
            $access = 'Client or Worker';
        }
        $controller = class_basename(explode('@', $endpoint->route->getActionName())[0]);
        $group = match (true) {
            in_array($uri, ['login', 'logout', 'register', 'sanctum/csrf-cookie', 'api/me', 'api/user'], true) => 'Portal authentication',
            str_contains($uri, '/admin/') => 'Administration',
            $controller === 'XenditController' => 'Checkout and webhooks',
            $controller === 'WorkerPayoutController' => 'Worker payouts',
            $controller === 'MobilePushController' => 'Android push notifications',
            $controller === 'CommunicationController' => 'Messages and notifications',
            $controller === 'OperationsController' || $controller === 'QuotationController' => 'Service requests and quotes',
            $controller === 'WorkerOnboardingController' || $controller === 'WorkerScheduleController' => 'Worker profile and schedule',
            $controller === 'AccountPaymentController' && str_contains($uri, 'payment') => 'Payments and earnings',
            $controller === 'AccountPaymentController' || $controller === 'ProfilePhotoController' => 'Account settings',
            default => 'Discovery and portal records',
        };
        $authentication = $mobile ? 'Authenticate with a JWT from POST /api/v1/auth/login.' : 'Authenticate with the portal session cookie. Writes also require X-XSRF-TOKEN.';
        if (in_array($access, ['Public', 'Xendit callback token', 'Installation proof'], true)) {
            $authentication = $access === 'Public' ? 'Public endpoint. Portal login and registration still require CSRF initialization.' : 'Use the verification credentials described below.';
        }
        $description = '**Access** — '.$access.'. '.$authentication."\n\n".$contract['description'];
        $description .= "\n\nResponse examples use fictional records. Use IDs and revision values from your own demonstration account.";

        return ['title' => $contract['title'], 'description' => $description, 'groupName' => $group,
            'groupDescription' => '', 'subgroup' => null, 'authenticated' => ! in_array($contract['access'], ['Public', 'Xendit callback token', 'Installation proof'], true)];
    }

    private function headers(ExtractedEndpointData $endpoint): array
    {
        $uri = $endpoint->route->uri();
        if ($uri === 'api/webhooks/xendit') {
            return ['x-callback-token' => '{XENDIT_CALLBACK_TOKEN}'];
        }
        if (str_starts_with($uri, 'api/mobile/v1/')) {
            return [];
        }
        $headers = ['Origin' => $this->config->get('base_url'), 'Referer' => rtrim($this->config->get('base_url'), '/').'/'];
        if (! in_array($endpoint->route->methods()[0], ['GET', 'HEAD'], true)) {
            $headers['X-XSRF-TOKEN'] = '{YOUR_CSRF_TOKEN}';
        }

        return $headers;
    }

    private function parameters(array $fields): array
    {
        $parameters = [];
        foreach ($fields as $name => $field) {
            $parameters[$name] = ['name' => $name, 'exampleWasSpecified' => true] + $field;
        }

        return $parameters;
    }

    private function queryParameters(array $contract): array
    {
        $fields = $contract['query'];
        if ($contract['perPage']) {
            $fields['page'] = ['type' => 'integer', 'required' => false, 'description' => 'Pagination page, starting at 1.', 'example' => 1];
        }

        return $this->parameters($fields);
    }

    private function responses(ExtractedEndpointData $endpoint, array $contract): array
    {
        $body = $contract['response'];
        $uri = $endpoint->route->uri();
        $action = $endpoint->route->getActionMethod();
        $controller = class_basename(explode('@', $endpoint->route->getActionName())[0]);
        $status = $contract['status'];
        if ($controller === 'AdminManagementController' && $action === 'category' && $endpoint->route->methods()[0] === 'POST') {
            $status = 201;
        }
        if ($contract['perPage']) {
            $path = rtrim($this->config->get('base_url'), '/').'/'.preg_replace('/\{[^}]+\}/', '1', $uri);
            $page = (new LengthAwarePaginator([$body], 1, $contract['perPage'], 1, ['path' => $path]))->toArray();
            if ($controller === 'WorkerPayoutController' && $action === 'index') {
                $page = (new LengthAwarePaginator([$body['payouts']], 1, 10, 1, ['path' => $path]))->toArray();
                $body = ['payouts' => $page, 'configuration' => $body['configuration']];
            } else {
                $body = $page;
            }
            if ($controller === 'CommunicationController' && $action === 'messages') {
                $body['read_through_notification_id'] = 1;
            }
            if ($controller === 'CommunicationController' && $action === 'notifications') {
                $body['unread_count'] = 1;
            }
        }
        if ($controller === 'CommunicationController' && in_array($action, ['send', 'readMessages', 'markRead', 'readAll'], true)) {
            $message = $action === 'readMessages' ? 'Conversation marked as read.' : $body['message'];
            $body = ['data' => $action === 'send' ? ['message_id' => 1] : null, 'message' => $message, 'status' => $status];
        }
        if ($controller === 'AdminManagementController' && $action === 'cancelBooking') {
            $body['message'] = 'Booking cancelled and both parties notified.';
        }
        $response = $this->jsonResponse($status, $body, 'Illustrative success response');
        if ($status === 204) {
            $response['content'] = null;
            $response['description'] = 'CSRF and session cookies set; no response body.';
        }
        if ($contract['binary']) {
            $response['content'] = '[Binary file content]';
            $response['headers'] = ['Content-Type' => $controller === 'ProfilePhotoController' ? 'image/png' : 'application/pdf'];
            $response['description'] = 'Authorized binary download; MIME type depends on the stored file.';
        }
        $responses = [$response];
        if ($endpoint->metadata->authenticated || $action === 'webhook') {
            $responses[] = $this->jsonResponse(401, ['message' => 'Unauthenticated.'], 'Authentication or verification credentials are missing or invalid.');
        }
        if ($endpoint->metadata->authenticated) {
            $responses[] = $this->jsonResponse(403, ['message' => 'Forbidden.'], 'Role, account status or ownership does not permit this operation.');
        }
        if ($endpoint->route->parameterNames()) {
            $responses[] = $this->jsonResponse(404, ['message' => 'Record not found.'], 'The record is missing or inaccessible.');
        }
        if ($contract['body'] || $contract['query']) {
            $field = array_key_first($contract['body'] ?: $contract['query']);
            $responses[] = $this->jsonResponse(422, ['message' => 'The supplied field is invalid.', 'errors' => [$field => ['The supplied field is invalid.']]], 'Validation failed; errors are keyed by field.');
        }
        if (str_contains($contract['description'], '409')) {
            $responses[] = $this->jsonResponse(409, ['message' => 'This record changed. Reload the latest details.'], 'State, version or idempotency conflict.');
        }
        if (! str_starts_with($uri, 'api/mobile/v1/') && $uri !== 'api/webhooks/xendit' && $endpoint->route->methods()[0] !== 'GET') {
            $responses[] = $this->jsonResponse(419, ['message' => 'CSRF token mismatch.'], 'Initialize CSRF cookies and send the matching X-XSRF-TOKEN.');
        }
        foreach ($endpoint->route->gatherMiddleware() as $middleware) {
            if (str_starts_with($middleware, 'throttle:')) {
                $responses[] = $this->jsonResponse(429, ['message' => 'Too Many Attempts.'], 'Rate limit reached. Respect Retry-After.');
                break;
            }
        }
        if (in_array($controller, ['XenditController', 'WorkerPayoutController', 'MobilePushController'], true)) {
            $responses[] = $this->jsonResponse(503, ['message' => 'The requested provider operation is not configured.'], 'Required test provider or push configuration is unavailable.');
        }
        if ($action === 'webhook') {
            $responses[] = $this->jsonResponse(400, ['message' => 'Live events are disabled.'], 'A live-mode event was rejected.');
        }
        if ($controller === 'WorkerOnboardingController' && $action === 'upload' || $controller === 'CommunicationController' && $action === 'send') {
            if ($controller === 'CommunicationController') {
                $body['status'] = 200;
            }
            $responses[] = $this->jsonResponse(200, $body, 'An idempotent retry returns the existing result.');
        }

        return $responses;
    }

    private function jsonResponse(int $status, array $body, string $description): array
    {
        return ['status' => $status, 'content' => json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), 'description' => $description];
    }
}
