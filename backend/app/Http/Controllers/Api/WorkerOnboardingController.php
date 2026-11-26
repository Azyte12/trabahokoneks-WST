<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Models\SkillCategory;
use App\Models\WorkerProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class WorkerOnboardingController extends Controller
{
    private function revision(WorkerProfile $worker): string
    {
        return hash('sha256', json_encode([$worker->getAttributes(),
            $worker->workerSkills()->orderBy('category_id')->get(['category_id', 'years_experience'])->toArray()], JSON_THROW_ON_ERROR));
    }

    private function worker(Request $request): WorkerProfile
    {
        abort_unless($request->user()->role === 'worker', 403);

        return $request->user()->workerProfile()->firstOrCreate([], [
            'verification_status' => 'Pending', 'is_available' => false,
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $worker = $this->worker($request)->refresh();
        $isPro = SubscriptionController::isPro($request->user());

        return response()->json([
            'worker' => $worker,
            'profile_revision' => $this->revision($worker),
            'skills' => $worker->workerSkills()->pluck('category_id'),
            'categories' => DB::table('skill_categories')->where('is_active', true)
                ->orderBy('category_name')->get(['category_id', 'category_name']),
            'documents' => $worker->documents()->orderByDesc('document_id')
                ->get(['document_id', 'document_type', 'review_status', 'created_at', 'reviewed_at']),
            'is_complete' => $worker->isComplete(),
            'has_approved_identity' => $worker->hasApprovedIdentity(),
            'subscription_plan' => $isPro ? 'pro' : 'free',
            'skills_limit' => $isPro ? null : SubscriptionController::FREE_WORKER_SKILL_LIMIT,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function update(Request $request): JsonResponse
    {
        $worker = $this->worker($request);
        if (is_string($request->input('other_skills'))) {
            $parsed = array_values(array_filter(array_map('trim', explode(',', $request->input('other_skills'))), fn (string $s): bool => $s !== ''));
            $request->merge(['other_skills' => $parsed]);
        }
        $data = $request->validate([
            'bio' => ['required', 'string', 'max:2000'],
            'base_rate' => ['required', 'numeric', 'min:1', 'max:1000000'],
            'operating_radius_km' => ['required', 'numeric', 'between:1,200'],
            'years_experience' => ['required', 'integer', 'between:0,80'],
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'skills' => ['required_without:other_skills', 'array', 'max:30'],
            'skills.*' => ['required', 'integer', 'distinct', Rule::exists('skill_categories', 'category_id')->where('is_active', true)],
            'other_skills' => ['nullable', 'array', 'max:10'],
            'other_skills.*' => ['required', 'string', 'max:100'],
            'expected_revision' => ['sometimes', 'required', 'string', 'regex:/^[a-f0-9]{64}$/'],
        ]);
        $selectedSkills = $data['skills'] ?? [];
        $otherSkills = array_values(array_filter(array_map(
            fn (string $name): string => preg_replace('/\s+/', ' ', trim($name)) ?? '',
            $data['other_skills'] ?? []
        ), fn (string $name): bool => $name !== ''));

        if ($selectedSkills === [] && $otherSkills === []) {
            throw ValidationException::withMessages([
                'skills' => ['Select at least one service category or specify another job.'],
            ]);
        }

        $isPro = SubscriptionController::isPro($request->user());
        $totalRequestedSkills = count(array_unique($selectedSkills)) + count(array_unique(array_map('mb_strtolower', $otherSkills)));
        if (! $isPro && $totalRequestedSkills > SubscriptionController::FREE_WORKER_SKILL_LIMIT) {
            throw ValidationException::withMessages([
                'skills' => ['Free Plan allows up to '.SubscriptionController::FREE_WORKER_SKILL_LIMIT.' service categories. Upgrade to the Pro Plan for unlimited service categories.'],
            ]);
        }

        DB::transaction(function () use ($worker, $data, $selectedSkills, $otherSkills): void {
            $worker = WorkerProfile::whereKey($worker->worker_id)->lockForUpdate()->firstOrFail();
            if (isset($data['expected_revision'])) {
                abort_unless(hash_equals($this->revision($worker), $data['expected_revision']), 409, 'Your profile changed while you were editing. Reload it and review the latest details before saving.');
            }
            $skills = $selectedSkills;
            foreach ($otherSkills as $customName) {
                $existingCategory = SkillCategory::whereRaw('LOWER(category_name) = ?', [mb_strtolower($customName)])->first();
                if ($existingCategory) {
                    if (! $existingCategory->is_active) {
                        $existingCategory->update(['is_active' => true]);
                    }
                    $skills[] = (int) $existingCategory->category_id;
                } else {
                    $created = SkillCategory::create([
                        'category_name' => $customName,
                        'description' => 'Worker-specified custom service',
                        'is_active' => true,
                    ]);
                    $skills[] = (int) $created->category_id;
                }
            }
            $skills = array_values(array_unique(array_map('intval', $skills)));
            unset($data['skills'], $data['other_skills'], $data['expected_revision']);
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
            'document_type' => ['required', Rule::in(['Government ID', 'Background clearance', 'Training certificate', 'Other supporting document'])],
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:5120'],
            'client_upload_id' => ['sometimes', 'required', 'uuid'],
        ]);
        $path = null;
        try {
            $result = DB::transaction(function () use ($request, $worker, $data, &$path): array {
                $worker = WorkerProfile::whereKey($worker->worker_id)->lockForUpdate()->firstOrFail();
                $uploadId = isset($data['client_upload_id']) ? strtolower($data['client_upload_id']) : null;
                $checksum = $uploadId !== null ? hash_file('sha256', $request->file('file')->getRealPath()) : null;
                abort_if($checksum === false, 503, 'Document could not be read.');
                if ($uploadId !== null) {
                    $existing = $worker->documents()->where('client_upload_id', $uploadId)->first();
                    if ($existing) {
                        abort_unless($existing->document_type === $data['document_type'] && hash_equals((string) $existing->upload_sha256, $checksum), 409, 'This upload identifier was already used for a different document.');

                        return ['document_id' => $existing->document_id, 'created' => false];
                    }
                }
                $path = $request->file('file')->store('worker-documents/'.$worker->worker_id, 'local');
                abort_unless($path, 503, 'Document storage unavailable.');
                if ($data['document_type'] === 'Government ID') {
                    // Replace any older missing/unavailable Government ID records so they do not block verification.
                    foreach ($worker->documents()->where('document_type', 'Government ID')->get() as $oldDoc) {
                        if (! Storage::disk('local')->exists($oldDoc->file_path)) {
                            $oldDoc->delete();
                        }
                    }
                }
                $document = $worker->documents()->create([
                    'document_type' => $data['document_type'], 'file_path' => $path, 'review_status' => 'Pending',
                    'client_upload_id' => $uploadId, 'upload_sha256' => $checksum,
                ]);
                $worker->update(['verification_status' => 'Pending', 'is_available' => false]);
                foreach (DB::table('users')->where('role', 'admin')->where('account_status', 'active')->pluck('user_id') as $adminId) {
                    Notification::create(['user_id' => $adminId, 'notification_type' => 'document_submission', 'title' => 'Worker document ready for review',
                        'message' => 'Worker #'.$worker->worker_id.' submitted a '.$data['document_type'].'.']);
                }

                return ['document_id' => $document->document_id, 'created' => true];
            });
        } catch (\Throwable $exception) {
            if ($path) {
                Storage::disk('local')->delete($path);
            }
            throw $exception;
        }

        return response()->json(['message' => 'Private document uploaded for Admin review.'] + (isset($data['client_upload_id']) ? ['document_id' => $result['document_id']] : []), $result['created'] ? 201 : 200);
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
