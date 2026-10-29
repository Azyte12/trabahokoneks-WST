<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Requests\Api\V1\StoreWorkerSkillRequest;
use App\Http\Requests\Api\V1\UpdateWorkerSkillRequest;
use App\Http\Resources\V1\WorkerSkillResource;
use App\Models\WorkerSkill;
use App\Traits\ChangesWorkerSkills;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkerSkillController extends APIController
{
    use ChangesWorkerSkills;

    public function store(StoreWorkerSkillRequest $request): JsonResponse
    {
        $skill = $this->createWorkerSkill($request->user(), $request->workerId(), $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->success('Worker skill created.', (new WorkerSkillResource($skill))->resolve($request), 201)
            ->header('Location', route('api.v1.worker-skills.show', ['workerSkill' => $skill->worker_skill_id]));
    }

    public function show(Request $request, WorkerSkill $workerSkill): JsonResponse
    {
        $this->authorize('view', $workerSkill);

        return $this->ok('Worker skill retrieved.', (new WorkerSkillResource($workerSkill))->resolve($request));
    }

    public function update(UpdateWorkerSkillRequest $request, WorkerSkill $workerSkill): JsonResponse
    {
        $skill = $this->updateWorkerSkill($request->user(), $workerSkill, $request->mappedAttributes(), $request->validated('data.meta.reason'));

        return $this->ok('Worker skill updated.', (new WorkerSkillResource($skill))->resolve($request));
    }
}
