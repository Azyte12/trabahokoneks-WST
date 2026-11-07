<?php

namespace App\Support;

use Knuckles\Camel\Extraction\ExtractedEndpointData;
use Knuckles\Scribe\Extracting\Strategies\Strategy;

/** Preserve Laravel's actual route parameter names without looking up example models. */
class ApiDocumentationUrlParameters extends Strategy
{
    public function __invoke(ExtractedEndpointData $endpointData, array $routeRules = []): array
    {
        $endpointData->uri = $endpointData->route->uri();
        preg_match_all('/\{([^}]+)\}/', $endpointData->uri, $matches);
        $parameters = [];
        foreach ($matches[1] as $name) {
            $parameters[$name] = ['name' => $name, 'type' => 'integer', 'required' => true, 'description' => 'Record ID.', 'example' => 1];
        }

        return $parameters;
    }
}
