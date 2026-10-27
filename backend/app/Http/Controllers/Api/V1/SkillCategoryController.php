<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\V1\SkillCategoryResource;
use App\Models\SkillCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SkillCategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $categories = SkillCategory::query();
        if ($request->user()->role !== 'admin') {
            $categories->where('is_active', true);
        }

        $page = $categories->orderBy('category_name')->orderBy('category_id')->paginate(10);
        $page->through(fn (SkillCategory $category): array => (new SkillCategoryResource($category))->resolve($request));

        return response()->json($page);
    }

    public function show(Request $request, SkillCategory $skillCategory): JsonResponse
    {
        abort_unless($request->user()->role === 'admin' || $skillCategory->is_active, 404);

        return $this->ok('Service category retrieved.', (new SkillCategoryResource($skillCategory))->resolve($request));
    }
}
