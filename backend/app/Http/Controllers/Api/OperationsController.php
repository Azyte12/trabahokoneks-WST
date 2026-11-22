<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Models\WorkerProfile;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class OperationsController extends Controller
{
    private function role(Request $request, string $expected): void
    {
        abort_unless($request->user() && $request->user()->role === $expected, 403, 'Forbidden for this role.');
    }

    private function clientId(Request $request): int
    {
        $this->role($request, 'client');
        $profile = DB::table('client_profiles')->where('user_id', $request->user()->user_id)->first();
        abort_unless($profile, 422, 'Client profile is missing.');

        return (int) $profile->client_id;
    }

    private function workerId(Request $request): int
    {
        $this->role($request, 'worker');
        $profile = DB::table('worker_profiles')->where('user_id', $request->user()->user_id)->first();
        abort_unless($profile, 422, 'Worker profile is missing.');

        return (int) $profile->worker_id;
    }

    public function clientRequests(Request $request)
    {
        $clientId = $this->clientId($request);

        return DB::table('service_requests as sr')
            ->join('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
            ->join('users as u', 'u.user_id', '=', 'wp.user_id')
            ->join('skill_categories as sc', 'sc.category_id', '=', 'sr.category_id')
            ->where('sr.client_id', $clientId)
            ->leftJoin('ratings_reviews as rr', 'rr.request_id', '=', 'sr.request_id')
            ->select('sr.*', 'u.full_name as worker_name', 'sc.category_name', 'rr.rating_score as submitted_rating')
            ->orderByDesc('sr.created_at')->orderByDesc('sr.request_id')->paginate(10)
            ->through(function ($job) {
                $job->scheduled_date = CarbonImmutable::parse($job->scheduled_date, 'UTC')->toIso8601String();

                return $job;
            });
    }

    public function requestDetails(Request $request, int $requestId): JsonResponse
    {
        $role = $request->user()->role;
        abort_unless(in_array($role, ['client', 'worker'], true), 403);
        $ownerColumn = $role === 'client' ? 'sr.client_id' : 'sr.worker_id';
        $ownerId = $role === 'client' ? $this->clientId($request) : $this->workerId($request);
        $job = DB::table('service_requests as sr')
            ->join('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
            ->join('users as worker', 'worker.user_id', '=', 'wp.user_id')
            ->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
            ->join('users as client', 'client.user_id', '=', 'cp.user_id')
            ->join('skill_categories as sc', 'sc.category_id', '=', 'sr.category_id')
            ->leftJoin('ratings_reviews as rr', 'rr.request_id', '=', 'sr.request_id')
            ->where('sr.request_id', $requestId)->where($ownerColumn, $ownerId)
            ->select('sr.*', 'worker.full_name as worker_name', 'client.full_name as client_name',
                'sc.category_name', 'rr.rating_score as submitted_rating')->first();
        abort_unless($job, 404, 'Request not found.');
        $job->scheduled_date = CarbonImmutable::parse($job->scheduled_date, 'UTC')->toIso8601String();

        return response()->json(['request' => $job]);
    }

    public function createRequest(Request $request)
    {
        $clientId = $this->clientId($request);
        $data = $request->validate([
            'worker_id' => ['required', 'integer', 'exists:worker_profiles,worker_id'],
            'category_id' => ['required', 'integer', 'exists:skill_categories,category_id'],
            'job_description' => ['required', 'string', 'min:10', 'max:3000'],
            'service_address' => ['required', 'string', 'max:255'],
            'scheduled_date' => ['required', 'date', 'after:now'],
        ]);
        if (! SubscriptionController::isPro($request->user()) && SubscriptionController::monthlyUsageCount($request->user()) >= SubscriptionController::FREE_MONTHLY_JOB_LIMIT) {
            throw ValidationException::withMessages([
                'subscription_plan' => 'Free Plan limit reached ('.SubscriptionController::FREE_MONTHLY_JOB_LIMIT.' booking requests per month). Upgrade to the Pro Plan for unlimited bookings.',
            ]);
        }
        $worker = DB::table('worker_profiles as wp')->join('users as u', 'u.user_id', '=', 'wp.user_id')
            ->where('wp.worker_id', $data['worker_id'])->where('u.role', 'worker')
            ->where('u.account_status', 'active')->where('wp.verification_status', 'Verified')
            ->where('wp.is_available', 1)->first(['wp.worker_id', 'wp.base_rate']);
        if (! $worker) {
            throw ValidationException::withMessages(['worker_id' => 'Worker must be active, verified and available.']);
        }
        $qualified = DB::table('worker_skills')->where('worker_id', $data['worker_id'])
            ->where('category_id', $data['category_id'])->exists();
        $qualified = $qualified && DB::table('skill_categories')->where('category_id', $data['category_id'])->where('is_active', true)->exists();
        if (! $qualified) {
            throw ValidationException::withMessages(['category_id' => 'The worker does not offer that skill.']);
        }

        $id = DB::transaction(function () use ($request, $clientId, $data, $worker) {
            $worker = DB::table('worker_profiles')->where('worker_id', $data['worker_id'])->lockForUpdate()->first();
            if (! $worker || $worker->verification_status !== 'Verified' || ! $worker->is_available) {
                throw ValidationException::withMessages(['worker_id' => 'Worker is no longer verified and available.']);
            }
            abort_unless(DB::table('users')->where('user_id', $worker->user_id)->where('account_status', 'active')->exists(), 422, 'Worker is unavailable.');
            $scheduled = CarbonImmutable::parse($data['scheduled_date'])->utc();
            $local = $scheduled->setTimezone('Asia/Manila');
            $hours = DB::table('worker_availability')->where('worker_id', $worker->worker_id)->where('is_active', true);
            if ((clone $hours)->exists() && ! (clone $hours)->where('day_of_week', $local->dayOfWeek)->where('start_time', '<=', $local->format('H:i:s'))->where('end_time', '>', $local->format('H:i:s'))->exists()) {
                throw ValidationException::withMessages(['scheduled_date' => 'Choose a time within the Worker’s working hours.']);
            }
            if (DB::table('service_requests')->where('worker_id', $worker->worker_id)->whereIn('status', ['Accepted', 'In Progress'])->where('scheduled_date', $scheduled->toDateTimeString())->exists()) {
                throw ValidationException::withMessages(['scheduled_date' => 'The Worker already has a booking at that time.']);
            }
            $now = now();
            $id = DB::table('service_requests')->insertGetId([
                'client_id' => $clientId, 'worker_id' => $data['worker_id'], 'category_id' => $data['category_id'],
                'job_description' => $data['job_description'], 'service_address' => $data['service_address'],
                'scheduled_date' => $scheduled->toDateTimeString(), 'status' => 'Pending', 'quote_status' => 'Awaiting quote',
                // Base rate is provisional, NOT a final agreed quotation.
                'total_amount' => $worker->base_rate, 'created_at' => $now, 'updated_at' => $now,
            ], 'request_id');
            DB::table('service_request_status_logs')->insert([
                'request_id' => $id, 'changed_by' => $request->user()->user_id,
                'old_status' => null, 'new_status' => 'Pending', 'remarks' => 'Request submitted', 'created_at' => $now,
            ]);
            Notification::create([
                'user_id' => DB::table('worker_profiles')->where('worker_id', $data['worker_id'])->value('user_id'),
                'notification_type' => 'request', 'title' => 'New service request',
                'message' => 'Request #'.$id.' is awaiting your response.', 'related_request_id' => $id,
            ]);

            return $id;
        });

        return response()->json(['message' => 'Request created', 'request_id' => $id], 201);
    }

    public function clientCancel(Request $request, int $id)
    {
        $clientId = $this->clientId($request);

        return $this->transition($request, $id, ['Pending', 'Accepted'], 'Cancelled', 'client_id', $clientId);
    }

    public function workerRequests(Request $request)
    {
        $workerId = $this->workerId($request);

        $data = $request->validate(['view' => ['nullable', Rule::in(['requests', 'active'])]]);
        $query = DB::table('service_requests as sr')
            ->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
            ->join('users as u', 'u.user_id', '=', 'cp.user_id')
            ->join('skill_categories as sc', 'sc.category_id', '=', 'sr.category_id')
            ->where('sr.worker_id', $workerId)
            ->select('sr.*', 'u.full_name as client_name', 'sc.category_name');
        if (($data['view'] ?? null) === 'active') {
            $query->whereIn('sr.status', ['Accepted', 'In Progress']);
        } elseif (($data['view'] ?? null) === 'requests') {
            $query->where('sr.status', 'Pending');
        }

        return $query->orderByDesc('sr.created_at')->orderByDesc('sr.request_id')->paginate(10)->through(function ($job) {
            $job->scheduled_date = CarbonImmutable::parse($job->scheduled_date, 'UTC')->toIso8601String();

            return $job;
        });
    }

    public function workerStatus(Request $request, int $id)
    {
        $workerId = $this->workerId($request);
        $data = $request->validate(['status' => ['required', Rule::in(['Accepted', 'Declined', 'In Progress', 'Completed'])]]);
        $rules = ['Accepted' => ['Pending'], 'Declined' => ['Pending'],
            'In Progress' => ['Accepted'], 'Completed' => ['In Progress']];

        return $this->transition($request, $id, $rules[$data['status']], $data['status'], 'worker_id', $workerId);
    }

    private function transition(Request $request, int $id, array $from, string $to, string $ownerColumn, int $ownerId)
    {
        return DB::transaction(function () use ($request, $id, $from, $to, $ownerColumn, $ownerId) {
            $current = DB::table('service_requests')->where('request_id', $id)->lockForUpdate()->first();
            abort_unless($current, 404, 'Request not found.');
            abort_unless((int) $current->{$ownerColumn} === $ownerId, 403, 'Not your request.');
            if (! in_array($current->status, $from, true)) {
                throw ValidationException::withMessages(['status' => 'Invalid transition from '.$current->status.' to '.$to]);
            }
            if ($ownerColumn === 'worker_id' && $to === 'Accepted') {
                if (! SubscriptionController::isPro($request->user()) && SubscriptionController::monthlyUsageCount($request->user()) >= SubscriptionController::FREE_MONTHLY_JOB_LIMIT) {
                    throw ValidationException::withMessages([
                        'subscription_plan' => 'Free Plan limit reached ('.SubscriptionController::FREE_MONTHLY_JOB_LIMIT.' accepted jobs per month). Upgrade to the Pro Plan to accept unlimited jobs.',
                    ]);
                }
                $worker = DB::table('worker_profiles')->where('worker_id', $current->worker_id)->lockForUpdate()->first();
                abort_unless($worker && $worker->verification_status === 'Verified', 422, 'Admin verification is required to accept requests.');
                abort_if(DB::table('service_requests')->where('worker_id', $current->worker_id)->where('request_id', '!=', $id)
                    ->whereIn('status', ['Accepted', 'In Progress'])->where('scheduled_date', $current->scheduled_date)->exists(), 422, 'You already have a booking at that time.');
            }
            if (in_array($to, ['In Progress', 'Completed'], true) && ! in_array($current->quote_status, ['Legacy', 'Accepted'], true)) {
                throw ValidationException::withMessages(['status' => 'The Client must accept your quote before work starts.']);
            }
            $fields = ['status' => $to, 'updated_at' => now()];
            if ($to === 'Completed') {
                $fields['completed_at'] = now();
            }
            DB::table('service_requests')->where('request_id', $id)->update($fields);
            DB::table('service_request_status_logs')->insert([
                'request_id' => $id, 'changed_by' => $request->user()->user_id,
                'old_status' => $current->status, 'new_status' => $to, 'created_at' => now(),
            ]);
            $recipient = $ownerColumn === 'worker_id'
                ? DB::table('client_profiles')->where('client_id', $current->client_id)->value('user_id')
                : DB::table('worker_profiles')->where('worker_id', $current->worker_id)->value('user_id');
            Notification::create(['user_id' => $recipient, 'notification_type' => 'request_status',
                'title' => 'Service request updated', 'message' => 'Request #'.$id.' is now '.$to.'.', 'related_request_id' => $id]);

            return response()->json(['message' => 'Request updated', 'status' => $to]);
        });
    }

    public function workerAvailability(Request $request)
    {
        $workerId = $this->workerId($request);
        $data = $request->validate(['is_available' => ['required', 'boolean']]);
        DB::transaction(function () use ($workerId, $data): void {
            $worker = WorkerProfile::whereKey($workerId)->lockForUpdate()->firstOrFail();
            if ($data['is_available'] && ($worker->verification_status !== 'Verified' || ! $worker->isComplete() || ! $worker->hasApprovedIdentity())) {
                throw ValidationException::withMessages(['is_available' => 'Complete your service profile and obtain Admin identity verification before accepting bookings.']);
            }
            $worker->update(['is_available' => (bool) $data['is_available']]);
        });

        return response()->json(['is_available' => (bool) $data['is_available']]);
    }

    public function clientReview(Request $request, int $id)
    {
        $clientId = $this->clientId($request);
        $data = $request->validate([
            'rating_score' => ['required', 'integer', 'between:1,5'],
            'review_comment' => ['nullable', 'string', 'max:2000'],
        ]);
        $job = DB::table('service_requests')->where('request_id', $id)->where('client_id', $clientId)->first();
        abort_unless($job, 404, 'Request not found.');
        if ($job->status !== 'Completed') {
            throw ValidationException::withMessages(['rating_score' => 'Only completed requests can be reviewed.']);
        }
        if (DB::table('ratings_reviews')->where('request_id', $id)->exists()) {
            throw ValidationException::withMessages(['rating_score' => 'This request has already been reviewed.']);
        }
        DB::table('ratings_reviews')->insert([
            'request_id' => $id, 'client_id' => $clientId, 'worker_id' => $job->worker_id,
            'rating_score' => $data['rating_score'], 'review_comment' => $data['review_comment'] ?? null,
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return response()->json(['message' => 'Review saved'], 201);
    }

    public function verifyWorker(Request $request, int $workerId)
    {
        $this->role($request, 'admin');
        $data = $request->validate(['verification_status' => ['required', Rule::in(['Verified', 'Rejected', 'Needs Review'])],
            'reason' => ['required', 'string', 'min:5', 'max:1000']]);
        DB::transaction(function () use ($request, $workerId, $data) {
            $worker = DB::table('worker_profiles')->where('worker_id', $workerId)->lockForUpdate()->first();
            abort_unless($worker, 404, 'Worker profile not found.');
            $profile = WorkerProfile::findOrFail($workerId);
            if ($data['verification_status'] === 'Verified' && (! $profile->isComplete() || ! $profile->hasApprovedIdentity())) {
                throw ValidationException::withMessages(['verification_status' => 'A complete service profile and approved Government ID are required.']);
            }
            DB::table('worker_profiles')->where('worker_id', $workerId)->update([
                'verification_status' => $data['verification_status'], 'updated_at' => now(),
                ...($data['verification_status'] !== 'Verified' ? ['is_available' => false] : []),
            ]);
            DB::table('audit_logs')->insert([
                'admin_id' => $request->user()->user_id, 'action_type' => 'worker_verification',
                'target_type' => 'worker_profile', 'target_id' => $workerId,
                'description' => $worker->verification_status.' → '.$data['verification_status'].'; '.$data['reason'],
                'created_at' => now(),
            ]);
            Notification::create(['user_id' => $worker->user_id, 'notification_type' => 'verification',
                'title' => 'Worker verification updated', 'message' => $data['verification_status'].': '.$data['reason']]);
        });

        return response()->json(['message' => 'Worker verification updated']);
    }

    public function auditLogs(Request $request)
    {
        $this->role($request, 'admin');

        return DB::table('audit_logs as al')->join('users as u', 'u.user_id', '=', 'al.admin_id')
            ->select('al.*', 'u.full_name as administrator')->orderByDesc('al.created_at')->orderByDesc('al.log_id')->paginate(10);
    }
}
