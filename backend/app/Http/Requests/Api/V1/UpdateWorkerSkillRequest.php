<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Contracts\Validation\ValidationRule;

class UpdateWorkerSkillRequest extends BaseWorkerSkillRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return $this->commonRules() + [
            'data.attributes.category_id' => ['sometimes', 'required', 'integer', $this->categoryRule(), $this->uniqueCategoryRule()],
            'data.attributes.years_experience' => ['sometimes', 'nullable', 'integer', 'between:0,80'],
            'data.relationships' => ['prohibited'],
        ];
    }
}
