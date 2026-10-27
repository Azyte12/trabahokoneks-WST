<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SkillCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SkillCategoryController extends Controller
{
    private const PUBLIC_FIELDS = ['category_id', 'category_name', 'description', 'is_active'];

    public function index(Request $request): JsonResponse
    {
        $categories = SkillCategory::query()->select(self::PUBLIC_FIELDS);
        if ($request->user()->role !== 'admin') {
            $categories->where('is_active', true);
        }

        return response()->json($categories->orderBy('category_name')->orderBy('category_id')->paginate(10));
    }

    public function show(Request $request, SkillCategory $skillCategory): JsonResponse
    {
        abort_unless($request->user()->role === 'admin' || $skillCategory->is_active, 404);

        return $this->ok('Service category retrieved.', $skillCategory->only(self::PUBLIC_FIELDS));
    }
}
