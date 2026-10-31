<?php

namespace App\Console\Commands;

use App\Support\WorkerPayoutService;
use App\Support\XenditTransfers;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

#[Signature('payouts:reconcile')]
#[Description('Verify pending sandbox Worker payouts with Xendit without creating new transfers')]
class ReconcileWorkerPayouts extends Command
{
    /**
     * Execute the console command.
     */
    public function handle(WorkerPayoutService $payouts, XenditTransfers $transfers): int
    {
        if (! $transfers->readiness()['ready']) {
            $this->info('Sandbox payouts are not configured. No transfers were created or changed.');

            return self::SUCCESS;
        }
        $failures = 0;
        foreach (DB::table('worker_payouts')->whereIn('status', ['Sending', 'Processing', 'Reconciliation Required'])->orderBy('id')->limit(100)->pluck('id') as $id) {
            try {
                $payouts->refresh($id);
            } catch (Throwable) {
                $failures++;
                $this->warn('Payout '.$id.' could not be verified; its existing transfer must be reconciled.');
            }
        }

        return $failures ? self::FAILURE : self::SUCCESS;
    }
}
