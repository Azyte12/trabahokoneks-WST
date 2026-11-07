<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Filters\V1\WorkerProfileFilter;
use App\Http\Resources\V1\WorkerProfileResource;
use App\Models\SkillCategory;
use App\Models\WorkerProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** @group Worker profiles */
class CategoryWorkersController extends APIController
{
    /**
     * Find workers within a service category
     *
     * Scopes results to this category before filtering. Supports the same filters as the worker
     * directory. Inactive categories are inaccessible to non-administrators.
     *
     * @urlParam skillCategory integer required Category ID. Example: 1
     *
     * @queryParam page integer Page number. Example: 1
     * @queryParam name string Name or * wildcard pattern. No-example
     * @queryParam verification_status string Comma-separated Pending,Verified,Rejected,Needs Review. No-example
     * @queryParam is_available boolean Availability. No-example
     * @queryParam createdAt string Date or ordered YYYY-MM-DD date range. No-example
     * @queryParam updatedAt string Date or ordered YYYY-MM-DD date range. No-example
     * @queryParam include string Comma-separated user,skills. No-example
     * @queryParam sort string Worker directory sort fields, with - for descending. No-example
     */
    public function index(Request $request, SkillCategory $skillCategory, WorkerProfileFilter $filters): JsonResponse
    {
        $this->authorize('view', $skillCategory);

        $page = $skillCategory->workers()->directory()->filter($filters)
            ->orderBy('user_full_name')->orderBy('worker_profiles.worker_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerProfile $profile): array => (new WorkerProfileResource($profile))->resolve($request));

        return response()->json($page);
    }
}
