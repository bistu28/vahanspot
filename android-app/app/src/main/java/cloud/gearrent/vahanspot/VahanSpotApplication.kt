package cloud.gearrent.vahanspot

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import cloud.gearrent.vahanspot.receiver.TrackingRecoveryWorker
import cloud.gearrent.vahanspot.service.NotificationHelper
import cloud.gearrent.vahanspot.network.RemoteDiagnosticAgent
import cloud.gearrent.vahanspot.storage.AuthSessionManager

class VahanSpotApplication : Application() {

    lateinit var authSessionManager: AuthSessionManager
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this

        authSessionManager = AuthSessionManager(this)
        RemoteDiagnosticAgent.start(this)
        RemoteDiagnosticAgent.record("app.process_started", mapOf("app_version" to BuildConfig.VERSION_NAME))
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityResumed(activity: android.app.Activity) { RemoteDiagnosticAgent.record("app.foreground") }
            override fun onActivityPaused(activity: android.app.Activity) { RemoteDiagnosticAgent.record("app.background") }
            override fun onActivityCreated(activity: android.app.Activity, state: android.os.Bundle?) { }
            override fun onActivityStarted(activity: android.app.Activity) { }
            override fun onActivitySaveInstanceState(activity: android.app.Activity, state: android.os.Bundle) { }
            override fun onActivityStopped(activity: android.app.Activity) { }
            override fun onActivityDestroyed(activity: android.app.Activity) { }
        })

        createNotificationChannels()

        // Schedule periodic recovery check if background tracking was enabled
        TrackingRecoveryWorker.schedulePeriodicCheck(this)
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            val trackingChannel = NotificationChannel(
                NotificationHelper.CHANNEL_ID_TRACKING,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.notification_channel_desc)
                setShowBadge(false)
                enableLights(false)
                enableVibration(false)
            }

            notificationManager.createNotificationChannel(trackingChannel)
        }
    }

    companion object {
        lateinit var instance: VahanSpotApplication
            private set
    }
}
