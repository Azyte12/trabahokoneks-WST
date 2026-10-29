<?php

namespace App\Http\Requests\Api\V1;

use App\Models\User;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

abstract class BaseUserRequest extends FormRequest
{
    private const FIELDS = ['full_name', 'email', 'contact_number', 'role', 'account_status', 'password'];

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->isMethod('POST') ? ($this->user()?->can('create', User::class) ?? false)
            : ($this->user()?->can($this->isMethod('PUT') ? 'replace' : 'update', $this->route('user')) ?? false);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    protected function userRules(): array
    {
        $patch = $this->isMethod('PATCH');
        $required = $patch ? ['sometimes', 'required'] : ['required'];
        $target = $this->route('user');

        return [
            'data' => ['required', 'array'], 'data.type' => ['sometimes', Rule::in(['users'])],
            'data.attributes' => ['required', 'array:full_name,email,contact_number,role,account_status,password,password_confirmation', 'min:1'],
            'data.attributes.full_name' => [...$required, 'string', 'max:150'],
            'data.attributes.email' => [...$required, 'email', 'max:100', Rule::unique('users', 'email')->ignore($target?->user_id, 'user_id')],
            'data.attributes.contact_number' => [...$required, 'string', 'max:20'],
            'data.attributes.role' => [...$required, Rule::in($target ? [$target->role] : ['client', 'worker'])],
            'data.attributes.account_status' => [...($this->isMethod('POST') || $patch ? ['sometimes', 'required'] : ['required']), Rule::in(['active', 'inactive', 'suspended'])],
            'data.attributes.password' => [...$required, 'string', 'min:8', 'max:255', 'confirmed'],
            'data.attributes.password_confirmation' => ['required_with:data.attributes.password', 'string', 'max:255'],
            'data.meta.reason' => ['required', 'string', 'min:5', 'max:1000'],
        ];
    }

    /** @return array<string, mixed> */
    public function mappedAttributes(): array
    {
        return array_intersect_key($this->validated('data.attributes', []), array_flip(self::FIELDS));
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isEmpty() && array_intersect(array_keys($this->input('data.attributes', [])), self::FIELDS) === []) {
                $validator->errors()->add('data.attributes', 'Provide at least one editable account field.');
            }
        }];
    }
}
