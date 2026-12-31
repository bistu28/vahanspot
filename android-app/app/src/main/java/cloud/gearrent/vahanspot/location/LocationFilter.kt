package cloud.gearrent.vahanspot.location

import cloud.gearrent.vahanspot.service.LocationConfig
import kotlin.math.max
import kotlin.math.min

class LocationFilter(
    private val maxAccuracyMeters: Float = LocationConfig.MAX_ACCEPTABLE_ACCURACY_METERS
) {

    private var lastSentLocation: TrackingSample? = null

    @Synchronized
    fun shouldTransmit(location: TrackingSample): Boolean {
        // Discard fixes with unacceptable accuracy
        if (location.accuracyMeters != null && location.accuracyMeters > maxAccuracyMeters) {
            return false
        }

        val lastLoc = lastSentLocation
        if (lastLoc == null) {
            return true
        }

        // Only accept a new genuine provider measurement. Never restamp or resend a cached fix.
        if (location.observedAtMillis <= lastLoc.observedAtMillis) return false

        val elapsedMillis = location.observedAtMillis - lastLoc.observedAtMillis
        if (elapsedMillis >= LocationConfig.MAX_POSITION_UPLOAD_INTERVAL_MS) return true

        val distanceMeters = distanceBetweenMeters(lastLoc, location)
        val knownAccuracy = max(lastLoc.accuracyMeters ?: 0f, location.accuracyMeters ?: 0f)
        val noiseAdjustedThreshold = max(
            LocationConfig.MIN_SIGNIFICANT_DISPLACEMENT_METERS,
            min(MAX_ACCURACY_NOISE_THRESHOLD_METERS, knownAccuracy * ACCURACY_NOISE_MULTIPLIER).toDouble(),
        )
        return distanceMeters >= noiseAdjustedThreshold
    }

    @Synchronized
    fun markTransmitted(location: TrackingSample) {
        lastSentLocation = location.copy()
    }

    @Synchronized
    fun reset() {
        lastSentLocation = null
    }

    private fun distanceBetweenMeters(a: TrackingSample, b: TrackingSample): Double {
        val lat1 = Math.toRadians(a.latitude)
        val lat2 = Math.toRadians(b.latitude)
        val deltaLat = lat2 - lat1
        val deltaLon = Math.toRadians(b.longitude - a.longitude)
        val sinLat = kotlin.math.sin(deltaLat / 2.0)
        val sinLon = kotlin.math.sin(deltaLon / 2.0)
        val h = sinLat * sinLat + kotlin.math.cos(lat1) * kotlin.math.cos(lat2) * sinLon * sinLon
        return 2.0 * EARTH_RADIUS_METERS * kotlin.math.asin(kotlin.math.sqrt(h.coerceIn(0.0, 1.0)))
    }

    companion object {
        private const val EARTH_RADIUS_METERS = 6_371_000.0
        private const val ACCURACY_NOISE_MULTIPLIER = 0.5f
        private const val MAX_ACCURACY_NOISE_THRESHOLD_METERS = 25f
    }
}
