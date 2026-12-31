package cloud.gearrent.vahanspot.service

import android.content.Context
import android.location.Location
import org.json.JSONArray
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class TrackingDiagnosticSnapshot(
    val serviceActive: Boolean,
    val accountRole: String,
    val gpsAvailable: Boolean,
    val latitude: Double?,
    val longitude: Double?,
    val accuracyMeters: Float?,
    val measuredAt: String?,
    val lastTransmissionAt: String?,
    val lastSuccessAt: String?,
    val serverReceivedAt: String?,
    val lastResponseCode: Int?,
    val lastResponseMillis: Long?,
    val pendingCount: Int,
    val gpsFixCount: Int,
    val locationUploadAttempts: Int,
    val heartbeatAttempts: Int,
    val adaptiveLocationMode: String,
    val partialWakeLockHeldMillis: Long,
    val successfulCount: Int,
    val failedCount: Int,
    val averageTransmissionIntervalMillis: Long?,
    val websocketConnected: Boolean,
    val lastError: String?,
    val log: List<String>
)

/** Private, token-free diagnostics used by the in-app GPS diagnostics screen. */
object TrackingDiagnostics {
    private const val PREFS = "tracking_diagnostics"
    private const val LOG_KEY = "events"
    private const val MAX_LOG_ENTRIES = 1500
    @Volatile private var latestLatitude: Double? = null
    @Volatile private var latestLongitude: Double? = null

    @Synchronized
    fun recordEventSafely(context: Context, message: String) = record(context, message)

    @Synchronized
    fun recordEventThrottled(context: Context, key: String, intervalMillis: Long, message: String) {
        if (!key.matches(Regex("[A-Za-z0-9_-]{1,60}"))) return
        val p = prefs(context)
        val now = System.currentTimeMillis()
        val storageKey = "throttle_$key"
        if (now - p.getLong(storageKey, 0L) < intervalMillis) return
        p.edit().putLong(storageKey, now).apply()
        record(context, message)
    }

    /** Records a safe app action key; never pass text entered by the user. */
    @Synchronized
    fun recordUserAction(context: Context, action: String) {
        val safeAction = action.takeIf { it.matches(Regex("[A-Za-z0-9_.:-]{1,80}")) } ?: return
        record(context, "User action: $safeAction")
    }

    @Synchronized
    fun clearLog(context: Context) {
        prefs(context).edit().putString(LOG_KEY, "[]").apply()
    }

    fun exportText(context: Context): String {
        val snapshot = snapshot(context)
        val permissionStatus = cloud.gearrent.vahanspot.ui.PermissionHelper.getPermissionStatusSummary(context)
        return buildString {
            appendLine("VahanSpot Android diagnostic log")
            appendLine("Exported: ${isoTime(System.currentTimeMillis())}")
            appendLine("Device: ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}; Android ${android.os.Build.VERSION.RELEASE}")
            appendLine("Service: ${if (snapshot.serviceActive) "active" else "stopped"}; GPS available: ${snapshot.gpsAvailable}; WebSocket: ${snapshot.websocketConnected}")
            appendLine("Permissions: precise=${permissionStatus["fine_location"] == true}, approximate=${permissionStatus["coarse_location"] == true}, background=${permissionStatus["background_location"] == true}, notifications=${permissionStatus["notifications"] == true}, overlay=${permissionStatus["overlay"] == true}")
            appendLine("Last GPS observation: ${snapshot.measuredAt ?: "—"}; last server acknowledgement: ${snapshot.serverReceivedAt ?: "—"}")
            appendLine("HTTP result: ${snapshot.lastResponseCode ?: "—"}; pending=${snapshot.pendingCount}; successes=${snapshot.successfulCount}; failures=${snapshot.failedCount}; last error=${snapshot.lastError ?: "—"}")
            appendLine("Measurements: GPS fixes=${snapshot.gpsFixCount}; location HTTP attempts=${snapshot.locationUploadAttempts}; heartbeat attempts=${snapshot.heartbeatAttempts}; GPS mode=${snapshot.adaptiveLocationMode}; partial wake-lock time=${snapshot.partialWakeLockHeldMillis}ms")
            appendLine()
            appendLine("Event log (UTC):")
            snapshot.log.forEach(::appendLine)
        }
    }

    @Synchronized
    fun setServiceActive(context: Context, active: Boolean) {
        val p = prefs(context)
        val previous = p.getBoolean("service_active", false)
        p.edit().putBoolean("service_active", active).apply()
        if (previous != active) record(context, if (active) "Native location service started" else "Native location service stopped")
    }

    @Synchronized
    fun setRole(context: Context, role: String) {
        prefs(context).edit().putString("role", role).apply()
        record(context, "Authenticated role verified")
    }

    @Synchronized
    fun setGpsAvailable(context: Context, available: Boolean) {
        val p = prefs(context)
        val previous = p.getBoolean("gps_available", false)
        p.edit().putBoolean("gps_available", available).apply()
        if (previous != available) record(context, if (available) "Location provider available" else "Location provider unavailable")
    }

    @Synchronized
    fun recordFix(context: Context, location: Location) {
        val measuredAt = isoTime(location.time)
        latestLatitude = location.latitude
        latestLongitude = location.longitude
        cloud.gearrent.vahanspot.network.RemoteDiagnosticAgent.recordLocationFix(
            location.latitude, location.longitude, if (location.hasAccuracy()) location.accuracy else -1f, measuredAt
        )
        val p = prefs(context)
        p.edit()
            .putFloat("accuracy", if (location.hasAccuracy()) location.accuracy else -1f)
            .putString("measured_at", measuredAt)
            .putInt("gps_fix_count", p.getInt("gps_fix_count", 0) + 1)
            .apply()
        val now = System.currentTimeMillis()
        if (now - p.getLong("last_fix_event_epoch", 0L) >= 60_000L) {
            p.edit().putLong("last_fix_event_epoch", now).apply()
            record(context, "Native GPS fixes are arriving")
        }
    }

    @Synchronized
    fun recordLocationUploadAttempt(context: Context) {
        val p = prefs(context)
        p.edit().putInt("location_upload_attempts", p.getInt("location_upload_attempts", 0) + 1).apply()
    }

    @Synchronized
    fun recordHeartbeatAttempt(context: Context) {
        val p = prefs(context)
        p.edit().putInt("heartbeat_attempts", p.getInt("heartbeat_attempts", 0) + 1).apply()
    }

    @Synchronized
    fun setAdaptiveLocationMode(context: Context, mode: String) {
        prefs(context).edit().putString("adaptive_location_mode", mode).apply()
    }

    @Synchronized
    fun setPartialWakeLockHeld(context: Context, held: Boolean) {
        val p = prefs(context)
        val now = System.currentTimeMillis()
        val startedAt = p.getLong("partial_wakelock_started_at", 0L)
        if (held && startedAt == 0L) {
            p.edit().putLong("partial_wakelock_started_at", now).apply()
        } else if (!held && startedAt > 0L) {
            val total = p.getLong("partial_wakelock_total_ms", 0L) + (now - startedAt).coerceAtLeast(0L)
            p.edit().putLong("partial_wakelock_total_ms", total).remove("partial_wakelock_started_at").apply()
        }
    }

    @Synchronized
    fun recordTransmission(
        context: Context,
        success: Boolean,
        responseCode: Int?,
        responseMillis: Long?,
        error: String? = null,
        serverReceivedAt: String? = null
    ) {
        val p = prefs(context)
        val now = System.currentTimeMillis()
        val editor = p.edit()
            .putString("last_transmission_at", isoTime(now))
            .putLong("last_response_millis", responseMillis ?: -1L)
            .putInt("last_response_code", responseCode ?: -1)

        if (success) {
            val previousSuccess = p.getLong("last_success_epoch", 0L)
            val intervalsTotal = p.getLong("intervals_total", 0L)
            val intervalsCount = p.getLong("intervals_count", 0L)
            if (previousSuccess > 0L && now >= previousSuccess) {
                editor.putLong("intervals_total", intervalsTotal + (now - previousSuccess))
                    .putLong("intervals_count", intervalsCount + 1L)
            }
            editor.putLong("last_success_epoch", now)
                .putString("last_success_at", isoTime(now))
                .putInt("successful_count", p.getInt("successful_count", 0) + 1)
                .remove("last_error")
            if (!serverReceivedAt.isNullOrBlank()) editor.putString("server_received_at", serverReceivedAt)
        } else {
            editor.putInt("failed_count", p.getInt("failed_count", 0) + 1)
                .putString("last_error", error ?: "Transmission failed")
        }
        editor.apply()
        if (success) {
            val lastEvent = p.getLong("last_success_event_epoch", 0L)
            if (now - lastEvent >= 60_000L) {
                p.edit().putLong("last_success_event_epoch", now).apply()
                record(context, "Location updates are being accepted by VPS")
            }
        } else {
            record(context, "Location update failed${responseCode?.let { " (HTTP $it)" } ?: ""}${error?.let { ": $it" } ?: ""}")
        }
    }

    @Synchronized
    fun setPendingCount(context: Context, count: Int) {
        prefs(context).edit().putInt("pending_count", count.coerceAtLeast(0)).apply()
    }

    @Synchronized
    fun setWebSocketConnected(context: Context, connected: Boolean) {
        val p = prefs(context)
        val previous = p.getBoolean("websocket_connected", false)
        p.edit().putBoolean("websocket_connected", connected).apply()
        if (previous != connected) record(context, if (connected) "Live WebSocket connected" else "Live WebSocket disconnected")
    }

    @Synchronized
    fun snapshot(context: Context): TrackingDiagnosticSnapshot {
        val p = prefs(context)
        val accuracy = p.getFloat("accuracy", -1f)
        val successfulIntervals = p.getLong("intervals_count", 0L)
        val logArray = try { JSONArray(p.getString(LOG_KEY, "[]")) } catch (_: Exception) { JSONArray() }
        val log = (0 until logArray.length()).mapNotNull { index -> logArray.optString(index).takeIf(String::isNotBlank) }
        return TrackingDiagnosticSnapshot(
            serviceActive = p.getBoolean("service_active", false),
            accountRole = p.getString("role", "Unknown") ?: "Unknown",
            gpsAvailable = p.getBoolean("gps_available", false),
            latitude = latestLatitude,
            longitude = latestLongitude,
            accuracyMeters = accuracy.takeIf { it >= 0f },
            measuredAt = p.getString("measured_at", null),
            lastTransmissionAt = p.getString("last_transmission_at", null),
            lastSuccessAt = p.getString("last_success_at", null),
            serverReceivedAt = p.getString("server_received_at", null),
            lastResponseCode = p.getInt("last_response_code", -1).takeIf { it >= 0 },
            lastResponseMillis = p.getLong("last_response_millis", -1L).takeIf { it >= 0L },
            pendingCount = p.getInt("pending_count", 0),
            gpsFixCount = p.getInt("gps_fix_count", 0),
            locationUploadAttempts = p.getInt("location_upload_attempts", 0),
            heartbeatAttempts = p.getInt("heartbeat_attempts", 0),
            adaptiveLocationMode = p.getString("adaptive_location_mode", "unknown") ?: "unknown",
            partialWakeLockHeldMillis = p.getLong("partial_wakelock_total_ms", 0L) +
                (p.getLong("partial_wakelock_started_at", 0L).takeIf { it > 0L }?.let { (System.currentTimeMillis() - it).coerceAtLeast(0L) } ?: 0L),
            successfulCount = p.getInt("successful_count", 0),
            failedCount = p.getInt("failed_count", 0),
            averageTransmissionIntervalMillis = if (successfulIntervals > 0L) p.getLong("intervals_total", 0L) / successfulIntervals else null,
            websocketConnected = p.getBoolean("websocket_connected", false),
            lastError = p.getString("last_error", null),
            log = log
        )
    }

    @Synchronized
    private fun record(context: Context, message: String) {
        val p = prefs(context)
        val values = try { JSONArray(p.getString(LOG_KEY, "[]")) } catch (_: Exception) { JSONArray() }
        val entries = (0 until values.length()).mapNotNull { values.optString(it).takeIf(String::isNotBlank) }.toMutableList()
        entries.add("${isoTime(System.currentTimeMillis())}  $message")
        while (entries.size > MAX_LOG_ENTRIES) entries.removeAt(0)
        val out = JSONArray().apply { entries.forEach(::put) }
        p.edit().putString(LOG_KEY, out.toString()).apply()
        cloud.gearrent.vahanspot.network.RemoteDiagnosticAgent.record(
            "app.diagnostic_event",
            mapOf("message" to message.replace(Regex("(?i)(bearer\\s+|token[=: ]+|cookie[=: ]+)[^\\s,;]+"), "[redacted]").take(350))
        )
    }

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun isoTime(epochMillis: Long): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC")
    }.format(Date(epochMillis))
}
