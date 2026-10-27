<?php

use App\Http\Controllers\Api\V1\SkillCategoryController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'active'])->group(function (): void {
    Route::apiResource('skill-categories', SkillCategoryController::class)
        ->only(['index', 'show'])->parameters(['skill-categories' => 'skillCategory']);
});
