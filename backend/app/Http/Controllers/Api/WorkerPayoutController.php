<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\WorkerPayoutService;
use App\Support\XenditTransfers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class WorkerPayoutController extends Controller
{
    public function __construct(private WorkerPayoutService $payouts, private XenditTransfers $transfers) {}

    private function worker(Request $request): object
    {
        abort_unless($request->user()->role === 'worker', 403);
        $worker = DB::table('worker_profiles')->where('user_id', $request->user()->user_id)->first();
        abort_unless($worker, 422, 'Worker profile missing.');

        return $worker;
    }

    private function admin(Request $request): void
    {
        abort_unless($request->user()->role === 'admin', 403);
    }

    private function password(Request $request): void
    {
        $request->validate(['current_password' => ['required', 'string']]);
        if (! Hash::check($request->input('current_password'), $request->user()->password_hash)) {
            throw ValidationException::withMessages(['current_password' => 'Your current password is incorrect.']);
        }
    }

    private function accountData(object $account, bool $reveal = false): array
    {
        $number = Crypt::decryptString($account->account_number);

        return ['id' => $account->id, 'worker_id' => $account->worker_id, 'provider' => 'GCash', 'account_name' => $account->account_name,
            'masked_number' => '*******'.substr($number, -4), 'account_number' => $reveal ? $number : null,
            'street_line_1' => $account->street_line_1, 'city' => $account->city,
            'revision' => (int) $account->revision, 'verification_status' => $account->verification_status, 'review_notes' => $account->review_notes, 'reviewed_at' => $account->reviewed_at];
    }

    public function account(Request $request): JsonResponse
    {
        $worker = $this->worker($request);
        $account = DB::table('worker_payout_accounts')->where('worker_id', $worker->worker_id)->first();

        return response()->json(['account' => $account ? $this->accountData($account) : null])->header('Cache-Control', 'no-store');
    }

    public function saveAccount(Request $request): JsonResponse
    {
        $worker = $this->worker($request);
        $this->password($request);
        $data = $request->validate(['account_name' => ['required', 'string', 'max:150', 'regex:/^\S+\s+\S.*$/u'],
            'street_line_1' => ['required', 'string', 'max:255'], 'city' => ['required', 'string', 'max:100'],
            'account_number' => ['required', 'string', 'regex:/^(09\d{9}|\+639\d{9}|639\d{9})$/'], 'revision' => ['required', 'integer', 'min:0']]);
        $number = preg_replace('/^\+?63/', '0', $data['account_number']);
        $account = DB::transaction(function () use ($worker, $data, $number): object {
            DB::table('worker_profiles')->where('worker_id', $worker->worker_id)->lockForUpdate()->first();
            $account = DB::table('worker_payout_accounts')->where('worker_id', $worker->worker_id)->lockForUpdate()->first();
            abort_unless((int) ($account->revision ?? 0) === (int) $data['revision'], 409, 'Your receiving account has changed. Close and reopen the form.');
            if ($account && $account->account_name === $data['account_name'] && Crypt::decryptString($account->account_number) === $number
                && $account->street_line_1 === $data['street_line_1'] && $account->city === $data['city']) {
                return $account;
            }
            abort_if(DB::table('worker_payouts')->where('worker_id', $worker->worker_id)->whereIn('status', ['Sending', 'Processing', 'Reconciliation Required'])->exists(), 409, 'Reconcile the in-progress payout before changing the receiving account.');
            $values = ['account_name' => $data['account_name'], 'account_number' => Crypt::encryptString($number), 'revision' => (int) ($account->revision ?? 0) + 1,
                'street_line_1' => $data['street_line_1'], 'city' => $data['city'],
                'verification_status' => 'Pending', 'reviewed_by' => null, 'reviewed_at' => null, 'review_notes' => null, 'updated_at' => now()];
            if ($account) {
                DB::table('worker_payout_accounts')->where('id', $account->id)->update($values);
                $id = $account->id;
            } else {
                $id = DB::table('worker_payout_accounts')->insertGetId($values + ['worker_id' => $worker->worker_id, 'provider' => 'GCash', 'created_at' => now()]);
            }

            return DB::table('worker_payout_accounts')->find($id);
        });

        return response()->json(['message' => 'GCash receiving account saved for Admin review.', 'account' => $this->accountData($account)])->header('Cache-Control', 'no-store');
    }

    public function accounts(Request $request): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['status' => ['nullable', Rule::in(['Pending', 'Verified', 'Rejected'])]]);
        $query = DB::table('worker_payout_accounts as a')->join('worker_profiles as w', 'w.worker_id', '=', 'a.worker_id')->join('users as u', 'u.user_id', '=', 'w.user_id')
            ->select('a.*', 'u.full_name as worker_name');
        if (! empty($data['status'])) {
            $query->where('a.verification_status', $data['status']);
        }
        $rows = $query->orderByDesc('a.updated_at')->orderByDesc('a.id')->paginate(10);
        $rows->through(fn (object $row): array => $this->accountData($row) + ['worker_name' => $row->worker_name]);

        return response()->json($rows)->header('Cache-Control', 'no-store');
    }

    public function showAccount(Request $request, int $id): JsonResponse
    {
        $this->admin($request);
        $account = DB::table('worker_payout_accounts')->find($id);
        abort_unless($account, 404);
        $worker = DB::table('worker_profiles as w')->join('users as u', 'u.user_id', '=', 'w.user_id')->where('worker_id', $account->worker_id)->first(['u.full_name', 'w.verification_status']);

        return response()->json(['account' => $this->accountData($account, true), 'worker_name' => $worker->full_name, 'profile_verification' => $worker->verification_status])->header('Cache-Control', 'no-store');
    }

    public function reviewAccount(Request $request, int $id): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'decision' => ['required', Rule::in(['Verified', 'Rejected'])], 'reason' => ['required', 'string', 'min:5', 'max:1000']]);
        DB::transaction(function () use ($request, $id, $data): void {
            $account = DB::table('worker_payout_accounts')->where('id', $id)->lockForUpdate()->first();
            abort_unless($account, 404);
            abort_unless((int) $account->revision === (int) $data['revision'], 409, 'The Worker changed their account. Reopen the latest details before reviewing.');
            if ($data['decision'] === 'Verified') {
                $this->transfers->recipient($account);
            }
            abort_if(DB::table('worker_payouts')->where('payout_account_id', $id)->whereIn('status', ['Sending', 'Processing', 'Reconciliation Required'])->exists(), 409, 'An active transfer must be reconciled before changing account verification.');
            DB::table('worker_payout_accounts')->where('id', $id)->update(['verification_status' => $data['decision'], 'reviewed_by' => $request->user()->user_id, 'reviewed_at' => now(), 'review_notes' => $data['reason'], 'updated_at' => now()]);
            $this->payouts->audit($request->user()->user_id, 'payout_account_review', $id, $data['decision'].' receiving account revision '.$account->revision.'; '.$data['reason'], 'worker_payout_account');
        });

        return response()->json(['message' => 'Receiving account review saved.']);
    }

    public function index(Request $request): JsonResponse
    {
        if ($request->is('api/admin/*')) {
            $this->admin($request);
        }
        $isAdmin = $request->user()->role === 'admin';
        $worker = $isAdmin ? null : $this->worker($request);
        $query = DB::table('worker_payouts as po')->join('payments as p', 'p.payment_id', '=', 'po.payment_id')->join('worker_profiles as w', 'w.worker_id', '=', 'po.worker_id')->join('users as u', 'u.user_id', '=', 'w.user_id')
            ->select('po.id', 'po.payment_id', 'po.worker_id', 'po.account_name', 'po.account_number', 'po.amount_centavos', 'po.currency', 'po.status', 'po.attempt_count', 'po.received_at', 'po.last_error', 'po.created_at', 'p.request_id', 'p.payment_status', 'u.full_name as worker_name');
        if (! $isAdmin) {
            $query->where('po.worker_id', $worker->worker_id);
        }
        $rows = $query->orderByDesc('po.id')->paginate(10);
        $rows->through(function (object $row): object {
            $row->masked_number = '*******'.substr(Crypt::decryptString($row->account_number), -4);
            unset($row->account_number);
            $attempt = DB::table('worker_payout_attempts')->where('payout_id', $row->id)->latest('attempt_number')->first(['transfer_id', 'batch_id', 'reference_number', 'provider_reference']);
            $row->transfer = $attempt;

            return $row;
        });

        return response()->json(['payouts' => $rows, 'configuration' => $this->transfers->readiness()])->header('Cache-Control', 'no-store');
    }

    public function requestPayout(Request $request, int $paymentId): JsonResponse
    {
        abort_if(config('xendit.livemode'), 503, 'Live payouts are disabled.');
        $worker = $this->worker($request);
        $data = $request->validate(['expected_account_revision' => ['sometimes', 'required', 'integer', 'min:1']]);
        $payout = $this->payouts->request($paymentId, $worker->worker_id, $data['expected_account_revision'] ?? null);

        return response()->json(['message' => 'Payout requested for Admin review and Xendit sandbox sending.', 'payout_id' => $payout->id, 'status' => $payout->status]);
    }

    public function send(Request $request, int $id): JsonResponse
    {
        $this->admin($request);
        $this->password($request);
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:1000']]);
        $payout = $this->payouts->send($id, $request->user(), $data['reason']);

        return response()->json(['message' => 'Sandbox payout status: '.$payout->status.'. No real funds moved.', 'status' => $payout->status]);
    }

    public function refresh(Request $request, int $id): JsonResponse
    {
        if ($request->is('api/admin/*')) {
            $this->admin($request);
        }
        $payout = DB::table('worker_payouts')->find($id);
        abort_unless($payout, 404);
        if ($request->user()->role !== 'admin') {
            $worker = $this->worker($request);
            abort_unless((int) $payout->worker_id === (int) $worker->worker_id, 404);
        }
        $data = $request->validate(['transfer_id' => ['nullable', 'string', 'regex:/^po-[a-fA-F0-9-]{36}$/']]);
        abort_if(! empty($data['transfer_id']) && $request->user()->role !== 'admin', 403);
        $payout = $this->payouts->refresh($id, $data['transfer_id'] ?? null);

        return response()->json(['message' => 'Provider-verified payout status: '.$payout->status, 'status' => $payout->status]);
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:1000']]);
        DB::transaction(function () use ($request, $id, $data): void {
            $payout = DB::table('worker_payouts')->where('id', $id)->lockForUpdate()->first();
            abort_unless($payout, 404);
            abort_unless(in_array($payout->status, ['Requested', 'Failed'], true), 409, 'Only an unsent or provider-rejected payout can be cancelled.');
            DB::table('worker_payouts')->where('id', $id)->update(['status' => 'Cancelled', 'last_error' => $data['reason'], 'updated_at' => now()]);
            $this->payouts->audit($request->user()->user_id, 'payout_cancel', $id, $data['reason']);
        });

        return response()->json(['message' => 'Unsent payout request cancelled. The Client payment is unchanged.']);
    }
}
