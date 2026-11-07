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

/**
 * @group Administrator accounts
 *
 * Private account management. Every endpoint requires an active administrator and its matching JWT ability.
 */
class UserController extends APIController
{
    use ChangesManagedUsers, RegistersUsers;

    /**
     * List accounts (administrator)
     *
     * Requires user:read. Returns 10 private account records per page and never returns passwords.
     * The * character is the only text wildcard. Includes are optional and validated.
     *
     * @queryParam page integer Page number. Example: 1
     * @queryParam full_name string Full name or * wildcard pattern. No-example
     * @queryParam email string Email or * wildcard pattern. No-example
     * @queryParam role string One of client,worker,admin. No-example
     * @queryParam account_status string One of active,inactive,suspended. No-example
     * @queryParam createdAt string Date or ordered YYYY-MM-DD date range. No-example
     * @queryParam updatedAt string Date or ordered YYYY-MM-DD date range. No-example
     * @queryParam sort string Comma-separated full_name,email,createdAt,updatedAt; - for descending. No-example
     * @queryParam include string Optional worker_profile relationship. No-example
     */
    public function index(Request $request, UserFilter $filters): JsonResponse
    {
        $this->authorize('viewAny', User::class);
        $query = User::query()->filter($filters);
        $this->includeProfile($request, $query);
        $page = $query->orderBy('user_id')->paginate(10)->withQueryString();
        $page->through(fn (User $user): array => (new UserResource($user))->resolve($request));

        return response()->json($page)->header('Cache-Control', 'no-store');
    }

    /**
     * Get an account (administrator)
     *
     * Requires user:read. Only an administrator can retrieve another account through this resource.
     *
     * @urlParam user integer required Account user ID. Example: 1
     *
     * @queryParam include string Optional worker_profile relationship. No-example
     */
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

    /**
     * Create an account (administrator)
     *
     * Requires user:create. Can create client or worker accounts, not administrators.
     * Worker accounts receive a Pending, unavailable service profile. Returns a Location header.
     *
     * @bodyParam data.type string Optional type: users. Example: users
     * @bodyParam data.attributes.full_name string required Name, up to 150 characters. Example: Example Client
     * @bodyParam data.attributes.email string required Unique email, up to 100 characters. Example: client@example.test
     * @bodyParam data.attributes.contact_number string required Phone, up to 20 characters. Example: 09123456789
     * @bodyParam data.attributes.role string required client or worker. Example: client
     * @bodyParam data.attributes.account_status string active, inactive or suspended; defaults to active. Example: active
     * @bodyParam data.attributes.password string required Password, 8 to 255 characters. Example: ExamplePassword123!
     * @bodyParam data.attributes.password_confirmation string required Must match password. Example: ExamplePassword123!
     * @bodyParam data.meta.reason string required Audit reason, 5 to 1000 characters. Example: Create an account at the user's request.
     */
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

    /**
     * Replace an account (administrator)
     *
     * Requires user:replace. Supply every editable field, including a confirmed password.
     * Account role cannot change, administrators cannot be replaced, and self-suspension is prohibited.
     *
     * @urlParam user integer required Target client or worker user ID. Example: 1
     *
     * @bodyParam data.type string Optional type: users. Example: users
     * @bodyParam data.attributes.full_name string required Full name, up to 150 characters. Example: Example Client
     * @bodyParam data.attributes.email string required Unique email, up to 100 characters. Example: client@example.test
     * @bodyParam data.attributes.contact_number string required Phone, up to 20 characters. Example: 09123456789
     * @bodyParam data.attributes.role string required Must match the existing role. Example: client
     * @bodyParam data.attributes.account_status string required active, inactive or suspended. Example: active
     * @bodyParam data.attributes.password string required Password, 8 to 255 characters. Example: ExamplePassword123!
     * @bodyParam data.attributes.password_confirmation string required Must match password. Example: ExamplePassword123!
     * @bodyParam data.meta.reason string required Audit reason, 5 to 1000 characters. Example: Replace the account's current details.
     */
    public function replace(ReplaceUserRequest $request, User $user): JsonResponse
    {
        $saved = $this->changeManagedUser($request->user(), $user, $request->mappedAttributes(), $request->validated('data.meta.reason'), true);

        return $this->ok('User replaced.', (new UserResource($saved))->resolve($request))->header('Cache-Control', 'no-store');
    }

    /**
     * Update selected account fields (administrator)
     *
     * Requires user:update. Submit at least one editable field; omitted fields are preserved.
     * Role changes and changes to administrator accounts are prohibited. Password changes require confirmation.
     *
     * @urlParam user integer required Target client or worker user ID. Example: 1
     *
     * @bodyParam data.attributes.full_name string Name, up to 150 characters. No-example
     * @bodyParam data.attributes.email string Unique email, up to 100 characters. No-example
     * @bodyParam data.attributes.contact_number string Phone, up to 20 characters. No-example
     * @bodyParam data.attributes.role string Must match the existing role if supplied. No-example
     * @bodyParam data.attributes.account_status string active, inactive or suspended. Example: active
     * @bodyParam data.attributes.password string Password, 8 to 255 characters. No-example
     * @bodyParam data.attributes.password_confirmation string Required if password is supplied. No-example
     * @bodyParam data.meta.reason string required Audit reason, 5 to 1000 characters. Example: Reactivate the account after review.
     */
    public function update(UpdateUserRequest $request, User $user): JsonResponse
    {
        $saved = $this->changeManagedUser($request->user(), $user, $request->mappedAttributes(), $request->validated('data.meta.reason'), false);

        return $this->ok('User updated.', (new UserResource($saved))->resolve($request))->header('Cache-Control', 'no-store');
    }

    /**
     * Delete an unused account (administrator)
     *
     * Requires user:delete. Administrators and accounts with linked data or history are protected.
     * Returns 409 when linked records exist; deactivate such accounts with PATCH instead.
     *
     * @urlParam user integer required Target client or worker user ID. Example: 1
     */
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
