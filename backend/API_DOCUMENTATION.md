# Hanaply API documentation

With the Laravel backend running at `http://localhost:8000`, open:

- API reference: `http://localhost:8000/docs`
- Postman collection: `http://localhost:8000/docs/collection.json`
- Web portal reference: `http://localhost:8000/docs/portal/index.html`
- Android reference: `http://localhost:8000/docs/mobile/index.html`
- Endpoint checklist: `http://localhost:8000/docs/endpoints.json`

The references cover all **169 API route/method operations** registered by Hanaply. GET and its automatic HEAD alias count as one operation.

| Reference | Operations | Authentication |
| --- | ---: | --- |
| Version 1 API from Lesson 26 | 31 | JWT |
| Web portal, session setup and Xendit callback | 82 | Sanctum session cookies and CSRF; callback verification for Xendit |
| Android API | 56 | JWT; installation proof for push logout cleanup |

Each operation has its HTTP method, URL, purpose, access requirements, path/query/body parameters, success example and applicable error responses. Uploads use multipart form data. Downloads describe binary responses. Examples contain fictional records.

The complete collection groups all operations under Version 1 API, Web portal API, and Android API. Each reference also has an individual collection and OpenAPI specification. The Version 1 collection is `v1-collection.json`; its OpenAPI file is `openapi.yaml`. The portal and Android files are under their respective folders.

## Regenerate

From the backend directory:

```sh
composer install
php artisan app:generate-api-documentation
```

For deployment, use the public HTTPS origin:

```sh
php artisan app:generate-api-documentation --base-url=https://YOUR_BACKEND_ORIGIN
```

Scribe is a development dependency. Generated `public/docs` files can be served by a production installation using `composer install --no-dev`. The command verifies that its combined Postman collection contains every registered API operation. `php artisan scribe:generate` regenerates only the Version 1 section; use the application command to build the complete reference.

Examples are fictional. Generation does not call application endpoints, access marketplace data, or contact payment providers. Clicking **Try it out** and sending a request performs the documented operation against the configured backend; use dedicated demonstration accounts.

## Import into Postman

1. Open Postman, choose **Import**, and select the downloaded `collection.json`.
2. Open the collection's **Variables** tab and set `baseUrl` to your Laravel backend, for example `http://localhost:8000` or the deployed HTTPS origin.
3. For JWT requests, send **Version 1 API → Authentication → Login** with a demonstration account. The response script stores `data.access_token` in `jwt_token`.
4. For portal requests, send **Web portal API → Portal authentication → Initialize CSRF cookies**, then **Log in to the portal**. Keep Postman's cookie jar enabled. The response script stores the decoded XSRF-TOKEN as `csrf_token`.
5. Use the appropriate reference group. JWT requests use `jwt_token`; portal writes use the cookie jar and `csrf_token`.
6. Replace fictional record IDs with records owned by your demonstration account. Use revision values from the latest read. For an upload, choose your demonstration file in the form-data body.

The collection's token values are blank in the exported file. Keep credentials entered during a demonstration private. Xendit's callback token is a separate private value for provider callbacks.

## Demonstration for the professor

1. Open `/docs` and show the request formats, permissions and success/error examples.
2. Sign in using the documented `/api/v1/auth/login` with your own demonstration account.
3. Paste `data.access_token` into the Bearer authentication field.
4. Run a category or worker-profile GET request and show its successful response.
5. Try worker filters, optional relationships and pagination. Worker-profile responses never include private identity documents.
6. Show a 401 without a token or a 422 with an invalid documented filter.
7. If demonstrating a write, use a dedicated test record and an account with the required role and signed ability. Never use marketplace records as disposable examples.
8. Refresh the token, replace the old token, then log out to demonstrate revocation.

For a portal demonstration, initialize CSRF cookies, log in, read `/api/me`, then list `/api/skill-categories` or your own `/api/client/requests`. An Admin can show `/api/admin/verifications`; a Worker can show `/api/worker/onboarding`. The corresponding Android reads use `/api/mobile/v1` and a Client or Worker JWT.

For each endpoint presented, explain its purpose, required role and inputs, send the request, and compare the actual status and JSON with the documented success example. A route with another HTTP method is a separate operation to document.

Public registration supports Clients and Workers. Administrator-only operations require an existing Admin account and the appropriate JWT abilities. There is no public Admin registration and no API-token generation button in the portal.

## Verification

```sh
php artisan test --compact tests/Feature/ApiDocumentationTest.php tests/Feature/SystemApiDocumentationTest.php
```

These checks verify route coverage, required parameters, JWT/session/CSRF metadata, upload format, exports, and generation without database queries or external HTTP requests.
