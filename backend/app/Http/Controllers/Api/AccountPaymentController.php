<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AccountPaymentController extends Controller
{
    private function profileRevision(User $user): string
    {
        return hash('sha256', json_encode([$user->full_name, $user->contact_number], JSON_THROW_ON_ERROR));
    }

    public function payableRequests(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'client', 403);
        $clientId = $request->user()->clientProfile()->value('client_id');
        abort_unless($clientId, 403);
        $bookings = DB::table('service_requests as sr')->leftJoin('payments as p', 'sr.request_id', '=', 'p.request_id')
            ->where('sr.client_id', $clientId)->where('sr.status', 'Completed')
            ->select('sr.request_id', 'sr.job_description', 'sr.total_amount', 'sr.completed_at',
                'p.payment_status', 'p.payment_method', 'p.payment_provider', 'p.payment_id')
            ->orderByDesc('sr.request_id')->paginate(10);

        return response()->json($bookings)->header('Cache-Control', 'private, no-store');
    }

    private function paymentRequest(Request $request, int $requestId, string $role): object
    {
        abort_unless($request->user()->role === $role, 403);
        $profileId = $role === 'client' ? $request->user()->clientProfile()->value('client_id') : $request->user()->workerProfile()->value('worker_id');
        abort_unless($profileId, 403);
        $job = DB::table('service_requests as sr')->join('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
            ->join('users as wu', 'wu.user_id', '=', 'wp.user_id')->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
            ->join('users as cu', 'cu.user_id', '=', 'cp.user_id')->leftJoin('payments as p', 'p.request_id', '=', 'sr.request_id')
            ->where('sr.request_id', $requestId)->where('sr.'.$role.'_id', $profileId)
            ->select('sr.request_id', 'sr.status', 'sr.quote_status', 'sr.job_description', 'sr.total_amount', 'sr.completed_at', 'wu.full_name as worker_name', 'cu.full_name as client_name',
                'p.payment_id', 'p.payment_status', 'p.payment_method', 'p.payment_provider')->first();
        abort_unless($job, 404);
        abort_unless($job->status === 'Completed' && in_array($job->quote_status, ['Legacy', 'Accepted'], true), 422, 'Payment is available after the agreed job is completed.');

        return $job;
    }

    public function payableRequest(Request $request, int $requestId): JsonResponse
    {
        return response()->json(['request' => $this->paymentRequest($request, $requestId, 'client')])->header('Cache-Control', 'private, no-store');
    }

    public function paymentQr(Request $request, int $requestId): JsonResponse
    {
        $job = $this->paymentRequest($request, $requestId, 'worker');
        abort_unless(is_numeric($job->total_amount) && (float) $job->total_amount >= 1, 422, 'An agreed amount is required before requesting payment.');
        abort_if(in_array($job->payment_status, ['Paid', 'Refunded'], true), 409, 'This booking is already paid or refunded.');
        abort_if($job->payment_method === 'cash' || ($job->payment_provider && $job->payment_provider !== 'Xendit'), 409, 'This historical payment requires review before another payment.');

        return response()->json(['request_id' => $job->request_id, 'amount' => $job->total_amount, 'currency' => 'PHP', 'client_name' => $job->client_name,
            'value' => 'hanaply://payments?requestId='.$job->request_id.'&v=1'])->header('Cache-Control', 'private, no-store');
    }

    public function profile(Request $request)
    {
        $user = $request->user();
        $worker = $user->role === 'worker' ? DB::table('worker_profiles')
            ->where('user_id', $user->user_id)->first(['bio', 'base_rate', 'operating_radius_km', 'is_available', 'years_experience', 'verification_status']) : null;

        return response()->json(['user' => [
            'user_id' => $user->user_id, 'full_name' => $user->full_name, 'email' => $user->email,
            'contact_number' => $user->contact_number, 'role' => $user->role,
            'avatar_url' => $user->avatar_url,
        ], 'worker' => $worker, 'profile_revision' => $this->profileRevision($user)])->header('Cache-Control', 'private, no-store');
    }

    public function updateProfile(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'full_name' => ['required', 'string', 'max:150'],
            'contact_number' => ['required', 'string', 'max:20'],
            'bio' => ['nullable', 'string', 'max:2000'],
            'base_rate' => ['sometimes', 'required', 'numeric', 'min:1', 'max:1000000'],
            'operating_radius_km' => ['sometimes', 'required', 'numeric', 'min:1', 'max:200'],
            'expected_revision' => ['sometimes', 'required', 'string', 'regex:/^[a-f0-9]{64}$/'],
        ]);
        DB::transaction(function () use ($user, $data) {
            $user = User::whereKey($user->user_id)->lockForUpdate()->firstOrFail();
            if (isset($data['expected_revision'])) {
                abort_unless(hash_equals($this->profileRevision($user), $data['expected_revision']), 409, 'Your account details changed. Close and reopen the latest details before saving.');
            }
            DB::table('users')->where('user_id', $user->user_id)->update([
                'full_name' => $data['full_name'], 'contact_number' => $data['contact_number'] ?? null,
                'updated_at' => now(),
            ]);
            if ($user->role === 'worker') {
                $fields = [];
                foreach (['bio', 'base_rate', 'operating_radius_km'] as $field) {
                    if (array_key_exists($field, $data)) {
                        $fields[$field] = $data[$field];
                    }
                }
                $worker = $user->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false]);
                $worker = $user->workerProfile()->lockForUpdate()->firstOrFail();
                $worker->fill($fields);
                if ($worker->isDirty() || $user->full_name !== $data['full_name']) {
                    $worker->verification_status = 'Pending';
                    $worker->is_available = false;
                    $worker->save();
                }
            }
        });

        return response()->json(['message' => 'Profile updated']);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate(['current_password' => ['required', 'string'], 'password' => ['required', 'string', 'min:8', 'max:255', 'confirmed']]);
        if (! Hash::check($data['current_password'], $request->user()->password_hash)) {
            throw ValidationException::withMessages(['current_password' => 'Your current password is incorrect.']);
        }
        DB::transaction(function () use ($request, $data): void {
            $request->user()->forceFill(['password_hash' => Hash::make($data['password']), 'remember_token' => null])->save();
            DB::table('users')->where('user_id', $request->user()->user_id)->increment('api_token_version');
            $sessions = DB::table('sessions')->where('user_id', $request->user()->user_id);
            if ($request->hasSession()) {
                $sessions->where('id', '!=', $request->session()->getId());
            }
            $sessions->delete();
        });

        return response()->json(['message' => 'Password changed. Other sessions have been signed out.']);
    }

    public function clientPayments(Request $request)
    {
        abort_unless($request->user()->role === 'client', 403);
        $data = $request->validate(['per_page' => ['sometimes', 'integer', 'between:1,50']]);
        $clientId = DB::table('client_profiles')->where('user_id', $request->user()->user_id)->value('client_id');
        abort_unless($clientId, 422, 'Client profile missing.');

        $payments = DB::table('service_requests as sr')
            ->leftJoin('payments as p', 'p.request_id', '=', 'sr.request_id')
            ->where('sr.client_id', $clientId)
            ->select('sr.request_id', 'sr.status as request_status', 'sr.total_amount as quoted_base_rate',
                'p.payment_id', 'p.payment_method', 'p.payment_provider', 'p.amount', 'p.currency',
                'p.payment_status', 'p.paid_at')
            ->orderByDesc('sr.created_at')->orderByDesc('sr.request_id')->paginate($data['per_page'] ?? 20);

        return response()->json($payments)->header('Cache-Control', 'private, no-store');
    }

    public function workerPayments(Request $request)
    {
        abort_unless($request->user()->role === 'worker', 403);
        $data = $request->validate(['per_page' => ['sometimes', 'integer', 'between:1,50']]);
        $workerId = DB::table('worker_profiles')->where('user_id', $request->user()->user_id)->value('worker_id');
        abort_unless($workerId, 422, 'Worker profile missing.');

        $payments = DB::table('service_requests as sr')
            ->leftJoin('payments as p', 'p.request_id', '=', 'sr.request_id')
            ->where('sr.worker_id', $workerId)
            ->leftJoin('worker_payouts as po', 'po.payment_id', '=', 'p.payment_id')
            ->select('sr.request_id', 'sr.status as request_status', 'sr.total_amount as quoted_base_rate',
                'p.payment_id', 'p.payment_method', 'p.payment_provider', 'p.amount', 'p.currency',
                'p.payment_status', 'p.paid_at', 'po.id as payout_id', 'po.status as payout_status', 'po.received_at as payout_received_at')
            ->orderByDesc('sr.created_at')->orderByDesc('sr.request_id')->paginate($data['per_page'] ?? 20);

        return response()->json($payments)->header('Cache-Control', 'private, no-store');
    }

    public function adminDocuments(Request $request)
    {
        abort_unless($request->user()->role === 'admin', 403);

        // Only document metadata. Private file access must be separately authorized.
        return DB::table('worker_documents as wd')
            ->join('worker_profiles as wp', 'wp.worker_id', '=', 'wd.worker_id')
            ->join('users as u', 'u.user_id', '=', 'wp.user_id')
            ->select('wd.document_id', 'wd.worker_id', 'wd.document_type', 'wd.review_status',
                'wd.reviewed_at', 'wd.created_at', 'u.full_name as worker_name')
            ->orderByDesc('wd.created_at')->paginate(20);
    }
}
