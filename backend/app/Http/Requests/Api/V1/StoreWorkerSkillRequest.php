<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Contracts\Validation\ValidationRule;

class StoreWorkerSkillRequest extends BaseWorkerSkillRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return $this->commonRules() + [
            'data.attributes.category_id' => ['required', 'integer', $this->categoryRule(), $this->uniqueCategoryRule()],
            'data.attributes.years_experience' => ['nullable', 'integer', 'between:0,80'],
            $this->workerInput() => ['required', 'integer', 'min:1', $this->workerRule()],
            'data.relationships' => $this->route('workerProfile') ? ['prohibited'] : ['required', 'array'],
        ];
    }
}
