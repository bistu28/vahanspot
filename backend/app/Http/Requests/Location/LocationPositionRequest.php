<?php

namespace App\Http\Requests\Location;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Log;

class LocationPositionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $earliest = now()->subMinutes(3)->toIso8601String();
        $latest = now()->addSeconds(10)->toIso8601String();

        return [
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'accuracy' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'speed' => ['nullable', 'numeric', 'min:0', 'max:500'],
            'bearing' => ['nullable', 'numeric', 'min:0', 'max:360'],
            'altitude' => ['nullable', 'numeric', 'between:-1000,100000'],
            'tracking_session_id' => ['nullable', 'uuid'],
            'device_info' => ['nullable', 'string', 'max:255'],
            'observed_at' => ['required', 'date', "after_or_equal:$earliest", "before_or_equal:$latest"],
            'user_id' => ['prohibited'],
            'account_id' => ['prohibited'],
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        $requestId = (string) $this->header('X-Request-ID', '');
        $requestId = preg_match('/^[A-Za-z0-9-]{1,64}$/', $requestId) ? $requestId : 'unavailable';
        Log::warning('Location position validation failed', [
            'request_id' => $requestId,
            'route' => $this->route()?->uri(),
            'field_names' => array_keys($validator->errors()->messages()),
        ]);

        throw new HttpResponseException(response()->json([
            'message' => 'The given data was invalid.',
            'errors' => $validator->errors(),
        ], 422));
    }
}
