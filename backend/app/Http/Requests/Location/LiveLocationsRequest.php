<?php

namespace App\Http\Requests\Location;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class LiveLocationsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'west' => ['sometimes', 'required', 'numeric', 'between:-180,180'],
            'east' => ['sometimes', 'required', 'numeric', 'between:-180,180'],
            'south' => ['sometimes', 'required', 'numeric', 'between:-90,90'],
            'north' => ['sometimes', 'required', 'numeric', 'between:-90,90'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            $bounds = $this->safe()->only(['west', 'east', 'south', 'north']);

            if ($bounds !== [] && count($bounds) !== 4) {
                $validator->errors()->add('bounds', 'Provide west, east, south, and north together.');
            }

            if (isset($bounds['south'], $bounds['north']) && $bounds['south'] > $bounds['north']) {
                $validator->errors()->add('bounds', 'South must not be greater than north.');
            }
        }];
    }
}