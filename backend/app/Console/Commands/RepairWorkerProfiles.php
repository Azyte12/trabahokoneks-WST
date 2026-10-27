<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('workers:repair-profiles')]
#[Description('Create Pending, unavailable profiles for Worker accounts missing a profile')]
class RepairWorkerProfiles extends Command
{
    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $created = 0;
        User::where('role', 'worker')->whereDoesntHave('workerProfile')->chunkById(100, function ($users) use (&$created): void {
            foreach ($users as $user) {
                $profile = $user->workerProfile()->firstOrCreate([], ['verification_status' => 'Pending', 'is_available' => false]);
                if ($profile->wasRecentlyCreated) {
                    $created++;
                }
            }
        }, 'user_id');
        $this->info('Created '.$created.' missing Worker profiles. Existing profiles were preserved.');

        return self::SUCCESS;
    }
}
