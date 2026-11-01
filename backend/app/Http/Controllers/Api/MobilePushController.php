<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\MobilePushRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MobilePushController extends Controller
{
    public function __construct(private MobilePushRegistry $devices) {}

    private function credentials(): array
    {
        return ['installation_id' => ['required', 'uuid'], 'installation_secret' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/']];
    }

    public function configuration(): JsonResponse
    {
        return response()->json(['ready' => $this->devices->ready(), 'project_id' => config('mobile-push.project_id')])->header('Cache-Control', 'private, no-store');
    }

    public function inspect(Request $request): JsonResponse
    {
        $device = $this->devices->inspect($request->validate($this->credentials()));

        return response()->json(['binding_id' => $device?->binding_id])->header('Cache-Control', 'private, no-store');
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->credentials() + ['expected_binding_id' => ['present', 'nullable', 'uuid'], 'registration_id' => ['required', 'uuid', 'different:expected_binding_id'], 'force_new_binding' => ['sometimes', 'boolean'], 'project_id' => ['required', 'uuid'],
            'expo_push_token' => ['required', 'string', 'max:255', 'regex:/^(ExpoPushToken|ExponentPushToken)\[[a-zA-Z0-9_-]{10,200}\]$/']]);
        $device = $this->devices->register($request->user(), $data);

        return response()->json(['binding_id' => $device->binding_id, 'enabled' => true])->header('Cache-Control', 'private, no-store');
    }

    public function disable(Request $request): JsonResponse
    {
        $this->devices->disable($request->validate($this->credentials() + ['binding_ids' => ['required', 'array', 'list', 'min:1', 'max:2'], 'binding_ids.*' => ['required', 'uuid', 'distinct']]));

        return response()->json(['message' => 'Device notifications disabled.'])->header('Cache-Control', 'no-store');
    }
}
