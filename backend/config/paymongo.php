<?php

return [
    'secret_key' => env('PAYMONGO_SECRET_KEY'),
    'webhook_secret' => env('PAYMONGO_WEBHOOK_SECRET'),
    'livemode' => (bool) env('PAYMONGO_LIVEMODE', false),
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:3000'),
    'methods' => array_values(array_filter(array_map('trim', explode(',', env('PAYMONGO_METHODS', 'qrph'))))),
];
