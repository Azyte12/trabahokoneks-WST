<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Resources\V1\WorkerProfileResource;
use App\Models\WorkerProfile;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkerProfileController extends APIController
{
    public function index(Request $request): JsonResponse
    {
        $page = $this->profiles($request)->orderBy('user_full_name')->orderBy('worker_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerProfile $profile): array => (new WorkerProfileResource($profile))->resolve($request));

        return response()->json($page);
    }

    public function show(Request $request, WorkerProfile $workerProfile): JsonResponse
    {
        $profile = $this->profiles($request)->findOrFail($workerProfile->worker_id);

        return $this->ok('Worker profile retrieved.', (new WorkerProfileResource($profile))->resolve($request));
    }

    /** @return Builder<WorkerProfile> */
    private function profiles(Request $request): Builder
    {
        $includes = $this->requestedIncludes($request, ['user', 'skills']);
        $profiles = WorkerProfile::query()
            ->whereHas('user', fn (Builder $users): Builder => $users->where('role', 'worker')->where('account_status', 'active'))
            ->withAggregate('user', 'full_name');

        if (in_array('user', $includes, true)) {
            $profiles->with('user:user_id,full_name');
        }
        if (in_array('skills', $includes, true)) {
            $profiles->with(['skillCategories' => function (BelongsToMany $categories) use ($request): void {
                if ($request->user()->role !== 'admin') {
                    $categories->where('is_active', true);
                }
                $categories->orderBy('category_name')->orderBy('skill_categories.category_id');
            }]);
        }

        return $profiles;
    }
}
