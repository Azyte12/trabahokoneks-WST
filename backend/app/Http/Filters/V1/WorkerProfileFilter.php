<?php

namespace App\Http\Filters\V1;

use App\Traits\HandlesApiIncludes;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class WorkerProfileFilter extends QueryFilter
{
    use HandlesApiIncludes;

    protected array $sortable = [
        'name' => 'user_full_name',
        'base_rate' => 'worker_profiles.base_rate',
        'years_experience' => 'worker_profiles.years_experience',
        'verification_status' => 'worker_profiles.verification_status',
        'is_available' => 'worker_profiles.is_available',
        'createdAt' => 'worker_profiles.created_at',
        'updatedAt' => 'worker_profiles.updated_at',
    ];

    protected function rules(): array
    {
        return [
            'name' => ['bail', 'nullable', 'string', 'max:150'],
            'verification_status' => ['bail', 'nullable', 'string', 'max:100', $this->listRule(['Pending', 'Verified', 'Rejected', 'Needs Review'])],
            'is_available' => ['nullable', 'boolean'],
            'createdAt' => ['bail', 'nullable', 'string', 'max:21', $this->dateRangeRule()],
            'updatedAt' => ['bail', 'nullable', 'string', 'max:21', $this->dateRangeRule()],
            'include' => ['bail', 'nullable', 'string', 'max:200'],
            'sort' => ['bail', 'nullable', 'string', 'max:200'],
        ];
    }

    protected function name(string $value): void
    {
        $this->builder->whereHas('user', fn (Builder $users): Builder => $this->text($users, 'users.full_name', $value));
    }

    protected function verification_status(string $value): void
    {
        $this->builder->whereIn('worker_profiles.verification_status', array_map('trim', explode(',', $value)));
    }

    protected function is_available(bool|int|string $value): void
    {
        $this->builder->where('worker_profiles.is_available', (bool) $value);
    }

    protected function createdAt(string $value): void
    {
        $this->dateRange('worker_profiles.created_at', $value);
    }

    protected function updatedAt(string $value): void
    {
        $this->dateRange('worker_profiles.updated_at', $value);
    }

    protected function include(string $value): void
    {
        $this->loadIncludes($this->builder);
    }

    public function loadIncludes(Builder $builder): Builder
    {
        $includes = $this->requestedIncludes($this->request, ['user', 'skills']);
        if (in_array('user', $includes, true)) {
            $builder->with('user:user_id,full_name');
        }
        if (in_array('skills', $includes, true)) {
            $builder->with(['skillCategories' => function (BelongsToMany $categories): void {
                if ($this->request->user()->role !== 'admin') {
                    $categories->where('is_active', true);
                }
                $categories->orderBy('category_name')->orderBy('skill_categories.category_id');
            }]);
        }

        return $builder;
    }
}
