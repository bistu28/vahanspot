package cloud.gearrent.vahanspot.storage

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import android.webkit.CookieManager
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import cloud.gearrent.vahanspot.network.model.UserAccount
import com.google.gson.Gson
import com.google.gson.JsonObject
import java.net.URLDecoder
import java.util.UUID

class AuthSessionManager(private val context: Context) {

    private val gson = Gson()
    private val prefs: SharedPreferences by lazy {
        try {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()

            EncryptedSharedPreferences.create(
                context,
                PREF_FILE_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to create EncryptedSharedPreferences, falling back to private prefs", e)
            context.getSharedPreferences(FALLBACK_PREF_FILE_NAME, Context.MODE_PRIVATE)
        }
    }

    // --- Authentication Tokens ---

    fun saveAuthTokens(token: String?, refreshToken: String?, expiresAt: String? = null) {
        prefs.edit().apply {
            if (!token.isNullOrBlank()) {
                putString(KEY_AUTH_TOKEN, token)
            }
            if (!refreshToken.isNullOrBlank()) {
                putString(KEY_REFRESH_TOKEN, refreshToken)
            }
            if (!expiresAt.isNullOrBlank()) {
                putString(KEY_TOKEN_EXPIRES_AT, expiresAt)
            }
            apply()
        }
    }

    fun getAuthToken(): String? = prefs.getString(KEY_AUTH_TOKEN, null)

    fun getRefreshToken(): String? = prefs.getString(KEY_REFRESH_TOKEN, null)

    fun getTokenExpiresAt(): String? = prefs.getString(KEY_TOKEN_EXPIRES_AT, null)

    fun saveDiagnosticSession(deviceId: String, token: String, sessionId: String, expiresAt: String, coordinatesAllowed: Boolean) {
        prefs.edit().putString("diagnostic_device_id", deviceId).putString("diagnostic_device_token", token)
            .putString("diagnostic_session_id", sessionId).putString("diagnostic_expires_at", expiresAt)
            .putBoolean("diagnostic_coordinates_allowed", coordinatesAllowed).apply()
    }
    fun diagnosticDeviceId(): String? = prefs.getString("diagnostic_device_id", null)
    fun diagnosticToken(): String? = prefs.getString("diagnostic_device_token", null)
    fun diagnosticSessionId(): String? = prefs.getString("diagnostic_session_id", null)
    fun diagnosticCoordinatesAllowed(): Boolean = prefs.getBoolean("diagnostic_coordinates_allowed", false)
    fun clearDiagnosticSession() { prefs.edit().remove("diagnostic_device_id").remove("diagnostic_device_token").remove("diagnostic_session_id").remove("diagnostic_expires_at").remove("diagnostic_coordinates_allowed").apply() }

    // --- Authentication Cookies & WebView Sync ---

    fun saveCookies(cookieString: String?) {
        if (cookieString.isNullOrBlank()) return
        val normalizedCookies = CookieHeader.normalize(cookieString)
        if (normalizedCookies.isBlank()) return

        // Guard against overwriting an authenticated session with an unauthenticated guest cookie
        val existingCookies = prefs.getString(KEY_COOKIES, null)
        val hasSessionMarker = CookieHeader.hasSessionCookie(normalizedCookies)
        if (!hasSessionMarker && !existingCookies.isNullOrBlank() && CookieHeader.hasSessionCookie(existingCookies)) {
            Log.d(TAG, "Preserving existing authenticated session cookie; ignored unauthenticated cookie string")
            return
        }

        prefs.edit().putString(KEY_COOKIES, normalizedCookies).apply()

        // Extract XSRF-TOKEN specifically for request headers
        extractXsrfToken(normalizedCookies)?.let { token ->
            prefs.edit().putString(KEY_XSRF_TOKEN, token).apply()
        }
    }

    fun getCookies(): String {
        val currentCookies = try {
            CookieManager.getInstance().getCookie(BASE_URL)
        } catch (e: Exception) {
            null
        }

        if (!currentCookies.isNullOrBlank()) {
            val hasSessionMarker = CookieHeader.hasSessionCookie(currentCookies)
            if (hasSessionMarker) {
                val normalizedCookies = CookieHeader.normalize(currentCookies)
                saveCookies(normalizedCookies)
                return normalizedCookies
            }
        }

        val savedCookies = prefs.getString(KEY_COOKIES, "") ?: ""
        val normalizedCookies = CookieHeader.normalize(savedCookies)
        if (normalizedCookies != savedCookies) {
            prefs.edit().putString(KEY_COOKIES, normalizedCookies).apply()
            extractXsrfToken(normalizedCookies)?.let { token ->
                prefs.edit().putString(KEY_XSRF_TOKEN, token).apply()
            }
        }
        return normalizedCookies
    }

    /** Only the cookies Sanctum needs should be sent on native API calls. */
    fun getSanctumCookieHeader(): String = CookieHeader.sanctumOnly(getCookies())

    fun getXsrfToken(): String? {
        val currentCookies = getCookies()
        val token = extractXsrfToken(currentCookies)
        if (!token.isNullOrBlank()) {
            return token
        }
        return prefs.getString(KEY_XSRF_TOKEN, null)
    }

    fun restoreCookiesToWebView(targetUrl: String = BASE_URL) {
        val stored = prefs.getString(KEY_COOKIES, null)
        if (stored.isNullOrBlank()) return
        val saved = CookieHeader.normalize(stored)
        if (saved.isBlank()) return
        if (saved != stored) prefs.edit().putString(KEY_COOKIES, saved).apply()

        try {
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)

            val parts = saved.split(";")
            for (part in parts) {
                val trimmed = part.trim()
                if (trimmed.isNotEmpty()) {
                    cookieManager.setCookie(targetUrl, "$trimmed; path=/; secure")
                }
            }
            cookieManager.flush()
            Log.d(TAG, "Restored secure cookies into WebView CookieManager")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to restore cookies to WebView: ${e.message}")
        }
    }

    private fun extractXsrfToken(cookieString: String?): String? {
        if (cookieString.isNullOrBlank()) return null
        val parts = cookieString.split(";")
        for (part in parts) {
            val trimmed = part.trim()
            if (trimmed.startsWith("XSRF-TOKEN=")) {
                val rawValue = trimmed.substring("XSRF-TOKEN=".length)
                return try {
                    URLDecoder.decode(rawValue, "UTF-8")
                } catch (e: Exception) {
                    rawValue
                }
            }
        }
        return null
    }

    // --- User Profile ---

    fun saveUserProfile(jsonString: String) {
        try {
            val jsonObj = gson.fromJson(jsonString, JsonObject::class.java)
            val userObj = if (jsonObj.has("account")) jsonObj.getAsJsonObject("account") else jsonObj

            // Extract tokens if bundled with user profile
            val token = when {
                jsonObj.has("token") -> jsonObj.get("token").asString
                userObj.has("token") -> userObj.get("token").asString
                else -> null
            }
            val refreshToken = when {
                jsonObj.has("refresh_token") -> jsonObj.get("refresh_token").asString
                userObj.has("refresh_token") -> userObj.get("refresh_token").asString
                else -> null
            }
            val expiresAt = when {
                jsonObj.has("expires_at") -> jsonObj.get("expires_at").asString
                userObj.has("expires_at") -> userObj.get("expires_at").asString
                else -> null
            }
            if (!token.isNullOrBlank()) {
                saveAuthTokens(token, refreshToken, expiresAt)
            }

            prefs.edit().apply {
                putString(KEY_USER_PROFILE, userObj.toString())
                if (userObj.has("id")) putString(KEY_USER_ID, userObj.get("id").asString)
                if (userObj.has("role")) putString(KEY_USER_ROLE, userObj.get("role").asString)
                if (userObj.has("name")) putString(KEY_USER_NAME, userObj.get("name").asString)
                if (userObj.has("sharing_enabled")) putBoolean(KEY_SHARING_ENABLED, userObj.get("sharing_enabled").asBoolean)
                apply()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error saving user profile: ${e.message}")
        }
    }

    fun getUserAccount(): UserAccount? {
        val json = getUserProfileJson() ?: return null
        return try {
            gson.fromJson(json, UserAccount::class.java)
        } catch (e: Exception) {
            null
        }
    }

    fun getUserId(): String? = prefs.getString(KEY_USER_ID, null)

    fun getUserRole(): String? = prefs.getString(KEY_USER_ROLE, null)

    fun getUserName(): String? = prefs.getString(KEY_USER_NAME, null)

    fun getUserProfileJson(): String? = prefs.getString(KEY_USER_PROFILE, null)

    fun isUserLoggedIn(): Boolean {
        val hasToken = !getAuthToken().isNullOrBlank()
        val hasUserId = !getUserId().isNullOrBlank()
        val cookies = getCookies()
        val hasSessionCookie = CookieHeader.hasSessionCookie(cookies)
        return hasToken || (hasUserId && hasSessionCookie)
    }

    // --- Tracking State ---

    fun setTrackingRequested(requested: Boolean) {
        prefs.edit().putBoolean(KEY_TRACKING_REQUESTED, requested).apply()
    }

    fun isTrackingRequested(): Boolean = prefs.getBoolean(KEY_TRACKING_REQUESTED, false)

    fun setBackendSharingEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_SHARING_ENABLED, enabled).apply()
    }

    fun isBackendSharingEnabled(): Boolean = prefs.getBoolean(KEY_SHARING_ENABLED, false)

    fun setPendingDisable(pending: Boolean) {
        prefs.edit().putBoolean(KEY_PENDING_DISABLE, pending).apply()
    }

    fun isPendingDisable(): Boolean = prefs.getBoolean(KEY_PENDING_DISABLE, false)

    @Synchronized
    fun getOrCreateTrackingSessionId(ownerId: String): String {
        val currentOwner = prefs.getString(KEY_TRACKING_SESSION_OWNER, null)
        val currentSession = prefs.getString(KEY_TRACKING_SESSION_ID, null)
        if (currentOwner == ownerId && !currentSession.isNullOrBlank()) return currentSession
        val sessionId = UUID.randomUUID().toString()
        prefs.edit()
            .putString(KEY_TRACKING_SESSION_OWNER, ownerId)
            .putString(KEY_TRACKING_SESSION_ID, sessionId)
            .apply()
        return sessionId
    }

    fun clearTrackingSessionId() {
        prefs.edit().remove(KEY_TRACKING_SESSION_OWNER).remove(KEY_TRACKING_SESSION_ID).apply()
    }

    fun saveLastKnownPosition(latitude: Double, longitude: Double, observedAt: String) {
        prefs.edit()
            .putString(KEY_LAST_LAT_EXACT, latitude.toString())
            .putString(KEY_LAST_LNG_EXACT, longitude.toString())
            .putString(KEY_LAST_OBSERVED_AT, observedAt)
            .apply()
    }

    fun getLastKnownLatitude(): Double = prefs.getString(KEY_LAST_LAT_EXACT, null)?.toDoubleOrNull()
        ?: prefs.getFloat(KEY_LAST_LAT, 0f).toDouble()

    fun getLastKnownLongitude(): Double = prefs.getString(KEY_LAST_LNG_EXACT, null)?.toDoubleOrNull()
        ?: prefs.getFloat(KEY_LAST_LNG, 0f).toDouble()

    fun getLastKnownObservedAt(): String? = prefs.getString(KEY_LAST_OBSERVED_AT, null)

    fun clearSession() {
        prefs.edit()
            .remove(KEY_AUTH_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_TOKEN_EXPIRES_AT)
            .remove(KEY_COOKIES)
            .remove(KEY_XSRF_TOKEN)
            .remove(KEY_USER_PROFILE)
            .remove(KEY_USER_ID)
            .remove(KEY_USER_ROLE)
            .remove(KEY_USER_NAME)
            .remove(KEY_SHARING_ENABLED)
            .remove(KEY_PENDING_DISABLE)
            .remove(KEY_TRACKING_SESSION_OWNER)
            .remove(KEY_TRACKING_SESSION_ID)
            .putBoolean(KEY_TRACKING_REQUESTED, false)
            .apply()

        try {
            val cookieManager = CookieManager.getInstance()
            cookieManager.removeAllCookies(null)
            cookieManager.flush()
        } catch (e: Exception) {
            Log.e(TAG, "Error removing cookies: ${e.message}")
        }
    }

    companion object {
        private const val TAG = "AuthSessionManager"
        private const val PREF_FILE_NAME = "vahanspot_secure_prefs"
        private const val FALLBACK_PREF_FILE_NAME = "vahanspot_prefs"
        private const val BASE_URL = "https://vahanspot.in"

        private const val KEY_AUTH_TOKEN = "auth_bearer_token"
        private const val KEY_REFRESH_TOKEN = "auth_refresh_token"
        private const val KEY_TOKEN_EXPIRES_AT = "auth_token_expires_at"
        private const val KEY_COOKIES = "auth_cookies"
        private const val KEY_XSRF_TOKEN = "xsrf_token"
        private const val KEY_USER_PROFILE = "user_profile_json"
        private const val KEY_USER_ID = "user_public_id"
        private const val KEY_USER_ROLE = "user_role"
        private const val KEY_USER_NAME = "user_name"
        private const val KEY_SHARING_ENABLED = "sharing_enabled"
        private const val KEY_TRACKING_REQUESTED = "tracking_requested"
        private const val KEY_PENDING_DISABLE = "pending_location_disable"
        private const val KEY_TRACKING_SESSION_OWNER = "tracking_session_owner"
        private const val KEY_TRACKING_SESSION_ID = "tracking_session_id"
        private const val KEY_LAST_LAT_EXACT = "last_latitude_exact"
        private const val KEY_LAST_LNG_EXACT = "last_longitude_exact"
        private const val KEY_LAST_LAT = "last_latitude"
        private const val KEY_LAST_LNG = "last_longitude"
        private const val KEY_LAST_OBSERVED_AT = "last_observed_at"
    }
}

/** Cookie header canonicalization shared with unit tests. */
internal object CookieHeader {
    private val sanctumCookieNames = setOf(
        "xsrf-token",
        "vahanspot-session",
        "vahanspot_session",
        "laravel_session"
    )

    /** Collapse duplicate pairs, keeping the newest value appended by old app versions. */
    fun normalize(cookieString: String): String {
        val cookies = linkedMapOf<String, String>()
        cookieString.split(';').forEach { rawPair ->
            val pair = rawPair.trim()
            val separator = pair.indexOf('=')
            if (separator <= 0) return@forEach
            val name = pair.substring(0, separator).trim()
            val value = pair.substring(separator + 1).trim()
            if (name.isNotBlank() && name.all { it.isLetterOrDigit() || it in "!#$%&'*+-.^_`|~" }) {
                cookies[name] = value
            }
        }
        return cookies.entries.joinToString("; ") { (name, value) -> "$name=$value" }
    }

    fun hasSessionCookie(cookieString: String): Boolean = cookieString.split(';').any { rawPair ->
        when (rawPair.substringBefore('=').trim().lowercase()) {
            "vahanspot-session", "vahanspot_session", "laravel_session" -> true
            else -> false
        }
    }

    fun sanctumOnly(cookieString: String): String = normalize(cookieString)
        .split(';')
        .map(String::trim)
        .filter { pair -> pair.substringBefore('=').trim().lowercase() in sanctumCookieNames }
        .joinToString("; ")
}
