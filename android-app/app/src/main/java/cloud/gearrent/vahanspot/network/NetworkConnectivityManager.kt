package cloud.gearrent.vahanspot.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.Looper
import android.util.Log
import cloud.gearrent.vahanspot.service.TrackingDiagnostics

class NetworkConnectivityManager(
    private val context: Context,
    private val onNetworkRestored: () -> Unit
) {

    private val connectivityManager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val mainHandler = Handler(Looper.getMainLooper())
    private var isConnected = false
    private var isRegistered = false

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            Log.d(TAG, "Network became available")
            val wasOffline = !isConnected
            setConnected(checkCurrentConnectivity())
            if (wasOffline) {
                mainHandler.post {
                    onNetworkRestored()
                }
            }
        }

        override fun onLost(network: Network) {
            Log.d(TAG, "Network lost")
            setConnected(checkCurrentConnectivity())
        }

        override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
            val hasInternet = networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                    networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
            if (hasInternet && !isConnected) {
                setConnected(true)
                mainHandler.post {
                    onNetworkRestored()
                }
            }
        }
    }

    init {
        isConnected = checkCurrentConnectivity()
    }

    fun startListening() {
        if (isRegistered) return
        try {
            val request = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            connectivityManager.registerNetworkCallback(request, networkCallback)
            isRegistered = true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to register network callback: ${e.message}")
        }
    }

    fun stopListening() {
        if (!isRegistered) return
        try {
            connectivityManager.unregisterNetworkCallback(networkCallback)
            isRegistered = false
        } catch (e: Exception) {
            Log.e(TAG, "Failed to unregister network callback: ${e.message}")
        }
    }

    fun isOnline(): Boolean {
        return checkCurrentConnectivity()
    }

    private fun checkCurrentConnectivity(): Boolean {
        return try {
            val activeNetwork = connectivityManager.activeNetwork ?: return false
            val capabilities = connectivityManager.getNetworkCapabilities(activeNetwork) ?: return false
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        } catch (e: Exception) {
            false
        }
    }

    private fun setConnected(connected: Boolean) {
        val changed = isConnected != connected
        isConnected = connected
        if (changed) {
            TrackingDiagnostics.recordEventSafely(
                context,
                if (connected) "Network connectivity restored" else "Network connectivity lost"
            )
        }
    }

    companion object {
        private const val TAG = "NetworkConnManager"
    }
}
