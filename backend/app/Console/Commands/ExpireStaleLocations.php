<?php

namespace App\Console\Commands;

use App\Services\LocationSharingService;
use Illuminate\Console\Command;

class ExpireStaleLocations extends Command
{
    protected $signature = 'locations:expire';

    protected $description = 'Remove stale live locations and turn sharing off';

    public function handle(LocationSharingService $locations): int
    {
        $removed = $locations->expireStale();
        $this->info("Removed {$removed} stale live location(s).");

        return self::SUCCESS;
    }
}