<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class PruneDiagnosticEvents extends Command
{
    protected $signature = 'diagnostics:prune';

    protected $description = 'Delete remote diagnostics events older than seven days and expired pairing codes';

    public function handle(): int
    {
        $events = DB::table('diagnostic_events')->where('created_at', '<', now()->subDays(7))->delete();
        $codes = DB::table('diagnostic_pairing_codes')->where(fn ($q) => $q->where('expires_at', '<', now())->orWhereNotNull('used_at'))->delete();
        $this->info("Deleted {$events} diagnostic events and {$codes} pairing codes.");

        return self::SUCCESS;
    }
}
