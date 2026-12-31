package cloud.gearrent.vahanspot.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import cloud.gearrent.vahanspot.VahanSpotApplication
import cloud.gearrent.vahanspot.service.LocationTrackingService
import cloud.gearrent.vahanspot.service.TrackingDiagnostics
import cloud.gearrent.vahanspot.ui.PermissionHelper

class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Log.i(TAG, "BootReceiver received action: $action")
        TrackingDiagnostics.recordEventSafely(context, "System event received: ${action.substringAfterLast('.')}")

        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.QUICKBOOT_POWERON"
        ) {
            val app = context.applicationContext as? VahanSpotApplication ?: return
            val sessionManager = app.authSessionManager

            // Check if user had explicitly enabled tracking prior to reboot
            val trackingRequested = sessionManager.isTrackingRequested()
            val hasLocationPermissions = PermissionHelper.hasAllTrackingPermissions(context)

            if (trackingRequested && hasLocationPermissions && sessionManager.isUserLoggedIn()) {
                Log.i(TAG, "Restoring background tracking following device restart")
                TrackingDiagnostics.recordEventSafely(context, "Restarting tracking after device or app update")
                LocationTrackingService.startTracking(context)
            } else {
                Log.d(TAG, "Tracking was not active or permissions missing; not starting service")
            }
        }
    }

    companion object {
        private const val TAG = "BootReceiver"
    }
}
