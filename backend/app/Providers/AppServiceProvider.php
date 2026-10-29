<?php

namespace App\Providers;

use App\Models\SkillCategory;
use App\Models\User;
use App\Models\WorkerSkill;
use App\Policies\V1\SkillCategoryPolicy;
use App\Policies\V1\UserPolicy;
use App\Policies\V1\WorkerSkillPolicy;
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
        Gate::policy(WorkerSkill::class, WorkerSkillPolicy::class);
        Gate::policy(User::class, UserPolicy::class);
    }
}
