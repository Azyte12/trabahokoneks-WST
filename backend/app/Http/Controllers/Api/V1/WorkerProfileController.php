<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Filters\V1\WorkerProfileFilter;
use App\Http\Resources\V1\WorkerProfileResource;
use App\Models\WorkerProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkerProfileController extends APIController
{
    public function index(Request $request, WorkerProfileFilter $filters): JsonResponse
    {
        $page = WorkerProfile::directory()->filter($filters)->orderBy('user_full_name')->orderBy('worker_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerProfile $profile): array => (new WorkerProfileResource($profile))->resolve($request));

        return response()->json($page);
    }

    public function show(Request $request, WorkerProfile $workerProfile, WorkerProfileFilter $filters): JsonResponse
    {
        $profile = $filters->loadIncludes(WorkerProfile::directory())->findOrFail($workerProfile->worker_id);

        return $this->ok('Worker profile retrieved.', (new WorkerProfileResource($profile))->resolve($request));
    }
}
