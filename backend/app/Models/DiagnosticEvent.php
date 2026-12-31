<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DiagnosticEvent extends Model
{
    public $timestamps = false;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['payload' => 'array', 'occurred_at' => 'datetime', 'created_at' => 'datetime'];
    }
}
