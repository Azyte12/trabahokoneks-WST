<?php

use App\Support\PortalDocumentationStrategy;

$config = require __DIR__.'/scribe.php';
if ($config === []) {
    return [];
}

$config['title'] = 'Hanaply Web Portal API';
$config['description'] = 'Cookie-authenticated Client, Worker and Admin APIs, account sessions, file uploads, checkout and webhooks.';
$config['intro_text'] = <<<'INTRO'
    # Web portal API

    [Version 1 and authentication reference](../index.html) · [Android reference](../mobile/index.html) · [Complete Postman collection](../collection.json)

    These endpoints power the React website. Each operation below documents its allowed roles, inputs and example responses.

    ## Portal authentication

    1. Send `GET /sanctum/csrf-cookie` using the same origin as the API. Keep the returned session and XSRF-TOKEN cookies.
    2. Send `POST /login` with your demonstration account's email and password. Include `X-XSRF-TOKEN` containing the URL-decoded XSRF-TOKEN cookie.
    3. Keep sending the session cookie. For POST, PUT, PATCH and DELETE requests, also send the matching `X-XSRF-TOKEN`. Postman uses its cookie jar; the complete collection captures the CSRF token automatically.
    4. Check `GET /api/me`. A valid session returns your account. Admin-only actions still require an active Admin account.
    5. Send `POST /logout` to end the session.

    In a browser, use these documentation pages on the same origin as the backend so cookies and CSRF initialization work. The interactive controls initialize CSRF cookies. The authentication field below holds the CSRF token; the browser carries the session cookie. In Postman, send the supplied Origin and Referer headers so Sanctum recognizes the portal request.

    ## Request formats and responses

    Portal bodies use flat JSON fields unless an upload is marked `multipart/form-data`. Select a demonstration file in Postman for photo and verification uploads. Private downloads return binary image or PDF content.

    Paginated responses contain `data`, `current_page`, `per_page`, `last_page`, `total` and navigation links. Some endpoints add fields such as `unread_count`. Payout lists nest pagination under `payouts`. Worker discovery returns a complete ranked `data` list and origin rather than server pagination.

    Typical errors contain `message`; validation failures include an `errors` object keyed by field. Several message acknowledgements use `{data, message, status}`. Read the per-operation examples for the applicable contract. Common failures include 401, 403, 404, 409, 419, 422 and 429.

    ## Payment and document workflows

    New bookings require a verified, available Worker. The Client accepts the latest quote before work starts. Checkout becomes available after completion. Payment and payout examples use Xendit test mode. The server confirms transaction details before recording payment or payout receipt. The Xendit webhook uses its own `x-callback-token` header.

    Worker profile edits and document uploads can require Admin reverification. Optional revisions and idempotency identifiers are described on the relevant operations. Read the latest revision before updating a record.

    All examples use fictional records. Generation reads route and documentation definitions. Interactive requests execute against the selected backend, so use dedicated demonstration accounts and records.
    INTRO;
$config['routes'] = [[
    'match' => ['prefixes' => ['api/*'], 'domains' => ['*']],
    'include' => ['POST /login', 'POST /logout', 'POST /register', 'GET /sanctum/csrf-cookie'],
    'exclude' => ['api.v1.*', 'api.mobile.v1.*'],
]];
$config['static']['output_path'] = 'public/docs/portal';
$config['try_it_out']['use_csrf'] = true;
$config['auth'] = ['enabled' => true, 'default' => true, 'in' => 'header', 'name' => 'X-XSRF-TOKEN',
    'use_value' => null, 'placeholder' => '{YOUR_CSRF_TOKEN}',
    'extra_info' => 'Sign in using /login after initializing /sanctum/csrf-cookie. Browser and Postman requests use the session cookie. Writes also need the URL-decoded CSRF token.'];
$config['groups']['order'] = ['Portal authentication', 'Account settings', 'Discovery and portal records', 'Service requests and quotes', 'Worker profile and schedule', 'Messages and notifications', 'Payments and earnings', 'Checkout and webhooks', 'Worker payouts', 'Administration'];
foreach (['metadata', 'headers', 'bodyParameters', 'queryParameters', 'responses'] as $section) {
    $config['strategies'][$section][] = PortalDocumentationStrategy::wrapWithSettings(otherSettings: ['section' => $section]);
}

return $config;
