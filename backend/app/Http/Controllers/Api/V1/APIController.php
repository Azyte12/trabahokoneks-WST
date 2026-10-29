<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class APIController extends Controller
{
    /**
     * @param  list<string>  $allowed
     * @return list<string>
     */
    protected function requestedIncludes(Request $request, array $allowed): array
    {
        $data = Validator::make(['include' => $request->query('include')], [
            'include' => ['nullable', 'string', 'max:200'],
        ])->validate();
        $value = trim(strtolower($data['include'] ?? ''));
        if ($value === '') {
            return [];
        }

        $includes = array_values(array_unique(array_map('trim', explode(',', $value))));
        if (array_diff($includes, $allowed) !== []) {
            throw ValidationException::withMessages(['include' => 'Supported includes: '.implode(', ', $allowed).'.']);
        }

        return $includes;
    }
}
