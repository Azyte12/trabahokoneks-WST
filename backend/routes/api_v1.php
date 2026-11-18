<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CategoryWorkersController;
use App\Http\Controllers\Api\V1\ProfileSkillsController;
use App\Http\Controllers\Api\V1\SkillCategoryController;
use App\Http\Controllers\Api\V1\UserController;
use App\Http\Controllers\Api\V1\WorkerProfileController;
use App\Http\Controllers\Api\V1\WorkerSkillController;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

Route::prefix('auth')->name('auth.')->withoutMiddleware(EnsureFrontendRequestsAreStateful::class)->group(function (): void {
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:6,1')->name('register');
    Route::post('login', [AuthController::class, 'login'])->middleware('login.attempts')->name('login');
    Route::middleware(['auth.v1:token', 'active'])->group(function (): void {
        Route::get('me', [AuthController::class, 'me'])->name('me');
        Route::post('refresh', [AuthController::class, 'refresh'])->middleware('throttle:6,1')->name('refresh');
        Route::post('logout', [AuthController::class, 'logout'])->name('logout');
    });
});

Route::middleware(['auth.v1', 'active'])->group(function (): void {
    Route::apiResource('skill-categories', SkillCategoryController::class)
        ->only(['index', 'show', 'store', 'destroy'])->parameters(['skill-categories' => 'skillCategory'])
        ->middlewareFor(['store', 'destroy'], ['auth.v1:token'])
        ->withoutMiddlewareFor(['store', 'destroy'], EnsureFrontendRequestsAreStateful::class);
    Route::put('skill-categories/{skillCategory}', [SkillCategoryController::class, 'replace'])
        ->name('skill-categories.replace')->middleware(['auth.v1:token'])
        ->withoutMiddleware(EnsureFrontendRequestsAreStateful::class);
    Route::patch('skill-categories/{skillCategory}', [SkillCategoryController::class, 'update'])
        ->name('skill-categories.update')->middleware(['auth.v1:token'])
        ->withoutMiddleware(EnsureFrontendRequestsAreStateful::class);
    Route::apiResource('worker-profiles', WorkerProfileController::class)
        ->only(['index', 'show'])->parameters(['worker-profiles' => 'workerProfile']);
    Route::apiResource('skill-categories.worker-profiles', CategoryWorkersController::class)
        ->only(['index'])->parameters(['skill-categories' => 'skillCategory']);
});

Route::middleware(['auth.v1:token', 'active'])->withoutMiddleware(EnsureFrontendRequestsAreStateful::class)->group(function (): void {
    Route::apiResource('users', UserController::class)->only(['index', 'show', 'store', 'destroy']);
    Route::put('users/{user}', [UserController::class, 'replace'])->name('users.replace');
    Route::patch('users/{user}', [UserController::class, 'update'])->name('users.update');
    Route::apiResource('worker-skills', WorkerSkillController::class)->only(['store', 'show'])
        ->parameters(['worker-skills' => 'workerSkill']);
    Route::patch('worker-skills/{workerSkill}', [WorkerSkillController::class, 'update'])->name('worker-skills.update');
    Route::put('worker-skills/{workerSkill}', [WorkerSkillController::class, 'replace'])->name('worker-skills.replace');
    Route::delete('worker-skills/{workerSkill}', [WorkerSkillController::class, 'destroy'])->name('worker-skills.destroy');
    Route::apiResource('worker-profiles.skills', ProfileSkillsController::class)->only(['index', 'show', 'store', 'destroy'])
        ->parameters(['worker-profiles' => 'workerProfile', 'skills' => 'workerSkill'])->scoped();
    Route::put('worker-profiles/{workerProfile}/skills/{workerSkill}', [ProfileSkillsController::class, 'replace'])->scopeBindings()->name('worker-profiles.skills.replace');
    Route::patch('worker-profiles/{workerProfile}/skills/{workerSkill}', [ProfileSkillsController::class, 'update'])->scopeBindings()->name('worker-profiles.skills.update');
});
