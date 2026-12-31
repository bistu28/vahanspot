package cloud.gearrent.vahanspot.location

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.os.Looper
import android.util.Log
import cloud.gearrent.vahanspot.service.LocationConfig
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationAvailability
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority

interface LocationUpdateListener {
    fun onLocationReceived(location: Location)
    fun onLocationAvailabilityChanged(isAvailable: Boolean)
}

data class LocationRequestProfile(
    val intervalMillis: Long,
    val minDisplacementMeters: Float,
    val highAccuracy: Boolean,
)

class FusedLocationManager(
    private val context: Context,
    private val listener: LocationUpdateListener
) {

    private val fusedClient: FusedLocationProviderClient =
        LocationServices.getFusedLocationProviderClient(context)

    private var isRequesting = false
    private var requestedProfile: LocationRequestProfile? = null
    private var requestGeneration = 0L

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            for (location in result.locations) {
                listener.onLocationReceived(location)
            }
        }

        override fun onLocationAvailability(availability: LocationAvailability) {
            val isAvailable = availability.isLocationAvailable
            Log.d(TAG, "GPS location availability changed: $isAvailable")
            listener.onLocationAvailabilityChanged(isAvailable)
        }
    }

    @SuppressLint("MissingPermission")
    fun startLocationUpdates(
        profile: LocationRequestProfile = LocationRequestProfile(
            intervalMillis = LocationConfig.DEFAULT_UPDATE_INTERVAL_MS,
            minDisplacementMeters = 0f,
            highAccuracy = true,
        ),
    ) = updateLocationUpdates(profile)

    fun updateLocationUpdates(profile: LocationRequestProfile) {
        val generation: Long
        synchronized(this) {
            if (requestedProfile == profile && isRequesting) return
            requestedProfile = profile
            isRequesting = false
            generation = ++requestGeneration
        }

        fusedClient.removeLocationUpdates(locationCallback).addOnCompleteListener {
            registerLatestProfile(profile, generation)
        }
    }

    @SuppressLint("MissingPermission")
    private fun registerLatestProfile(profile: LocationRequestProfile, generation: Long) {
        synchronized(this) {
            if (generation != requestGeneration || requestedProfile != profile) return
        }

        try {
            val priority = if (profile.highAccuracy) Priority.PRIORITY_HIGH_ACCURACY
            else Priority.PRIORITY_BALANCED_POWER_ACCURACY
            val request = LocationRequest.Builder(priority, profile.intervalMillis)
                .setMinUpdateIntervalMillis(profile.intervalMillis)
                .setMaxUpdateDelayMillis(profile.intervalMillis)
                .setMinUpdateDistanceMeters(profile.minDisplacementMeters)
                .setWaitForAccurateLocation(false)
                .build()

            fusedClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
                .addOnSuccessListener {
                    val stillCurrent = synchronized(this) {
                        if (generation == requestGeneration && requestedProfile == profile) {
                            isRequesting = true
                            true
                        } else false
                    }
                    if (!stillCurrent) {
                        fusedClient.removeLocationUpdates(locationCallback).addOnCompleteListener {
                            val next = synchronized(this) { requestedProfile to requestGeneration }
                            next.first?.let { registerLatestProfile(it, next.second) }
                        }
                    } else {
                        Log.i(TAG, "FusedLocation updates registered (${profile.intervalMillis} ms, highAccuracy=${profile.highAccuracy}, minDistance=${profile.minDisplacementMeters} m)")
                    }
                }
                .addOnFailureListener { e ->
                    Log.e(TAG, "Failed to register FusedLocation updates: ${e.message}")
                }
        } catch (e: SecurityException) {
            Log.e(TAG, "Location permission missing: ${e.message}")
        }
    }

    fun stopLocationUpdates() {
        synchronized(this) {
            requestGeneration++
            requestedProfile = null
            isRequesting = false
        }
        try {
            fusedClient.removeLocationUpdates(locationCallback)
            Log.i(TAG, "FusedLocation updates stopped")
        } catch (e: Exception) {
            Log.e(TAG, "Error removing location updates: ${e.message}")
        }
    }

    @SuppressLint("MissingPermission")
    fun fetchLastLocation(onSuccess: (Location?) -> Unit) {
        try {
            fusedClient.lastLocation.addOnSuccessListener { loc ->
                onSuccess(loc)
            }.addOnFailureListener {
                onSuccess(null)
            }
        } catch (e: SecurityException) {
            onSuccess(null)
        }
    }

    companion object {
        private const val TAG = "FusedLocationManager"
    }
}
