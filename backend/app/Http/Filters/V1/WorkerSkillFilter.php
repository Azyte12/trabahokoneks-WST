<?php

namespace App\Http\Filters\V1;

class WorkerSkillFilter extends QueryFilter
{
    protected array $sortable = ['category_id' => 'category_id', 'years_experience' => 'years_experience', 'createdAt' => 'created_at'];

    protected function rules(): array
    {
        return ['category_id' => ['nullable', 'integer', 'min:1'], 'createdAt' => ['bail', 'nullable', 'string', 'max:21', $this->dateRangeRule()],
            'sort' => ['nullable', 'string', 'max:200']];
    }

    protected function category_id(int|string $value): void
    {
        $this->builder->where('category_id', $value);
    }

    protected function createdAt(string $value): void
    {
        $this->dateRange('created_at', $value);
    }
}
