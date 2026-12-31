<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'phone',
        'avatar',
        'vehicle_name',
        'vehicle_reg_number',
        'vehicle_type',
        'aadhaar_number',
        'aadhaar_document_path',
        'aadhaar_document_name',
        'aadhaar_document_mime',
        'driver_status',
        'current_trip_status',
    ];

    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'aadhaar_number',
        'aadhaar_document_path',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'sharing_enabled' => 'boolean',
            'aadhaar_number' => 'encrypted',
            'approved_at' => 'datetime',
        ];
    }

    public function maskedAadhaar(): ?string
    {
        $aadhaar = $this->aadhaar_number;
        if (! is_string($aadhaar) || $aadhaar === '') {
            return null;
        }

        $digits = preg_replace('/\D/', '', $aadhaar) ?? '';
        if (strlen($digits) < 4) {
            return null;
        }

        return 'XXXX-XXXX-' . substr($digits, -4);
    }

    public function hasAadhaarDocument(): bool
    {
        return is_string($this->aadhaar_document_path) && $this->aadhaar_document_path !== '';
    }

    public function isApprovedDriver(): bool
    {
        return $this->role !== 'driver' || $this->driver_approval_status === 'approved';
    }

    protected static function booted(): void
    {
        static::creating(function (User $user): void {
            $user->public_id ??= (string) Str::uuid();
        });
    }

    public function liveLocation(): HasOne
    {
        return $this->hasOne(LiveLocation::class);
    }
}
