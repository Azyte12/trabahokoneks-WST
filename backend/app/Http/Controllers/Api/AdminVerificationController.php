<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Models\WorkerProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminVerificationController extends Controller
{
    private function admin(Request $request): void
    {
        abort_unless($request->user()->role === 'admin', 403);
    }

    public function index(Request $request): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'status' => ['nullable', Rule::in(['Pending', 'Verified', 'Rejected', 'Needs Review'])]]);
        $counts = DB::table('worker_documents')->select('worker_id')->selectRaw('COUNT(*) as document_count')->groupBy('worker_id');
        $query = DB::table('worker_profiles as wp')->join('users as u', 'u.user_id', '=', 'wp.user_id')
            ->leftJoinSub($counts, 'docs', 'docs.worker_id', '=', 'wp.worker_id')->where('u.role', 'worker');
        if (! empty($data['search'])) {
            $query->where(function ($query) use ($data): void {
                $query->where('u.full_name', 'like', '%'.$data['search'].'%')->orWhere('u.email', 'like', '%'.$data['search'].'%');
            });
        }
        if (! empty($data['status'])) {
            $query->where('wp.verification_status', $data['status']);
        }

        return response()->json($query->select('wp.worker_id', 'wp.verification_status', 'u.full_name', 'u.email', 'u.account_status', 'docs.document_count')
            ->orderByRaw("CASE wp.verification_status WHEN 'Pending' THEN 0 WHEN 'Needs Review' THEN 1 WHEN 'Rejected' THEN 2 ELSE 3 END")
            ->orderByDesc('wp.worker_id')->paginate(10));
    }

    private function snapshot(WorkerProfile $worker): array
    {
        $user = DB::table('users')->where('user_id', $worker->user_id)->first(['user_id', 'full_name', 'email', 'contact_number', 'account_status', 'updated_at']);
        $skills = DB::table('worker_skills as ws')->join('skill_categories as sc', 'sc.category_id', '=', 'ws.category_id')
            ->where('ws.worker_id', $worker->worker_id)->orderBy('sc.category_id')->get(['sc.category_id', 'sc.category_name', 'sc.is_active', 'ws.years_experience']);
        $documents = DB::table('worker_documents')->where('worker_id', $worker->worker_id)->orderBy('document_id')->get();
        $files = $documents->map(fn ($document) => ['document_id' => $document->document_id, 'document_type' => $document->document_type,
            'review_status' => $document->review_status, 'reviewed_at' => $document->reviewed_at, 'created_at' => $document->created_at,
            'file_available' => Storage::disk('local')->exists($document->file_path)]);

        $hasBio = trim((string) $worker->bio) !== '';
        $hasRate = (float) $worker->base_rate > 0;
        $hasRadius = (float) $worker->operating_radius_km >= 1;
        $hasSkills = $skills->where('is_active', true)->isNotEmpty();
        $hasCoordinates = $worker->latitude !== null && abs((float) $worker->latitude) <= 90
            && $worker->longitude !== null && abs((float) $worker->longitude) <= 180;
        $hasGovId = $files->contains('document_type', 'Government ID');
        $hasAnyDoc = $files->isNotEmpty();
        $hasReadableDocument = $files->contains('file_available', true);
        $allFilesReadable = $files->isNotEmpty() && $files->every(fn (array $doc): bool => (bool) $doc['file_available']);

        $isComplete = $worker->isComplete();
        $canApprove = $user && $user->account_status === 'active'
            && $isComplete && $hasAnyDoc && $hasReadableDocument;

        return [
            'worker' => $worker->only(['worker_id', 'verification_status', 'bio', 'base_rate', 'operating_radius_km', 'years_experience', 'latitude', 'longitude', 'is_available']),
            'user' => $user,
            'skills' => $skills,
            'documents' => $files,
            'is_complete' => $isComplete,
            'can_approve' => $canApprove,
            'readiness' => [
                'active_account' => $user && $user->account_status === 'active',
                'has_bio' => $hasBio,
                'has_rate' => $hasRate,
                'has_radius' => $hasRadius,
                'has_skills' => $hasSkills,
                'has_coordinates' => $hasCoordinates,
                'has_government_id' => $hasGovId,
                'has_documents' => $hasAnyDoc,
                'files_readable' => $hasReadableDocument,
                'all_files_readable' => $allFilesReadable,
            ],
            'review_version' => hash('sha256', json_encode([$worker->getAttributes(), $user, $skills, $documents, $files])),
        ];
    }

    public function show(Request $request, int $workerId): JsonResponse
    {
        $this->admin($request);

        return response()->json($this->snapshot(WorkerProfile::findOrFail($workerId)));
    }

    public function review(Request $request, int $workerId): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate(['verification_status' => ['required', Rule::in(['Verified', 'Rejected', 'Needs Review'])],
            'reason' => ['required', 'string', 'min:5', 'max:1000'], 'review_version' => ['required', 'string', 'size:64']]);
        DB::transaction(function () use ($request, $workerId, $data): void {
            $worker = WorkerProfile::whereKey($workerId)->lockForUpdate()->firstOrFail();
            $snapshot = $this->snapshot($worker);
            abort_unless(hash_equals($snapshot['review_version'], $data['review_version']), 409, 'This application changed while you were reviewing it. Reload the details before saving.');
            if ($data['verification_status'] === 'Verified') {
                if (! $snapshot['is_complete'] || $snapshot['user']->account_status !== 'active') {
                    throw ValidationException::withMessages(['verification_status' => 'An active account and complete service profile are required.']);
                }
                $hasGovId = $snapshot['documents']->contains('document_type', 'Government ID');
                $hasReadableGovId = $snapshot['documents']->contains(fn (array $doc): bool => $doc['document_type'] === 'Government ID' && $doc['file_available']);
                $hasNewerReadableDoc = $snapshot['documents']->where('file_available', true)->contains(fn (array $doc): bool => $doc['document_type'] !== 'Training certificate');
                if (! $hasGovId || (! $hasReadableGovId && ! $hasNewerReadableDoc)) {
                    throw ValidationException::withMessages(['documents' => 'A Government ID and readable files for all submitted documents are required.']);
                }
            }
            $documentStatus = match ($data['verification_status']) {
                'Verified' => 'Approved', 'Rejected' => 'Rejected', default => 'Needs Review',
            };
            foreach ($snapshot['documents'] as $document) {
                DB::table('worker_documents')->where('document_id', $document['document_id'])->update(['review_status' => $documentStatus,
                    'reviewed_by' => $request->user()->user_id, 'reviewed_at' => now(), 'updated_at' => now()]);
                DB::table('audit_logs')->insert(['admin_id' => $request->user()->user_id, 'action_type' => 'document_review',
                    'target_type' => 'worker_document', 'target_id' => $document['document_id'], 'description' => $documentStatus.'; '.$data['reason'], 'created_at' => now()]);
            }
            $previous = $worker->verification_status;
            $worker->verification_status = $data['verification_status'];
            if ($data['verification_status'] !== 'Verified') {
                $worker->is_available = false;
            }
            $worker->save();
            DB::table('audit_logs')->insert(['admin_id' => $request->user()->user_id, 'action_type' => 'worker_verification',
                'target_type' => 'worker_profile', 'target_id' => $workerId, 'description' => $previous.' -> '.$data['verification_status'].'; '.$data['reason'], 'created_at' => now()]);
            Notification::create(['user_id' => $worker->user_id, 'notification_type' => 'verification', 'title' => 'Worker application reviewed',
                'message' => 'Profile and documents: '.$data['verification_status'].'. '.$data['reason']]);
        });

        return response()->json(['message' => 'Worker profile and documents reviewed successfully.']);
    }
}
