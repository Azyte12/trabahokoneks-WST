<?php

use App\Http\Controllers\AuthController;
use Illuminate\Support\Facades\Route;

Route::redirect('/docs', '/docs/index.html')->name('api.documentation');

Route::post('/register', [AuthController::class, 'register'])
    ->middleware('throttle:6,1');

Route::post('/login', [AuthController::class, 'login'])
    ->middleware('login.attempts');

Route::post('/logout', [AuthController::class, 'logout'])
    ->middleware('auth');
