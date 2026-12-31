package cloud.gearrent.vahanspot.ui

import android.content.Context
import android.content.Intent
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import cloud.gearrent.vahanspot.service.LocationTrackingService
import cloud.gearrent.vahanspot.service.TrackingDiagnostics
import cloud.gearrent.vahanspot.network.RemoteDiagnosticAgent
import cloud.gearrent.vahanspot.BuildConfig
import java.util.Locale

class TrackingDiagnosticsActivity : AppCompatActivity() {
    private lateinit var statusText: TextView
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            renderSnapshot()
            handler.postDelayed(this, REFRESH_INTERVAL_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(20))
            setBackgroundColor(0xFF101A18.toInt())
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        header.addView(TextView(this).apply {
            text = getString(cloud.gearrent.vahanspot.R.string.gps_diagnostics_title)
            textSize = 22f
            setTextColor(0xFFFFFFFF.toInt())
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        header.addView(Button(this).apply {
            text = getString(cloud.gearrent.vahanspot.R.string.done)
            setOnClickListener { finish() }
        })
        root.addView(header)

        val subtitle = TextView(this).apply {
            text = getString(cloud.gearrent.vahanspot.R.string.gps_diagnostics_desc)
            textSize = 13f
            setTextColor(0xFFB6C7C0.toInt())
            setPadding(0, dp(6), 0, dp(14))
        }
        root.addView(subtitle)

        statusText = TextView(this).apply {
            textSize = 13f
            setTextColor(0xFFE8F4EF.toInt())
            setPadding(dp(14), dp(14), dp(14), dp(14))
            setBackgroundColor(0xFF172822.toInt())
            typeface = android.graphics.Typeface.MONOSPACE
        }
        root.addView(statusText)

        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(10))
        }
        actions.addView(Button(this).apply {
            text = "Share diagnostic log"
            setOnClickListener {
                TrackingDiagnostics.recordUserAction(this@TrackingDiagnosticsActivity, "diagnostics.export")
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "VahanSpot Android diagnostic log")
                    putExtra(Intent.EXTRA_TEXT, TrackingDiagnostics.exportText(this@TrackingDiagnosticsActivity))
                }
                startActivity(Intent.createChooser(shareIntent, "Share diagnostic log"))
            }
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        actions.addView(Button(this).apply {
            text = "Clear log"
            setOnClickListener {
                AlertDialog.Builder(this@TrackingDiagnosticsActivity)
                    .setTitle("Clear diagnostic log?")
                    .setMessage("This removes the saved event history from this device.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Clear") { _, _ ->
                        TrackingDiagnostics.clearLog(this@TrackingDiagnosticsActivity)
                        TrackingDiagnostics.recordUserAction(this@TrackingDiagnosticsActivity, "diagnostics.log_cleared")
                        Toast.makeText(this@TrackingDiagnosticsActivity, "Diagnostic log cleared", Toast.LENGTH_SHORT).show()
                        renderSnapshot()
                    }
                    .show()
            }
        })
        if (BuildConfig.REMOTE_DIAGNOSTICS_ENABLED) {
            actions.addView(Button(this).apply {
                text = if ((application as cloud.gearrent.vahanspot.VahanSpotApplication).authSessionManager.diagnosticToken().isNullOrBlank()) "Pair remote diagnostics" else "Disconnect remote diagnostics"
                setOnClickListener {
                    val manager = (application as cloud.gearrent.vahanspot.VahanSpotApplication).authSessionManager
                    if (!manager.diagnosticToken().isNullOrBlank()) {
                        AlertDialog.Builder(this@TrackingDiagnosticsActivity).setTitle("Disconnect diagnostics?")
                            .setMessage("This revokes the remote diagnostic credential. GPS location sharing continues normally.")
                            .setNegativeButton("Cancel", null).setPositiveButton("Disconnect") { _, _ ->
                                RemoteDiagnosticAgent.disconnect()
                                Toast.makeText(this@TrackingDiagnosticsActivity, "Remote diagnostics disconnected", Toast.LENGTH_SHORT).show()
                                renderSnapshot()
                            }.show()
                    } else showPairDialog()
                }
            })
        }
        root.addView(actions)

        val scroll = ScrollView(this)
        scroll.addView(root)
        setContentView(scroll)
        renderSnapshot()
    }

    override fun onResume() {
        super.onResume()
        TrackingDiagnostics.recordUserAction(this, "diagnostics.screen_opened")
        handler.removeCallbacks(refresh)
        handler.post(refresh)
    }

    override fun onPause() {
        handler.removeCallbacks(refresh)
        TrackingDiagnostics.recordUserAction(this, "diagnostics.screen_closed")
        super.onPause()
    }

    private fun renderSnapshot() {
        val snapshot = TrackingDiagnostics.snapshot(this)
        val permissionStatus = PermissionHelper.getPermissionStatusSummary(this)
        val locationManager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val providerEnabled = try {
            locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
        } catch (_: Exception) {
            false
        }
        val averageInterval = snapshot.averageTransmissionIntervalMillis?.let { "${it / 1000.0}s" } ?: "—"
        val logLines = snapshot.log.takeLast(25).joinToString("\n").ifBlank { "No diagnostic events yet." }
        statusText.text = buildString {
            if (BuildConfig.REMOTE_DIAGNOSTICS_ENABLED) {
                val manager = (application as cloud.gearrent.vahanspot.VahanSpotApplication).authSessionManager
                appendLine("Remote diagnostics: ${if (manager.diagnosticToken().isNullOrBlank()) "NOT PAIRED" else "OPTED IN"}")
            }
            appendLine("Native service: ${if (LocationTrackingService.isRunning() && snapshot.serviceActive) "RUNNING" else "STOPPED"}")
            appendLine("Account role: ${snapshot.accountRole}")
            appendLine("Precise location: ${yesNo(permissionStatus["fine_location"] == true)}")
            appendLine("Approximate location: ${yesNo(permissionStatus["coarse_location"] == true)}")
            appendLine("Background location: ${yesNo(permissionStatus["background_location"] == true)}")
            appendLine("Notifications: ${yesNo(permissionStatus["notifications"] == true)}")
            appendLine("GPS provider: ${if (providerEnabled && snapshot.gpsAvailable) "AVAILABLE" else if (providerEnabled) "ON / WAITING FOR FIX" else "OFF"}")
            appendLine("Latest coordinates: ${snapshot.latitude?.let { String.format(Locale.US, "%.6f", it) } ?: "—"}, ${snapshot.longitude?.let { String.format(Locale.US, "%.6f", it) } ?: "—"}")
            appendLine("Accuracy: ${snapshot.accuracyMeters?.let { "±${it} m" } ?: "—"}")
            appendLine("GPS measurement: ${formatDate(snapshot.measuredAt)}")
            appendLine("Last transmission: ${formatDate(snapshot.lastTransmissionAt)}")
            appendLine("Last VPS accepted: ${formatDate(snapshot.lastSuccessAt)}")
            appendLine("VPS received at: ${formatDate(snapshot.serverReceivedAt)}")
            appendLine("Last HTTP response: ${snapshot.lastResponseCode?.toString() ?: "—"} (${snapshot.lastResponseMillis?.let { "${it}ms" } ?: "—"})")
            appendLine("WebSocket: ${if (snapshot.websocketConnected) "CONNECTED" else "DISCONNECTED"}")
            appendLine("Pending location queue: ${snapshot.pendingCount}")
            appendLine("Successful transmissions: ${snapshot.successfulCount}")
            appendLine("Failed transmissions: ${snapshot.failedCount}")
            appendLine("Average successful transmission interval: $averageInterval")
            appendLine("Last error: ${snapshot.lastError ?: "—"}")
            appendLine()
            appendLine("Recent diagnostic events:")
            append(logLines)
        }
    }

    private fun showPairDialog() {
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0) }
        val code = EditText(this).apply { hint = "8-digit pairing code"; inputType = android.text.InputType.TYPE_CLASS_NUMBER; filters = arrayOf(android.text.InputFilter.LengthFilter(8)) }
        val coordinates = CheckBox(this).apply { text = "Include precise GPS coordinates in remote diagnostics (optional)" }
        content.addView(code); content.addView(coordinates)
        AlertDialog.Builder(this).setTitle("Pair remote diagnostics")
            .setMessage("Only sanitized app and GPS status events are sent. Diagnostic access expires after 24 hours. Location sharing is not started or stopped by pairing.")
            .setView(content).setNegativeButton("Cancel", null).setPositiveButton("Pair", null).create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val pairingCode = code.text.toString().trim()
                        if (pairingCode.length != 8) { code.error = "Enter the 8-digit code"; return@setOnClickListener }
                        dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
                        Thread {
                            val result = RemoteDiagnosticAgent.pair(this, pairingCode, coordinates.isChecked)
                            runOnUiThread {
                                dialog.dismiss()
                                Toast.makeText(this, result.getOrElse { it.message ?: "Pairing failed" }, Toast.LENGTH_LONG).show()
                                renderSnapshot()
                            }
                        }.start()
                    }
                }
                dialog.show()
            }
    }

    private fun formatDate(value: String?): String = value ?: "—"
    private fun yesNo(value: Boolean) = if (value) "GRANTED" else "NOT GRANTED"
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val REFRESH_INTERVAL_MS = 1000L
    }
}
