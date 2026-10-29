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

class ProfileSkillsController extends APIController
{
    public function __construct(private WorkerSkillController $skills) {}

    public function index(Request $request, WorkerProfile $workerProfile, WorkerSkillFilter $filters): JsonResponse
    {
        $this->authorize('viewProfile', [WorkerSkill::class, $workerProfile]);
        $page = $workerProfile->workerSkills()->filter($filters)->orderBy('worker_skill_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerSkill $skill): array => (new WorkerSkillResource($skill))->resolve($request));

        return response()->json($page);
    }

    public function store(StoreWorkerSkillRequest $request, WorkerProfile $workerProfile): JsonResponse
    {
        return $this->skills->store($request);
    }

    public function show(Request $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->show($request, $workerSkill);
    }

    public function update(UpdateWorkerSkillRequest $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->update($request, $workerSkill);
    }

    public function replace(ReplaceWorkerSkillRequest $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->replace($request, $workerSkill);
    }

    public function destroy(Request $request, WorkerProfile $workerProfile, WorkerSkill $workerSkill): JsonResponse
    {
        return $this->skills->destroy($request, $workerSkill);
    }
}
