package cloud.gearrent.vahanspot.network

import android.content.Context
import android.os.Build
import cloud.gearrent.vahanspot.BuildConfig
import cloud.gearrent.vahanspot.storage.AuthSessionManager
import com.google.gson.Gson
import com.google.gson.JsonObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.ArrayDeque
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.min

/** Opt-in, debug-variant-only diagnostics. No auth/session cookies are included in event data. */
object RemoteDiagnosticAgent {
    private const val API = "https://vahanspot.in/api/v1"
    private const val REVERB_KEY = "2ezdwp0sm918nve8judm"
    private val gson = Gson()
    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val executor = Executors.newSingleThreadScheduledExecutor()
    private val queue = ArrayDeque<Map<String, Any?>>()
    private val httpClient = OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS).writeTimeout(15, TimeUnit.SECONDS).build()
    private val socketClient = OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(0, TimeUnit.MILLISECONDS).pingInterval(20, TimeUnit.SECONDS).build()
    @Volatile private var context: Context? = null
    @Volatile private var manager: AuthSessionManager? = null
    @Volatile private var socket: WebSocket? = null
    @Volatile private var stopped = true
    @Volatile private var connected = false
    @Volatile private var attempts = 0
    @Volatile private var lastGpsEventAt = 0L
    private var flushScheduled = false

    fun pair(context: Context, code: String, coordinatesAllowed: Boolean): Result<String> = runCatching {
        check(BuildConfig.REMOTE_DIAGNOSTICS_ENABLED) { "Remote diagnostics are available only in the debug build." }
        val sessionManager = (context.applicationContext as cloud.gearrent.vahanspot.VahanSpotApplication).authSessionManager
        val userToken = sessionManager.getAuthToken().orEmpty()
        check(userToken.isNotBlank()) { "Sign in before pairing this device." }
        val payload = JsonObject().apply {
            addProperty("code", code)
            addProperty("name", "${Build.MANUFACTURER} ${Build.MODEL}".take(120))
            addProperty("model", "${Build.MANUFACTURER} ${Build.MODEL}".take(120))
            addProperty("android_version", Build.VERSION.RELEASE.take(40))
            addProperty("app_version", BuildConfig.VERSION_NAME)
        }.toString().toRequestBody(jsonType)
        val request = Request.Builder().url("$API/diagnostics/pair").post(payload)
            .header("Accept", "application/json").header("Authorization", "Bearer $userToken").build()
        httpClient.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            check(response.isSuccessful) { "Pairing failed (HTTP ${response.code}). ${body.take(200)}" }
            val json = gson.fromJson(body, JsonObject::class.java)
            val deviceId = json.get("device_id").asString
            sessionManager.saveDiagnosticSession(deviceId, json.get("device_token").asString, json.get("session_id").asString, json.get("expires_at").asString, coordinatesAllowed)
            start(context.applicationContext)
            "Paired. Diagnostic access expires in 24 hours."
        }
    }

    @Synchronized fun start(appContext: Context) {
        if (!BuildConfig.REMOTE_DIAGNOSTICS_ENABLED) return
        val auth = (appContext.applicationContext as? cloud.gearrent.vahanspot.VahanSpotApplication)?.authSessionManager ?: return
        if (auth.diagnosticToken().isNullOrBlank() || auth.diagnosticDeviceId().isNullOrBlank()) return
        context = appContext.applicationContext; manager = auth; stopped = false
        record("diagnostics.connected", mapOf("transport" to "wss+https"))
        connectSocket()
        synchronized(queue) { if (!flushScheduled) {
            flushScheduled = true
            executor.scheduleWithFixedDelay({ record("diagnostics.heartbeat", mapOf("websocket_connected" to connected)); flush() }, 1, 20, TimeUnit.SECONDS)
            executor.scheduleWithFixedDelay({ flush() }, 2, 5, TimeUnit.SECONDS)
        } }
    }

    @Synchronized fun disconnect() {
        stopped = true; connected = false; socket?.close(1000, "User disconnected diagnostics"); socket = null
        val auth = manager
        if (auth != null) {
            val token = auth.diagnosticToken()
            record("diagnostics.disconnected", emptyMap())
            executor.execute {
                flush()
                if (!token.isNullOrBlank()) runCatching {
                    httpClient.newCall(Request.Builder().url("$API/diagnostics/device/disconnect").post("{}".toRequestBody(jsonType)).header("Authorization", "Bearer $token").build()).execute().close()
                }
                auth.clearDiagnosticSession()
            }
        }
    }

    fun record(type: String, payload: Map<String, Any?> = emptyMap()) {
        if (!BuildConfig.REMOTE_DIAGNOSTICS_ENABLED || manager?.diagnosticToken().isNullOrBlank()) return
        val safeType = type.takeIf { it.matches(Regex("[A-Za-z0-9_.:-]{1,80}")) } ?: "diagnostics.event"
        val coordinateConsent = manager?.diagnosticCoordinatesAllowed() == true && payload["coordinate_consent"] == true
        val blocked = setOf("password", "cookie", "set-cookie", "authorization", "token", "access_token", "refresh_token", "device_token", "secret", "api_key", "csrf", "xsrf-token", "latitude", "longitude", "coordinates")
        val safe = payload.filterKeys { it.lowercase() !in blocked || (coordinateConsent && it.lowercase() in setOf("latitude", "longitude")) }.mapValues { (_, value) ->
            if (value is String) value.replace(Regex("(?i)(bearer\\s+|(?:access|refresh|device)?_?token[=: ]+|(?:cookie|authorization|password|secret)[=: ]+)[^\\s,;\\\"}]+"), "$1[redacted]").take(500) else value
        }
        synchronized(queue) {
            if (queue.size >= 1000) queue.removeFirst()
            queue.addLast(mapOf("type" to safeType, "occurred_at" to java.time.Instant.now().toString(), "payload" to safe))
        }
    }

    fun recordLocationFix(latitude: Double, longitude: Double, accuracy: Float, observedAt: String) {
        val now = System.currentTimeMillis()
        if (now - lastGpsEventAt < 15_000L) return
        lastGpsEventAt = now
        val consent = manager?.diagnosticCoordinatesAllowed() == true
        val payload = mutableMapOf<String, Any?>("accuracy_meters" to accuracy, "observed_at" to observedAt, "coordinate_consent" to consent)
        if (consent) { payload["latitude"] = latitude; payload["longitude"] = longitude }
        record("gps.fix", payload)
    }

    private fun connectSocket() {
        if (stopped || socket != null) return
        val request = Request.Builder().url("wss://vahanspot.in/app/$REVERB_KEY?protocol=7&client=android-debug&version=${BuildConfig.VERSION_NAME}&flash=false").header("Origin", BuildConfig.BASE_WEB_URL).build()
        socket = socketClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                record("websocket.transport_open", mapOf("status" to response.code))
                executor.schedule({
                    if (!stopped && !connected && socket === webSocket) {
                        record("websocket.handshake_timeout")
                        webSocket.close(4000, "Reverb protocol handshake timeout")
                    }
                }, 10, TimeUnit.SECONDS)
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                runCatching {
                    val message = gson.fromJson(text, JsonObject::class.java)
                    val eventName = message.get("event")?.asString ?: return
                    when (eventName) {
                        "pusher:connection_established" -> {
                            val dataElement = message.get("data") ?: return
                            val connectionData = if (dataElement.isJsonPrimitive) {
                                runCatching { gson.fromJson(dataElement.asString, JsonObject::class.java) }.getOrNull()
                            } else dataElement.asJsonObject
                            val socketId = connectionData?.get("socket_id")?.asString
                            if (socketId.isNullOrBlank()) {
                                record("websocket.protocol_error", mapOf("event" to "connection_established", "reason" to "missing_socket_id"))
                                return
                            }
                            record("websocket.protocol_connected", mapOf("data_type" to if (dataElement.isJsonPrimitive) "string" else "object"))
                            record("websocket.authorizing")
                            authorizeAndSubscribe(webSocket, socketId)
                        }
                        "pusher:ping" -> webSocket.send("{\"event\":\"pusher:pong\",\"data\":{}}")
                        "pusher_internal:subscription_succeeded" -> { connected = true; attempts = 0; record("websocket.connected") }
                        "pusher:error", "pusher_internal:subscription_error" -> {
                            val dataElement = message.get("data")
                            val errorData = if (dataElement?.isJsonPrimitive == true) {
                                runCatching { gson.fromJson(dataElement.asString, JsonObject::class.java) }.getOrNull()
                            } else dataElement?.takeIf { it.isJsonObject }?.asJsonObject
                            val errorMessage = errorData?.get("message")?.takeIf { it.isJsonPrimitive }?.asString
                            val errorCode = errorData?.get("code")?.toString()?.take(40)
                            record("websocket.server_error", mapOf(
                                "event" to eventName,
                                "code" to errorCode,
                                "message" to errorMessage?.take(180),
                                "data_type" to (dataElement?.let { if (it.isJsonPrimitive) "string" else "object" } ?: "missing")
                            ))
                        }
                        "diagnostics.command" -> {
                            val element = message.get("data")
                            val command = if (element?.isJsonPrimitive == true) gson.fromJson(element.asString, JsonObject::class.java) else element?.asJsonObject
                            if (command != null) executeCommand(command.get("id")?.asString.orEmpty(), command.get("command")?.asString.orEmpty())
                        }
                    }
                }.onFailure { record("websocket.protocol_error", mapOf("reason" to (it.message ?: "invalid Reverb message").take(120))) }
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                connected = false; socket = null; record("websocket.failed", mapOf("status" to response?.code, "message" to (t.message ?: "connection failed").take(200))); reconnect()
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { connected = false; socket = null; record("websocket.closed", mapOf("code" to code, "reason" to reason.take(120))); reconnect() }
        })
    }

    private fun authorizeAndSubscribe(ws: WebSocket, socketId: String) {
        executor.execute {
            try {
                val deviceId = manager?.diagnosticDeviceId() ?: return@execute
                val channel = "private-diagnostics.device.$deviceId"
                val body = JsonObject().apply { addProperty("socket_id", socketId); addProperty("channel_name", channel) }.toString().toRequestBody(jsonType)
                val request = Request.Builder().url("$API/diagnostics/device/broadcast-auth").post(body).header("Authorization", "Bearer ${manager?.diagnosticToken()}").build()
                httpClient.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) {
                        record("websocket.auth_failed", mapOf("status" to response.code))
                        ws.close(4001, "Private channel authorization failed")
                        return@use
                    }
                    val auth = gson.fromJson(response.body?.string().orEmpty(), JsonObject::class.java).get("auth").asString
                    val subscribe = JsonObject().apply { addProperty("event", "pusher:subscribe"); add("data", JsonObject().apply { addProperty("channel", channel); addProperty("auth", auth) }) }
                    if (ws.send(gson.toJson(subscribe))) record("websocket.subscription_requested")
                    else record("websocket.auth_failed", mapOf("reason" to "subscribe_send_failed"))
                }
            } catch (_: Exception) { record("websocket.auth_failed", mapOf("reason" to "authorization_request_failed")); ws.close(4001, "Private channel authorization failed") }
        }
    }

    private fun executeCommand(id: String, action: String) {
        val allowed = setOf("snapshot", "backend_health", "permission_snapshot", "reverb_check")
        if (id.isBlank() || action !in allowed) { record("diagnostics.command_rejected", mapOf("command" to action.take(80))); return }
        executor.execute {
            try {
                val appContext = context ?: return@execute
                val result: Map<String, Any?> = when (action) {
                    "snapshot" -> {
                        val snapshot = cloud.gearrent.vahanspot.service.TrackingDiagnostics.snapshot(appContext)
                        mapOf("service_active" to snapshot.serviceActive, "gps_available" to snapshot.gpsAvailable,
                            "accuracy_meters" to snapshot.accuracyMeters, "observed_at" to snapshot.measuredAt,
                            "last_http_status" to snapshot.lastResponseCode, "last_transmission_at" to snapshot.lastTransmissionAt,
                            "last_server_ack_at" to snapshot.serverReceivedAt, "successful_count" to snapshot.successfulCount,
                            "failed_count" to snapshot.failedCount, "websocket_connected" to snapshot.websocketConnected)
                    }
                    "permission_snapshot" -> cloud.gearrent.vahanspot.ui.PermissionHelper.getPermissionStatusSummary(appContext)
                    "reverb_check" -> mapOf("connected" to connected, "reconnect_attempts" to attempts)
                    else -> {
                        val started = System.currentTimeMillis()
                        val response = httpClient.newCall(Request.Builder().url("https://vahanspot.in/api/health").get().header("Accept", "application/json").build()).execute()
                        response.use { mapOf("http_status" to it.code, "healthy" to it.isSuccessful, "duration_ms" to (System.currentTimeMillis() - started)) }
                    }
                }
                record("command.result", mapOf("command_id" to id, "command" to action, "status" to "completed", "result" to result))
            } catch (error: Exception) {
                record("command.result", mapOf("command_id" to id, "command" to action, "status" to "failed", "error" to (error.message ?: "command failed").take(180)))
            }
        }
    }

    private fun reconnect() {
        if (stopped) return
        attempts++
        val seconds = min(60L, 1L shl min(attempts, 6))
        record("websocket.reconnecting", mapOf("attempt" to attempts, "delay_seconds" to seconds))
        executor.schedule({ if (!stopped) connectSocket() }, seconds, TimeUnit.SECONDS)
    }

    private fun flush() {
        if (stopped && manager?.diagnosticToken().isNullOrBlank()) return
        val auth = manager ?: return
        val token = auth.diagnosticToken() ?: return
        val sessionId = auth.diagnosticSessionId() ?: return
        val batch = synchronized(queue) { buildList { repeat(minOf(50, queue.size)) { add(queue.removeFirst()) } } }
        if (batch.isEmpty()) return
        val body = gson.toJson(mapOf("session_id" to sessionId, "events" to batch)).toRequestBody(jsonType)
        val request = Request.Builder().url("$API/diagnostics/device/events").post(body).header("Authorization", "Bearer $token").header("Accept", "application/json").build()
        try {
            httpClient.newCall(request).execute().use { response ->
                if (response.code == 401 || response.code == 403) {
                    stopped = true; connected = false; socket?.close(1000, "Diagnostic credential revoked"); socket = null
                    auth.clearDiagnosticSession(); synchronized(queue) { queue.clear() }
                } else if (!response.isSuccessful) synchronized(queue) { batch.reversed().forEach(queue::addFirst) }
            }
        } catch (_: Exception) { synchronized(queue) { batch.reversed().forEach(queue::addFirst) } }
    }
}
