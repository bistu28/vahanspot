<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class DriverLocationUpdated implements ShouldBroadcastNow
{
    public function __construct(private readonly array $payload)
    {
    }

    public function broadcastOn(): array
    {
        return [new Channel('admin.drivers.live')];
    }

    public function broadcastAs(): string
    {
        return 'driver.location.updated';
    }

    public function broadcastWith(): array
    {
        return $this->payload;
    }
}
