<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class LiveLocationUpdated implements ShouldBroadcastNow
{
    public function __construct(private readonly array $marker)
    {
    }

    public function broadcastOn(): array
    {
        return [new Channel('live-map')];
    }

    public function broadcastAs(): string
    {
        return 'live.location.updated';
    }

    public function broadcastWith(): array
    {
        return $this->marker;
    }
}