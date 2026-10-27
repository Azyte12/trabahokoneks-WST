<?php

namespace Tests\Feature;

// use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    /**
     * A basic test example.
     */
    public function test_the_application_returns_a_successful_response(): void
    {
        $this->getJson('/api/user')->assertUnauthorized();
        $this->getJson('/api/worker/onboarding')->assertUnauthorized();
        $this->getJson('/api/admin/verifications')->assertUnauthorized();
    }
}
