package cloud.gearrent.vahanspot.location

import kotlin.math.max

enum class AdaptiveTrackingMode(
    val intervalMillis: Long,
    val minDisplacementMeters: Float,
    val highAccuracy: Boolean,
) {
    MOVING_NORMALLY(5_000L, 0f, true),
    MOVING_SLOWLY(10_000L, 5f, true),
    STATIONARY(30_000L, 10f, false),
    STATIONARY_EXTENDED(60_000L, 15f, false),
}

/** Estimates movement from both position displacement and credible speed measurements. */
class AdaptiveTrackingPolicy {
    private var previous: TrackingSample? = null
    private var lastMovementAtMillis = 0L
    private var currentMode = AdaptiveTrackingMode.MOVING_NORMALLY

    @Synchronized
    fun update(sample: TrackingSample): AdaptiveTrackingMode {
        val prior = previous
        if (prior == null) {
            previous = sample
            lastMovementAtMillis = sample.observedAtMillis
            val speed = credibleSpeed(sample)
            currentMode = if (speed != null && speed < SLOW_SPEED_METERS_PER_SECOND) {
                AdaptiveTrackingMode.MOVING_SLOWLY
            } else {
                AdaptiveTrackingMode.MOVING_NORMALLY
            }
            return currentMode
        }

        val elapsedSeconds = ((sample.observedAtMillis - prior.observedAtMillis).coerceAtLeast(1L)) / 1000.0
        val distanceMeters = distanceBetweenMeters(prior, sample)
        val positionQuality = max(prior.accuracyMeters ?: Float.MAX_VALUE, sample.accuracyMeters ?: Float.MAX_VALUE)
        val displacementThreshold = max(
            MIN_MOVEMENT_METERS,
            (positionQuality * ACCURACY_MULTIPLIER).coerceAtMost(MAX_ACCURACY_THRESHOLD_METERS).toDouble(),
        )
        val displacementIndicatesMovement = positionQuality <= MAX_MOVEMENT_ACCURACY_METERS && distanceMeters >= displacementThreshold

        val speed = credibleSpeed(sample)
        // Speed helps classify a real displacement but cannot alone keep the GPS in high-power mode.
        val speedSupportedByDisplacement = speed != null &&
            speed >= MIN_SPEED_FOR_MOVEMENT_METERS_PER_SECOND &&
            sample.accuracyMeters!! <= SPEED_ACCURACY_METERS &&
            distanceMeters >= MIN_SPEED_DISPLACEMENT_METERS
        val isMoving = displacementIndicatesMovement || speedSupportedByDisplacement

        if (isMoving) {
            lastMovementAtMillis = sample.observedAtMillis
            val measuredSpeed = max(speed ?: 0f, (distanceMeters / elapsedSeconds).toFloat())
            currentMode = if (measuredSpeed >= NORMAL_MOVEMENT_SPEED_METERS_PER_SECOND) {
                AdaptiveTrackingMode.MOVING_NORMALLY
            } else {
                AdaptiveTrackingMode.MOVING_SLOWLY
            }
        } else {
            val stationaryMillis = (sample.observedAtMillis - lastMovementAtMillis).coerceAtLeast(0L)
            currentMode = when {
                stationaryMillis >= EXTENDED_STATIONARY_AFTER_MS -> AdaptiveTrackingMode.STATIONARY_EXTENDED
                stationaryMillis >= STATIONARY_AFTER_MS -> AdaptiveTrackingMode.STATIONARY
                else -> currentMode
            }
        }

        previous = sample
        return currentMode
    }

    @Synchronized
    fun reset() {
        previous = null
        lastMovementAtMillis = 0L
        currentMode = AdaptiveTrackingMode.MOVING_NORMALLY
    }

    private fun credibleSpeed(sample: TrackingSample): Float? = sample.speedMetersPerSecond
        ?.takeIf { it.isFinite() && it >= 0f && (sample.accuracyMeters ?: Float.MAX_VALUE) <= SPEED_ACCURACY_METERS }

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
        private const val MIN_MOVEMENT_METERS = 8.0
        private const val MAX_ACCURACY_THRESHOLD_METERS = 25.0f
        private const val ACCURACY_MULTIPLIER = 0.75f
        private const val MAX_MOVEMENT_ACCURACY_METERS = 50f
        private const val SPEED_ACCURACY_METERS = 25f
        private const val MIN_SPEED_FOR_MOVEMENT_METERS_PER_SECOND = 1.2f
        private const val MIN_SPEED_DISPLACEMENT_METERS = 4.0
        private const val SLOW_SPEED_METERS_PER_SECOND = 2.0f
        private const val NORMAL_MOVEMENT_SPEED_METERS_PER_SECOND = 4.0f
        private const val STATIONARY_AFTER_MS = 2 * 60 * 1000L
        private const val EXTENDED_STATIONARY_AFTER_MS = 10 * 60 * 1000L
    }
}
