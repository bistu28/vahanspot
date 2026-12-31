<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DiagnosticDevice extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['credential_expires_at' => 'datetime', 'last_seen_at' => 'datetime', 'revoked_at' => 'datetime'];
    }

    public function events(): HasMany
    {
        return $this->hasMany(DiagnosticEvent::class, 'device_id');
    }
}
