<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WorkerScheduleController extends Controller
{
    private function availabilityRevision(int $workerId): string
    {
        return hash('sha256', DB::table('worker_availability')->where('worker_id', $workerId)->orderBy('day_of_week')->orderBy('start_time')->get()->toJson());
    }

    private function workerId(Request $request): int
    {
        abort_unless($request->user()->role === 'worker', 403);

        return $request->user()->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false])->worker_id;
    }

    public function show(Request $request): JsonResponse
    {
        $workerId = $this->workerId($request);
        $data = $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $start = CarbonImmutable::createFromFormat('!Y-m', $data['month'] ?? now('Asia/Manila')->format('Y-m'), 'Asia/Manila');
        $jobs = DB::table('service_requests as sr')->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')->join('users as u', 'u.user_id', '=', 'cp.user_id')
            ->where('sr.worker_id', $workerId)->whereIn('sr.status', ['Pending', 'Accepted', 'In Progress', 'Completed'])
            ->where('sr.scheduled_date', '>=', $start->utc()->toDateTimeString())->where('sr.scheduled_date', '<', $start->addMonth()->utc()->toDateTimeString())
            ->select('sr.request_id', 'sr.scheduled_date', 'sr.status', 'sr.job_description', 'sr.service_address', 'u.full_name as client_name')->orderBy('sr.scheduled_date')->orderBy('sr.request_id')->get()
            ->map(function ($job) {
                $job->scheduled_date = CarbonImmutable::parse($job->scheduled_date, 'UTC')->toIso8601String();

                return $job;
            });

        return response()->json(['jobs' => $jobs, 'availability' => DB::table('worker_availability')->where('worker_id', $workerId)->where('is_active', true)->orderBy('day_of_week')->orderBy('start_time')->get(), 'availability_revision' => $this->availabilityRevision($workerId)])->header('Cache-Control', 'private, no-store');
    }

    public function update(Request $request): JsonResponse
    {
        $workerId = $this->workerId($request);
        $data = $request->validate(['availability' => ['present', 'array', 'list', 'max:21'], 'availability.*' => ['required', 'array:day_of_week,start_time,end_time'], 'availability.*.day_of_week' => ['required', 'integer', 'between:0,6'],
            'availability.*.start_time' => ['required', 'date_format:H:i'], 'availability.*.end_time' => ['required', 'date_format:H:i'],
            'expected_revision' => ['sometimes', 'required', 'string', 'regex:/^[a-f0-9]{64}$/']]);
        $lastEnd = [];
        $slots = collect($data['availability'])->sortBy(fn ($slot) => $slot['day_of_week'].' '.$slot['start_time']);
        foreach ($slots as $slot) {
            if ($slot['start_time'] >= $slot['end_time'] || (isset($lastEnd[$slot['day_of_week']]) && $slot['start_time'] < $lastEnd[$slot['day_of_week']])) {
                throw ValidationException::withMessages(['availability' => 'Hours must end after they start and cannot overlap on the same day.']);
            }
            $lastEnd[$slot['day_of_week']] = $slot['end_time'];
        }
        DB::transaction(function () use ($workerId, $slots, $data): void {
            DB::table('worker_profiles')->where('worker_id', $workerId)->lockForUpdate()->first();
            if (isset($data['expected_revision'])) {
                abort_unless(hash_equals($this->availabilityRevision($workerId), $data['expected_revision']), 409, 'Your working hours changed. Close and reopen the latest schedule before saving.');
            }
            DB::table('worker_availability')->where('worker_id', $workerId)->delete();
            foreach ($slots as $slot) {
                DB::table('worker_availability')->insert($slot + ['worker_id' => $workerId, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
            }
        });

        return response()->json(['message' => 'Working hours saved. Existing bookings remain scheduled.']);
    }
}
