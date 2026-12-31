package cloud.gearrent.vahanspot.service

object LocationConfig {
    // Adaptive high-accuracy profiles: 5s normal movement, 10s slow movement.
    const val DEFAULT_UPDATE_INTERVAL_MS = 5000L
    const val SLOW_MOVEMENT_UPDATE_INTERVAL_MS = 10_000L
    const val STATIONARY_UPDATE_INTERVAL_MS = 30_000L
    const val EXTENDED_STATIONARY_UPDATE_INTERVAL_MS = 60_000L

    // HTTP updates are sent after meaningful movement or at this maximum position age.
    const val MAX_POSITION_UPLOAD_INTERVAL_MS = 60_000L
    const val MIN_SIGNIFICANT_DISPLACEMENT_METERS = 8.0

    // Server location TTL is 120s; heartbeat at 75s leaves recovery margin without frequent wakeups.
    const val HEARTBEAT_INTERVAL_MS = 75_000L
    const val HEARTBEAT_CHECK_INTERVAL_MS = 30_000L

    // Maximum acceptable GPS accuracy in meters (avoids transmitting huge cellular triangulation jumps)
    const val MAX_ACCEPTABLE_ACCURACY_METERS = 100.0f

    // ISO-8601 UTC date formatter helper
    fun formatIso8601(timestampMillis: Long = System.currentTimeMillis()): String {
        val sdf = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)
        sdf.timeZone = java.util.TimeZone.getTimeZone("UTC")
        return sdf.format(java.util.Date(timestampMillis))
    }
}
