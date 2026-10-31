<?php

return [
    'secret_key' => env('XENDIT_SECRET_KEY'),
    'webhook_token' => env('XENDIT_WEBHOOK_TOKEN'),
    'livemode' => (bool) env('XENDIT_LIVEMODE', false),
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:3000'),
    'channels' => ['GCASH', 'QRPH'],
    'payouts' => ['enabled' => (bool) env('XENDIT_PAYOUTS_ENABLED', false)],
];
