<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Traits\CreatesSkillCategories;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminManagementController extends Controller
{
    use CreatesSkillCategories;

    private function admin(Request $request): void
    {
        abort_unless($request->user()->role === 'admin', 403);
    }

    private function audit(Request $request, string $action, string $type, int $id, string $description): void
    {
        DB::table('audit_logs')->insert(['admin_id' => $request->user()->user_id, 'action_type' => $action,
            'target_type' => $type, 'target_id' => $id, 'description' => $description, 'created_at' => now()]);
    }

    public function accounts(Request $request): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['role' => ['nullable', Rule::in(['client', 'worker'])], 'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(['active', 'suspended', 'inactive'])]]);
        $query = DB::table('users')->whereIn('role', ['client', 'worker']);
        if (! empty($data['role'])) {
            $query->where('role', $data['role']);
        }
        if (! empty($data['status'])) {
            $query->where('account_status', $data['status']);
        }
        if (! empty($data['search'])) {
            $query->where(function ($query) use ($data): void {
                $query->where('full_name', 'like', '%'.$data['search'].'%')->orWhere('email', 'like', '%'.$data['search'].'%');
            });
        }

        return response()->json($query->select('user_id', 'full_name', 'email', 'contact_number', 'role', 'account_status', 'created_at')->orderByDesc('user_id')->paginate(10));
    }

    public function accountStatus(Request $request, int $userId): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['account_status' => ['required', Rule::in(['active', 'suspended', 'inactive'])], 'reason' => ['required', 'string', 'min:5', 'max:1000']]);
        DB::transaction(function () use ($request, $userId, $data): void {
            $user = DB::table('users')->where('user_id', $userId)->lockForUpdate()->first();
            abort_unless($user, 404);
            abort_if($user->role === 'admin' || $userId === (int) $request->user()->user_id, 403, 'Admin accounts cannot be changed here.');
            if ($user->account_status === $data['account_status']) {
                return;
            }
            DB::table('users')->where('user_id', $userId)->update(['account_status' => $data['account_status'], 'remember_token' => null, 'updated_at' => now()]);
            DB::table('users')->where('user_id', $userId)->increment('api_token_version');
            if ($data['account_status'] !== 'active') {
                DB::table('sessions')->where('user_id', $userId)->delete();
                DB::table('worker_profiles')->where('user_id', $userId)->update(['is_available' => false, 'updated_at' => now()]);
            }
            $this->audit($request, 'account_status', 'user', $userId, $user->account_status.' -> '.$data['account_status'].'; '.$data['reason']);
            Notification::create(['user_id' => $userId, 'notification_type' => 'account', 'title' => 'Account status updated', 'message' => $data['account_status'].': '.$data['reason']]);
        });

        return response()->json(['message' => 'Account status saved.']);
    }

    public function cancelBooking(Request $request, int $requestId): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:1000']]);
        DB::transaction(function () use ($request, $requestId, $data): void {
            $job = DB::table('service_requests')->where('request_id', $requestId)->lockForUpdate()->first();
            abort_unless($job, 404);
            abort_unless(in_array($job->status, ['Pending', 'Accepted'], true), 422, 'Only requests that have not started can be cancelled.');
            abort_if(DB::table('payments')->where('request_id', $requestId)->where('payment_status', 'Paid')->exists(), 409, 'Paid bookings require payment review before cancellation.');
            DB::table('service_requests')->where('request_id', $requestId)->update(['status' => 'Cancelled', 'updated_at' => now()]);
            DB::table('service_request_status_logs')->insert(['request_id' => $requestId, 'changed_by' => $request->user()->user_id,
                'old_status' => $job->status, 'new_status' => 'Cancelled', 'remarks' => $data['reason'], 'created_at' => now()]);
            $this->audit($request, 'booking_cancellation', 'service_request', $requestId, $data['reason']);
            foreach ([DB::table('client_profiles')->where('client_id', $job->client_id)->value('user_id'), DB::table('worker_profiles')->where('worker_id', $job->worker_id)->value('user_id')] as $userId) {
                Notification::create(['user_id' => $userId, 'notification_type' => 'request_status', 'title' => 'Booking cancelled by Admin',
                    'message' => 'Request #'.$requestId.': '.$data['reason'], 'related_request_id' => $requestId]);
            }
        });

        return response()->json(['message' => 'Booking cancelled and both parties notified.']);
    }

    public function category(Request $request, ?int $categoryId = null): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate([
            'category_name' => ['required', 'string', 'max:100', Rule::unique('skill_categories', 'category_name')->ignore($categoryId, 'category_id')],
            'description' => ['nullable', 'string', 'max:2000'], 'is_active' => ['required', 'boolean'],
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
        ]);
        if ($categoryId === null) {
            $reason = $data['reason'];
            unset($data['reason']);
            $category = $this->createSkillCategory($request->user(), $data, $reason);

            return response()->json(['message' => 'Category saved.', 'category_id' => $category->category_id], 201);
        }

        $id = DB::transaction(function () use ($request, $categoryId, $data): int {
            $reason = $data['reason'];
            unset($data['reason']);
            abort_unless(DB::table('skill_categories')->where('category_id', $categoryId)->lockForUpdate()->first(), 404);
            DB::table('skill_categories')->where('category_id', $categoryId)->update($data + ['updated_at' => now()]);
            $this->audit($request, 'service_category', 'skill_category', $categoryId, 'Updated '.$data['category_name'].'; '.$reason);

            return $categoryId;
        });

        return response()->json(['message' => 'Category saved.', 'category_id' => $id]);
    }

    public function settings(Request $request): JsonResponse
    {
        $this->admin($request);
        $ranking = DB::table('ranking_settings')->where('is_active', true)->orderByDesc('ranking_setting_id')->first();

        return response()->json(['ranking' => $ranking ?? ['rating_weight' => 40, 'distance_weight' => 30, 'completed_jobs_weight' => 20, 'experience_weight' => 10],
            'payments' => ['mode' => 'test', 'configured' => str_starts_with((string) config('paymongo.secret_key'), 'sk_test_') && ! config('paymongo.livemode'),
                'webhook_configured' => filled(config('paymongo.webhook_secret'))]]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['rating_weight' => ['required', 'numeric', 'between:0,100'], 'distance_weight' => ['required', 'numeric', 'between:0,100'],
            'completed_jobs_weight' => ['required', 'numeric', 'between:0,100'], 'experience_weight' => ['required', 'numeric', 'between:0,100'], 'reason' => ['required', 'string', 'min:5', 'max:1000']]);
        $reason = $data['reason'];
        unset($data['reason']);
        if (abs(array_sum($data) - 100) > 0.001) {
            throw ValidationException::withMessages(['rating_weight' => 'Ranking weights must total 100%.']);
        }
        DB::transaction(function () use ($request, $data, $reason): void {
            DB::table('ranking_settings')->where('is_active', true)->update(['is_active' => false, 'updated_at' => now()]);
            $id = DB::table('ranking_settings')->insertGetId($data + ['is_active' => true, 'updated_by' => $request->user()->user_id, 'created_at' => now(), 'updated_at' => now()], 'ranking_setting_id');
            $this->audit($request, 'ranking_settings', 'ranking_setting', $id, json_encode($data).'; '.$reason);
        });

        return response()->json(['message' => 'Ranking settings saved.']);
    }
}
