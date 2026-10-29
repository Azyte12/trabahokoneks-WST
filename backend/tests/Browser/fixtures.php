<?php

use App\Models\SkillCategory;
use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
if (getenv('HANAPLY_BROWSER_TEST') !== '1' || config('database.default') !== 'sqlite' || ! str_contains(config('database.connections.sqlite.database'), 'hanaply-browser-')) {
    throw new RuntimeException('Browser fixtures require a dedicated temporary SQLite database.');
}
if (! getenv('LARAVEL_STORAGE_PATH') || realpath(storage_path()) !== realpath(getenv('LARAVEL_STORAGE_PATH'))
    || ! str_contains(storage_path(), 'hanaply-browser-')) {
    throw new RuntimeException('Browser fixtures require a dedicated temporary storage directory.');
}
if (($argv[1] ?? '') === 'cleanup') {
    foreach (DB::table('worker_documents')->pluck('file_path') as $filePath) {
        Storage::disk('local')->delete($filePath);
    }
    exit(0);
}
Artisan::call('migrate', ['--force' => true]);
foreach (['admin', 'worker', 'client'] as $role) {
    $user = User::factory()->create(['full_name' => 'Browser '.ucfirst($role), 'email' => $role.'@browser.example.test', 'role' => $role,
        'password_hash' => Hash::make(getenv('HANAPLY_BROWSER_PASSWORD'))]);
    if ($role === 'worker') {
        $user->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
    } elseif ($role === 'client') {
        $user->clientProfile()->create();
    }
}
SkillCategory::factory()->create(['category_name' => 'Electrical Repair']);
if (getenv('HANAPLY_BROWSER_PAGINATION') === '1') {
    for ($index = 1; $index <= 10; $index++) {
        User::factory()->create(['role' => 'worker', 'full_name' => 'Queue Applicant '.$index])->workerProfile()->create(['verification_status' => 'Pending', 'is_available' => false]);
    }
}
echo 'Browser fixtures ready.'.PHP_EOL;
