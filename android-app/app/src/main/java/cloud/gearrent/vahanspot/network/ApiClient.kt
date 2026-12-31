package cloud.gearrent.vahanspot.network

import android.util.Log
import cloud.gearrent.vahanspot.network.model.AuthMeResponse
import cloud.gearrent.vahanspot.network.model.AuthTokenResponse
import cloud.gearrent.vahanspot.network.model.LiveLocationsListResponse
import cloud.gearrent.vahanspot.network.model.LiveMarker
import cloud.gearrent.vahanspot.network.model.LocationApiResponse
import cloud.gearrent.vahanspot.network.model.LocationUploadPayload
import cloud.gearrent.vahanspot.storage.AuthSessionManager
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.util.concurrent.TimeUnit
import java.util.UUID

class ApiClient(private val sessionManager: AuthSessionManager) {

    private val gson = Gson()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val refreshMutex = Mutex()

    private val authInterceptor = Interceptor { chain ->
        val original = chain.request()
        val requestBuilder = original.newBuilder()
            .header("Accept", "application/json")

        // These are native bearer-token requests. Do not attach browser Origin or
        // Referer headers: Sanctum would classify them as stateful WebView requests
        // and run CSRF validation before the bearer token is authenticated.
        // Do not send WebView cookies alongside the bearer token either.
        val bearerToken = sessionManager.getAuthToken()
        if (!bearerToken.isNullOrBlank()) {
            requestBuilder.header("Authorization", "Bearer $bearerToken")
        } else {
            val cookies = sessionManager.getSanctumCookieHeader()
            if (cookies.isNotBlank()) requestBuilder.header("Cookie", cookies)
            val xsrfToken = sessionManager.getXsrfToken()
            if (!xsrfToken.isNullOrBlank()) requestBuilder.header("X-XSRF-TOKEN", xsrfToken)
        }

        val response = chain.proceed(requestBuilder.build())

        // Save any session cookies returned by the server
        val setCookieHeaders = response.headers("Set-Cookie")
        if (setCookieHeaders.isNotEmpty()) {
            val mergedCookies = linkedMapOf<String, String>()
            sessionManager.getCookies().split(';').forEach { pair ->
                val name = pair.substringBefore('=').trim()
                if (name.isNotBlank() && '=' in pair) mergedCookies[name] = pair.substringAfter('=').trim()
            }
            for (header in setCookieHeaders) {
                val cookiePair = header.substringBefore(";")
                val name = cookiePair.substringBefore('=').trim()
                if (name.isNotBlank() && '=' in cookiePair) {
                    val maxAge = Regex("(?i)(?:^|;)\\s*max-age=([0-9-]+)").find(header)?.groupValues?.getOrNull(1)?.toLongOrNull()
                    if (maxAge == 0L) mergedCookies.remove(name)
                    else mergedCookies[name] = cookiePair.substringAfter('=').trim()
                }
            }
            sessionManager.saveCookies(mergedCookies.entries.joinToString("; ") { (name, value) -> "$name=$value" })
        }

        response
    }

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    suspend fun refreshAuthToken(): Result<AuthTokenResponse> = withContext(Dispatchers.IO) {
        refreshMutex.withLock {
            try {
                val refreshToken = sessionManager.getRefreshToken()
                val payloadMap = mutableMapOf<String, String>()
                if (!refreshToken.isNullOrBlank()) {
                    payloadMap["refresh_token"] = refreshToken
                }

                val body = gson.toJson(payloadMap).toRequestBody(jsonMediaType)
                val requestBuilder = Request.Builder()
                    .url("$API_BASE_URL/auth/refresh")
                    .post(body)
                    .header("Accept", "application/json")

                val bearerToken = sessionManager.getAuthToken()
                if (!bearerToken.isNullOrBlank()) {
                    requestBuilder.header("Authorization", "Bearer $bearerToken")
                }

                val response = httpClient.newCall(requestBuilder.build()).execute()
                val responseBody = response.body?.string() ?: ""

                if (response.isSuccessful) {
                    val parsed = gson.fromJson(responseBody, AuthTokenResponse::class.java)
                    sessionManager.saveAuthTokens(parsed.token, parsed.refreshToken, parsed.expiresAt)
                    sessionManager.saveUserProfile(responseBody)
                    Log.i(TAG, "Auth session refreshed successfully")
                    Result.success(parsed)
                } else {
                    Log.w(TAG, "Auth refresh failed with code ${response.code}")
                    Result.failure(ApiException(response.code, responseBody))
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error refreshing auth token: ${e.message}")
                Result.failure(e)
            }
        }
    }

    suspend fun enableLocation(
        latitude: Double,
        longitude: Double,
        accuracy: Float?,
        observedAt: String,
        speed: Float?,
        bearing: Float?,
        deviceInfo: String,
        altitude: Double?,
        trackingSessionId: String
    ): Result<LocationApiResponse> = withContext(Dispatchers.IO) {
        val payload = LocationUploadPayload(latitude, longitude, accuracy, observedAt, speed, bearing, deviceInfo, altitude, trackingSessionId)
        executeWithTokenRetry { postJson("$API_BASE_URL/location/enable", payload) }
    }

    suspend fun updateLocation(
        latitude: Double,
        longitude: Double,
        accuracy: Float?,
        observedAt: String,
        speed: Float?,
        bearing: Float?,
        deviceInfo: String,
        altitude: Double?,
        trackingSessionId: String
    ): Result<LocationApiResponse> = withContext(Dispatchers.IO) {
        val payload = LocationUploadPayload(latitude, longitude, accuracy, observedAt, speed, bearing, deviceInfo, altitude, trackingSessionId)
        executeWithTokenRetry { postJson("$API_BASE_URL/location/update", payload) }
    }

    suspend fun heartbeat(): Result<LocationApiResponse> = withContext(Dispatchers.IO) {
        executeWithTokenRetry { postJson("$API_BASE_URL/location/heartbeat", emptyMap<String, String>()) }
    }

    suspend fun disableLocation(): Result<LocationApiResponse> = withContext(Dispatchers.IO) {
        executeWithTokenRetry { postJson("$API_BASE_URL/location/disable", emptyMap<String, String>()) }
    }

    suspend fun getMe(): Result<AuthMeResponse> = withContext(Dispatchers.IO) {
        executeWithTokenRetry {
            try {
                val request = Request.Builder()
                    .url("$API_BASE_URL/auth/me?issue_token=1")
                    .get()
                    .build()

                val response = httpClient.newCall(request).execute()
                val body = response.body?.string() ?: ""

                if (response.isSuccessful) {
                    val authMe = gson.fromJson(body, AuthMeResponse::class.java)
                    if (!authMe.token.isNullOrBlank()) {
                        sessionManager.saveAuthTokens(authMe.token, authMe.refreshToken, authMe.expiresAt)
                    }
                    sessionManager.saveUserProfile(body)
                    Result.success(authMe)
                } else {
                    Result.failure(ApiException(response.code, body))
                }
            } catch (e: Exception) {
                Log.e(TAG, "getMe error: ${e.message}")
                Result.failure(e)
            }
        }
    }

    suspend fun fetchLiveLocations(): Result<List<LiveMarker>> = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("$API_BASE_URL/locations/live")
                .get()
                .build()

            val response = httpClient.newCall(request).execute()
            val body = response.body?.string() ?: ""

            if (response.isSuccessful) {
                val parsed = gson.fromJson(body, LiveLocationsListResponse::class.java)
                Result.success(parsed.locations)
            } else {
                Result.failure(ApiException(response.code, body))
            }
        } catch (e: Exception) {
            Log.e(TAG, "fetchLiveLocations error: ${e.message}")
            Result.failure(e)
        }
    }

    private suspend fun <T> executeWithTokenRetry(block: suspend () -> Result<T>): Result<T> {
        val firstAttempt = block()
        if (firstAttempt.isFailure) {
            val exception = firstAttempt.exceptionOrNull()
            if (exception is ApiException && (exception.code == 401 || exception.code == 419)) {
                // If token or session expired, attempt refresh
                val refreshResult = refreshAuthToken()
                if (refreshResult.isSuccess) {
                    return block()
                }
            }
        }
        return firstAttempt
    }

    private fun postJson(url: String, data: Any): Result<LocationApiResponse> {
        return try {
            val jsonString = gson.toJson(data)
            val requestBody = jsonString.toRequestBody(jsonMediaType)
            val requestId = UUID.randomUUID().toString()
            val request = Request.Builder()
                .url(url)
                .post(requestBody)
                .header("X-Request-ID", requestId)
                .build()

            val startedAt = System.currentTimeMillis()
            val payloadFields: List<String> = if (data is LocationUploadPayload) {
                listOf("latitude", "longitude", "accuracy", "observed_at", "speed", "bearing", "device_info", "altitude", "tracking_session_id")
            } else emptyList()
            RemoteDiagnosticAgent.record("api.request_started", mapOf(
                "endpoint" to url.substringAfter(API_BASE_URL), "method" to "POST", "request_id" to requestId,
                "payload_fields" to payloadFields,
            ))
            val response = httpClient.newCall(request).execute()
            val responseBody = response.body?.string() ?: ""
            val responseMillis = System.currentTimeMillis() - startedAt
            val safeResponse = responseBody.replace(Regex("(?i)(bearer\\s+|token[=: ]+|cookie[=: ]+|password[=: ]+)[^\\s,;\"}]+"), "$1[redacted]").take(1200)
            RemoteDiagnosticAgent.record("api.response", mapOf("endpoint" to url.substringAfter(API_BASE_URL), "method" to "POST", "request_id" to requestId, "status" to response.code, "duration_ms" to responseMillis, "response_body" to safeResponse))

            if (response.isSuccessful) {
                val parsed = try {
                    gson.fromJson(responseBody, LocationApiResponse::class.java)
                } catch (e: Exception) {
                    null
                }
                if (url.endsWith("/location/enable") || url.endsWith("/location/update") || url.endsWith("/location/heartbeat")) {
                    if (parsed?.sharingEnabled != true || parsed.receivedAt.isNullOrBlank()) {
                        return Result.failure(ApiException(
                            response.code,
                            "{\"message\":\"Server response did not confirm persisted location state.\"}",
                            requestId,
                            response.header("Retry-After")
                        ))
                    }
                }
                Result.success((parsed ?: LocationApiResponse()).copy(httpStatus = response.code, responseMillis = responseMillis))
            } else {
                Result.failure(ApiException(
                    response.code,
                    responseBody,
                    requestId,
                    response.header("Retry-After")
                ))
            }
        } catch (e: Exception) {
            Log.e(TAG, "POST $url error: ${e.message}")
            RemoteDiagnosticAgent.record("api.network_error", mapOf("endpoint" to url.substringAfter(API_BASE_URL), "method" to "POST", "category" to if (e is java.net.SocketTimeoutException) "timeout" else "network", "message" to (e.message ?: "request failed").take(200)))
            Result.failure(e)
        }
    }

    companion object {
        private const val TAG = "ApiClient"
        const val BASE_ORIGIN = "https://vahanspot.in"
        const val API_BASE_URL = "https://vahanspot.in/api/v1"
    }
}

class ApiException(
    val code: Int,
    val responseBody: String,
    val requestId: String? = null,
    val retryAfter: String? = null
) : Exception("API Error $code") {
    /** Safe to show in diagnostics: strips values and limits arbitrary server error text. */
    fun sanitizedSummary(): String {
        val parsed = runCatching { Gson().fromJson(responseBody, com.google.gson.JsonObject::class.java) }.getOrNull()
        val message = parsed?.get("message")?.takeIf { it.isJsonPrimitive }?.asString
            ?.replace(Regex("[\\r\\n\\t]+"), " ")?.take(160)
        val fields = parsed?.getAsJsonObject("errors")?.keySet()?.joinToString(",")?.take(160)
        val fieldMessages = parsed?.getAsJsonObject("errors")?.entrySet()?.joinToString("; ") { (field, messages) ->
            val safeMessages = if (messages.isJsonArray) messages.asJsonArray.mapNotNull { item ->
                item.takeIf { it.isJsonPrimitive }?.asString?.replace(Regex("[\\r\\n\\t]+"), " ")?.take(120)
            }.joinToString(", ") else "invalid"
            "$field: $safeMessages"
        }?.take(300)
        return buildString {
            append("HTTP ").append(code)
            requestId?.let { append(" request=").append(it) }
            if (!fields.isNullOrBlank()) append(" fields=").append(fields)
            if (!fieldMessages.isNullOrBlank()) append(" errors=").append(fieldMessages)
            if (!message.isNullOrBlank()) append(" message=").append(message)
            if (fields.isNullOrBlank() && message.isNullOrBlank() && responseBody.isNotBlank()) {
                append(" body=").append(responseBody.replace(Regex("[\\r\\n\\t]+"), " ").take(160))
            }
        }
    }
}
