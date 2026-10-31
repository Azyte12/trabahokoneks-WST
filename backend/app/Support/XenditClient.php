<?php

namespace App\Support;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

class XenditClient
{
    public function configured(): bool
    {
        return ! config('xendit.livemode') && is_string(config('xendit.secret_key'))
            && str_starts_with(config('xendit.secret_key'), 'xnd_development_');
    }

    public function client(): PendingRequest
    {
        abort_unless($this->configured(), 503, 'Configure a Xendit development secret key. Live transactions are disabled.');

        return Http::withBasicAuth(config('xendit.secret_key'), '')->acceptJson()->asJson()->connectTimeout(5)->timeout(20);
    }

    public function fingerprint(): string
    {
        return hash('sha256', (string) config('xendit.secret_key'));
    }

    public function checkoutUrl(mixed $url): bool
    {
        return is_string($url) && filter_var($url, FILTER_VALIDATE_URL)
            && parse_url($url, PHP_URL_SCHEME) === 'https'
            && in_array(parse_url($url, PHP_URL_HOST), ['checkout-staging.xendit.co', 'dev.xen.to'], true)
            && parse_url($url, PHP_URL_USER) === null && parse_url($url, PHP_URL_PASS) === null;
    }
}
