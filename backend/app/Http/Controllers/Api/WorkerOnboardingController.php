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
use Symfony\Component\HttpFoundation\StreamedResponse;

class WorkerOnboardingController extends Controller
{
    private function worker(Request $request): WorkerProfile
    {
        abort_unless($request->user()->role === 'worker', 403);

        return $request->user()->workerProfile()->firstOrCreate([], [
            'verification_status' => 'Pending', 'is_available' => false,
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $worker = $this->worker($request);

        return response()->json([
            'worker' => $worker,
            'skills' => $worker->workerSkills()->pluck('category_id'),
            'categories' => DB::table('skill_categories')->where('is_active', true)
                ->orderBy('category_name')->get(['category_id', 'category_name']),
            'documents' => $worker->documents()->orderByDesc('document_id')
                ->get(['document_id', 'document_type', 'review_status', 'created_at']),
            'is_complete' => $worker->isComplete(),
            'has_approved_identity' => $worker->hasApprovedIdentity(),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $worker = $this->worker($request);
        $data = $request->validate([
            'bio' => ['required', 'string', 'max:2000'],
            'base_rate' => ['required', 'numeric', 'min:1', 'max:1000000'],
            'operating_radius_km' => ['required', 'numeric', 'between:1,200'],
            'years_experience' => ['required', 'integer', 'between:0,80'],
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'skills' => ['required', 'array', 'min:1', 'max:30'],
            'skills.*' => ['required', 'integer', 'distinct', Rule::exists('skill_categories', 'category_id')->where('is_active', true)],
        ]);
        DB::transaction(function () use ($worker, $data): void {
            $worker = WorkerProfile::whereKey($worker->worker_id)->lockForUpdate()->firstOrFail();
            $skills = $data['skills'];
            unset($data['skills']);
            $worker->fill($data);
            $existing = $worker->workerSkills()->pluck('category_id')->map(fn ($id) => (int) $id)->sort()->values()->all();
            $submitted = collect($skills)->map(fn ($id) => (int) $id)->sort()->values()->all();
            if ($worker->isDirty() || $existing !== $submitted) {
                $worker->verification_status = 'Pending';
                $worker->is_available = false;
            }
            $worker->save();
            $worker->skillCategories()->sync(array_fill_keys($skills, ['years_experience' => $data['years_experience']]));
        });

        return response()->json(['message' => 'Service profile saved. Changed details require Admin verification.']);
    }

    public function upload(Request $request): JsonResponse
    {
        $worker = $this->worker($request);
        $data = $request->validate([
            'document_type' => ['required', Rule::in(['Government ID', 'Training certificate', 'Other supporting document'])],
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:5120'],
        ]);
        $path = $request->file('file')->store('worker-documents/'.$worker->worker_id, 'local');
        abort_unless($path, 503, 'Document storage unavailable.');
        try {
            DB::transaction(function () use ($worker, $data, $path): void {
                $worker = WorkerProfile::whereKey($worker->worker_id)->lockForUpdate()->firstOrFail();
                $worker->documents()->create([
                    'document_type' => $data['document_type'], 'file_path' => $path, 'review_status' => 'Pending',
                ]);
                $worker->update(['verification_status' => 'Pending', 'is_available' => false]);
                foreach (DB::table('users')->where('role', 'admin')->where('account_status', 'active')->pluck('user_id') as $adminId) {
                    Notification::create(['user_id' => $adminId, 'notification_type' => 'document_submission', 'title' => 'Worker document ready for review',
                        'message' => 'Worker #'.$worker->worker_id.' submitted a '.$data['document_type'].'.']);
                }
            });
        } catch (\Throwable $exception) {
            Storage::disk('local')->delete($path);
            throw $exception;
        }

        return response()->json(['message' => 'Private document uploaded for Admin review.'], 201);
    }

    public function download(Request $request, int $documentId): StreamedResponse
    {
        $document = DB::table('worker_documents as d')->join('worker_profiles as w', 'w.worker_id', '=', 'd.worker_id')
            ->where('d.document_id', $documentId)->first(['d.*', 'w.user_id']);
        abort_unless($document, 404);
        abort_unless($request->user()->role === 'admin' || (int) $document->user_id === (int) $request->user()->user_id, 403);
        abort_unless(Storage::disk('local')->exists($document->file_path), 404);

        return Storage::disk('local')->download($document->file_path, 'document-'.$documentId.'.'.pathinfo($document->file_path, PATHINFO_EXTENSION), [
            'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function review(Request $request, int $documentId): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $data = $request->validate([
            'review_status' => ['required', Rule::in(['Approved', 'Rejected', 'Needs Review'])],
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
        ]);
        DB::transaction(function () use ($request, $documentId, $data): void {
            $document = DB::table('worker_documents')->where('document_id', $documentId)->first();
            abort_unless($document, 404);
            $worker = WorkerProfile::whereKey($document->worker_id)->lockForUpdate()->firstOrFail();
            DB::table('worker_documents')->where('document_id', $documentId)->update([
                'review_status' => $data['review_status'], 'reviewed_by' => $request->user()->user_id,
                'reviewed_at' => now(), 'updated_at' => now(),
            ]);
            if ($data['review_status'] !== 'Approved') {
                $worker->update(['verification_status' => 'Needs Review', 'is_available' => false]);
            }
            DB::table('audit_logs')->insert([
                'admin_id' => $request->user()->user_id, 'action_type' => 'document_review',
                'target_type' => 'worker_document', 'target_id' => $documentId,
                'description' => $data['review_status'].'; '.$data['reason'], 'created_at' => now(),
            ]);
            Notification::create(['user_id' => $worker->user_id, 'notification_type' => 'document_review',
                'title' => 'Document review updated', 'message' => $document->document_type.': '.$data['review_status'].'. '.$data['reason']]);
        });

        return response()->json(['message' => 'Document review saved.']);
    }
}
