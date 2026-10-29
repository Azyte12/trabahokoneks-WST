<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Requests\Api\V1\StoreSkillCategoryRequest;
use App\Http\Resources\V1\SkillCategoryResource;
use App\Models\SkillCategory;
use App\Traits\CreatesSkillCategories;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SkillCategoryController extends APIController
{
    use CreatesSkillCategories;

    public function store(StoreSkillCategoryRequest $request): JsonResponse
    {
        $category = $this->createSkillCategory($request->user(), $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->success('Service category created.', (new SkillCategoryResource($category))->resolve($request), 201)
            ->header('Location', route('api.v1.skill-categories.show', ['skillCategory' => $category->category_id]));
    }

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
