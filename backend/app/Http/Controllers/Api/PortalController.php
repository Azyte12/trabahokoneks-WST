<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Support\WorkerMlRecommender;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class PortalController extends Controller
{
    private function addressRevision(int $clientId): string
    {
        return hash('sha256', DB::table('service_locations')->where('client_id', $clientId)->orderBy('location_id')->get()->toJson());
    }

    public function address(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'client', 403);
        $clientId = $request->user()->clientProfile()->value('client_id');
        abort_unless($clientId, 422, 'Client profile is missing.');
        if ($request->isMethod('get')) {
            return response()->json(['location' => DB::table('service_locations')->where('client_id', $clientId)->orderByDesc('is_default')->orderBy('location_id')->first(), 'address_revision' => $this->addressRevision($clientId)])->header('Cache-Control', 'private, no-store');
        }
        $data = $request->validate(['address_details' => ['required', 'string', 'max:255'], 'barangay' => ['required', 'string', 'max:100'],
            'municipality' => ['required', 'string', 'max:100'], 'province' => ['required', 'string', 'max:100'],
            'latitude' => ['required', 'numeric', 'between:-90,90'], 'longitude' => ['required', 'numeric', 'between:-180,180'],
            'expected_revision' => ['sometimes', 'required', 'string', 'regex:/^[a-f0-9]{64}$/']]);
        DB::transaction(function () use ($clientId, $data): void {
            DB::table('client_profiles')->where('client_id', $clientId)->lockForUpdate()->first();
            if (isset($data['expected_revision'])) {
                abort_unless(hash_equals($this->addressRevision($clientId), $data['expected_revision']), 409, 'Your saved address changed. Close and reopen the latest address before saving.');
            }
            unset($data['expected_revision']);
            $location = DB::table('service_locations')->where('client_id', $clientId)->where('is_default', true)->first();
            if ($location) {
                DB::table('service_locations')->where('location_id', $location->location_id)->update($data + ['updated_at' => now()]);
            } else {
                DB::table('service_locations')->insert($data + ['client_id' => $clientId, 'is_default' => true, 'address_label' => 'Default service address', 'created_at' => now(), 'updated_at' => now()]);
            }
        });

        return response()->json(['message' => 'Service address saved.']);
    }

    public function overview(Request $request): JsonResponse
    {
        $user = $request->user();
        $jobs = DB::table('service_requests as sr');
        if ($user->role === 'worker') {
            $worker = $user->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false]);
            $skillIds = DB::table('worker_skills')->where('worker_id', $worker->worker_id)->pluck('category_id')->all();
            $jobs->where(function ($q) use ($worker, $skillIds): void {
                $q->where('sr.worker_id', $worker->worker_id);
                if ($skillIds !== []) {
                    $q->orWhere(function ($open) use ($skillIds): void {
                        $open->whereNull('sr.worker_id')->where('sr.status', 'Pending')->whereIn('sr.category_id', $skillIds);
                    });
                }
            });
        } elseif ($user->role === 'client') {
            $jobs->where('sr.client_id', $user->clientProfile()->value('client_id'));
        } else {
            abort_unless($user->role === 'admin', 403);
        }
        $counts = (clone $jobs)->select('sr.status')->selectRaw('COUNT(*) as total')->groupBy('sr.status')->pluck('total', 'status');
        $paid = (clone $jobs)->join('payments as p', 'p.request_id', '=', 'sr.request_id')->where('p.payment_status', 'Paid')->sum('p.amount');
        $isPro = $user->role === 'worker' && SubscriptionController::isPro($user);
        $monthlyUsed = $user->role === 'worker' ? SubscriptionController::monthlyUsageCount($user) : null;
        $monthlyLimit = $user->role === 'worker' ? ($isPro ? null : SubscriptionController::FREE_MONTHLY_JOB_LIMIT) : null;
        $hasSubTx = Schema::hasTable('subscription_transactions');
        $hasSubCol = Schema::hasColumn('users', 'subscription_plan');

        return response()->json([
            'name' => $user->full_name, 'counts' => $counts, 'confirmed_payments' => $paid,
            'subscription_plan' => $user->role === 'worker' ? ($isPro ? 'pro' : 'free') : null,
            'subscription_label' => $user->role === 'worker' ? ($isPro ? 'Pro Plan' : 'Free Plan') : null,
            'monthly_jobs_used' => $monthlyUsed,
            'monthly_jobs_limit' => $monthlyLimit,
            'subscription_revenue' => ($user->role === 'admin' && $hasSubTx) ? (float) DB::table('subscription_transactions')->where('status', 'Paid')->sum('amount') : null,
            'pro_subscribers' => ($user->role === 'admin' && $hasSubCol) ? (int) DB::table('users')->where('role', 'worker')->where('subscription_plan', 'pro')->count() : null,
            'unread_notifications' => Notification::where('user_id', $user->user_id)->where('is_read', false)->count(),
            'worker' => $worker ?? null,
            'pending_workers' => $user->role === 'admin' ? DB::table('worker_profiles')->where('verification_status', '!=', 'Verified')->count() : null,
            'open_reports' => $user->role === 'admin' ? DB::table('reports')->whereIn('report_status', ['Open', 'Under Review'])->count() : null,
        ]);
    }

    public function reviews(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'worker', 403);
        $data = $request->validate([
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
            'rating' => ['sometimes', 'nullable', 'integer', 'between:1,5'],
        ]);
        $workerId = $request->user()->workerProfile()->value('worker_id');

        $baseQuery = DB::table('ratings_reviews as rr')
            ->join('client_profiles as cp', 'cp.client_id', '=', 'rr.client_id')
            ->join('users as u', 'u.user_id', '=', 'cp.user_id')
            ->leftJoin('service_requests as sr', 'sr.request_id', '=', 'rr.request_id')
            ->leftJoin('skill_categories as sc', 'sc.category_id', '=', 'sr.category_id')
            ->where('rr.worker_id', $workerId)
            ->select(
                'rr.*',
                'u.full_name as client_name',
                'sc.category_name',
                'sr.category_id',
                'sr.job_description',
                'sr.scheduled_date',
                'sr.total_amount'
            );

        $allReviews = (clone $baseQuery)->orderByDesc('rr.review_id')->get();
        $mlSummary = WorkerMlRecommender::trainWorkerProfile($allReviews);
        $averageRating = $allReviews->count() > 0 ? round((float) $allReviews->avg('rating_score'), 2) : null;

        if (! empty($data['rating'])) {
            $baseQuery->where('rr.rating_score', (int) $data['rating']);
        }

        $paginated = $baseQuery->orderByDesc('rr.review_id')->paginate($data['per_page'] ?? 20)->toArray();
        $paginated['summary'] = [
            'total_reviews' => $allReviews->count(),
            'average_rating' => $averageRating,
            'bayesian_rating' => $mlSummary['bayesian_rating'],
            'sentiment_score' => $mlSummary['sentiment_score'],
            'sentiment_label' => $mlSummary['sentiment_label'],
            'ml_quality_index' => $mlSummary['ml_quality_index'],
            'rating_distribution' => $mlSummary['rating_distribution'],
            'strength_highlights' => $mlSummary['strength_highlights'],
            'category_posteriors' => array_values($mlSummary['category_posteriors']),
        ];

        return response()->json($paginated)->header('Cache-Control', 'private, no-store');
    }

    public function saved(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'client', 403);

        return response()->json(['worker_ids' => DB::table('saved_workers')->where('user_id', $request->user()->user_id)->pluck('worker_id')]);
    }

    public function saveWorker(Request $request, int $workerId): JsonResponse
    {
        abort_unless($request->user()->role === 'client', 403);
        abort_unless(DB::table('worker_profiles')->where('worker_id', $workerId)->exists(), 404);
        $key = ['user_id' => $request->user()->user_id, 'worker_id' => $workerId];
        if ($request->isMethod('delete')) {
            DB::table('saved_workers')->where($key)->delete();
        } else {
            DB::table('saved_workers')->insertOrIgnore($key + ['created_at' => now(), 'updated_at' => now()]);
        }

        return response()->json(['message' => 'Saved workers updated.']);
    }

    public function adminRecords(Request $request, string $type): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $query = match ($type) {
            'clients' => DB::table('users')->where('role', 'client')->select('user_id', 'full_name', 'email', 'account_status', 'created_at')->orderByDesc('user_id'),
            'categories' => DB::table('skill_categories')->orderBy('category_name'),
            'payments' => DB::table('payments as p')->join('service_requests as sr', 'sr.request_id', '=', 'p.request_id')
                ->select('p.*', 'sr.status as request_status')->orderByDesc('p.payment_id'),
            'reports' => DB::table('reports as r')->join('users as u', 'u.user_id', '=', 'r.reported_by')->select('r.*', 'u.full_name as reporter_name')->orderByDesc('r.report_id'),
            'jobs' => DB::table('service_requests as sr')->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
                ->join('users as cu', 'cu.user_id', '=', 'cp.user_id')->leftJoin('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
                ->leftJoin('users as wu', 'wu.user_id', '=', 'wp.user_id')->select('sr.*', 'cu.full_name as client_name', DB::raw("COALESCE(wu.full_name, 'Open job post') as worker_name"))->orderByDesc('sr.request_id'),
            default => abort(404),
        };

        return response()->json($query->paginate(10));
    }

    public function reports(Request $request): JsonResponse
    {
        return response()->json(DB::table('reports')->where('reported_by', $request->user()->user_id)->orderByDesc('report_id')->paginate(10));
    }

    public function report(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()->role, ['client', 'worker'], true), 403);
        $data = $request->validate(['request_id' => ['required', 'integer'],
            'report_category' => ['required', Rule::in(['Service issue', 'Payment issue', 'Safety concern', 'Other'])],
            'description' => ['required', 'string', 'min:10', 'max:3000']]);
        $job = DB::table('service_requests as sr')->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
            ->join('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
            ->where('sr.request_id', $data['request_id'])->first(['cp.user_id as client_user_id', 'wp.user_id as worker_user_id']);
        abort_unless($job && in_array((int) $request->user()->user_id, [(int) $job->client_user_id, (int) $job->worker_user_id], true), 404);
        $target = (int) $request->user()->user_id === (int) $job->client_user_id ? $job->worker_user_id : $job->client_user_id;
        DB::transaction(function () use ($request, $data, $target): void {
            DB::table('reports')->insert($data + ['reported_by' => $request->user()->user_id, 'reported_user_id' => $target,
                'report_status' => 'Open', 'created_at' => now(), 'updated_at' => now()]);
            foreach (DB::table('users')->where('role', 'admin')->where('account_status', 'active')->pluck('user_id') as $adminId) {
                Notification::create(['user_id' => $adminId, 'notification_type' => 'support', 'title' => 'New support report',
                    'message' => 'A '.$data['report_category'].' report was submitted for request #'.$data['request_id'].'.', 'related_request_id' => $data['request_id']]);
            }
        });

        return response()->json(['message' => 'Report submitted to Admins.'], 201);
    }

    public function resolveReport(Request $request, int $reportId): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $data = $request->validate(['report_status' => ['required', Rule::in(['Under Review', 'Resolved', 'Dismissed'])],
            'resolution_notes' => ['required', 'string', 'min:5', 'max:2000']]);
        DB::transaction(function () use ($request, $reportId, $data): void {
            $report = DB::table('reports')->where('report_id', $reportId)->lockForUpdate()->first();
            abort_unless($report, 404);
            if ($report->report_status === $data['report_status'] && $report->resolution_notes === $data['resolution_notes']) {
                return;
            }
            DB::table('reports')->where('report_id', $reportId)->update($data + [
                'resolved_by' => $request->user()->user_id, 'resolved_at' => $data['report_status'] === 'Under Review' ? null : now(), 'updated_at' => now(),
            ]);
            DB::table('audit_logs')->insert(['admin_id' => $request->user()->user_id, 'action_type' => 'report_review',
                'target_type' => 'report', 'target_id' => $reportId, 'description' => $data['report_status'].'; '.$data['resolution_notes'], 'created_at' => now()]);
            Notification::create(['user_id' => $report->reported_by, 'notification_type' => 'report', 'title' => 'Support report updated',
                'message' => $data['report_status'].': '.$data['resolution_notes'], 'related_request_id' => $report->request_id]);
        });

        return response()->json(['message' => 'Report decision saved.']);
    }
}
