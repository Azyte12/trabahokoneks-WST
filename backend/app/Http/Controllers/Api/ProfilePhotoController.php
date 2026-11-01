<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class ProfilePhotoController extends Controller
{
    private function assertVersion(User $user, array $data): void
    {
        $current = $user->profile_photo_path ? substr(hash('sha256', $user->profile_photo_path), 0, 16) : null;
        if (array_key_exists('expected_avatar_version', $data)) {
            abort_unless($current === $data['expected_avatar_version'], 409, 'Your profile picture changed. Refresh your account before replacing or removing it.');
        }
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['photo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:3072', 'dimensions:max_width=4096,max_height=4096'],
            'expected_avatar_version' => ['sometimes', 'nullable', 'string', 'regex:/^[a-f0-9]{16}$/']]);
        $path = $request->file('photo')->store('profile-photos', 'local');
        abort_unless($path, 500, 'Unable to save your picture.');
        try {
            $oldPath = DB::transaction(function () use ($request, $path, $data): ?string {
                $user = User::whereKey($request->user()->user_id)->lockForUpdate()->firstOrFail();
                $this->assertVersion($user, $data);
                $oldPath = $user->profile_photo_path;
                $user->forceFill(['profile_photo_path' => $path])->save();

                return $oldPath;
            });
        } catch (Throwable $exception) {
            Storage::disk('local')->delete($path);
            throw $exception;
        }
        $this->deleteStoredPhoto($oldPath);

        return response()->json(['message' => 'Profile picture updated.', 'avatar_url' => $request->user()->fresh()->avatar_url]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $data = $request->validate(['expected_avatar_version' => ['sometimes', 'nullable', 'string', 'regex:/^[a-f0-9]{16}$/']]);
        $oldPath = DB::transaction(function () use ($request, $data): ?string {
            $user = User::whereKey($request->user()->user_id)->lockForUpdate()->firstOrFail();
            $this->assertVersion($user, $data);
            $path = $user->profile_photo_path;
            $user->forceFill(['profile_photo_path' => null])->save();

            return $path;
        });
        $this->deleteStoredPhoto($oldPath);

        return response()->json(['message' => 'Profile picture removed.', 'avatar_url' => null]);
    }

    public function show(Request $request, User $user): StreamedResponse
    {
        abort_unless($user->account_status === 'active' || $request->user()->role === 'admin' || $request->user()->is($user), 404);
        $path = $user->profile_photo_path;
        abort_unless($path && str_starts_with($path, 'profile-photos/') && ! str_contains($path, '..'), 404);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($path), 404);
        $mime = $disk->mimeType($path);
        abort_unless(in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true), 404);

        return $disk->response($path, null, ['Content-Type' => $mime, 'Cache-Control' => 'private, no-cache', 'X-Content-Type-Options' => 'nosniff']);
    }

    private function deleteStoredPhoto(?string $path): void
    {
        if ($path && str_starts_with($path, 'profile-photos/') && ! str_contains($path, '..')) {
            Storage::disk('local')->delete($path);
        }
    }
}
