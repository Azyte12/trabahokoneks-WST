<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Assert;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        TestResponse::macro('assertApiValidationErrors', function (string|array $fields): TestResponse {
            Assert::assertSame(422, $this->status());
            $errors = $this->json('errors');
            Assert::assertIsArray($errors);
            foreach ((array) $fields as $field) {
                Assert::assertContains($field, array_column($errors, 'source'));
            }

            return $this;
        });
    }
}
