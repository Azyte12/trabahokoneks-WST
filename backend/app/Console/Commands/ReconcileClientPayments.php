<?php

namespace App\Console\Commands;

use App\Support\XenditCheckoutService;
use App\Support\XenditClient;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

#[Signature('payments:reconcile')]
#[Description('Verify pending Xendit sandbox payments without creating new checkouts')]
class ReconcileClientPayments extends Command
{
    /**
     * Execute the console command.
     */
    public function handle(XenditCheckoutService $checkouts, XenditClient $xendit): int
    {
        if (! $xendit->configured()) {
            $this->info('Xendit sandbox payments are not configured. No payments changed.');

            return self::SUCCESS;
        }
        $failures = 0;
        $ids = DB::table('payments as p')->where('p.payment_provider', 'Xendit')->where('p.payment_status', 'Processing')
            ->whereExists(fn ($query) => $query->selectRaw('1')->from('payment_checkouts as c')->whereColumn('c.payment_id', 'p.payment_id')
                ->where('c.provider', 'Xendit')->where('c.status', 'active')->whereNotNull('c.session_id'))
            ->orderBy('p.payment_id')->limit(100)->pluck('p.payment_id');
        foreach ($ids as $id) {
            try {
                $checkouts->refresh($id);
            } catch (Throwable) {
                $failures++;
                $this->warn('Payment '.$id.' could not be verified. Its status is unchanged.');
            }
        }

        return $failures ? self::FAILURE : self::SUCCESS;
    }
}
