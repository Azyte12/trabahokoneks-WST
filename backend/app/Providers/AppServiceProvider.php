<?php

namespace App\Providers;

use App\Models\SkillCategory;
use App\Policies\V1\SkillCategoryPolicy;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::policy(SkillCategory::class, SkillCategoryPolicy::class);
    }
}
