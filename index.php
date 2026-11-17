<?php

/*
 * Hostinger shared hosting deploys this repository to public_html. Laravel
 * lives in backend/, so this front controller keeps backend/ outside the
 * publicly addressable application paths while still bootstrapping it.
 */

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

if (file_exists($maintenance = __DIR__.'/backend/storage/framework/maintenance.php')) {
    require $maintenance;
}

require __DIR__.'/backend/vendor/autoload.php';

/** @var Application $app */
$app = require_once __DIR__.'/backend/bootstrap/app.php';

$app->handleRequest(Request::capture());
