<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

class UpdateSkillCategoryRequest extends BaseSkillCategoryRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'data' => ['required', 'array'],
            'data.type' => ['sometimes', Rule::in(['skill-categories'])],
            'data.attributes' => ['required', 'array:category_name,description,is_active', 'min:1'],
            'data.attributes.category_name' => ['sometimes', 'required', 'string', 'max:100',
                Rule::unique('skill_categories', 'category_name')->ignore($this->route('skillCategory')->category_id, 'category_id')],
            'data.attributes.description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'data.attributes.is_active' => ['sometimes', 'required', 'boolean'],
            'data.meta' => ['required', 'array'],
            'data.meta.reason' => ['required', 'string', 'min:5', 'max:1000'],
        ];
    }
}
