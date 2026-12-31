package cloud.gearrent.vahanspot.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

object PermissionHelper {

    const val REQ_CODE_FOREGROUND_PERMISSIONS = 101
    const val REQ_CODE_BACKGROUND_LOCATION = 102
    const val REQ_CODE_NOTIFICATION_PERMISSION = 103

    fun hasFineLocationPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun hasCoarseLocationPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun hasBackgroundLocationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.ACCESS_BACKGROUND_LOCATION
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true // Prior to Android 10, fine location covers background
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun hasLocationPermissions(context: Context): Boolean {
        return hasFineLocationPermission(context)
    }

    /**
     * Checks permissions strictly required to execute foreground location tracking.
     * Android Foreground Service with type "location" and an ongoing notification
     * requires FINE_LOCATION (or COARSE) and POST_NOTIFICATIONS (Android 13+).
     * It does NOT require ACCESS_BACKGROUND_LOCATION when started while app is visible.
     */
    fun hasRequiredTrackingPermissions(context: Context): Boolean {
        return hasFineLocationPermission(context) && hasNotificationPermission(context)
    }

    /**
     * Alias for hasRequiredTrackingPermissions to prevent foreground service abortion
     * when user selects "While using the app" on Android 11+.
     */
    fun hasAllTrackingPermissions(context: Context): Boolean {
        return hasRequiredTrackingPermissions(context)
    }

    /**
     * Optional booster for unattended recovery without UI (e.g. after phone reboot).
     */
    fun hasFullBackgroundLocationPermission(context: Context): Boolean {
        return hasFineLocationPermission(context) &&
                hasBackgroundLocationPermission(context) &&
                hasNotificationPermission(context)
    }

    fun canDrawOverlays(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else {
            true
        }
    }

    fun requestOverlayPermission(activity: Activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${activity.packageName}")
            ).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            activity.startActivity(intent)
        }
    }

    fun requestForegroundLocationPermissions(activity: Activity) {
        val permissions = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        ActivityCompat.requestPermissions(
            activity,
            permissions.toTypedArray(),
            REQ_CODE_FOREGROUND_PERMISSIONS
        )
    }

    fun requestBackgroundLocationPermission(activity: Activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ActivityCompat.requestPermissions(
                activity,
                arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION),
                REQ_CODE_BACKGROUND_LOCATION
            )
        }
    }

    fun openAppSettings(activity: Activity) {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", activity.packageName, null)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        activity.startActivity(intent)
    }

    fun getPermissionStatusSummary(context: Context): Map<String, Boolean> {
        return mapOf(
            "fine_location" to hasFineLocationPermission(context),
            "coarse_location" to hasCoarseLocationPermission(context),
            "background_location" to hasBackgroundLocationPermission(context),
            "notifications" to hasNotificationPermission(context),
            "overlay" to canDrawOverlays(context)
        )
    }
}
