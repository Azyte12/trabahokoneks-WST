<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\V1\WorkerProfileResource;
use App\Models\WorkerProfile;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkerProfileController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $page = $this->profiles()->orderBy('user_full_name')->orderBy('worker_id')->paginate(10);
        $page->through(fn (WorkerProfile $profile): array => (new WorkerProfileResource($profile))->resolve($request));

        return response()->json($page);
    }

    public function show(Request $request, WorkerProfile $workerProfile): JsonResponse
    {
        $profile = $this->profiles()->findOrFail($workerProfile->worker_id);

        return $this->ok('Worker profile retrieved.', (new WorkerProfileResource($profile))->resolve($request));
    }

    /** @return Builder<WorkerProfile> */
    private function profiles(): Builder
    {
        return WorkerProfile::query()
            ->whereHas('user', fn (Builder $users): Builder => $users->where('role', 'worker')->where('account_status', 'active'))
            ->withAggregate('user', 'full_name');
    }
}
