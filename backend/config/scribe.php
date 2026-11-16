<?php

use App\Support\ApiDocumentationResponses;
use App\Support\ApiDocumentationUrlParameters;
use Knuckles\Scribe\Config\Defaults;
use Knuckles\Scribe\Extracting\Strategies;

// Generated static documentation remains usable when production omits development packages.
if (! class_exists(Defaults::class)) {
    return [];
}

return [
    'title' => 'Hanaply API Documentation',
    'description' => 'Hanaply API reference. This section documents the Version 1 API from Lesson 26. Follow the links below for the web portal, Android API and complete Postman collection.',
    'intro_text' => <<<'INTRO'
        # Getting started

        [Web portal API](portal/index.html) · [Android API](mobile/index.html) · [Complete Postman collection](collection.json)

        The full reference covers 169 route/method operations across the Version 1 API, web portals and Android app. This page documents the 31 Version 1 operations. Each linked reference provides role requirements, parameters and fictional response examples for its endpoints.

        This reference documents `/api/v1` from the API Masterclass integration. The website's cookie-based portal and `/api/mobile/v1` have separate contracts; do not interchange their endpoints or credentials.

        1. Register a **client** or **worker**, or sign in with an existing active account using `POST /api/v1/auth/login`.
        2. Copy `data.access_token` from the response into the authentication field below or send `Authorization: Bearer YOUR_JWT_TOKEN`.
        3. List `/api/v1/skill-categories` and `/api/v1/worker-profiles`. Add `?include=user,skills` to include the allowed public relationships.
        4. Workers can manage their own skills. Category writes and account management require an administrator token with the appropriate signed ability. There is no public administrator registration.
        5. Refresh rotates the token: replace the previous token with the returned token. Logout revokes the supplied token. Tokens issued before a role or status change may need to be replaced.

        ## Request and response conventions

        Send `Accept: application/json` and `Content-Type: application/json`. Authentication bodies use flat fields. Resource writes use `data.attributes`; administrator changes require a meaningful `data.meta.reason`.

        **POST** creates a resource and returns 201 (resource creation also includes a `Location` header). **PUT** replaces all editable fields and requires the complete replacement payload. **PATCH** updates only submitted fields. DELETE returns a JSON confirmation, not an empty 204 response. Accounts or categories with history return 409 instead of losing linked data.

        Single-resource responses use `{data, message, status}`. Lists use Laravel pagination with `data`, `current_page`, `per_page` (10), `last_page`, `total`, and navigation URLs. Use `?page=2` to request the next page; filterable lists retain their query parameters.

        ## Errors and permissions

        Errors use `{errors: [{status, message, source}], message, status}`. A validation error's `source` identifies the field, such as `data.attributes.category_name`. Common responses are 401 (missing, expired or revoked token), 403 (role, status, ownership or ability denied), 404 (missing or inaccessible resource), 409 (linked history or conflict), 422 (invalid input), and 429 (authentication rate limit; respect `Retry-After`). Unknown fields do not grant additional permissions. Private identity documents and password hashes are never part of these resources.

        A worker editing a verified service profile's skills may trigger administrator reverification and disable booking availability. A client cannot edit worker skills or administrator resources.

        ## Using these examples

        All response examples are fictional and illustrative. Documentation generation does not call endpoints, query marketplace records, create example models, or contact payment providers. The **Try it out** controls send real requests only when you explicitly run them; use local test accounts and avoid changing records used by others. Postman and OpenAPI downloads are available in the navigation.

        ## Regenerating the reference

        Install development dependencies with `composer install`, then run `php artisan app:generate-api-documentation` to generate all references and the complete Postman collection. `php artisan scribe:generate` regenerates only this Version 1 section. Set `SCRIBE_BASE_URL` to the backend origin before regenerating for a deployed server.
        INTRO,
    'base_url' => env('SCRIBE_BASE_URL', 'http://localhost:8000'),
    'routes' => [['match' => ['prefixes' => ['api/v1/*'], 'domains' => ['*']], 'include' => [], 'exclude' => []]],
    'type' => 'static',
    'theme' => 'default',
    'static' => ['output_path' => 'public/docs'],
    'laravel' => ['add_routes' => false, 'docs_url' => '/docs', 'assets_directory' => null, 'middleware' => []],
    'try_it_out' => ['enabled' => true, 'base_url' => null, 'use_csrf' => false, 'csrf_url' => '/sanctum/csrf-cookie'],
    'auth' => [
        'enabled' => true, 'default' => true, 'in' => 'bearer', 'name' => 'Authorization',
        'use_value' => null, 'placeholder' => '{YOUR_JWT_TOKEN}',
        'extra_info' => 'Use the access token returned by `/api/v1/auth/login` or `/api/v1/auth/register`. Signing in to a website portal does not supply a JWT for token-only writes. Never paste provider keys or JWT signing secrets here.',
    ],
    'example_languages' => ['bash', 'javascript'],
    'postman' => ['enabled' => true, 'overrides' => ['info.version' => '1.0.0']],
    'openapi' => ['enabled' => true, 'version' => '3.0.3', 'overrides' => ['info.version' => '1.0.0'], 'generators' => []],
    'groups' => ['default' => 'Version 1 API', 'order' => ['Authentication', 'Service categories', 'Worker profiles', 'Worker skills', 'Administrator accounts']],
    'logo' => false,
    'last_updated' => 'Last updated: {date:F j, Y}',
    'examples' => ['faker_seed' => 26, 'models_source' => []],
    'strategies' => [
        'metadata' => Defaults::METADATA_STRATEGIES,
        'headers' => [...Defaults::HEADERS_STRATEGIES, Strategies\StaticData::withSettings(data: ['Content-Type' => 'application/json', 'Accept' => 'application/json'])],
        // Model-bound URL inference reads the first database record. Explicit tags avoid that.
        'urlParameters' => [ApiDocumentationUrlParameters::class, Strategies\UrlParameters\GetFromUrlParamAttribute::class, Strategies\UrlParameters\GetFromUrlParamTag::class],
        'queryParameters' => [Strategies\QueryParameters\GetFromQueryParamAttribute::class, Strategies\QueryParameters\GetFromQueryParamTag::class],
        // Explicit request examples also preserve the different flat and nested skill contracts.
        'bodyParameters' => [Strategies\BodyParameters\GetFromBodyParamAttribute::class, Strategies\BodyParameters\GetFromBodyParamTag::class],
        'responses' => [ApiDocumentationResponses::class],
        'responseFields' => Defaults::RESPONSE_FIELDS_STRATEGIES,
    ],
    'database_connections_to_transact' => [],
];
