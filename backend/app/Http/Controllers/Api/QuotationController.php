<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class QuotationController extends Controller
{
    public function propose(Request $request, int $requestId): JsonResponse
    {
        abort_unless($request->user()->role === 'worker', 403);
        $data = $request->validate(['quoted_amount' => ['required', 'numeric', 'min:1', 'max:1000000', 'decimal:0,2'], 'quote_notes' => ['required', 'string', 'min:5', 'max:2000'],
            'expected_quote_version' => ['sometimes', 'required', 'integer', 'min:0']]);
        DB::transaction(function () use ($request, $requestId, $data): void {
            $job = DB::table('service_requests')->where('request_id', $requestId)->lockForUpdate()->first();
            abort_unless($job, 404);
            $worker = DB::table('worker_profiles')->where('user_id', $request->user()->user_id)->first();
            abort_unless($worker, 403);
            if ($job->worker_id === null) {
                $qualified = DB::table('worker_skills')->where('worker_id', $worker->worker_id)->where('category_id', $job->category_id)->exists();
                abort_unless($qualified && $worker->verification_status === 'Verified', 403, 'Only verified workers offering this service can quote an open job post.');
            } else {
                abort_unless((int) $job->worker_id === (int) $worker->worker_id, 403);
            }
            abort_unless(in_array($job->status, ['Pending', 'Accepted'], true), 422, 'Quotes can only be changed before work starts.');
            if (array_key_exists('expected_quote_version', $data) && (int) $job->quote_version !== (int) $data['expected_quote_version']) {
                throw ValidationException::withMessages(['expected_quote_version' => 'This quote has changed. Refresh and review it before sending another proposal.']);
            }
            abort_if(DB::table('payments')->where('request_id', $requestId)->exists(), 409, 'A payment already exists for this booking.');
            DB::table('service_requests')->where('request_id', $requestId)->update([
                'worker_id' => $job->worker_id ?? $worker->worker_id,
                'quoted_amount' => $data['quoted_amount'], 'quote_notes' => $data['quote_notes'],
                'quote_status' => 'Proposed', 'quote_version' => $job->quote_version + 1, 'quote_accepted_at' => null, 'updated_at' => now(),
            ]);
            Notification::create(['user_id' => DB::table('client_profiles')->where('client_id', $job->client_id)->value('user_id'),
                'notification_type' => 'quotation', 'title' => 'Service quote received', 'message' => 'Review the quote for request #'.$requestId.'.', 'related_request_id' => $requestId]);
        });

        return response()->json(['message' => 'Quote sent for Client approval.']);
    }

    public function accept(Request $request, int $requestId): JsonResponse
    {
        abort_unless($request->user()->role === 'client', 403);
        $data = $request->validate(['quote_version' => ['required', 'integer', 'min:1']]);
        DB::transaction(function () use ($request, $requestId, $data): void {
            $job = DB::table('service_requests')->where('request_id', $requestId)->lockForUpdate()->first();
            abort_unless($job, 404);
            $client = DB::table('client_profiles')->where('client_id', $job->client_id)->first();
            abort_unless((int) $client->user_id === (int) $request->user()->user_id, 403);
            if ($job->quote_status !== 'Proposed' || (int) $job->quote_version !== $data['quote_version'] || ! in_array($job->status, ['Pending', 'Accepted'], true)) {
                throw ValidationException::withMessages(['quote_version' => 'This quote has changed or cannot be accepted. Refresh and review it again.']);
            }
            DB::table('service_requests')->where('request_id', $requestId)->update(['quote_status' => 'Accepted', 'total_amount' => $job->quoted_amount, 'quote_accepted_at' => now(), 'updated_at' => now()]);
            Notification::create(['user_id' => DB::table('worker_profiles')->where('worker_id', $job->worker_id)->value('user_id'),
                'notification_type' => 'quotation', 'title' => 'Service quote accepted', 'message' => 'The Client accepted your quote for request #'.$requestId.'.', 'related_request_id' => $requestId]);
        });

        return response()->json(['message' => 'Quote accepted.']);
    }
}
