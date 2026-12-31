<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('aadhaar_number')) {
            $raw = $this->input('aadhaar_number');
            if (is_string($raw)) {
                $normalized = preg_replace('/[\s-]+/', '', trim($raw));
                $this->merge([
                    'aadhaar_number' => $normalized === '' ? null : $normalized,
                ]);
            }
        }
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:10', 'confirmed'],
            'role' => ['required', Rule::in(['user', 'driver'])],
            'vehicle_name' => ['nullable', 'string', 'max:150'],
            'vehicle_reg_number' => ['nullable', 'string', 'max:50'],
            'vehicle_type' => ['nullable', 'string', 'max:100'],
            'aadhaar_number' => ['nullable', 'digits:12'],
            'aadhaar_document' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
            'user_id' => ['prohibited'],
            'account_id' => ['prohibited'],
            'driver_approval_status' => ['prohibited'],
            'approved_at' => ['prohibited'],
            'approved_by' => ['prohibited'],
            'rejection_reason' => ['prohibited'],
        ];
    }

    public function messages(): array
    {
        return [
            'aadhaar_number.digits' => 'The Aadhaar number must be exactly 12 digits.',
            'aadhaar_document.mimes' => 'The Aadhaar document must be a JPG, PNG, WebP image or PDF file.',
            'aadhaar_document.max' => 'The Aadhaar document may not be larger than 5 MB.',
        ];
    }
}