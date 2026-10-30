<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\AppearancePalette;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AppearanceController extends Controller
{
    public function show(): JsonResponse
    {
        $row = DB::table('platform_appearance')->find(1);

        return response()->json([
            'palette' => $row ? json_decode($row->palette, true) : AppearancePalette::DEFAULTS,
            'revision' => $row ? (int) $row->revision : 0,
        ])->header('Cache-Control', 'no-store');
    }

    public function update(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === 'admin', 403);
        $rules = ['palette' => ['required', 'array:'.implode(',', array_keys(AppearancePalette::DEFAULTS))],
            'revision' => ['required', 'integer', 'min:0'], 'reason' => ['required', 'string', 'min:5', 'max:1000']];
        foreach (array_keys(AppearancePalette::DEFAULTS) as $key) {
            $rules['palette.'.$key] = ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'];
        }
        $data = $request->validate($rules);
        $palette = AppearancePalette::validate($data['palette']);
        $revision = DB::transaction(function () use ($request, $data, $palette): int {
            DB::table('platform_appearance')->insertOrIgnore(['id' => 1, 'palette' => json_encode(AppearancePalette::DEFAULTS), 'revision' => 0, 'created_at' => now(), 'updated_at' => now()]);
            $row = DB::table('platform_appearance')->where('id', 1)->lockForUpdate()->first();
            abort_if((int) $row->revision !== (int) $data['revision'], 409, 'The palette has changed. Close and reopen Appearance to load the latest colors.');
            if (json_decode($row->palette, true) == $palette) {
                return (int) $row->revision;
            }
            $revision = (int) $row->revision + 1;
            DB::table('platform_appearance')->where('id', 1)->update(['palette' => json_encode($palette), 'revision' => $revision, 'updated_by' => $request->user()->user_id, 'updated_at' => now()]);
            DB::table('audit_logs')->insert(['admin_id' => $request->user()->user_id, 'action_type' => 'appearance', 'target_type' => 'platform_appearance', 'target_id' => 1, 'description' => 'Updated system palette; '.$data['reason'], 'created_at' => now()]);

            return $revision;
        });

        return response()->json(['message' => 'System colors saved.', 'palette' => $palette, 'revision' => $revision]);
    }
}
