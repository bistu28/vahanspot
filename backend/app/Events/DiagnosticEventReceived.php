<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class DiagnosticEventReceived implements ShouldBroadcastNow
{
    public function __construct(public readonly string $deviceUuid, public readonly array $event) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel('diagnostics.device.'.$this->deviceUuid)];
    }

    public function broadcastAs(): string
    {
        return 'diagnostics.event';
    }

    public function broadcastWith(): array
    {
        return $this->event;
    }
}
