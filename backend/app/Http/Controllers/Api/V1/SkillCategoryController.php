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

/**
 * @group Service categories
 *
 * Active accounts can read categories. Only administrators with the matching JWT ability can write.
 */
class SkillCategoryController extends APIController
{
    use CreatesSkillCategories;

    private const CATEGORY_IN_USE = 'This category is in use. Deactivate it instead.';

    /**
     * Replace a service category
     *
     * Requires an administrator and category:replace. PUT requires every editable field;
     * description must be present but may be null. Real changes are audited.
     *
     * @urlParam skillCategory integer required Category ID. Example: 1
     *
     * @bodyParam data.type string required Must be skill-categories. Example: skill-categories
     * @bodyParam data.attributes.category_name string required Unique name, up to 100 characters. Example: Carpentry
     * @bodyParam data.attributes.description string required Description, up to 2000 characters; may be null. Example: Woodwork and repairs.
     * @bodyParam data.attributes.is_active boolean required Category availability. Example: true
     * @bodyParam data.meta.reason string required Audit reason, 5 to 1000 characters. Example: Update the complete category definition.
     */
    public function replace(ReplaceSkillCategoryRequest $request, SkillCategory $skillCategory): JsonResponse
    {
        if (! $this->isAble('replace', $skillCategory)) {
            return $this->notAuthorized('You are not authorized to replace that category.');
        }

        return $this->saveChanges($request, $skillCategory, 'Replaced');
    }

    /**
     * Update selected category fields
     *
     * Requires an administrator and category:update. Submit at least one editable field.
     * Omitted fields are preserved. A nullable description can be cleared with null.
     *
     * @urlParam skillCategory integer required Category ID. Example: 1
     *
     * @bodyParam data.attributes.category_name string Unique name, up to 100 characters. No-example
     * @bodyParam data.attributes.description string Description, up to 2000 characters; may be null. Example: Updated service description.
     * @bodyParam data.attributes.is_active boolean Category availability. No-example
     * @bodyParam data.meta.reason string required Audit reason, 5 to 1000 characters. Example: Clarify the service description.
     */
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

    /**
     * Delete an unused category
     *
     * Requires an administrator and category:delete. Returns 409 if worker skills or bookings
     * reference the category; deactivate it with PATCH instead. Deletion is audited.
     *
     * @urlParam skillCategory integer required Category ID. Example: 1
     */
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

    /**
     * Create a service category
     *
     * Requires an administrator and category:create. Returns 201 with a Location header.
     * Duplicate category names return 422. Creation and its audit entry are transactional.
     *
     * @bodyParam data.type string required Must be skill-categories. Example: skill-categories
     * @bodyParam data.attributes.category_name string required Unique name, up to 100 characters. Example: Carpentry
     * @bodyParam data.attributes.description string Description, up to 2000 characters; may be null. Example: Woodwork and repairs.
     * @bodyParam data.attributes.is_active boolean required Category availability. Example: true
     * @bodyParam data.meta.reason string required Audit reason, 5 to 1000 characters. Example: Offer a new local service category.
     */
    public function store(StoreSkillCategoryRequest $request): JsonResponse
    {
        if (! $this->isAble('create', SkillCategory::class)) {
            return $this->notAuthorized('You are not authorized to create a category.');
        }

        $category = $this->createSkillCategory($request->user(), $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->success('Service category created.', (new SkillCategoryResource($category))->resolve($request), 201)
            ->header('Location', route('api.v1.skill-categories.show', ['skillCategory' => $category->category_id]));
    }

    /**
     * List service categories
     *
     * Returns 10 categories per page, ordered by name. Clients and workers see active
     * categories only. Administrators can also see inactive categories.
     *
     * @queryParam page integer Page number. Example: 1
     */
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

    /**
     * Get a service category
     *
     * Inactive categories are hidden with 404 from clients and workers.
     *
     * @urlParam skillCategory integer required Category ID. Example: 1
     */
    public function show(Request $request, SkillCategory $skillCategory): JsonResponse
    {
        $this->authorize('view', $skillCategory);

        return $this->ok('Service category retrieved.', (new SkillCategoryResource($skillCategory))->resolve($request));
    }
}
