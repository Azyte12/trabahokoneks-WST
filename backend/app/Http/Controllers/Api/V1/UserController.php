<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Filters\V1\UserFilter;
use App\Http\Requests\Api\V1\ReplaceUserRequest;
use App\Http\Requests\Api\V1\StoreUserRequest;
use App\Http\Requests\Api\V1\UpdateUserRequest;
use App\Http\Resources\V1\UserResource;
use App\Models\User;
use App\Traits\ChangesManagedUsers;
use App\Traits\RegistersUsers;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class UserController extends APIController
{
    use ChangesManagedUsers, RegistersUsers;

    public function index(Request $request, UserFilter $filters): JsonResponse
    {
        $this->authorize('viewAny', User::class);
        $query = User::query()->filter($filters);
        $this->includeProfile($request, $query);
        $page = $query->orderBy('user_id')->paginate(10)->withQueryString();
        $page->through(fn (User $user): array => (new UserResource($user))->resolve($request));

        return response()->json($page)->header('Cache-Control', 'no-store');
    }

    public function show(Request $request, User $user): JsonResponse
    {
        $this->authorize('view', $user);
        $query = User::query()->whereKey($user->user_id);
        $this->includeProfile($request, $query);

        return $this->ok('User retrieved.', (new UserResource($query->firstOrFail()))->resolve($request))->header('Cache-Control', 'no-store');
    }

    private function includeProfile(Request $request, Builder $query): void
    {
        if (in_array('worker_profile', $this->requestedIncludes($request, ['worker_profile']), true)) {
            $query->with(['workerProfile' => fn (HasOne $profiles): HasOne => $profiles->withAggregate('user', 'full_name')]);
        }
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $user = DB::transaction(function () use ($request): User {
            $data = $request->mappedAttributes();
            $status = $data['account_status'] ?? 'active';
            unset($data['account_status']);
            $user = $this->registerUser($data);
            if ($status !== 'active') {
                $user->update(['account_status' => $status]);
            }
            $this->auditManagedUser($request->user(), $user, 'Created', $request->validated('data.meta.reason'));

            return $user;
        });

        return $this->success('User created.', (new UserResource($user))->resolve($request), 201)
            ->header('Location', route('api.v1.users.show', ['user' => $user->user_id]))->header('Cache-Control', 'no-store');
    }

    public function replace(ReplaceUserRequest $request, User $user): JsonResponse
    {
        $saved = $this->changeManagedUser($request->user(), $user, $request->mappedAttributes(), $request->validated('data.meta.reason'), true);

        return $this->ok('User replaced.', (new UserResource($saved))->resolve($request))->header('Cache-Control', 'no-store');
    }

    public function update(UpdateUserRequest $request, User $user): JsonResponse
    {
        $saved = $this->changeManagedUser($request->user(), $user, $request->mappedAttributes(), $request->validated('data.meta.reason'), false);

        return $this->ok('User updated.', (new UserResource($saved))->resolve($request))->header('Cache-Control', 'no-store');
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->authorize('delete', $user);

        return DB::transaction(function () use ($request, $user): JsonResponse {
            $current = User::query()->lockForUpdate()->findOrFail($user->user_id);
            $this->authorize('delete', $current);
            if ($this->userHasRecords($current)) {
                return $this->error('This account has saved data or history. Deactivate it instead.', 409);
            }
            try {
                $current->delete();
            } catch (QueryException $exception) {
                if (in_array($exception->errorInfo[0] ?? null, ['23000', '23503'], true)) {
                    return $this->error('This account has linked records. Deactivate it instead.', 409);
                }
                throw $exception;
            }
            DB::table('sessions')->where('user_id', $current->user_id)->delete();
            $this->auditManagedUser($request->user(), $current, 'Deleted', 'Unused account removed through the management API');

            return $this->ok('User deleted.');
        });
    }
}
