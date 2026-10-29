<?php

namespace App\Http\Requests\Api\V1;

use App\Models\SkillCategory;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Arr;

abstract class BaseSkillCategoryRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        if ($this->isMethod('POST')) {
            return $this->user()?->can('create', SkillCategory::class) ?? false;
        }

        return $this->user()?->can($this->isMethod('PUT') ? 'replace' : 'update', $this->route('skillCategory')) ?? false;
    }

    /** @return array<string, mixed> */
    public function mappedAttributes(): array
    {
        $validated = $this->validated();
        $attributes = [];
        foreach (['category_name', 'description', 'is_active'] as $attribute) {
            $path = 'data.attributes.'.$attribute;
            if (Arr::has($validated, $path)) {
                $attributes[$attribute] = Arr::get($validated, $path);
            }
        }

        return $attributes;
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['data.attributes.is_active.boolean' => 'Choose true or false for the category status.'];
    }
}
