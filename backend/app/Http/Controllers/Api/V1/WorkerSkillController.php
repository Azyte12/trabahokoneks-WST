<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Requests\Api\V1\ReplaceWorkerSkillRequest;
use App\Http\Requests\Api\V1\StoreWorkerSkillRequest;
use App\Http\Requests\Api\V1\UpdateWorkerSkillRequest;
use App\Http\Resources\V1\WorkerSkillResource;
use App\Models\WorkerSkill;
use App\Traits\ChangesWorkerSkills;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * @group Worker skills
 *
 * Workers manage their own skills; administrators need the matching signed ability and an audit reason for writes.
 * Worker PUT replacement is administrator-only. Clients cannot access skill-management endpoints.
 */
class WorkerSkillController extends APIController
{
    use ChangesWorkerSkills;

    /**
     * Add a worker skill
     *
     * Requires worker-skill:own:create or administrator worker-skill:create. A category must be
     * active and cannot be added twice to the same worker. Returns 201 with a Location header.
     *
     * @bodyParam data.type string Optional type: worker-skills. Example: worker-skills
     * @bodyParam data.attributes.category_id integer required Active service category ID. Example: 1
     * @bodyParam data.attributes.years_experience integer Experience from 0 to 80, or null. Example: 3
     * @bodyParam data.relationships.worker.data.id integer required Worker profile ID; workers may only select their own. Example: 1
     * @bodyParam data.meta.reason string Required for administrator writes, 5 to 1000 characters. No-example
     */
    public function store(StoreWorkerSkillRequest $request): JsonResponse
    {
        $skill = $this->createWorkerSkill($request->user(), $request->workerId(), $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->success('Worker skill created.', (new WorkerSkillResource($skill))->resolve($request), 201)
            ->header('Location', route('api.v1.worker-skills.show', ['workerSkill' => $skill->worker_skill_id]));
    }

    /**
     * Get a managed worker skill
     *
     * Restricted to its owner or an authorized administrator.
     *
     * @urlParam workerSkill integer required Worker skill record ID. Example: 1
     */
    public function show(Request $request, WorkerSkill $workerSkill): JsonResponse
    {
        $this->authorize('view', $workerSkill);

        return $this->ok('Worker skill retrieved.', (new WorkerSkillResource($workerSkill))->resolve($request));
    }

    /**
     * Update selected skill fields
     *
     * Requires worker-skill:own:update for the owner or administrator worker-skill:update.
     * Submit at least one field. The worker relationship cannot be reassigned.
     *
     * @urlParam workerSkill integer required Worker skill record ID. Example: 1
     *
     * @bodyParam data.attributes.category_id integer Active category, unique within this worker. No-example
     * @bodyParam data.attributes.years_experience integer Experience from 0 to 80, or null. Example: 4
     * @bodyParam data.meta.reason string Required for administrator writes, 5 to 1000 characters. No-example
     */
    public function update(UpdateWorkerSkillRequest $request, WorkerSkill $workerSkill): JsonResponse
    {
        $skill = $this->updateWorkerSkill($request->user(), $workerSkill, $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->ok('Worker skill updated.', (new WorkerSkillResource($skill))->resolve($request));
    }

    /**
     * Replace a worker skill (administrator)
     *
     * Requires administrator worker-skill:replace. Both editable fields must be present;
     * years_experience may be null. The worker relationship cannot change.
     *
     * @urlParam workerSkill integer required Worker skill record ID. Example: 1
     *
     * @bodyParam data.attributes.category_id integer required Active category ID. Example: 1
     * @bodyParam data.attributes.years_experience integer required Experience from 0 to 80; may be null. Example: 3
     * @bodyParam data.meta.reason string required Administrator audit reason, 5 to 1000 characters. Example: Replace the skill details after review.
     */
    public function replace(ReplaceWorkerSkillRequest $request, WorkerSkill $workerSkill): JsonResponse
    {
        $skill = $this->updateWorkerSkill($request->user(), $workerSkill, $request->mappedAttributes(), $request->validated('data.meta.reason'), 'replace');

        return $this->ok('Worker skill replaced.', (new WorkerSkillResource($skill))->resolve($request));
    }

    /**
     * Remove a worker skill
     *
     * Requires worker-skill:own:delete for the owner or administrator worker-skill:delete.
     * Removing a service can require worker profile reverification.
     *
     * @urlParam workerSkill integer required Worker skill record ID. Example: 1
     *
     * @bodyParam data.meta.reason string Required for administrator deletion, 5 to 1000 characters. No-example
     */
    public function destroy(Request $request, WorkerSkill $workerSkill): JsonResponse
    {
        $this->authorize('delete', $workerSkill);
        $data = $request->validate(['data.meta.reason' => [Rule::requiredIf($request->user()->role === 'admin'), 'nullable', 'string', 'min:5', 'max:1000']]);
        $this->deleteWorkerSkill($request->user(), $workerSkill, data_get($data, 'data.meta.reason'));

        return $this->ok('Worker skill deleted.');
    }
}
