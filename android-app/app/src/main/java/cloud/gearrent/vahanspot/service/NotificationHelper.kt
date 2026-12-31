package cloud.gearrent.vahanspot.service

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import cloud.gearrent.vahanspot.R
import cloud.gearrent.vahanspot.receiver.StopTrackingReceiver
import cloud.gearrent.vahanspot.ui.MainActivity

object NotificationHelper {

    const val CHANNEL_ID_TRACKING = "vahanspot_live_tracking"
    const val NOTIFICATION_ID_TRACKING = 1001
    const val ACTION_STOP_TRACKING = "cloud.gearrent.vahanspot.ACTION_STOP_TRACKING"

    fun buildTrackingNotification(
        context: Context,
        statusMessage: String? = null,
        queuedCount: Int = 0
    ): Notification {
        val openAppIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openAppPendingIntent = PendingIntent.getActivity(
            context,
            0,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(context, StopTrackingReceiver::class.java).apply {
            action = ACTION_STOP_TRACKING
        }
        val stopPendingIntent = PendingIntent.getBroadcast(
            context,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val displayText = when {
            queuedCount > 0 -> context.getString(R.string.notification_tracking_queued, queuedCount)
            !statusMessage.isNullOrBlank() -> statusMessage
            else -> context.getString(R.string.notification_tracking_active)
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID_TRACKING)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.notification_title))
            .setContentText(displayText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openAppPendingIntent)
            .addAction(
                R.drawable.ic_stop,
                context.getString(R.string.notification_action_stop),
                stopPendingIntent
            )
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        }

        return builder.build()
    }

    fun updateTrackingNotification(
        context: Context,
        statusMessage: String? = null,
        queuedCount: Int = 0
    ) {
        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val notification = buildTrackingNotification(context, statusMessage, queuedCount)
        notificationManager.notify(NOTIFICATION_ID_TRACKING, notification)
    }

    fun cancelTrackingNotification(context: Context) {
        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        notificationManager.cancel(NOTIFICATION_ID_TRACKING)
    }
}
