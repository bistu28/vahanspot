<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

class DiagnosticCommandRequested implements ShouldBroadcastNow
{
    public function __construct(public readonly string $deviceUuid, public readonly array $command) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel('diagnostics.device.'.$this->deviceUuid)];
    }

    public function broadcastAs(): string
    {
        return 'diagnostics.command';
    }

    public function broadcastWith(): array
    {
        return $this->command;
    }
}
