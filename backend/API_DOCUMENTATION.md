# Hanaply API documentation — Lesson 26

With the Laravel backend running at `http://localhost:8000`, open:

- API reference: `http://localhost:8000/docs`
- Postman collection: `http://localhost:8000/docs/collection.json`
- OpenAPI specification: `http://localhost:8000/docs/openapi.yaml`

The reference covers all 31 `/api/v1` operations implemented in the API Masterclass: JWT authentication, service categories, worker discovery and filtering, nested worker skills, administrator account management, and the common error contract. The portal's Sanctum APIs and the Android `/api/mobile/v1` endpoints use separate contracts.

## Regenerate

From the backend directory:

```sh
composer install
php artisan scribe:generate
```

Scribe is a development dependency. The generated `public/docs` files are included so a production installation using `composer install --no-dev` can still serve the reference. Set `SCRIBE_BASE_URL` to your backend's HTTPS origin before generating for deployment; this sets the examples and the interactive request destination. Never put a real token into the documentation source.

Examples are fictional. Generation does not call application endpoints, access marketplace data, or contact payment providers. Clicking **Try it out** and sending a request performs the documented operation against the configured backend; use dedicated demonstration accounts.

## Demonstration flow

1. Open `/docs` and show the request formats, permissions and success/error examples.
2. Sign in using the documented `/api/v1/auth/login` with your own demonstration account.
3. Paste `data.access_token` into the Bearer authentication field.
4. Run a category or worker-profile GET request and show its successful response.
5. Try worker filters, optional relationships and pagination. Worker-profile responses never include private identity documents.
6. Show a 401 without a token or a 422 with an invalid documented filter.
7. If demonstrating a write, use a dedicated test record and an account with the required role and signed ability. Never use marketplace records as disposable examples.
8. Refresh the token, replace the old token, then log out to demonstrate revocation.

Public registration supports Clients and Workers. Administrator-only operations require an existing Admin account and the appropriate JWT abilities. There is no public Admin registration and no API-token generation button in the portal.

## Verification

```sh
php artisan test --compact tests/Feature/ApiDocumentationTest.php
```

These checks verify all 31 documented route/method combinations and their required path parameters, the export files, authentication metadata, and generation without database queries or external HTTP requests.
