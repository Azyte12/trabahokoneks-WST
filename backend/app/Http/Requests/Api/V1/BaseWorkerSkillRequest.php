<?php

namespace App\Http\Requests\Api\V1;

use App\Models\User;
use App\Models\WorkerSkill;
use App\Permissions\V1\Abilities;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

abstract class BaseWorkerSkillRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->isMethod('POST') ? ($this->user()?->can('create', WorkerSkill::class) ?? false)
            : ($this->user()?->can($this->isMethod('PUT') ? 'replace' : 'update', $this->route('workerSkill')) ?? false);
    }

    public function workerId(): int
    {
        return (int) ($this->route('workerSkill')?->worker_id ?? $this->validated($this->workerInput()));
    }

    protected function workerInput(): string
    {
        return $this->route('workerProfile') ? 'worker' : 'data.relationships.worker.data.id';
    }

    protected function prepareForValidation(): void
    {
        if ($this->route('workerProfile')) {
            $this->merge(['worker' => $this->route('workerProfile')->worker_id]);
        }
    }

    protected function workerRule(): mixed
    {
        $eligibleUsers = User::query()->where('role', 'worker')->where('account_status', 'active')->select('user_id');
        $rule = Rule::exists('worker_profiles', 'worker_id')->where(fn (Builder $query): Builder => $query->whereIn('user_id', $eligibleUsers));
        if (! $this->user()->tokenCan(Abilities::CreateWorkerSkill)) {
            $rule->where('user_id', $this->user()->user_id);
        }

        return $rule;
    }

    protected function categoryRule(): mixed
    {
        return Rule::exists('skill_categories', 'category_id')->where('is_active', true);
    }

    protected function uniqueCategoryRule(): mixed
    {
        $workerId = $this->route('workerSkill')?->worker_id ?? filter_var($this->input($this->workerInput()), FILTER_VALIDATE_INT);

        return Rule::unique('worker_skills', 'category_id')->where('worker_id', $workerId ?: 0)
            ->ignore($this->route('workerSkill')?->worker_skill_id, 'worker_skill_id');
    }

    /** @return array<string, mixed> */
    public function mappedAttributes(): array
    {
        return $this->validated('data.attributes', []);
    }

    /** @return array<string, mixed> */
    protected function commonRules(): array
    {
        return ['data' => ['required', 'array'], 'data.type' => ['sometimes', Rule::in(['worker-skills'])],
            'data.attributes' => ['required', 'array:category_id,years_experience', 'min:1'],
            'data.meta.reason' => [Rule::requiredIf($this->user()->role === 'admin'), 'nullable', 'string', 'min:5', 'max:1000']];
    }
}
