package cloud.gearrent.vahanspot.location

data class TrackingSample(
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Float?,
    val speedMetersPerSecond: Float?,
    val observedAtMillis: Long,
)
