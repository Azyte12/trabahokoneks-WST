<?php

use App\Support\PortalDocumentationStrategy;

$config = require __DIR__.'/scribe.php';
if ($config === []) {
    return [];
}

$config['title'] = 'Hanaply Android API';
$config['description'] = 'JWT-authenticated Android Client and Worker endpoints for bookings, messaging, documents, payment QR, payouts and Expo push registration.';
$config['intro_text'] = <<<'INTRO'
    # Android API

    [Version 1 and authentication reference](../index.html) · [Web portal reference](../portal/index.html) · [Complete Postman collection](../collection.json)

    These `/api/mobile/v1` endpoints serve active Client and Worker accounts. Each operation lists its role and ownership requirements.

    ## Authentication

    1. Register through `POST /api/v1/auth/register`, or sign in through `POST /api/v1/auth/login` in the Version 1 reference.
    2. Send `Authorization: Bearer YOUR_JWT_TOKEN` using the returned `data.access_token`.
    3. Refresh through `POST /api/v1/auth/refresh` and replace the old token. End the token session with `POST /api/v1/auth/logout`.

    Mobile routes use JWTs. Their middleware ignores portal cookies and restricts account roles to Client and Worker. Token-only authentication endpoints are documented in the Version 1 reference and included once in the complete Postman collection.

    ## Workflows

    Clients discover Workers, save a service address, send a request, exchange messages, accept the latest quote and pay after completion. Workers complete their service profile, upload private verification documents, receive Admin verification through the web portal, and enable availability before accepting bookings.

    `GET /worker/requests/{requestId}/payment-qr` returns a `hanaply://payments` booking reference for the Client scanner. The Client reads its own payable request and opens Xendit hosted test checkout. The server verifies payment status independently of browser redirects.

    Profile, schedule, quote and receiving-account revisions protect concurrent edits. Optional message and upload UUIDs support safe retries. Use the latest values returned by read endpoints.

    Push registration uses an app-generated installation UUID and secret, a binding version, the configured Expo project ID and an Expo push token. The disable endpoint accepts installation proof to support logout cleanup.

    ## Formats

    Send flat JSON, except multipart photo and document uploads. Lists use Laravel pagination, with payout pagination nested under `payouts`. Private files return binary data. Common errors are 401, 403, 404, 409, 422, 429 and provider-configuration failures.

    Examples use fictional records. Use dedicated demonstration accounts. Xendit operations remain in test mode.
    INTRO;
$config['routes'] = [['match' => ['prefixes' => ['api/mobile/v1/*'], 'domains' => ['*']], 'include' => [], 'exclude' => []]];
$config['static']['output_path'] = 'public/docs/mobile';
$config['groups']['order'] = ['Account settings', 'Discovery and portal records', 'Service requests and quotes', 'Worker profile and schedule', 'Messages and notifications', 'Payments and earnings', 'Checkout and webhooks', 'Worker payouts', 'Android push notifications'];
foreach (['metadata', 'headers', 'bodyParameters', 'queryParameters', 'responses'] as $section) {
    $config['strategies'][$section][] = PortalDocumentationStrategy::wrapWithSettings(otherSettings: ['section' => $section]);
}

return $config;
