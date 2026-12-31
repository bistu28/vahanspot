<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class UserLocationRemoved implements ShouldBroadcastNow
{
    public function __construct(
        private readonly string $publicId,
        private readonly int $sequence
    ) {
    }

    public function broadcastOn(): array
    {
        return [new Channel('admin.users.live')];
    }

    public function broadcastAs(): string
    {
        return 'user.location.removed';
    }

    public function broadcastWith(): array
    {
        return [
            'id' => $this->publicId,
            'user_id' => $this->publicId,
            'sequence' => $this->sequence,
        ];
    }
}
