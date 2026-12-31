<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class DriverLocationRemoved implements ShouldBroadcastNow
{
    public function __construct(
        private readonly string $publicId,
        private readonly int $sequence
    ) {
    }

    public function broadcastOn(): array
    {
        return [new Channel('admin.drivers.live')];
    }

    public function broadcastAs(): string
    {
        return 'driver.location.removed';
    }

    public function broadcastWith(): array
    {
        return [
            'id' => $this->publicId,
            'driver_id' => $this->publicId,
            'sequence' => $this->sequence,
        ];
    }
}
