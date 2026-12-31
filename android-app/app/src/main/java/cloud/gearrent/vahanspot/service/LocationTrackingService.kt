package cloud.gearrent.vahanspot.service

import android.annotation.SuppressLint
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.ServiceCompat
import cloud.gearrent.vahanspot.VahanSpotApplication
import cloud.gearrent.vahanspot.location.AdaptiveTrackingMode
import cloud.gearrent.vahanspot.location.AdaptiveTrackingPolicy
import cloud.gearrent.vahanspot.location.FusedLocationManager
import cloud.gearrent.vahanspot.location.LocationFilter
import cloud.gearrent.vahanspot.location.LocationRequestProfile
import cloud.gearrent.vahanspot.location.TrackingSample
import cloud.gearrent.vahanspot.location.LocationUpdateListener
import cloud.gearrent.vahanspot.network.ApiClient
import cloud.gearrent.vahanspot.network.ApiException
import cloud.gearrent.vahanspot.network.NetworkConnectivityManager
import cloud.gearrent.vahanspot.network.RealtimeLocationListener
import cloud.gearrent.vahanspot.network.RealtimeWebSocketClient
import cloud.gearrent.vahanspot.network.model.LiveMarker
import cloud.gearrent.vahanspot.network.model.LiveMarkerRemoved
import cloud.gearrent.vahanspot.network.model.UserAccount
import cloud.gearrent.vahanspot.storage.LocationQueueDatabase
import cloud.gearrent.vahanspot.storage.QueuedLocation
import cloud.gearrent.vahanspot.ui.FloatingBubbleService
import cloud.gearrent.vahanspot.ui.PermissionHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.TimeUnit

class LocationTrackingService : Service(), LocationUpdateListener, RealtimeLocationListener {

    private val serviceScope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val locationChannel = Channel<PendingFix>(Channel.CONFLATED)
    private val transmissionMutex = Mutex()
    private var startJob: Job? = null
    private var heartbeatJob: Job? = null
    private var queueFlushJob: Job? = null
    private var authRecoveryJob: Job? = null

    private lateinit var fusedLocationManager: FusedLocationManager
    private lateinit var locationFilter: LocationFilter
    private val adaptiveTrackingPolicy = AdaptiveTrackingPolicy()
    private var activeLocationMode: AdaptiveTrackingMode? = null
    private lateinit var apiClient: ApiClient
    private lateinit var queueDb: LocationQueueDatabase
    private lateinit var connectivityManager: NetworkConnectivityManager
    private lateinit var realtimeWsClient: RealtimeWebSocketClient

    private var wakeLock: PowerManager.WakeLock? = null
    private var wakeLockUseCount = 0
    private var accountId: String? = null
    private var accountRole: String? = null
    private var trackingSessionId: String? = null
    private var backendSharingEnabled = false
    private var lastSuccessfulTransmissionAt = 0L
    private var queueRetryNotBeforeEpoch = 0L
    @Volatile private var authenticatedAndTracking = false
    @Volatile private var authBlocked = false
    @Volatile private var payloadBlocked = false
    @Volatile private var stopping = false

    override fun onCreate() {
        super.onCreate()
        Log.i(TAG, "Native location service created")

        val app = applicationContext as VahanSpotApplication
        apiClient = ApiClient(app.authSessionManager)
        backendSharingEnabled = app.authSessionManager.isBackendSharingEnabled()
        queueDb = LocationQueueDatabase(applicationContext)
        locationFilter = LocationFilter()
        fusedLocationManager = FusedLocationManager(applicationContext, this)
        connectivityManager = NetworkConnectivityManager(applicationContext) {
            if (authenticatedAndTracking && !stopping) {
                realtimeWsClient.connect()
                if (authBlocked) recoverAuthSession()
                else triggerQueueFlush()
            }
        }
        connectivityManager.startListening()

        realtimeWsClient = RealtimeWebSocketClient()
        realtimeWsClient.addListener(this)

        serviceScope.launch {
            for (fix in locationChannel) {
                if (!authenticatedAndTracking || stopping) continue
                withTrackingWakeLock { transmitLocation(fix.location, fix.observedAt) }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                TrackingDiagnostics.recordEventSafely(this, "Native service received stop command")
                serviceScope.launch { stopSession(notifyBackend = true) }
                return START_NOT_STICKY
            }
            ACTION_START -> TrackingDiagnostics.recordEventSafely(this, "Native service received start command")
            null -> {
                val app = applicationContext as VahanSpotApplication
                if (!app.authSessionManager.isTrackingRequested()) {
                    stopSelfResult(startId)
                    return START_NOT_STICKY
                }
            }
            else -> return START_NOT_STICKY
        }

        if (!PermissionHelper.hasAllTrackingPermissions(this)) {
            Log.w(TAG, "Tracking permissions missing; refusing to start")
            val sessionManager = (applicationContext as VahanSpotApplication).authSessionManager
            sessionManager.setTrackingRequested(false)
            TrackingDiagnostics.setServiceActive(this, false)
            serviceScope.launch {
                if (sessionManager.isBackendSharingEnabled()) {
                    val result = apiClient.disableLocation()
                    if (result.isSuccess) {
                        sessionManager.setBackendSharingEnabled(false)
                    } else {
                        sessionManager.setPendingDisable(true)
                    }
                }
                stopSelfResult(startId)
            }
            return START_NOT_STICKY
        }

        try {
            val notification = NotificationHelper.buildTrackingNotification(
                this,
                statusMessage = "Starting secure background location sharing"
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceCompat.startForeground(
                    this,
                    NotificationHelper.NOTIFICATION_ID_TRACKING,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                )
            } else {
                startForeground(NotificationHelper.NOTIFICATION_ID_TRACKING, notification)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Could not start location foreground service", e)
            (applicationContext as VahanSpotApplication).authSessionManager.setTrackingRequested(false)
            TrackingDiagnostics.recordTransmission(this, false, null, null, "Foreground service start failed")
            stopSelfResult(startId)
            return START_NOT_STICKY
        }

        activeService = this
        stopping = false
        authenticatedAndTracking = false
        val app = applicationContext as VahanSpotApplication
        app.authSessionManager.setTrackingRequested(true)
        TrackingDiagnostics.setServiceActive(this, true)
        notifyTrackingState(true)

        if (startJob?.isActive != true) {
            startJob = serviceScope.launch { authenticateAndStart() }
        }
        return START_STICKY
    }

    private suspend fun authenticateAndStart() {
        if (stopping) return
        queueDb.pruneExpired()
        val app = applicationContext as VahanSpotApplication

        if (!app.authSessionManager.isUserLoggedIn()) {
            Log.w(TAG, "No active user session in secure storage; tracking cannot start without login")
            app.authSessionManager.setTrackingRequested(false)
            stopSession(notifyBackend = false)
            return
        }

        // Validate or refresh session, falling back gracefully to Keystore cache if network is down
        var account: UserAccount? = null
        if (connectivityManager.isOnline()) {
            val meResult = apiClient.getMe()
            account = meResult.getOrNull()?.account
            if (account == null) {
                // If getMe failed, attempt token refresh
                account = apiClient.refreshAuthToken().getOrNull()?.account
            }
        }

        if (account == null) {
            // Network is unavailable or temporary error: restore from secure local cache
            account = app.authSessionManager.getUserAccount()
            if (account == null) {
                val cachedId = app.authSessionManager.getUserId()
                if (!cachedId.isNullOrBlank()) {
                    account = UserAccount(
                        id = cachedId,
                        name = app.authSessionManager.getUserName() ?: "User",
                        email = "",
                        role = app.authSessionManager.getUserRole() ?: "user",
                        sharingEnabled = app.authSessionManager.isBackendSharingEnabled()
                    )
                }
            }
        }

        if (account == null) {
            Log.w(TAG, "Could not resolve user account for tracking; waiting for network or credentials")
            TrackingDiagnostics.recordEventSafely(this, "Tracking stopped because authenticated account could not be restored")
            stopSession(notifyBackend = false)
            return
        }

        if (stopping) return

        if (account.role != "user" && account.role != "driver") {
            Log.w(TAG, "Refusing personal location tracking for role=${account.role}")
            app.authSessionManager.setTrackingRequested(false)
            TrackingDiagnostics.setRole(this, account.role)
            stopSession(notifyBackend = false)
            return
        }

        accountId = account.id
        accountRole = account.role
        trackingSessionId = app.authSessionManager.getOrCreateTrackingSessionId(account.id)
        backendSharingEnabled = account.sharingEnabled
        app.authSessionManager.saveUserProfile(com.google.gson.Gson().toJson(account))
        app.authSessionManager.setBackendSharingEnabled(account.sharingEnabled)
        queueDb.deleteNotOwnedBy(account.id)
        queueDb.coalesceToLatest(account.id)
        TrackingDiagnostics.setRole(this, account.role)
        TrackingDiagnostics.setPendingCount(this, queueDb.getQueueSize())

        authenticatedAndTracking = true
        authBlocked = false
        payloadBlocked = false
        if (connectivityManager.isOnline()) {
            realtimeWsClient.connect()
        }
        adaptiveTrackingPolicy.reset()
        locationFilter.reset()
        activeLocationMode = AdaptiveTrackingMode.MOVING_NORMALLY
        fusedLocationManager.startLocationUpdates(activeLocationMode!!.toRequestProfile())
        lastSuccessfulTransmissionAt = System.currentTimeMillis()
        startHeartbeatWatchdog()
        triggerQueueFlush()

        val roleDisplay = account.role.replaceFirstChar { it.uppercase() }
        val statusMsg = if (connectivityManager.isOnline()) {
            "Sharing as $roleDisplay • GPS active"
        } else {
            "Sharing as $roleDisplay • Offline (queuing GPS)"
        }
        NotificationHelper.updateTrackingNotification(
            this,
            statusMessage = statusMsg,
            queuedCount = queueDb.getQueueSize()
        )
        TrackingDiagnostics.recordEventSafely(this, "Session active; native background GPS started")
        if (FloatingBubbleService.isEnabled(this) && PermissionHelper.canDrawOverlays(this)) {
            FloatingBubbleService.start(this, speedKmh = 0f, isLive = backendSharingEnabled)
        }
        notifyTrackingState(true)
    }

    override fun onLocationReceived(location: Location) {
        val currentSpeedKmh = if (location.hasSpeed()) location.speed * 3.6f else 0f
        FloatingBubbleService.updateTelemetry(this, speedKmh = currentSpeedKmh, isLive = backendSharingEnabled)
        TrackingDiagnostics.recordFix(this, location)
        TrackingDiagnostics.setGpsAvailable(this, true)

        val sample = location.toTrackingSample()
        val mode = adaptiveTrackingPolicy.update(sample)
        TrackingDiagnostics.setAdaptiveLocationMode(this, mode.name.lowercase())
        if (mode != activeLocationMode) {
            activeLocationMode = mode
            fusedLocationManager.updateLocationUpdates(mode.toRequestProfile())
            TrackingDiagnostics.recordEventSafely(
                this,
                "Adaptive GPS mode: ${mode.name.lowercase()} (${mode.intervalMillis}ms, ${if (mode.highAccuracy) "high" else "balanced"} accuracy)"
            )
        }

        if (!locationFilter.shouldTransmit(sample)) {
            Log.d(TAG, "Ignored duplicate or low-accuracy provider fix")
            if (location.hasAccuracy() && location.accuracy > LocationConfig.MAX_ACCEPTABLE_ACCURACY_METERS) {
                TrackingDiagnostics.recordEventThrottled(
                    this,
                    "low_accuracy_gps",
                    60_000L,
                    "GPS fixes filtered for low accuracy (latest ${location.accuracy.toInt()} m)"
                )
            }
            return
        }

        if (!location.isValidForUpload()) {
            TrackingDiagnostics.recordEventSafely(this, "GPS measurement rejected locally because its range or timestamp is invalid")
            return
        }

        locationFilter.markTransmitted(sample)
        val observedAt = LocationConfig.formatIso8601(location.time)
        (applicationContext as VahanSpotApplication).authSessionManager.saveLastKnownPosition(
            location.latitude,
            location.longitude,
            observedAt
        )
        locationChannel.trySend(PendingFix(Location(location), observedAt))
    }

    override fun onLocationAvailabilityChanged(isAvailable: Boolean) {
        TrackingDiagnostics.setGpsAvailable(this, isAvailable)
    }

    // --- Realtime WebSocket Listener Implementation ---

    override fun onLocationUpdated(marker: LiveMarker) {
        synchronized(liveLocationListeners) {
            liveLocationListeners.toList().forEach { it.onLocationUpdated(marker) }
        }
    }

    override fun onLocationRemoved(removed: LiveMarkerRemoved) {
        synchronized(liveLocationListeners) {
            liveLocationListeners.toList().forEach { it.onLocationRemoved(removed) }
        }
    }

    override fun onConnectionStateChanged(isConnected: Boolean) {
        TrackingDiagnostics.setWebSocketConnected(this, isConnected)
        if (isConnected && authenticatedAndTracking && !stopping) {
            serviceScope.launch {
                apiClient.fetchLiveLocations().getOrNull()?.forEach { marker ->
                    synchronized(liveLocationListeners) {
                        liveLocationListeners.toList().forEach { it.onLocationUpdated(marker) }
                    }
                }
            }
        }
        synchronized(liveLocationListeners) {
            liveLocationListeners.toList().forEach { it.onConnectionStateChanged(isConnected) }
        }
    }

    override fun onWebSocketDiagnostic(event: String, detail: String?) {
        val safeEvent = event.take(60).replace(Regex("[^A-Za-z0-9_.:-]"), "_")
        val safeDetail = detail?.replace(Regex("(?i)(bearer\\s+|token[=: ]+|cookie[=: ]+)[^\\s,;]+"), "[redacted]")?.take(120)
        TrackingDiagnostics.recordEventSafely(this, "Live WebSocket $safeEvent${safeDetail?.let { ": $it" } ?: ""}")
    }

    private suspend fun transmitLocation(location: Location, observedAt: String) {
        val owner = accountId ?: return
        if (payloadBlocked) return
        if (queueDb.getQueueSize() > 0) {
            enqueueOffline(location, observedAt, owner)
            if (!authBlocked) triggerQueueFlush()
            return
        }
        if (!connectivityManager.isOnline()) {
            enqueueOffline(location, observedAt, owner)
            return
        }

        TrackingDiagnostics.recordLocationUploadAttempt(this)
        val startedAt = System.currentTimeMillis()
        val result = transmissionMutex.withLock { if (!backendSharingEnabled) {
            apiClient.enableLocation(
                latitude = location.latitude,
                longitude = location.longitude,
                accuracy = location.accuracyOrNull(),
                observedAt = observedAt,
                speed = location.speedOrNull(),
                bearing = location.bearingOrNull(),
                deviceInfo = deviceInfo(),
                altitude = location.altitude.takeIf { location.hasAltitude() },
                trackingSessionId = trackingSessionId ?: return
            )
        } else {
            apiClient.updateLocation(
                latitude = location.latitude,
                longitude = location.longitude,
                accuracy = location.accuracyOrNull(),
                observedAt = observedAt,
                speed = location.speedOrNull(),
                bearing = location.bearingOrNull(),
                deviceInfo = deviceInfo(),
                altitude = location.altitude.takeIf { location.hasAltitude() },
                trackingSessionId = trackingSessionId ?: return
            )
        } }

        val elapsed = System.currentTimeMillis() - startedAt
        result.fold(
            onSuccess = { response ->
                backendSharingEnabled = response.sharingEnabled
                (applicationContext as VahanSpotApplication).authSessionManager.setBackendSharingEnabled(response.sharingEnabled)
                lastSuccessfulTransmissionAt = System.currentTimeMillis()
                TrackingDiagnostics.recordTransmission(
                    this,
                    true,
                    response.httpStatus,
                    response.responseMillis.takeIf { it >= 0L } ?: elapsed,
                    serverReceivedAt = response.receivedAt
                )
                TrackingDiagnostics.setPendingCount(this, queueDb.getQueueSize())
                NotificationHelper.updateTrackingNotification(
                    this,
                    statusMessage = "${accountRole?.replaceFirstChar { it.uppercase() } ?: "Account"} is sharing live location",
                    queuedCount = queueDb.getQueueSize()
                )
                notifyTrackingState(true)

                // If queue has pending items, flush them
                if (queueDb.getQueueSize() > 0) {
                    triggerQueueFlush()
                }
            },
            onFailure = { error ->
                val code = (error as? ApiException)?.code
                val detail = safeError(error)
                TrackingDiagnostics.recordTransmission(this, false, code, elapsed, detail)
                Log.w(TAG, "Location transmission failed: $detail")
                when (code) {
                    409 -> {
                        // Server expired sharing (e.g. TTL expired). Re-enable location sharing atomically!
                        val app = applicationContext as VahanSpotApplication
                        if (app.authSessionManager.isTrackingRequested()) {
                            Log.i(TAG, "Server marked sharing as OFF (409 TTL); re-enabling location sharing...")
                            backendSharingEnabled = false
                            TrackingDiagnostics.recordLocationUploadAttempt(this)
                            val reEnableResult = apiClient.enableLocation(
                                latitude = location.latitude,
                                longitude = location.longitude,
                                accuracy = location.accuracyOrNull(),
                                observedAt = observedAt,
                                speed = location.speedOrNull(),
                                bearing = location.bearingOrNull(),
                                deviceInfo = deviceInfo(),
                                altitude = location.altitude.takeIf { location.hasAltitude() },
                                trackingSessionId = trackingSessionId ?: return
                            )
                            if (reEnableResult.isSuccess) {
                                backendSharingEnabled = true
                                app.authSessionManager.setBackendSharingEnabled(true)
                                lastSuccessfulTransmissionAt = System.currentTimeMillis()
                                notifyTrackingState(true)
                            } else {
                                enqueueOffline(location, observedAt, owner)
                            }
                        } else {
                            backendSharingEnabled = false
                            app.authSessionManager.setBackendSharingEnabled(false)
                        }
                    }
                    400 -> {
                        payloadBlocked = true
                        TrackingDiagnostics.recordEventSafely(this, "HTTP 400 blocked further uploads; inspect the sanitized response details")
                    }
                    422 -> Unit // Invalid measurement is discarded; a later fresh fix may be valid.
                    401, 419 -> {
                        authBlocked = true
                        enqueueOffline(location, observedAt, owner)
                        TrackingDiagnostics.recordEventSafely(this, "Authentication rejected location request; sign in again to resume")
                        recoverAuthSession()
                    }
                    429 -> {
                        enqueueOffline(location, observedAt, owner)
                        scheduleQueueRetry(error as? ApiException)
                    }
                    else -> {
                        // For 401, 419, network drops, timeouts, 5xx: buffer locally! NEVER kill the service!
                        TrackingDiagnostics.recordEventSafely(this, "Location queued for retry after transmission error")
                        enqueueOffline(location, observedAt, owner)
                        scheduleQueueRetry(error as? ApiException)
                    }
                }
            }
        )
    }

    private fun enqueueOffline(location: Location, observedAt: String, owner: String) {
        val queued = QueuedLocation(
            latitude = location.latitude,
            longitude = location.longitude,
            accuracy = location.accuracyOrNull(),
            speed = location.speedOrNull(),
            bearing = location.bearingOrNull(),
            altitude = location.altitude.takeIf { location.hasAltitude() },
            observedAt = observedAt,
            ownerId = owner,
            trackingSessionId = trackingSessionId.orEmpty()
        )
        queueDb.enqueue(queued)
        val count = queueDb.getQueueSize()
        TrackingDiagnostics.setPendingCount(this, count)
        NotificationHelper.updateTrackingNotification(this, queuedCount = count)
    }

    private fun triggerQueueFlush() {
        if (!::queueDb.isInitialized || !::connectivityManager.isInitialized || !connectivityManager.isOnline()) return
        if (payloadBlocked || System.currentTimeMillis() < queueRetryNotBeforeEpoch) return
        if (queueFlushJob?.isActive == true || !authenticatedAndTracking || stopping) return

        queueFlushJob = serviceScope.launch {
            val owner = accountId ?: return@launch
            val batch = queueDb.peekBatch(limit = 1, ownerId = owner)
            var shouldRetry = false
            var retryError: ApiException? = null
            val retryCount = batch.firstOrNull()?.retryCount ?: 0
            for (item in batch) {
                if (!isActive || !authenticatedAndTracking || stopping) break
                val startedAt = System.currentTimeMillis()
                TrackingDiagnostics.recordLocationUploadAttempt(this@LocationTrackingService)
                val result = withTrackingWakeLock {
                    transmissionMutex.withLock { if (backendSharingEnabled) {
                        apiClient.updateLocation(
                            latitude = item.latitude,
                            longitude = item.longitude,
                            accuracy = item.accuracy,
                            observedAt = item.observedAt,
                            speed = item.speed,
                            bearing = item.bearing,
                            deviceInfo = deviceInfo(),
                            altitude = item.altitude,
                            trackingSessionId = item.trackingSessionId
                        )
                    } else {
                        apiClient.enableLocation(
                            latitude = item.latitude,
                            longitude = item.longitude,
                            accuracy = item.accuracy,
                            observedAt = item.observedAt,
                            speed = item.speed,
                            bearing = item.bearing,
                            deviceInfo = deviceInfo(),
                            altitude = item.altitude,
                            trackingSessionId = item.trackingSessionId
                        )
                    } }
                }
                val elapsed = System.currentTimeMillis() - startedAt
                if (result.isSuccess) {
                    backendSharingEnabled = result.getOrNull()?.sharingEnabled == true
                    (applicationContext as VahanSpotApplication).authSessionManager.setBackendSharingEnabled(backendSharingEnabled)
                    queueDb.remove(listOf(item.id))
                    queueRetryNotBeforeEpoch = 0L
                    lastSuccessfulTransmissionAt = System.currentTimeMillis()
                    TrackingDiagnostics.recordTransmission(
                        this@LocationTrackingService,
                        true,
                        result.getOrNull()?.httpStatus,
                        result.getOrNull()?.responseMillis?.takeIf { it >= 0L } ?: elapsed,
                        serverReceivedAt = result.getOrNull()?.receivedAt
                    )
                } else {
                    val error = result.exceptionOrNull()
                    val code = (error as? ApiException)?.code
                    retryError = error as? ApiException
                    TrackingDiagnostics.recordTransmission(this@LocationTrackingService, false, code, elapsed, safeError(error))
                    when (code) {
                        409 -> {
                            // Server TTL expired; re-enable on next attempt
                            backendSharingEnabled = false
                            TrackingDiagnostics.recordLocationUploadAttempt(this@LocationTrackingService)
                            val enableResult = apiClient.enableLocation(
                                latitude = item.latitude,
                                longitude = item.longitude,
                                accuracy = item.accuracy,
                                observedAt = item.observedAt,
                                speed = item.speed,
                                bearing = item.bearing,
                                deviceInfo = deviceInfo(),
                                altitude = item.altitude,
                                trackingSessionId = item.trackingSessionId
                            )
                            if (enableResult.isSuccess) {
                                backendSharingEnabled = true
                                (applicationContext as VahanSpotApplication).authSessionManager.setBackendSharingEnabled(true)
                                queueDb.remove(listOf(item.id))
                            } else {
                                queueDb.incrementRetry(listOf(item.id))
                                shouldRetry = true
                                break
                            }
                        }
                        400 -> {
                            payloadBlocked = true
                            queueDb.remove(listOf(item.id))
                        }
                        422 -> queueDb.remove(listOf(item.id))
                        401, 419 -> {
                            authBlocked = true
                            queueDb.incrementRetry(listOf(item.id))
                            recoverAuthSession()
                            shouldRetry = true
                            break
                        }
                        429 -> {
                            queueDb.incrementRetry(listOf(item.id))
                            shouldRetry = true
                            break
                        }
                        else -> {
                            queueDb.incrementRetry(listOf(item.id))
                            shouldRetry = true
                            break
                        }
                    }
                }
            }
            val remaining = queueDb.getQueueSize()
            TrackingDiagnostics.setPendingCount(this@LocationTrackingService, remaining)
            NotificationHelper.updateTrackingNotification(this@LocationTrackingService, queuedCount = remaining)
            queueFlushJob = null
            if (shouldRetry && retryError?.code !in listOf(401, 419) && retryCount < MAX_AUTOMATIC_RETRIES && remaining > 0 && connectivityManager.isOnline() && authenticatedAndTracking && !stopping) {
                val waitMillis = retryDelay(retryCount, retryError)
                queueRetryNotBeforeEpoch = System.currentTimeMillis() + waitMillis
                serviceScope.launch {
                    delay(waitMillis)
                    triggerQueueFlush()
                }
            }
        }
    }

    private fun retryDelay(retryCount: Int, error: ApiException? = null): Long {
        error?.retryAfter?.toLongOrNull()?.let { seconds ->
            return TimeUnit.SECONDS.toMillis(seconds.coerceIn(1L, 300L))
        }
        val exponent = retryCount.coerceIn(0, 8)
        return minOf(TimeUnit.MINUTES.toMillis(5), TimeUnit.SECONDS.toMillis(2L shl exponent))
    }

    private fun scheduleQueueRetry(error: ApiException?) {
        if (error?.code == 401 || error?.code == 419) return
        serviceScope.launch {
            val waitMillis = retryDelay(0, error)
            queueRetryNotBeforeEpoch = System.currentTimeMillis() + waitMillis
            delay(waitMillis)
            triggerQueueFlush()
        }
    }

    private fun recoverAuthSession() {
        if (!authBlocked || authRecoveryJob?.isActive == true || !authenticatedAndTracking || stopping) return
        authRecoveryJob = serviceScope.launch {
            repeat(MAX_AUTH_RECOVERY_ATTEMPTS) { attempt ->
                if (!authBlocked || stopping || !authenticatedAndTracking) return@launch
                if (!connectivityManager.isOnline()) {
                    authRecoveryJob = null
                    return@launch
                }
                if (attempt > 0) delay(AUTH_RECOVERY_INTERVAL_MS)
                val refreshed = apiClient.getMe().getOrNull()
                if (refreshed != null) {
                    authBlocked = false
                    authRecoveryJob = null
                    backendSharingEnabled = refreshed.account.sharingEnabled
                    (applicationContext as VahanSpotApplication).authSessionManager.setBackendSharingEnabled(backendSharingEnabled)
                    triggerQueueFlush()
                    return@launch
                }
            }
            TrackingDiagnostics.recordEventSafely(this@LocationTrackingService, "Authentication recovery paused after repeated failures")
            authRecoveryJob = null
        }
    }

    private fun startHeartbeatWatchdog() {
        heartbeatJob?.cancel()
        heartbeatJob = serviceScope.launch {
            while (isActive && authenticatedAndTracking && !stopping) {
                delay(LocationConfig.HEARTBEAT_CHECK_INTERVAL_MS)
                if (!PermissionHelper.hasAllTrackingPermissions(this@LocationTrackingService)) {
                    TrackingDiagnostics.recordEventSafely(this@LocationTrackingService, "Tracking permissions revoked")
                    stopSession(notifyBackend = true)
                    break
                }
                val elapsed = System.currentTimeMillis() - lastSuccessfulTransmissionAt
                val app = applicationContext as VahanSpotApplication

                // A heartbeat may refresh presence, but it must never turn a cached fix
                // into a newly observed position. The next genuine provider fix will
                // call enableLocation if the backend has expired this sharing session.
                if (backendSharingEnabled && !authBlocked && !payloadBlocked &&
                    elapsed >= LocationConfig.HEARTBEAT_INTERVAL_MS && connectivityManager.isOnline()
                ) {
                    val startedAt = System.currentTimeMillis()
                    TrackingDiagnostics.recordHeartbeatAttempt(this@LocationTrackingService)
                    val result = withTrackingWakeLock { apiClient.heartbeat() }
                    val duration = System.currentTimeMillis() - startedAt
                    result.fold(
                        onSuccess = {
                            lastSuccessfulTransmissionAt = System.currentTimeMillis()
                            TrackingDiagnostics.recordTransmission(
                                this@LocationTrackingService,
                                true,
                                it.httpStatus,
                                it.responseMillis.takeIf { millis -> millis >= 0L } ?: duration
                            )
                        },
                        onFailure = { error ->
                            val code = (error as? ApiException)?.code
                            TrackingDiagnostics.recordTransmission(this@LocationTrackingService, false, code, duration, safeError(error))
                            if (code == 409) {
                                // Presence expired on VPS. Wait for a new Fused Location
                                // measurement before enabling again; cached coordinates
                                // retain their original observation time.
                                backendSharingEnabled = false
                                app.authSessionManager.setBackendSharingEnabled(false)
                            } else if (code == 401 || code == 419) {
                                authBlocked = true
                                recoverAuthSession()
                            }
                        }
                    )
                }
            }
        }
    }

    @Synchronized
    private fun beginWakeLockUse() {
        try {
            if (wakeLock == null) {
                val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
                wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VahanSpot::LocationTracking").apply {
                    setReferenceCounted(false)
                }
            }
            if (wakeLockUseCount == 0 || wakeLock?.isHeld != true) {
                wakeLock?.acquire(WAKELOCK_OPERATION_TIMEOUT_MS)
                TrackingDiagnostics.setPartialWakeLockHeld(this, true)
            }
            wakeLockUseCount++
        } catch (e: Exception) {
            Log.e(TAG, "Could not acquire WakeLock", e)
        }
    }

    @Synchronized
    private fun endWakeLockUse() {
        if (wakeLockUseCount > 0) wakeLockUseCount--
        if (wakeLockUseCount != 0) return
        TrackingDiagnostics.setPartialWakeLockHeld(this, false)
        releaseWakeLock()
    }

    private suspend fun <T> withTrackingWakeLock(block: suspend () -> T): T {
        beginWakeLockUse()
        return try {
            block()
        } finally {
            endWakeLockUse()
        }
    }

    @Synchronized
    private fun releaseWakeLock() {
        wakeLockUseCount = 0
        TrackingDiagnostics.setPartialWakeLockHeld(this, false)
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (e: Exception) {
            Log.e(TAG, "Error releasing WakeLock", e)
        } finally {
            wakeLock = null
        }
    }

    private suspend fun stopSession(notifyBackend: Boolean) {
        if (stopping) return
        stopping = true
        Log.i(TAG, "Stopping location tracking session (notifyBackend=$notifyBackend)")

        val app = applicationContext as VahanSpotApplication
        app.authSessionManager.setTrackingRequested(false)
        cleanupResources()

        if (notifyBackend && backendSharingEnabled && connectivityManager.isOnline()) {
            val result = apiClient.disableLocation()
            if (result.isSuccess) {
                app.authSessionManager.setPendingDisable(false)
                TrackingDiagnostics.recordEventSafely(this, "VPS sharing disabled")
            } else {
                app.authSessionManager.setPendingDisable(true)
                Log.w(TAG, "VPS disable will be retried when network is available")
            }
        } else if (notifyBackend && backendSharingEnabled) {
            app.authSessionManager.setPendingDisable(true)
        }

        app.authSessionManager.setBackendSharingEnabled(false)
        app.authSessionManager.clearTrackingSessionId()
        startJob?.cancel()

        // Only clear offline queue if user explicitly stopped tracking
        if (notifyBackend) {
            queueDb.clear()
        }

        TrackingDiagnostics.setPendingCount(this, queueDb.getQueueSize())
        TrackingDiagnostics.setServiceActive(this, false)
        TrackingDiagnostics.setWebSocketConnected(this, false)
        accountId = null
        accountRole = null
        trackingSessionId = null
        backendSharingEnabled = false
        activeService = null
        notifyTrackingState(false)
        connectivityManager.stopListening()
        realtimeWsClient.removeListener(this)
        releaseWakeLock()
        locationChannel.close()
        queueDb.close()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        serviceScope.cancel()
    }

    private fun cleanupResources() {
        authenticatedAndTracking = false
        fusedLocationManager.stopLocationUpdates()
        heartbeatJob?.cancel()
        queueFlushJob?.cancel()
        authRecoveryJob?.cancel()
        connectivityManager.stopListening()
        realtimeWsClient.removeListener(this)
        realtimeWsClient.disconnect()
        releaseWakeLock()
        FloatingBubbleService.stop(this)
        runCatching { queueDb.close() }
        activeService = null
    }

    override fun onDestroy() {
        if (!stopping) {
            TrackingDiagnostics.setServiceActive(this, false)
            notifyTrackingState(false)
            cleanupResources()
            serviceScope.cancel()
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun safeError(error: Throwable?): String = when (error) {
        is ApiException -> error.sanitizedSummary()
        null -> "Network unavailable"
        else -> error.javaClass.simpleName.ifBlank { "Network error" }
    }

    private fun deviceInfo(): String = "VahanSpot Android ${Build.VERSION.RELEASE} (${Build.MANUFACTURER} ${Build.MODEL})".take(255)
    private fun Location.toTrackingSample() = TrackingSample(
        latitude = latitude,
        longitude = longitude,
        accuracyMeters = accuracy.takeIf { hasAccuracy() },
        speedMetersPerSecond = speed.takeIf { hasSpeed() },
        observedAtMillis = time,
    )
    private fun AdaptiveTrackingMode.toRequestProfile() = LocationRequestProfile(
        intervalMillis = intervalMillis,
        minDisplacementMeters = minDisplacementMeters,
        highAccuracy = highAccuracy,
    )
    private fun Location.isValidForUpload(): Boolean {
        if (!latitude.isFinite() || latitude !in -90.0..90.0) return false
        if (!longitude.isFinite() || longitude !in -180.0..180.0) return false
        if (hasAccuracy() && (!accuracy.isFinite() || accuracy < 0f || accuracy > 100_000f)) return false
        if (hasSpeed() && (!speed.isFinite() || speed < 0f || speed > 500f)) return false
        if (hasBearing() && (!bearing.isFinite() || bearing < 0f || bearing > 360f)) return false
        if (hasAltitude() && (!altitude.isFinite() || altitude !in -1000.0..100_000.0)) return false
        val age = System.currentTimeMillis() - time
        return age <= TimeUnit.MINUTES.toMillis(3) && age >= -TimeUnit.SECONDS.toMillis(10)
    }
    private fun Location.accuracyOrNull(): Float? = if (hasAccuracy()) accuracy else null
    private fun Location.speedOrNull(): Float? = if (hasSpeed()) speed else null
    private fun Location.bearingOrNull(): Float? = if (hasBearing()) bearing else null

    private data class PendingFix(val location: Location, val observedAt: String)

    companion object {
        private const val TAG = "LocationTrackingService"
        private const val WAKELOCK_OPERATION_TIMEOUT_MS = 90_000L
        private const val MAX_AUTOMATIC_RETRIES = 8
        private const val MAX_AUTH_RECOVERY_ATTEMPTS = 5
        private const val AUTH_RECOVERY_INTERVAL_MS = 60_000L
        const val ACTION_START = "cloud.gearrent.vahanspot.ACTION_START"
        const val ACTION_STOP = "cloud.gearrent.vahanspot.ACTION_STOP"

        @Volatile private var activeService: LocationTrackingService? = null
        private val trackingStateListeners = mutableSetOf<(Boolean) -> Unit>()
        private val liveLocationListeners = mutableSetOf<RealtimeLocationListener>()

        fun isRunning(): Boolean = activeService != null

        fun addStateListener(listener: (Boolean) -> Unit) {
            synchronized(trackingStateListeners) {
                trackingStateListeners.add(listener)
                listener(isRunning())
            }
        }

        fun removeStateListener(listener: (Boolean) -> Unit) {
            synchronized(trackingStateListeners) { trackingStateListeners.remove(listener) }
        }

        fun addRealtimeListener(listener: RealtimeLocationListener) {
            synchronized(liveLocationListeners) { liveLocationListeners.add(listener) }
        }

        fun removeRealtimeListener(listener: RealtimeLocationListener) {
            synchronized(liveLocationListeners) { liveLocationListeners.remove(listener) }
        }

        private fun notifyTrackingState(isActive: Boolean) {
            synchronized(trackingStateListeners) { trackingStateListeners.toList().forEach { it(isActive) } }
        }

        fun startTracking(context: Context) {
            val intent = Intent(context, LocationTrackingService::class.java).setAction(ACTION_START)
            context.startForegroundService(intent)
        }

        fun stopTracking(context: Context) {
            val intent = Intent(context, LocationTrackingService::class.java).setAction(ACTION_STOP)
            context.startService(intent)
        }
    }
}
