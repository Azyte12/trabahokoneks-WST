<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Requests\Api\V1\BaseSkillCategoryRequest;
use App\Http\Requests\Api\V1\ReplaceSkillCategoryRequest;
use App\Http\Requests\Api\V1\StoreSkillCategoryRequest;
use App\Http\Requests\Api\V1\UpdateSkillCategoryRequest;
use App\Http\Resources\V1\SkillCategoryResource;
use App\Models\SkillCategory;
use App\Traits\CreatesSkillCategories;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SkillCategoryController extends APIController
{
    use CreatesSkillCategories;

    private const CATEGORY_IN_USE = 'This category is in use. Deactivate it instead.';

    public function replace(ReplaceSkillCategoryRequest $request, SkillCategory $skillCategory): JsonResponse
    {
        if (! $this->isAble('replace', $skillCategory)) {
            return $this->notAuthorized('You are not authorized to replace that category.');
        }

        return $this->saveChanges($request, $skillCategory, 'Replaced');
    }

    public function update(UpdateSkillCategoryRequest $request, SkillCategory $skillCategory): JsonResponse
    {
        if (! $this->isAble('update', $skillCategory)) {
            return $this->notAuthorized('You are not authorized to update that category.');
        }

        return $this->saveChanges($request, $skillCategory, 'Updated');
    }

    private function saveChanges(BaseSkillCategoryRequest $request, SkillCategory $skillCategory, string $action): JsonResponse
    {
        return DB::transaction(function () use ($request, $skillCategory, $action): JsonResponse {
            $category = SkillCategory::query()->lockForUpdate()->findOrFail($skillCategory->category_id);
            $category->fill($request->mappedAttributes());
            if ($category->isDirty()) {
                $category->save();
                DB::table('audit_logs')->insert([
                    'admin_id' => $request->user()->user_id, 'action_type' => 'service_category', 'target_type' => 'skill_category',
                    'target_id' => $category->category_id, 'description' => $action.' '.$category->category_name.'; '.$request->validated('data.meta.reason'), 'created_at' => now(),
                ]);
            }

            return $this->ok('Service category '.strtolower($action).'.', (new SkillCategoryResource($category))->resolve($request));
        });
    }

    public function destroy(Request $request, SkillCategory $skillCategory): JsonResponse
    {
        if (! $this->isAble('delete', $skillCategory)) {
            return $this->notAuthorized('You are not authorized to delete that category.');
        }

        return DB::transaction(function () use ($request, $skillCategory): JsonResponse {
            $category = SkillCategory::query()->lockForUpdate()->findOrFail($skillCategory->category_id);
            if ($category->workerSkills()->exists() || $category->serviceRequests()->exists()) {
                return $this->error(self::CATEGORY_IN_USE, 409);
            }

            try {
                $category->delete();
            } catch (QueryException $exception) {
                if (in_array($exception->errorInfo[0] ?? null, ['23000', '23503'], true)) {
                    return $this->error(self::CATEGORY_IN_USE, 409);
                }
                throw $exception;
            }

            DB::table('audit_logs')->insert([
                'admin_id' => $request->user()->user_id, 'action_type' => 'service_category', 'target_type' => 'skill_category',
                'target_id' => $category->category_id, 'description' => 'Deleted '.$category->category_name, 'created_at' => now(),
            ]);

            return $this->ok('Service category deleted.');
        });
    }

    public function store(StoreSkillCategoryRequest $request): JsonResponse
    {
        if (! $this->isAble('create', SkillCategory::class)) {
            return $this->notAuthorized('You are not authorized to create a category.');
        }

        $category = $this->createSkillCategory($request->user(), $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->success('Service category created.', (new SkillCategoryResource($category))->resolve($request), 201)
            ->header('Location', route('api.v1.skill-categories.show', ['skillCategory' => $category->category_id]));
    }

    public function index(Request $request): JsonResponse
    {
        $this->authorize('viewAny', SkillCategory::class);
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
        $this->authorize('view', $skillCategory);

        return $this->ok('Service category retrieved.', (new SkillCategoryResource($skillCategory))->resolve($request));
    }
}
