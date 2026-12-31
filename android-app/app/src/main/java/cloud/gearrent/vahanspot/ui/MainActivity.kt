package cloud.gearrent.vahanspot.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import cloud.gearrent.vahanspot.R
import cloud.gearrent.vahanspot.VahanSpotApplication
import cloud.gearrent.vahanspot.bridge.VahanSpotJsBridge
import cloud.gearrent.vahanspot.databinding.ActivityMainBinding
import cloud.gearrent.vahanspot.databinding.DialogPermissionExplanationBinding
import cloud.gearrent.vahanspot.network.RealtimeLocationListener
import cloud.gearrent.vahanspot.network.model.LiveMarker
import cloud.gearrent.vahanspot.network.model.LiveMarkerRemoved
import cloud.gearrent.vahanspot.service.LocationTrackingService
import cloud.gearrent.vahanspot.service.TrackingDiagnostics
import com.google.gson.Gson

class MainActivity : AppCompatActivity(), RealtimeLocationListener {

    private lateinit var binding: ActivityMainBinding
    private lateinit var jsBridge: VahanSpotJsBridge
    private val gson = Gson()

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingTrackingStart = false
    private var awaitingBackgroundSettings = false
    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val data = result.data
            val results: Array<Uri>? = when {
                data?.data != null -> arrayOf(data.data!!)
                data?.clipData != null -> {
                    val count = data.clipData!!.itemCount
                    Array(count) { i -> data.clipData!!.getItemAt(i).uri }
                }
                else -> null
            }
            fileUploadCallback?.onReceiveValue(results)
        } else {
            fileUploadCallback?.onReceiveValue(null)
        }
        fileUploadCallback = null
    }

    private val trackingStateListener: (Boolean) -> Unit = { isTracking ->
        runOnUiThread {
            updateTrackingBanner(isTracking)
            val app = applicationContext as VahanSpotApplication
            jsBridge.dispatchTrackingState(isTracking, app.authSessionManager.isBackendSharingEnabled())
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        TrackingDiagnostics.recordEventSafely(this, if (savedInstanceState == null) "App process launched" else "Activity recreated")
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setupWebView()
        setupListeners()
        setupBackNavigation()

        // Load the web platform
        loadHomeUrl()
        maybeRequestLocationPermissionOnFirstLaunch()
    }

    override fun onResume() {
        super.onResume()
        if (::binding.isInitialized) binding.webView.onResume()
        TrackingDiagnostics.recordEventSafely(this, "App foregrounded")
        recordPermissionChanges()
        if (awaitingBackgroundSettings) {
            awaitingBackgroundSettings = false
            if (PermissionHelper.hasBackgroundLocationPermission(this)) {
                continueTrackingStartOrRequestPermissions()
            } else {
                pendingTrackingStart = false
                Toast.makeText(this, getString(R.string.permission_declined_toast), Toast.LENGTH_LONG).show()
            }
        } else if (pendingTrackingStart && PermissionHelper.hasRequiredTrackingPermissions(this)) {
            startPendingTracking()
        }
        if (LocationTrackingService.isRunning() && FloatingBubbleService.isEnabled(this) && PermissionHelper.canDrawOverlays(this)) {
            val app = applicationContext as VahanSpotApplication
            FloatingBubbleService.start(this, isLive = app.authSessionManager.isBackendSharingEnabled())
        }
        if (::jsBridge.isInitialized) jsBridge.dispatchPermissionChanged()
    }

    override fun onStart() {
        super.onStart()
        LocationTrackingService.addStateListener(trackingStateListener)
        LocationTrackingService.addRealtimeListener(this)
        updateTrackingBanner(LocationTrackingService.isRunning())
    }

    override fun onStop() {
        TrackingDiagnostics.recordEventSafely(this, "Main activity stopped")
        LocationTrackingService.removeStateListener(trackingStateListener)
        LocationTrackingService.removeRealtimeListener(this)
        super.onStop()
    }

    override fun onPause() {
        TrackingDiagnostics.recordEventSafely(this, "Main activity paused")
        if (::binding.isInitialized) binding.webView.onPause()
        super.onPause()
    }

    override fun onUserLeaveHint() {
        TrackingDiagnostics.recordUserAction(this, "app.home_or_app_switch")
        super.onUserLeaveHint()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val webView = binding.webView
        jsBridge = VahanSpotJsBridge(this, webView)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.setGeolocationEnabled(true)
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.userAgentString = "${settings.userAgentString} VahanSpotAndroid/1.1"

        // Secure Cookie Handling & Pre-flight session restoration
        val app = applicationContext as VahanSpotApplication
        app.authSessionManager.restoreCookiesToWebView(BASE_URL)
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, false)
        cookieManager.flush()

        // Expose JavaScript Bridge
        webView.addJavascriptInterface(jsBridge, VahanSpotJsBridge.BRIDGE_NAME)
        webView.addJavascriptInterface(jsBridge, VahanSpotJsBridge.BRIDGE_ALIAS)

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress < 100) {
                    binding.progressBar.visibility = View.VISIBLE
                    binding.progressBar.progress = newProgress
                } else {
                    binding.progressBar.visibility = View.GONE
                }
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                if (origin?.contains("vahanspot.in") == true &&
                    PermissionHelper.hasLocationPermissions(this@MainActivity)
                ) {
                    callback?.invoke(origin, true, false)
                } else {
                    callback?.invoke(origin, false, false)
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback

                val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "*/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                }

                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (e: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                val uri = Uri.parse(url)

                when (uri.scheme) {
                    "tel", "mailto", "sms", "geo" -> {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (e: Exception) {
                            Toast.makeText(this@MainActivity, "No app found to handle this link", Toast.LENGTH_SHORT).show()
                        }
                        return true
                    }
                }

                return if (uri.host?.endsWith("vahanspot.in") == true) {
                    false
                } else {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (e: Exception) {
                        // ignore
                    }
                    true
                }
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                TrackingDiagnostics.recordEventSafely(this@MainActivity, "Web page load started")
                binding.layoutError.visibility = View.GONE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                TrackingDiagnostics.recordEventSafely(this@MainActivity, "Web page load completed")
                installWebInteractionDiagnostics(view)

                val cookieMgr = CookieManager.getInstance()
                cookieMgr.flush()
                val currentCookies = cookieMgr.getCookie(BASE_URL)
                app.authSessionManager.saveCookies(currentCookies)

                // Dispatch restored auth session if available in secure Keystore storage
                val token = app.authSessionManager.getAuthToken()
                val accountJson = app.authSessionManager.getUserProfileJson()
                if (!token.isNullOrBlank() && !accountJson.isNullOrBlank()) {
                    jsBridge.dispatchAuthRestored(token, accountJson)
                }

                // Dispatch current tracking state and native presence to WebView
                jsBridge.dispatchTrackingState(
                    LocationTrackingService.isRunning(),
                    app.authSessionManager.isBackendSharingEnabled()
                )
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    TrackingDiagnostics.recordEventSafely(this@MainActivity, "Web page load failed (code ${error?.errorCode ?: "unknown"})")
                    binding.layoutError.visibility = View.VISIBLE
                }
            }
        }
    }

    private fun setupListeners() {
        binding.btnRetry.setOnClickListener {
            TrackingDiagnostics.recordUserAction(this, "webview.retry_tapped")
            binding.layoutError.visibility = View.GONE
            binding.webView.reload()
        }

        binding.btnBannerStopTracking.setOnClickListener {
            TrackingDiagnostics.recordUserAction(this, "notification_banner.stop_tapped")
            stopTrackingRequestedFromWeb()
        }

        binding.btnBannerDiagnostics.setOnClickListener {
            TrackingDiagnostics.recordUserAction(this, "diagnostics.button_tapped")
            openDiagnostics()
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (binding.webView.canGoBack()) {
                    binding.webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun loadHomeUrl() {
        binding.webView.loadUrl(BASE_URL)
    }

    private fun installWebInteractionDiagnostics(webView: WebView?) {
        val script = """
            (function() {
              if (window.__vahanspotDiagnosticsInstalled || !window.AndroidBridge || !window.AndroidBridge.recordDiagnosticEvent) return;
              window.__vahanspotDiagnosticsInstalled = true;
              var send = function(key) { try { window.AndroidBridge.recordDiagnosticEvent(key); } catch (_) {} };
              document.addEventListener('click', function(event) {
                var element = event.target instanceof Element ? event.target : null;
                if (!element) return;
                var control = element.closest('button,[role="button"],a,input[type="checkbox"],input[type="radio"],select');
                if (!control) return;
                var kind = control.tagName.toLowerCase();
                var id = control.id || control.getAttribute('data-testid') || control.getAttribute('role') || kind;
                if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) id = kind;
                send(('web.click.' + kind + '.' + id).toLowerCase());
              }, true);
              document.addEventListener('focusin', function(event) {
                var element = event.target;
                if (element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA')) {
                  send('web.input_focus.' + String(element.type || element.tagName).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20));
                }
              }, true);
              document.addEventListener('change', function(event) {
                var element = event.target;
                if (element && (element.tagName === 'SELECT' || (element.tagName === 'INPUT' && ['checkbox','radio'].indexOf(element.type) >= 0))) {
                  send('web.control_changed.' + String(element.type || element.tagName).toLowerCase());
                }
              }, true);
              document.addEventListener('pointerdown', function(event) {
                var element = event.target instanceof Element ? event.target : null;
                if (element && element.closest('.leaflet-container')) send('web.map_pointer');
              }, true);
              document.addEventListener('submit', function() { send('web.form_submitted'); }, true);
            })();
        """.trimIndent()
        webView?.evaluateJavascript(script, null)
    }

    private fun updateTrackingBanner(isTracking: Boolean) {
        if (isTracking) {
            binding.layoutTrackingBanner.visibility = View.VISIBLE
            binding.textTrackingStatus.text = getString(R.string.notification_tracking_active)
        } else {
            binding.layoutTrackingBanner.visibility = View.GONE
        }
    }

    private fun maybeRequestLocationPermissionOnFirstLaunch() {
        if (PermissionHelper.hasFineLocationPermission(this)) return

        val prefs = getSharedPreferences("vahanspot_onboarding", MODE_PRIVATE)
        if (prefs.getBoolean("location_permission_prompted", false)) return

        prefs.edit().putBoolean("location_permission_prompted", true).apply()
        showPermissionOnboardingDialog()
    }

    // --- Permission Flows ---

    fun showPermissionOnboardingDialog() {
        val dialog = Dialog(this)
        val dialogBinding = DialogPermissionExplanationBinding.inflate(layoutInflater)
        dialog.setContentView(dialogBinding.root)
        dialog.setCancelable(true)

        dialogBinding.btnGrantPermissions.setOnClickListener {
            TrackingDiagnostics.recordUserAction(this, "permissions.grant_flow_tapped")
            dialog.dismiss()
            startPermissionRequestFlow()
        }

        dialogBinding.btnCancelPermissions.setOnClickListener {
            TrackingDiagnostics.recordUserAction(this, "permissions.explanation_cancelled")
            dialog.dismiss()
            pendingTrackingStart = false
            Toast.makeText(this, getString(R.string.permission_declined_toast), Toast.LENGTH_SHORT).show()
        }

        dialog.show()
    }

    private fun startPermissionRequestFlow() {
        if (!PermissionHelper.hasFineLocationPermission(this)) {
            TrackingDiagnostics.recordEventSafely(this, "Requesting foreground location permission")
            PermissionHelper.requestForegroundLocationPermissions(this)
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !PermissionHelper.hasNotificationPermission(this)) {
            TrackingDiagnostics.recordEventSafely(this, "Requesting notification permission")
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), PermissionHelper.REQ_CODE_NOTIFICATION_PERMISSION)
        } else {
            continueTrackingStartOrRequestPermissions()
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)

        when (requestCode) {
            PermissionHelper.REQ_CODE_FOREGROUND_PERMISSIONS -> {
                val fineGranted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
                TrackingDiagnostics.recordEventSafely(this, "Foreground location permission ${if (fineGranted) "granted" else "denied"}")
                if (fineGranted) {
                    jsBridge.dispatchPermissionChanged()
                    startPermissionRequestFlow()
                } else {
                    Toast.makeText(this, getString(R.string.permission_declined_toast), Toast.LENGTH_LONG).show()
                    pendingTrackingStart = false
                }
            }

            PermissionHelper.REQ_CODE_BACKGROUND_LOCATION -> {
                val bgGranted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
                TrackingDiagnostics.recordEventSafely(this, "Background location permission ${if (bgGranted) "granted" else "denied"}")
                if (bgGranted) {
                    Toast.makeText(this, "Background GPS access enabled", Toast.LENGTH_SHORT).show()
                    continueTrackingStartOrRequestPermissions()
                } else {
                    pendingTrackingStart = false
                    Toast.makeText(this, getString(R.string.permission_declined_toast), Toast.LENGTH_LONG).show()
                }
                jsBridge.dispatchPermissionChanged()
            }

            PermissionHelper.REQ_CODE_NOTIFICATION_PERMISSION -> {
                TrackingDiagnostics.recordEventSafely(this, "Notification permission ${if (PermissionHelper.hasNotificationPermission(this)) "granted" else "denied"}")
                jsBridge.dispatchPermissionChanged()
                if (PermissionHelper.hasNotificationPermission(this)) {
                    continueTrackingStartOrRequestPermissions()
                } else {
                    pendingTrackingStart = false
                    Toast.makeText(this, "Notifications are needed to show the active sharing notification.", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    // --- Tracking Operations ---

    fun startTrackingRequestedFromWeb() {
        TrackingDiagnostics.recordEventSafely(this, "Tracking start requested by app UI")
        pendingTrackingStart = true
        continueTrackingStartOrRequestPermissions()
    }

    private fun continueTrackingStartOrRequestPermissions() {
        if (!pendingTrackingStart) return
        when {
            !PermissionHelper.hasFineLocationPermission(this) -> showPermissionOnboardingDialog()
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !PermissionHelper.hasNotificationPermission(this) ->
                requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), PermissionHelper.REQ_CODE_NOTIFICATION_PERMISSION)
            else -> {
                startPendingTracking()
            }
        }
    }

    private fun startPendingTracking() {
        if (!pendingTrackingStart || !PermissionHelper.hasRequiredTrackingPermissions(this)) return
        TrackingDiagnostics.recordEventSafely(this, "Starting native tracking service")
        pendingTrackingStart = false
        LocationTrackingService.startTracking(this)
        updateTrackingBanner(true)
        Toast.makeText(this, getString(R.string.tracking_started_toast), Toast.LENGTH_SHORT).show()

        if (FloatingBubbleService.isEnabled(this) && PermissionHelper.canDrawOverlays(this)) {
            val app = applicationContext as VahanSpotApplication
            FloatingBubbleService.start(this, isLive = app.authSessionManager.isBackendSharingEnabled())
        } else {
            promptFloatingBubbleChoice()
        }
    }

    private fun promptFloatingBubbleChoice() {
        if (isFinishing || isDestroyed) return
        androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("Show the floating GPS bubble?")
            .setMessage("The bubble is optional. GPS tracking and location updates will continue if you skip it.")
            .setPositiveButton("Enable") { _, _ ->
                TrackingDiagnostics.recordUserAction(this, "overlay.permission_enable_selected")
                FloatingBubbleService.setEnabled(this, true)
                if (PermissionHelper.canDrawOverlays(this)) {
                    val app = applicationContext as VahanSpotApplication
                    FloatingBubbleService.start(this, isLive = app.authSessionManager.isBackendSharingEnabled())
                } else {
                    PermissionHelper.requestOverlayPermission(this)
                }
            }
            .setNegativeButton("Not Now") { _, _ ->
                TrackingDiagnostics.recordUserAction(this, "overlay.permission_declined")
                FloatingBubbleService.setEnabled(this, false)
            }
            .show()
    }

    fun stopTrackingRequestedFromWeb() {
        TrackingDiagnostics.recordEventSafely(this, "Tracking stop requested by app UI")
        pendingTrackingStart = false
        LocationTrackingService.stopTracking(this)
        updateTrackingBanner(false)
        Toast.makeText(this, getString(R.string.tracking_stopped_toast), Toast.LENGTH_SHORT).show()
    }

    fun handleLogout() {
        TrackingDiagnostics.recordUserAction(this, "auth.logout")
        val app = applicationContext as VahanSpotApplication
        stopTrackingRequestedFromWeb()
        app.authSessionManager.clearSession()
        binding.webView.loadUrl(BASE_URL)
    }

    fun openDiagnostics() {
        startActivity(Intent(this, TrackingDiagnosticsActivity::class.java))
    }

    private fun recordPermissionChanges() {
        val current = PermissionHelper.getPermissionStatusSummary(this)
            .toSortedMap()
            .entries
            .joinToString(",") { "${it.key}=${if (it.value) "granted" else "denied"}" }
        val prefs = getSharedPreferences("tracking_diagnostics", MODE_PRIVATE)
        val previous = prefs.getString("permission_snapshot", null)
        if (previous != current) {
            prefs.edit().putString("permission_snapshot", current).apply()
            TrackingDiagnostics.recordEventSafely(this, "Permission state: $current")
        }
    }

    // --- Realtime WebSocket Listener Forwarding ---

    override fun onLocationUpdated(marker: LiveMarker) {
        val json = gson.toJson(marker)
        jsBridge.dispatchLocationUpdate(json)
    }

    override fun onLocationRemoved(removed: LiveMarkerRemoved) {
        // Dispatched if needed
    }

    override fun onConnectionStateChanged(isConnected: Boolean) {
        // Updated if needed
    }

    companion object {
        const val BASE_URL = "https://vahanspot.in"
    }
}
