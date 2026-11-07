<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Filters\V1\WorkerSkillFilter;
use App\Http\Requests\Api\V1\ReplaceWorkerSkillRequest;
use App\Http\Requests\Api\V1\StoreWorkerSkillRequest;
use App\Http\Requests\Api\V1\UpdateWorkerSkillRequest;
use App\Http\Resources\V1\WorkerSkillResource;
use App\Models\WorkerProfile;
use App\Models\WorkerSkill;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * @group Worker skills
 *
 * Parent-scoped skill management. Requires the profile owner or an authorized administrator.
 * A skill belonging to a different parent is always 404, even for administrators.
 */
class ProfileSkillsController extends APIController
{
    public function __construct(private WorkerSkillController $skills) {}

    /**
     * List a worker's managed skills
     *
     * Returns 10 records per page. Clients cannot use this management list.
     *
     * @urlParam workerProfile integer required Parent worker profile ID. Example: 1
     *
     * @queryParam page integer Page number. Example: 1
     * @queryParam category_id integer Filter by category ID. No-example
     * @queryParam createdAt string Date or ordered YYYY-MM-DD date range. No-example
     * @queryParam sort string Comma-separated category_id,years_experience,createdAt; - for descending. No-example
     */
    public function index(Request $request, WorkerProfile $workerProfile, WorkerSkillFilter $filters): JsonResponse
    {
        $this->authorize('viewProfile', [WorkerSkill::class, $workerProfile]);
        $page = $workerProfile->workerSkills()->filter($filters)->orderBy('worker_skill_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerSkill $skill): array => (new WorkerSkillResource($skill))->resolve($request));

        return response()->json($page);
    }

    /**
     * Add a skill to this worker
     *
     * The URL supplies the worker; data.relationships is prohibited. Requires the same create
     * ability as the flat skill endpoint. Administrator writes require an audit reason.
     *
     * @urlParam workerProfile integer required Parent worker profile ID. Example: 1
     *
     * @bodyParam data.attributes.category_id integer required Active category ID, unique for this worker. Example: 1
     * @bodyParam data.attributes.years_experience integer Experience from 0 to 80, or null. Example: 3
     * @bodyParam data.meta.reason string Required for administrators, 5 to 1000 characters. No-example
     */
    public function store(StoreWorkerSkillRequest $request, WorkerProfile $workerProfile): JsonResponse
    {
        return $this->skills->store($request);
    }

    /**
     * Get a skill belonging to this worker
     *
     * Both parent ownership and the nested skill's parent are checked.
     *
     * @urlParam workerProfile integer required Parent worker profile ID. Example: 1
     * @urlParam workerSkill integer required Skill record ID belonging to this parent. Example: 1
     */
    public function show(Request $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->show($request, $workerSkill);
    }

    /**
     * Update a skill belonging to this worker
     *
     * PATCH preserves omitted fields. Worker owners need worker-skill:own:update;
     * administrators need worker-skill:update and an audit reason.
     *
     * @urlParam workerProfile integer required Parent worker profile ID. Example: 1
     * @urlParam workerSkill integer required Skill record ID belonging to this parent. Example: 1
     *
     * @bodyParam data.attributes.category_id integer Active category, unique for this worker. No-example
     * @bodyParam data.attributes.years_experience integer Experience from 0 to 80, or null. Example: 4
     * @bodyParam data.meta.reason string Required for administrators, 5 to 1000 characters. No-example
     */
    public function update(UpdateWorkerSkillRequest $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->update($request, $workerSkill);
    }

    /**
     * Replace a nested skill (administrator)
     *
     * Requires worker-skill:replace. Both editable fields must be present; years_experience
     * may be null. The URL identifies the parent and the relationship cannot be changed.
     *
     * @urlParam workerProfile integer required Parent worker profile ID. Example: 1
     * @urlParam workerSkill integer required Skill record ID belonging to this parent. Example: 1
     *
     * @bodyParam data.attributes.category_id integer required Active category ID. Example: 1
     * @bodyParam data.attributes.years_experience integer required Experience from 0 to 80, or null. Example: 3
     * @bodyParam data.meta.reason string required Administrator reason, 5 to 1000 characters. Example: Replace this worker's skill after review.
     */
    public function replace(ReplaceWorkerSkillRequest $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->replace($request, $workerSkill);
    }

    /**
     * Remove a skill belonging to this worker
     *
     * Requires worker-skill:own:delete for the owner or worker-skill:delete for administrators.
     *
     * @urlParam workerProfile integer required Parent worker profile ID. Example: 1
     * @urlParam workerSkill integer required Skill record ID belonging to this parent. Example: 1
     *
     * @bodyParam data.meta.reason string Required for administrators, 5 to 1000 characters. No-example
     */
    public function destroy(Request $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->destroy($request, $workerSkill);
    }
}
