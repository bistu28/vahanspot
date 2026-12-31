package cloud.gearrent.vahanspot.bridge

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import cloud.gearrent.vahanspot.VahanSpotApplication
import cloud.gearrent.vahanspot.service.LocationTrackingService
import cloud.gearrent.vahanspot.service.TrackingDiagnostics
import cloud.gearrent.vahanspot.ui.BatteryOptimizationHelper
import cloud.gearrent.vahanspot.ui.MainActivity
import cloud.gearrent.vahanspot.ui.PermissionHelper
import com.google.gson.Gson
import com.google.gson.JsonObject

class VahanSpotJsBridge(
    private val activity: MainActivity,
    private val webView: WebView
) {

    private val gson = Gson()
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun isNativeApp(): Boolean {
        return true
    }

    @JavascriptInterface
    fun isTrackingActive(): Boolean {
        return LocationTrackingService.isRunning()
    }

    @JavascriptInterface
    fun openDiagnostics() {
        TrackingDiagnostics.recordUserAction(activity, "diagnostics.open")
        mainHandler.post { activity.openDiagnostics() }
    }

    @JavascriptInterface
    fun recordDiagnosticEvent(action: String) {
        TrackingDiagnostics.recordUserAction(activity, action)
    }

    @JavascriptInterface
    fun startTracking(): Boolean {
        Log.i(TAG, "JS Bridge startTracking called")
        TrackingDiagnostics.recordUserAction(activity, "sharing.start_tapped")
        mainHandler.post {
            activity.startTrackingRequestedFromWeb()
        }
        return true
    }

    @JavascriptInterface
    fun stopTracking(): Boolean {
        Log.i(TAG, "JS Bridge stopTracking called")
        TrackingDiagnostics.recordUserAction(activity, "sharing.stop_tapped")
        mainHandler.post {
            activity.stopTrackingRequestedFromWeb()
        }
        return true
    }

    @JavascriptInterface
    fun getPermissionStatus(): String {
        val permissions = PermissionHelper.getPermissionStatusSummary(activity)
        val json = JsonObject().apply {
            addProperty("has_all", PermissionHelper.hasAllTrackingPermissions(activity))
            addProperty("fine_location", permissions["fine_location"] ?: false)
            addProperty("coarse_location", permissions["coarse_location"] ?: false)
            addProperty("background_location", permissions["background_location"] ?: false)
            addProperty("notifications", permissions["notifications"] ?: false)
            addProperty("overlay", permissions["overlay"] ?: false)
            addProperty("battery_unrestricted", BatteryOptimizationHelper.isIgnoringBatteryOptimizations(activity))
        }
        return json.toString()
    }

    @JavascriptInterface
    fun requestOverlayPermission() {
        Log.i(TAG, "JS Bridge requestOverlayPermission called")
        mainHandler.post {
            PermissionHelper.requestOverlayPermission(activity)
        }
    }

    @JavascriptInterface
    fun requestPermissions() {
        Log.i(TAG, "JS Bridge requestPermissions called")
        mainHandler.post {
            activity.showPermissionOnboardingDialog()
        }
    }

    @JavascriptInterface
    fun openBatterySettings() {
        Log.i(TAG, "JS Bridge openBatterySettings called")
        mainHandler.post {
            BatteryOptimizationHelper.openManufacturerAutostartSettings(activity)
        }
    }

    // --- Authentication Persistence Bridge ---

    @JavascriptInterface
    fun getStoredAuthToken(): String? {
        val app = activity.applicationContext as VahanSpotApplication
        return app.authSessionManager.getAuthToken()
    }

    @JavascriptInterface
    fun getStoredRefreshToken(): String? {
        val app = activity.applicationContext as VahanSpotApplication
        return app.authSessionManager.getRefreshToken()
    }

    @JavascriptInterface
    fun getStoredAccount(): String? {
        val app = activity.applicationContext as VahanSpotApplication
        return app.authSessionManager.getUserProfileJson()
    }

    @JavascriptInterface
    fun isUserLoggedIn(): Boolean {
        val app = activity.applicationContext as VahanSpotApplication
        return app.authSessionManager.isUserLoggedIn()
    }

    @JavascriptInterface
    fun saveAuthSession(token: String?, refreshToken: String?, accountJson: String?) {
        Log.i(TAG, "JS Bridge saveAuthSession called")
        val app = activity.applicationContext as VahanSpotApplication
        if (!token.isNullOrBlank()) {
            app.authSessionManager.saveAuthTokens(token, refreshToken)
        }
        if (!accountJson.isNullOrBlank()) {
            app.authSessionManager.saveUserProfile(accountJson)
        }
    }

    @JavascriptInterface
    fun syncAuthSession(accountJson: String?) {
        Log.d(TAG, "JS Bridge syncAuthSession called")
        if (!accountJson.isNullOrBlank()) {
            val app = activity.applicationContext as VahanSpotApplication
            app.authSessionManager.saveUserProfile(accountJson)
        }
    }

    @JavascriptInterface
    fun clearAuthSession() {
        Log.i(TAG, "JS Bridge clearAuthSession called")
        val app = activity.applicationContext as VahanSpotApplication
        app.authSessionManager.clearSession()
    }

    @JavascriptInterface
    fun onUserLogout() {
        Log.i(TAG, "JS Bridge onUserLogout called")
        mainHandler.post {
            activity.handleLogout()
        }
    }

    @JavascriptInterface
    fun getDeviceInfo(): String {
        val info = JsonObject().apply {
            addProperty("platform", "android")
            addProperty("os_version", Build.VERSION.RELEASE)
            addProperty("sdk_int", Build.VERSION.SDK_INT)
            addProperty("manufacturer", Build.MANUFACTURER)
            addProperty("model", Build.MODEL)
            addProperty("app_version", cloud.gearrent.vahanspot.BuildConfig.VERSION_NAME)
        }
        return info.toString()
    }

    // --- Dispatches from Native to WebView ---

    fun dispatchAuthRestored(token: String, accountJson: String) {
        mainHandler.post {
            val escapedToken = token.replace("'", "\\'")
            val escapedAccount = accountJson.replace("'", "\\'")
            val script = """
                (function() {
                    try {
                        var account = JSON.parse('$escapedAccount');
                        window.dispatchEvent(new CustomEvent('vahanspot:authRestored', { detail: { token: '$escapedToken', account: account } }));
                    } catch(e) { console.error('Error dispatching auth restore', e); }
                })();
            """.trimIndent()
            webView.evaluateJavascript(script, null)
        }
    }

    fun dispatchTrackingState(isActive: Boolean, sharingEnabled: Boolean = isActive) {
        mainHandler.post {
            val script = """
                (function() {
                    try {
                        window.dispatchEvent(new CustomEvent('vahanspot:trackingChanged', { detail: { active: $isActive, sharingEnabled: $sharingEnabled } }));
                        if (typeof window.onNativeTrackingChanged === 'function') {
                            window.onNativeTrackingChanged($isActive);
                        }
                    } catch(e) { console.error('Error dispatching tracking state', e); }
                })();
            """.trimIndent()
            webView.evaluateJavascript(script, null)
        }
    }

    fun dispatchLocationUpdate(markerJson: String) {
        mainHandler.post {
            val escapedJson = markerJson.replace("'", "\\'")
            val script = """
                (function() {
                    try {
                        var marker = JSON.parse('$escapedJson');
                        window.dispatchEvent(new CustomEvent('vahanspot:locationUpdate', { detail: marker }));
                        if (typeof window.onNativeLocationUpdate === 'function') {
                            window.onNativeLocationUpdate(marker);
                        }
                    } catch(e) { console.error('Error dispatching live marker', e); }
                })();
            """.trimIndent()
            webView.evaluateJavascript(script, null)
        }
    }

    fun dispatchPermissionChanged() {
        mainHandler.post {
            val status = getPermissionStatus()
            val script = """
                (function() {
                    try {
                        var status = JSON.parse('$status');
                        window.dispatchEvent(new CustomEvent('vahanspot:permissionChanged', { detail: status }));
                    } catch(e) {}
                })();
            """.trimIndent()
            webView.evaluateJavascript(script, null)
        }
    }

    companion object {
        private const val TAG = "VahanSpotJsBridge"
        const val BRIDGE_NAME = "AndroidBridge"
        const val BRIDGE_ALIAS = "AndroidGPS"
    }
}
