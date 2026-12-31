package cloud.gearrent.vahanspot.receiver

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import cloud.gearrent.vahanspot.VahanSpotApplication
import cloud.gearrent.vahanspot.network.ApiClient
import cloud.gearrent.vahanspot.service.LocationTrackingService
import cloud.gearrent.vahanspot.storage.LocationQueueDatabase
import cloud.gearrent.vahanspot.ui.PermissionHelper
import java.util.concurrent.TimeUnit

class TrackingRecoveryWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        Log.d(TAG, "Running tracking recovery and offline sync check")

        val app = applicationContext as? VahanSpotApplication ?: return Result.success()
        val sessionManager = app.authSessionManager
        val queueDb = LocationQueueDatabase(applicationContext)

        // 1. Flush any pending offline queue if network is available
        val pendingCount = queueDb.getQueueSize()
        val client = ApiClient(sessionManager)
        val authenticatedAccount = client.getMe().getOrNull()?.account ?: sessionManager.getUserAccount()

        if (sessionManager.isPendingDisable() && authenticatedAccount != null) {
            val disableResult = client.disableLocation()
            if (disableResult.isSuccess) {
                sessionManager.setPendingDisable(false)
                sessionManager.setBackendSharingEnabled(false)
            }
        }

        if (pendingCount > 0 && sessionManager.isTrackingRequested() &&
            authenticatedAccount != null && authenticatedAccount.role in setOf("user", "driver")
        ) {
            val batch = queueDb.peekBatch(20, authenticatedAccount.id)
            if (batch.isNotEmpty()) {
                val successfullySent = mutableListOf<Long>()
                for (item in batch) {
                    val result = client.updateLocation(
                        latitude = item.latitude,
                        longitude = item.longitude,
                        accuracy = item.accuracy,
                        observedAt = item.observedAt,
                        speed = item.speed,
                        bearing = item.bearing,
                        deviceInfo = "VahanSpot Android (queued sync)",
                        altitude = item.altitude,
                        trackingSessionId = item.trackingSessionId
                    )
                    if (result.isSuccess) {
                        successfullySent.add(item.id)
                    } else if ((result.exceptionOrNull() as? cloud.gearrent.vahanspot.network.ApiException)?.code == 422) {
                        queueDb.remove(listOf(item.id))
                    } else {
                        break
                    }
                }
                if (successfullySent.isNotEmpty()) {
                    queueDb.remove(successfullySent)
                    Log.i(TAG, "Flushed ${successfullySent.size} pending locations from offline queue")
                }
            }
        }

        // 2. Recovery: If user enabled tracking, permissions exist, and session exists, ensure service is alive
        val trackingRequested = sessionManager.isTrackingRequested()
        val isServiceRunning = LocationTrackingService.isRunning()
        val hasPermissions = PermissionHelper.hasAllTrackingPermissions(applicationContext)

        if (trackingRequested && !isServiceRunning && hasPermissions && sessionManager.isUserLoggedIn()) {
            Log.w(TAG, "Tracking was requested but service was not running. Restarting foreground service...")
            LocationTrackingService.startTracking(applicationContext)
        }

        queueDb.close()

        return Result.success()
    }

    companion object {
        private const val TAG = "TrackingRecoveryWorker"
        private const val WORK_NAME = "vahanspot_tracking_recovery"

        fun schedulePeriodicCheck(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = PeriodicWorkRequestBuilder<TrackingRecoveryWorker>(
                15, TimeUnit.MINUTES,
                5, TimeUnit.MINUTES
            )
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }
    }
}
