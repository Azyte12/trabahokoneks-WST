<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Filters\V1\WorkerProfileFilter;
use App\Http\Resources\V1\WorkerProfileResource;
use App\Models\WorkerProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * @group Worker profiles
 *
 * Public-facing worker fields for authenticated accounts; identity documents are never included.
 */
class WorkerProfileController extends APIController
{
    /**
     * Search worker profiles
     *
     * Returns compact summaries, 10 per page. Only * is a text wildcard; % and _ are literal.
     * Multiple filters combine. Unsupported sort fields are ignored; unsupported includes return 422.
     *
     * @queryParam page integer Page number. Example: 1
     * @queryParam name string Name or * wildcard pattern, up to 150 characters. No-example
     * @queryParam verification_status string Comma-separated Pending, Verified, Rejected or Needs Review. No-example
     * @queryParam is_available boolean Availability; 0 correctly filters unavailable workers. No-example
     * @queryParam createdAt string Date or ordered date range: YYYY-MM-DD,YYYY-MM-DD. No-example
     * @queryParam updatedAt string Date or ordered date range: YYYY-MM-DD,YYYY-MM-DD. No-example
     * @queryParam include string Comma-separated user,skills; user exposes only ID and name. No-example
     * @queryParam sort string Comma-separated name,base_rate,years_experience,verification_status,is_available,createdAt,updatedAt; prefix - for descending. No-example
     */
    public function index(Request $request, WorkerProfileFilter $filters): JsonResponse
    {
        $page = WorkerProfile::directory()->filter($filters)->orderBy('user_full_name')->orderBy('worker_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerProfile $profile): array => (new WorkerProfileResource($profile))->resolve($request));

        return response()->json($page);
    }

    /**
     * Get a worker profile
     *
     * Adds bio, operating radius and service coordinates to the summary. Administrators also
     * receive timestamps. Private documents, contact numbers and account emails are excluded.
     *
     * @urlParam workerProfile integer required Worker profile ID, not the user ID. Example: 1
     *
     * @queryParam include string Comma-separated user,skills. No-example
     */
    public function show(Request $request, WorkerProfile $workerProfile, WorkerProfileFilter $filters): JsonResponse
    {
        $profile = $filters->loadIncludes(WorkerProfile::directory())->findOrFail($workerProfile->worker_id);

        return $this->ok('Worker profile retrieved.', (new WorkerProfileResource($profile))->resolve($request));
    }
}
