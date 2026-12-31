<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class UserLocationUpdated implements ShouldBroadcastNow
{
    public function __construct(private readonly array $payload)
    {
    }

    public function broadcastOn(): array
    {
        return [new Channel('admin.users.live')];
    }

    public function broadcastAs(): string
    {
        return 'user.location.updated';
    }

    public function broadcastWith(): array
    {
        return $this->payload;
    }
}
