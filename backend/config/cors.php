<?php

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie', 'broadcasting/auth'],
    'allowed_methods' => ['*'],
    'allowed_origins' => explode(',', env('CORS_ALLOWED_ORIGINS', 'http://localhost:5173')),
    'allowed_origins_patterns' => [
        '#^https://(?:[a-z0-9-]+\.)+ngrok-free\.app$#i',
        '#^https://(?:[a-z0-9-]+\.)+ngrok\.app$#i',
        '#^https://(?:[a-z0-9-]+\.)+ngrok\.io$#i',
    ],
    'allowed_headers' => ['*'],
    'exposed_headers' => [],
    'max_age' => 0,
    'supports_credentials' => true,
];