package cloud.gearrent.vahanspot.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.Toast
import cloud.gearrent.vahanspot.R
import cloud.gearrent.vahanspot.service.LocationTrackingService
import cloud.gearrent.vahanspot.service.TrackingDiagnostics
import cloud.gearrent.vahanspot.service.NotificationHelper

class StopTrackingReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == NotificationHelper.ACTION_STOP_TRACKING) {
            Log.i(TAG, "Stop tracking requested via persistent notification action")
            TrackingDiagnostics.recordUserAction(context, "notification.stop_tracking")

            // Service owns the ordered backend disable and local cleanup.
            LocationTrackingService.stopTracking(context)

            Toast.makeText(context, context.getString(R.string.tracking_stopped_toast), Toast.LENGTH_SHORT).show()
        }
    }

    companion object {
        private const val TAG = "StopTrackingReceiver"
    }
}
