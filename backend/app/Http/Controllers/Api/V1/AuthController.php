<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Models\User;
use App\Services\LocationSharingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    public function register(RegisterRequest $request): JsonResponse
    {
        $data = $request->validated();
        unset($data['aadhaar_document']);
        $storedDocumentPath = null;

        if (($data['role'] ?? null) !== 'driver') {
            unset($data['aadhaar_number']);
        } elseif ($request->hasFile('aadhaar_document')) {
            $document = $request->file('aadhaar_document');
            $storedDocumentPath = $document->store('aadhaar-kyc', 'local');
            if ($storedDocumentPath === false) {
                throw ValidationException::withMessages([
                    'aadhaar_document' => ['Could not store the Aadhaar document. Please try again.'],
                ]);
            }

            $originalName = basename($document->getClientOriginalName());
            $sanitizedName = preg_replace('/[^A-Za-z0-9._-]/', '_', $originalName) ?: 'aadhaar-document';
            $data['aadhaar_document_path'] = $storedDocumentPath;
            $data['aadhaar_document_name'] = substr($sanitizedName, 0, 255);
            $data['aadhaar_document_mime'] = $document->getMimeType() ?: 'application/octet-stream';
        }

        try {
            $account = new User($data);
            $account->driver_approval_status = ($data['role'] ?? null) === 'driver' ? 'pending' : 'approved';
            $account->approved_at = ($data['role'] ?? null) === 'driver' ? null : now();
            $account->save();
        } catch (Throwable $exception) {
            if ($storedDocumentPath !== null) {
                Storage::disk('local')->delete($storedDocumentPath);
            }
            throw $exception;
        }
        if ($request->hasSession()) {
            Auth::guard('web')->login($account, remember: true);
            if ($request->hasSession()) {
                $request->session()->regenerate();
            }
        }

        $tokenResult = $this->createTokens($account);

        return response()->json([
            'account' => $this->account($account),
            'token' => $tokenResult['access_token'],
            'refresh_token' => $tokenResult['refresh_token'],
            'token_type' => 'Bearer',
            'expires_at' => $tokenResult['expires_at'],
        ], 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $credentials = $request->safe()->only(['email', 'password']);
        if (! Auth::guard('web')->attempt($credentials, remember: true)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        $account = Auth::guard('web')->user();
        if ($request->filled('role') && $account->role !== $request->string('role')->toString()) {
            Auth::guard('web')->logout();
            throw ValidationException::withMessages([
                'email' => ['This account does not match the selected login type.'],
            ]);
        }

        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        $tokenResult = $this->createTokens($account);

        return response()->json([
            'account' => $this->account($account),
            'token' => $tokenResult['access_token'],
            'refresh_token' => $tokenResult['refresh_token'],
            'token_type' => 'Bearer',
            'expires_at' => $tokenResult['expires_at'],
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        $response = ['account' => $this->account($user)];

        if ($request->boolean('issue_token')) {
            $tokenResult = $this->createTokens($user);
            $response['token'] = $tokenResult['access_token'];
            $response['refresh_token'] = $tokenResult['refresh_token'];
            $response['token_type'] = 'Bearer';
            $response['expires_at'] = $tokenResult['expires_at'];
        }

        return response()->json($response);
    }

    public function refresh(Request $request): JsonResponse
    {
        $user = null;

        if ($request->filled('refresh_token')) {
            $rawToken = $request->string('refresh_token')->toString();
            $tokenRecord = PersonalAccessToken::findToken($rawToken);

            if (! $tokenRecord || ($tokenRecord->expires_at && $tokenRecord->expires_at->isPast()) || ! $tokenRecord->can('auth:refresh')) {
                abort(401, 'Invalid or expired refresh token.');
            }

            $user = $tokenRecord->tokenable;
            $tokenRecord->delete();
        } else {
            $user = Auth::guard('sanctum')->user() ?? Auth::guard('web')->user();
        }

        if (! $user) {
            abort(401, 'Unauthenticated or invalid refresh token.');
        }

        $currentToken = $user->currentAccessToken();
        if ($currentToken instanceof PersonalAccessToken) {
            $currentToken->delete();
        }

        if ($request->hasSession()) {
            Auth::guard('web')->login($user, remember: true);
            if ($request->hasSession()) {
            $request->session()->regenerate();
        }
        }

        $tokenResult = $this->createTokens($user);

        return response()->json([
            'account' => $this->account($user),
            'token' => $tokenResult['access_token'],
            'refresh_token' => $tokenResult['refresh_token'],
            'token_type' => 'Bearer',
            'expires_at' => $tokenResult['expires_at'],
        ]);
    }

    public function logout(Request $request, LocationSharingService $locations): JsonResponse
    {
        $user = $request->user();
        if ($user) {
            $locations->disable($user);
            $currentToken = $user->currentAccessToken();
        if ($currentToken instanceof PersonalAccessToken) {
            $currentToken->delete();
        }
        }

        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['message' => 'Signed out.']);
    }

    private function createTokens(User $user): array
    {
        $expiresAt = now()->addDays(30);
        $accessToken = $user->createToken('vahanspot-access-token', ['*'], $expiresAt)->plainTextToken;
        $refreshToken = $user->createToken('vahanspot-refresh-token', ['auth:refresh'], now()->addDays(90))->plainTextToken;

        return [
            'access_token' => $accessToken,
            'refresh_token' => $refreshToken,
            'expires_at' => $expiresAt->toIso8601String(),
        ];
    }

    private function account(User $account): array
    {
        return [
            'id' => $account->public_id,
            'name' => $account->name,
            'email' => $account->email,
            'role' => $account->role,
            'vehicle_name' => $account->vehicle_name,
            'vehicle_reg_number' => $account->vehicle_reg_number,
            'vehicle_type' => $account->vehicle_type,
            'aadhaar_masked' => $account->maskedAadhaar(),
            'has_aadhaar_document' => $account->hasAadhaarDocument(),
            'driver_approval_status' => $account->role === 'driver' ? ($account->driver_approval_status ?? 'pending') : null,
            'approved_at' => $account->approved_at?->toIso8601String(),
            'rejection_reason' => $account->role === 'driver' ? $account->rejection_reason : null,
            'sharing_enabled' => $account->sharing_enabled,
        ];
    }
}
