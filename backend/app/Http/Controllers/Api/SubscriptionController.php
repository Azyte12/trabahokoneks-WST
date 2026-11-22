<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class SubscriptionController extends Controller
{
    public const FREE_MONTHLY_JOB_LIMIT = 3;

    public const FREE_WORKER_SKILL_LIMIT = 3;

    public const FREE_CLIENT_SAVED_LIMIT = 5;

    public static function isPro(object $user): bool
    {
        $record = $user;
        if (isset($user->user_id) && Schema::hasColumn('users', 'subscription_plan')) {
            $record = DB::table('users')->where('user_id', $user->user_id)->first(['subscription_plan', 'subscription_expires_at']) ?? $user;
        }

        if (($record->subscription_plan ?? 'free') !== 'pro') {
            return false;
        }
        if (! empty($record->subscription_expires_at) && CarbonImmutable::parse($record->subscription_expires_at)->isPast()) {
            return false;
        }

        return true;
    }

    public static function monthlyUsageCount(object $user): int
    {
        $startOfMonth = CarbonImmutable::now('Asia/Manila')->startOfMonth()->utc()->toDateTimeString();

        if ($user->role === 'worker') {
            $workerId = DB::table('worker_profiles')->where('user_id', $user->user_id)->value('worker_id');
            if (! $workerId) {
                return 0;
            }

            return (int) DB::table('service_requests')
                ->where('worker_id', $workerId)
                ->whereIn('status', ['Accepted', 'In Progress', 'Completed'])
                ->where('created_at', '>=', $startOfMonth)
                ->count();
        }

        if ($user->role === 'client') {
            $clientId = DB::table('client_profiles')->where('user_id', $user->user_id)->value('client_id');
            if (! $clientId) {
                return 0;
            }

            return (int) DB::table('service_requests')
                ->where('client_id', $clientId)
                ->where('status', '!=', 'Cancelled')
                ->where('created_at', '>=', $startOfMonth)
                ->count();
        }

        return 0;
    }

    public function show(Request $request): JsonResponse
    {
        $user = DB::table('users')->where('user_id', $request->user()->user_id)->first();
        abort_unless($user && in_array($user->role, ['client', 'worker'], true), 403);

        $isPro = self::isPro($user);
        $plan = $isPro ? 'pro' : 'free';
        $usedThisMonth = self::monthlyUsageCount($user);
        $monthlyLimit = $isPro ? null : self::FREE_MONTHLY_JOB_LIMIT;

        $extraUsage = [];
        if ($user->role === 'worker') {
            $workerId = DB::table('worker_profiles')->where('user_id', $user->user_id)->value('worker_id');
            $skillsCount = $workerId ? (int) DB::table('worker_skills')->where('worker_id', $workerId)->count() : 0;
            $extraUsage = [
                'skills_used' => $skillsCount,
                'skills_limit' => $isPro ? null : self::FREE_WORKER_SKILL_LIMIT,
            ];
        } else {
            $savedCount = (int) DB::table('saved_workers')->where('user_id', $user->user_id)->count();
            $extraUsage = [
                'saved_workers_used' => $savedCount,
                'saved_workers_limit' => $isPro ? null : self::FREE_CLIENT_SAVED_LIMIT,
            ];
        }

        $monthlyPrice = $user->role === 'worker' ? 199.00 : 99.00;
        $annualPrice = $user->role === 'worker' ? 1990.00 : 990.00;

        $transactions = Schema::hasTable('subscription_transactions')
            ? DB::table('subscription_transactions')
                ->where('user_id', $user->user_id)
                ->orderByDesc('subscription_transaction_id')
                ->limit(20)
                ->get()
            : collect();

        return response()->json([
            'plan' => $plan,
            'plan_label' => $isPro ? 'Pro Plan' : 'Free Plan',
            'role' => $user->role,
            'started_at' => $user->subscription_started_at ?? null,
            'expires_at' => $user->subscription_expires_at ?? null,
            'payment_policy' => 'All service job payments are settled face-to-face (F2F) directly between the Client and Worker on location. Hanaply takes 0% job commission.',
            'usage' => array_merge([
                'jobs_used_this_month' => $usedThisMonth,
                'jobs_monthly_limit' => $monthlyLimit,
                'jobs_remaining_this_month' => $monthlyLimit === null ? null : max(0, $monthlyLimit - $usedThisMonth),
            ], $extraUsage),
            'pricing' => [
                'monthly' => $monthlyPrice,
                'annual' => $annualPrice,
                'currency' => 'PHP',
            ],
            'transactions' => $transactions,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function upgrade(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless(in_array($user->role, ['client', 'worker'], true), 403);

        $data = $request->validate([
            'billing_cycle' => ['required', Rule::in(['monthly', 'annual'])],
            'payment_method' => ['required', Rule::in(['GCash', 'Maya', 'Card'])],
        ]);

        $amount = $user->role === 'worker'
            ? ($data['billing_cycle'] === 'annual' ? 1990.00 : 199.00)
            : ($data['billing_cycle'] === 'annual' ? 990.00 : 99.00);

        $planCode = $user->role.'_pro_'.$data['billing_cycle'];
        $expiresAt = $data['billing_cycle'] === 'annual' ? now()->addYear() : now()->addMonth();
        $reference = 'HNP-PRO-'.strtoupper(Str::random(10));

        DB::transaction(function () use ($user, $data, $amount, $planCode, $expiresAt, $reference): void {
            DB::table('users')->where('user_id', $user->user_id)->update([
                'subscription_plan' => 'pro',
                'subscription_started_at' => now(),
                'subscription_expires_at' => $expiresAt,
                'updated_at' => now(),
            ]);
            if (method_exists($user, 'forceFill')) {
                $user->forceFill([
                    'subscription_plan' => 'pro',
                    'subscription_started_at' => now(),
                    'subscription_expires_at' => $expiresAt,
                ]);
            }

            DB::table('subscription_transactions')->insert([
                'user_id' => $user->user_id,
                'plan_code' => $planCode,
                'billing_cycle' => $data['billing_cycle'],
                'amount' => $amount,
                'payment_method' => $data['payment_method'],
                'reference_number' => $reference,
                'status' => 'Paid',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            Notification::create([
                'user_id' => $user->user_id,
                'notification_type' => 'account',
                'title' => 'Upgraded to Hanaply Pro Plan',
                'message' => 'Your Pro Plan ('.$data['billing_cycle'].') is now active until '.$expiresAt->toDateString().'. Reference: '.$reference,
            ]);
        });

        return response()->json([
            'message' => 'Upgraded to Hanaply Pro Plan! You now have unlimited usage and Pro features.',
            'plan' => 'pro',
            'reference_number' => $reference,
            'expires_at' => $expiresAt->toIso8601String(),
        ]);
    }

    public function downgrade(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless(in_array($user->role, ['client', 'worker'], true), 403);

        DB::table('users')->where('user_id', $user->user_id)->update([
            'subscription_plan' => 'free',
            'subscription_expires_at' => null,
            'updated_at' => now(),
        ]);
        if (method_exists($user, 'forceFill')) {
            $user->forceFill([
                'subscription_plan' => 'free',
                'subscription_expires_at' => null,
            ]);
        }

        return response()->json([
            'message' => 'Switched back to the Free Plan.',
            'plan' => 'free',
        ]);
    }

    public function adminIndex(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);

        $totalRevenue = (float) DB::table('subscription_transactions')->where('status', 'Paid')->sum('amount');
        $proWorkers = (int) DB::table('users')->where('role', 'worker')->where('subscription_plan', 'pro')->count();
        $proClients = (int) DB::table('users')->where('role', 'client')->where('subscription_plan', 'pro')->count();
        $freeUsers = (int) DB::table('users')->whereIn('role', ['client', 'worker'])->where('subscription_plan', 'free')->count();

        $transactions = DB::table('subscription_transactions as st')
            ->join('users as u', 'u.user_id', '=', 'st.user_id')
            ->select('st.*', 'u.full_name', 'u.email', 'u.role', 'u.subscription_plan')
            ->orderByDesc('st.subscription_transaction_id')
            ->paginate(10);

        return response()->json([
            'summary' => [
                'total_revenue' => $totalRevenue,
                'pro_workers' => $proWorkers,
                'pro_clients' => $proClients,
                'free_users' => $freeUsers,
            ],
            'transactions' => $transactions,
        ]);
    }
}
