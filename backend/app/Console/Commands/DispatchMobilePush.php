<?php

namespace App\Console\Commands;

use App\Support\MobilePushDelivery;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

#[Signature('push:dispatch {--limit=25 : Maximum pending deliveries per run (1-100)}')]
#[Description('Dispatch pending mobile notifications and check Expo delivery receipts')]
class DispatchMobilePush extends Command
{
    /**
     * Execute the console command.
     */
    public function handle(MobilePushDelivery $delivery): int
    {
        $limit = filter_var($this->option('limit'), FILTER_VALIDATE_INT);
        if ($limit === false || $limit < 1 || $limit > 100) {
            $this->error('Use a limit between 1 and 100.');

            return self::INVALID;
        }
        $lock = Cache::lock('mobile-push:dispatch', 600);
        if (! $lock->get()) {
            $this->info('Mobile push processing is already running.');

            return self::SUCCESS;
        }
        try {
            $this->info($delivery->run($limit) ? 'Mobile push deliveries processed. Receipts confirm provider acceptance, not whether a user read an alert.' : 'Mobile push is not configured; in-app alerts remain available.');
        } finally {
            $lock->release();
        }

        return self::SUCCESS;
    }
}
