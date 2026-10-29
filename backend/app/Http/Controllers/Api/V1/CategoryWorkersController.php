<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Filters\V1\WorkerProfileFilter;
use App\Http\Resources\V1\WorkerProfileResource;
use App\Models\SkillCategory;
use App\Models\WorkerProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CategoryWorkersController extends APIController
{
    public function index(Request $request, SkillCategory $skillCategory, WorkerProfileFilter $filters): JsonResponse
    {
        abort_unless($request->user()->role === 'admin' || $skillCategory->is_active, 404);

        $page = $skillCategory->workers()->directory()->filter($filters)
            ->orderBy('user_full_name')->orderBy('worker_profiles.worker_id')->paginate(10)->withQueryString();
        $page->through(fn (WorkerProfile $profile): array => (new WorkerProfileResource($profile))->resolve($request));

        return response()->json($page);
    }
}
