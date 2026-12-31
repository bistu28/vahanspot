<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class LiveLocationRemoved implements ShouldBroadcastNow
{
    public function __construct(
        private readonly string $publicId,
        private readonly int $sequence,
    ) {
    }

    public function broadcastOn(): array
    {
        return [new Channel('live-map')];
    }

    public function broadcastAs(): string
    {
        return 'live.location.removed';
    }

    public function broadcastWith(): array
    {
        return ['id' => $this->publicId, 'sequence' => $this->sequence];
    }
}