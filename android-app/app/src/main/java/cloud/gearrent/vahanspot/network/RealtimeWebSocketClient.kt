package cloud.gearrent.vahanspot.network

import android.os.Handler
import android.os.Looper
import android.util.Log
import cloud.gearrent.vahanspot.BuildConfig
import cloud.gearrent.vahanspot.network.model.LiveMarker
import cloud.gearrent.vahanspot.network.model.LiveMarkerRemoved
import com.google.gson.Gson
import com.google.gson.JsonObject
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit
import kotlin.math.min

interface RealtimeLocationListener {
    fun onLocationUpdated(marker: LiveMarker)
    fun onLocationRemoved(removed: LiveMarkerRemoved)
    fun onConnectionStateChanged(isConnected: Boolean)
    fun onWebSocketDiagnostic(event: String, detail: String? = null) {}
}

class RealtimeWebSocketClient(
    private val wsUrl: String = defaultWsUrl()
) {

    private val gson = Gson()
    private val handler = Handler(Looper.getMainLooper())
    private val listeners = mutableSetOf<RealtimeLocationListener>()

    @Volatile private var webSocket: WebSocket? = null
    @Volatile private var isConnected = false
    private var shouldReconnect = false
    private var reconnectAttempt = 0

    private val client: OkHttpClient = OkHttpClient.Builder()
        .readTimeout(0, TimeUnit.MILLISECONDS) // Keep alive
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    fun addListener(listener: RealtimeLocationListener) {
        synchronized(listeners) {
            listeners.add(listener)
            listener.onConnectionStateChanged(isConnected)
        }
    }

    fun removeListener(listener: RealtimeLocationListener) {
        synchronized(listeners) {
            listeners.remove(listener)
        }
    }

    fun connect() {
        if (webSocket != null || isConnected) return
        shouldReconnect = true
        initiateConnection()
    }

    fun disconnect() {
        shouldReconnect = false
        handler.removeCallbacksAndMessages(null)
        webSocket?.close(1000, "Client disconnect")
        webSocket = null
        isConnected = false
        notifyConnectionState(false)
    }

    private fun initiateConnection() {
        try {
            val request = Request.Builder()
                .url(wsUrl)
                // Reverb validates the request Origin against its app allowlist.
                // Native OkHttp WebSockets omit Origin unless it is set explicitly.
                .header("Origin", BuildConfig.BASE_WEB_URL)
                .build()

            webSocket = client.newWebSocket(request, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    Log.d(TAG, "WebSocket opened")
                    notifyDiagnostic("transport_open", "HTTP ${response.code}")
                    handler.postDelayed({
                        if (this@RealtimeWebSocketClient.webSocket === webSocket && !isConnected) {
                            notifyDiagnostic("protocol_handshake_timeout")
                            webSocket.close(4000, "Reverb protocol handshake timeout")
                        }
                    }, PROTOCOL_HANDSHAKE_TIMEOUT_MS)
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    handleIncomingMessage(webSocket, text)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    Log.d(TAG, "WebSocket closed: $code $reason")
                    notifyDiagnostic("closed", "code=$code ${reason.take(100)}")
                    handleDisconnection()
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    Log.w(TAG, "WebSocket failure: ${t.message}")
                    notifyDiagnostic("failed", "status=${response?.code ?: "none"} type=${t.javaClass.simpleName}")
                    handleDisconnection()
                }
            })
        } catch (e: Exception) {
            Log.e(TAG, "Error initiating WebSocket: ${e.message}")
            handleDisconnection()
        }
    }

    private fun handleIncomingMessage(ws: WebSocket, text: String) {
        try {
            val json = gson.fromJson(text, JsonObject::class.java)
            val event = json.get("event")?.asString ?: return
            if (event.startsWith("pusher:") || event.startsWith("pusher_internal:")) {
                notifyDiagnostic("protocol_event", event)
            }

            when (event) {
                "pusher:connection_established" -> {
                    Log.i(TAG, "Pusher connection established, subscribing to live-map channel")
                    isConnected = true
                    reconnectAttempt = 0
                    notifyConnectionState(true)

                    // Subscribe to live-map
                    val subscribeMsg = JsonObject().apply {
                        addProperty("event", "pusher:subscribe")
                        add("data", JsonObject().apply {
                            addProperty("channel", CHANNEL_LIVE_MAP)
                        })
                    }
                    if (!ws.send(gson.toJson(subscribeMsg))) {
                        notifyDiagnostic("subscribe_send_failed")
                        ws.close(4000, "Could not subscribe to live-map")
                    } else {
                        notifyDiagnostic("subscribe_sent", CHANNEL_LIVE_MAP)
                    }
                }

                "pusher:ping" -> {
                    val pongMsg = JsonObject().apply {
                        addProperty("event", "pusher:pong")
                        add("data", JsonObject())
                    }
                    ws.send(gson.toJson(pongMsg))
                }

                "pusher:error", "pusher_internal:subscription_error" -> {
                    val errorData = json.get("data")?.let { data ->
                        if (data.isJsonPrimitive) runCatching { gson.fromJson(data.asString, JsonObject::class.java) }.getOrNull()
                        else data.takeIf { it.isJsonObject }?.asJsonObject
                    }
                    val code = errorData?.get("code")?.toString()?.take(40)
                    val message = errorData?.get("message")?.takeIf { it.isJsonPrimitive }?.asString?.take(120)
                    notifyDiagnostic("server_error", "event=$event code=$code message=$message")
                    ws.close(4001, "Reverb rejected subscription")
                }

                "pusher_internal:subscription_succeeded" -> {
                    notifyDiagnostic("subscription_succeeded", CHANNEL_LIVE_MAP)
                }

                ".live.location.updated", "live.location.updated" -> {
                    val dataElement = json.get("data")
                    val markerJson = if (dataElement.isJsonPrimitive) {
                        dataElement.asString
                    } else {
                        dataElement.toString()
                    }
                    val marker = gson.fromJson(markerJson, LiveMarker::class.java)
                    notifyLocationUpdated(marker)
                }

                ".live.location.removed", "live.location.removed" -> {
                    val dataElement = json.get("data")
                    val markerJson = if (dataElement.isJsonPrimitive) {
                        dataElement.asString
                    } else {
                        dataElement.toString()
                    }
                    val removed = gson.fromJson(markerJson, LiveMarkerRemoved::class.java)
                    notifyLocationRemoved(removed)
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error parsing WebSocket message: ${e.message}")
        }
    }

    private fun handleDisconnection() {
        webSocket = null
        val wasConnected = isConnected
        isConnected = false

        if (wasConnected) {
            notifyConnectionState(false)
        }

        if (shouldReconnect) {
            reconnectAttempt++
            // Exponential backoff: 1s, 2s, 4s, 8s, up to 30s
            val delaySeconds = min(30L, (1L shl min(reconnectAttempt, 5)))
            val delayMillis = delaySeconds * 1000L
            Log.i(TAG, "Reconnecting WebSocket in ${delaySeconds}s (attempt #$reconnectAttempt)")
            handler.postDelayed({
                if (shouldReconnect && webSocket == null) {
                    initiateConnection()
                }
            }, delayMillis)
        }
    }

    private fun notifyConnectionState(connected: Boolean) {
        handler.post {
            synchronized(listeners) {
                listeners.forEach { it.onConnectionStateChanged(connected) }
            }
        }
    }

    private fun notifyDiagnostic(event: String, detail: String? = null) {
        handler.post {
            synchronized(listeners) {
                listeners.forEach { it.onWebSocketDiagnostic(event, detail) }
            }
        }
    }

    private fun notifyLocationUpdated(marker: LiveMarker) {
        handler.post {
            synchronized(listeners) {
                listeners.forEach { it.onLocationUpdated(marker) }
            }
        }
    }

    private fun notifyLocationRemoved(removed: LiveMarkerRemoved) {
        handler.post {
            synchronized(listeners) {
                listeners.forEach { it.onLocationRemoved(removed) }
            }
        }
    }

    companion object {
        private const val TAG = "RealtimeWsClient"
        private const val PROTOCOL_HANDSHAKE_TIMEOUT_MS = 10_000L
        private fun defaultWsUrl(): String {
            val scheme = if (BuildConfig.REVERB_SCHEME.equals("https", ignoreCase = true)) "wss" else "ws"
            val port = BuildConfig.REVERB_PORT.toIntOrNull() ?: 443
            val defaultPort = (scheme == "wss" && port == 443) || (scheme == "ws" && port == 80)
            val portPart = if (defaultPort) "" else ":$port"
            return "$scheme://${BuildConfig.REVERB_HOST}$portPart/app/${BuildConfig.REVERB_APP_KEY}?protocol=7&client=android&version=${BuildConfig.VERSION_NAME}&flash=false"
        }
        const val CHANNEL_LIVE_MAP = "live-map"
    }
}
