<?php

namespace App\Http\Filters\V1;

use Illuminate\Validation\Rule;

class UserFilter extends QueryFilter
{
    protected array $sortable = ['full_name' => 'full_name', 'email' => 'email', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at'];

    protected function rules(): array
    {
        return ['full_name' => ['nullable', 'string', 'max:150'], 'email' => ['nullable', 'string', 'max:100'],
            'role' => ['nullable', Rule::in(['client', 'worker', 'admin'])], 'account_status' => ['nullable', Rule::in(['active', 'suspended', 'inactive'])],
            'createdAt' => ['bail', 'nullable', 'string', 'max:21', $this->dateRangeRule()], 'updatedAt' => ['bail', 'nullable', 'string', 'max:21', $this->dateRangeRule()],
            'sort' => ['nullable', 'string', 'max:200']];
    }

    protected function full_name(string $value): void
    {
        $this->text($this->builder, 'full_name', $value);
    }

    protected function email(string $value): void
    {
        $this->text($this->builder, 'email', $value);
    }

    protected function role(string $value): void
    {
        $this->builder->where('role', $value);
    }

    protected function account_status(string $value): void
    {
        $this->builder->where('account_status', $value);
    }

    protected function createdAt(string $value): void
    {
        $this->dateRange('created_at', $value);
    }

    protected function updatedAt(string $value): void
    {
        $this->dateRange('updated_at', $value);
    }
}
