<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProfilePhotoTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:', 'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        $this->artisan('migrate', ['--force' => true])->assertExitCode(0);
        Storage::fake('local');
    }

    private function picture(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('avatar.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='));
    }

    public function test_stale_photo_replacement_and_removal_preserve_the_latest_private_file(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/account/photo', ['photo' => $this->picture(), 'expected_avatar_version' => null])->assertOk();
        $path = $user->fresh()->profile_photo_path;
        $version = substr(hash('sha256', $path), 0, 16);
        $this->postJson('/api/account/photo', ['photo' => $this->picture(), 'expected_avatar_version' => null])->assertConflict();
        $this->deleteJson('/api/account/photo', ['expected_avatar_version' => null])->assertConflict();
        $this->assertSame([$path], Storage::disk('local')->allFiles('profile-photos'));
        $this->postJson('/api/account/photo', ['photo' => $this->picture(), 'expected_avatar_version' => $version])->assertOk();
        $latest = $user->fresh()->profile_photo_path;
        $this->deleteJson('/api/account/photo', ['expected_avatar_version' => $version])->assertConflict();
        Storage::disk('local')->assertExists($latest);
        $this->deleteJson('/api/account/photo', ['expected_avatar_version' => substr(hash('sha256', $latest), 0, 16)])->assertOk();
        $this->assertCount(0, Storage::disk('local')->allFiles('profile-photos'));
    }

    public function test_every_role_can_replace_and_remove_only_their_own_picture(): void
    {
        foreach (['client', 'worker', 'admin'] as $role) {
            $user = User::factory()->create(['role' => $role]);
            $outsider = User::factory()->create();
            $profile = $role === 'worker' ? $user->workerProfile()->create(['verification_status' => 'Verified', 'is_available' => true]) : null;
            $this->actingAs($user)->postJson('/api/account/photo', ['photo' => $this->picture(), 'user_id' => $outsider->user_id])->assertOk()->assertJsonStructure(['avatar_url']);
            $path = $user->fresh()->profile_photo_path;
            Storage::disk('local')->assertExists($path);
            $this->assertNull($outsider->fresh()->profile_photo_path);
            $this->actingAs($user->fresh())->getJson('/api/me')->assertJsonMissingPath('user.profile_photo_path')->assertJsonPath('user.avatar_url', $user->fresh()->avatar_url);
            $this->getJson('/api/account/profile')->assertJsonPath('user.avatar_url', $user->fresh()->avatar_url);
            $this->actingAs($outsider)->get('/api/profile-photos/'.$user->user_id)->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff');
            $this->actingAs($user)->postJson('/api/account/photo', ['photo' => $this->picture()])->assertOk();
            Storage::disk('local')->assertMissing($path);
            $newPath = $user->fresh()->profile_photo_path;
            $this->assertNotSame($path, $newPath);
            if ($profile) {
                $this->assertSame('Verified', $profile->fresh()->verification_status);
                $this->assertTrue((bool) $profile->fresh()->is_available);
                $this->getJson('/api/workers')->assertJsonPath('data.0.avatar_url', $user->fresh()->avatar_url)->assertJsonMissingPath('data.0.profile_photo_path');
            }
            $this->deleteJson('/api/account/photo', ['user_id' => $outsider->user_id])->assertOk()->assertJsonPath('avatar_url', null);
            Storage::disk('local')->assertMissing($newPath);
            $this->get('/api/profile-photos/'.$user->user_id)->assertNotFound();
        }
    }

    public function test_photo_endpoints_require_an_active_session_and_reject_unsafe_files(): void
    {
        $this->postJson('/api/account/photo', ['photo' => $this->picture()])->assertUnauthorized();
        $this->deleteJson('/api/account/photo')->assertUnauthorized();
        $user = User::factory()->create();
        $this->getJson('/api/profile-photos/'.$user->user_id)->assertUnauthorized();
        $this->actingAs($user);
        foreach ([UploadedFile::fake()->createWithContent('fake.png', 'not an image'), UploadedFile::fake()->createWithContent('avatar.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'), UploadedFile::fake()->create('large.png', 3073, 'image/png')] as $file) {
            $this->postJson('/api/account/photo', ['photo' => $file])->assertUnprocessable()->assertJsonValidationErrors('photo');
        }
        $this->assertNull($user->fresh()->profile_photo_path);
        $this->assertCount(0, Storage::disk('local')->allFiles());
        $user->forceFill(['profile_photo_path' => 'worker-documents/private.png'])->save();
        Storage::disk('local')->put('worker-documents/private.png', $this->picture()->get());
        $this->getJson('/api/profile-photos/'.$user->user_id)->assertNotFound();
        $user->update(['account_status' => 'suspended']);
        $this->postJson('/api/account/photo', ['photo' => $this->picture()])->assertForbidden();
    }

    public function test_failed_database_update_preserves_previous_picture_and_removes_new_upload(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/account/photo', ['photo' => $this->picture()])->assertOk();
        $old = $user->fresh()->profile_photo_path;
        DB::statement("CREATE TRIGGER reject_photo BEFORE UPDATE OF profile_photo_path ON users BEGIN SELECT RAISE(ABORT, 'test failure'); END");
        $this->postJson('/api/account/photo', ['photo' => $this->picture()])->assertStatus(500);
        $this->assertSame($old, $user->fresh()->profile_photo_path);
        $this->assertSame([$old], Storage::disk('local')->allFiles('profile-photos'));
    }
}
