package cloud.gearrent.vahanspot.location

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AdaptiveTrackingPolicyTest {
    @Test
    fun `movement displacement selects 5 second normal mode and 10 second slow mode`() {
        val policy = AdaptiveTrackingPolicy()
        assertEquals(AdaptiveTrackingMode.MOVING_NORMALLY, policy.update(sample(0L, lat = 26.0)))
        assertEquals(
            AdaptiveTrackingMode.MOVING_NORMALLY,
            policy.update(sample(5_000L, lat = 26.0005)), // about 55m in five seconds
        )

        policy.reset()
        policy.update(sample(0L, lat = 26.0))
        assertEquals(
            AdaptiveTrackingMode.MOVING_SLOWLY,
            policy.update(sample(5_000L, lat = 26.00014)), // about 16m in five seconds
        )
    }

    @Test
    fun `stationary and extended stationary reduce interval and accuracy demand`() {
        val policy = AdaptiveTrackingPolicy()
        policy.update(sample(0L, lat = 26.0, speed = 0f))
        assertEquals(AdaptiveTrackingMode.MOVING_SLOWLY, policy.update(sample(60_000L, lat = 26.0, speed = 0f)))
        assertEquals(AdaptiveTrackingMode.STATIONARY, policy.update(sample(120_000L, lat = 26.0, speed = 0f)))
        assertEquals(30_000L, AdaptiveTrackingMode.STATIONARY.intervalMillis)
        assertFalse(AdaptiveTrackingMode.STATIONARY.highAccuracy)

        assertEquals(AdaptiveTrackingMode.STATIONARY_EXTENDED, policy.update(sample(600_000L, lat = 26.0, speed = 0f)))
        assertEquals(60_000L, AdaptiveTrackingMode.STATIONARY_EXTENDED.intervalMillis)
    }

    @Test
    fun `movement resumes from extended stationary using displacement and good speed`() {
        val policy = AdaptiveTrackingPolicy()
        policy.update(sample(0L, lat = 26.0, speed = 0f))
        policy.update(sample(600_000L, lat = 26.0, speed = 0f))
        assertEquals(
            AdaptiveTrackingMode.MOVING_NORMALLY,
            policy.update(sample(660_000L, lat = 26.004, speed = null)),
        )

        policy.reset()
        policy.update(sample(0L, lat = 26.0, speed = 0f))
        assertEquals(
            AdaptiveTrackingMode.MOVING_NORMALLY,
            policy.update(sample(5_000L, lat = 26.00006, speed = 5f)),
        )
    }

    @Test
    fun `inaccurate speed alone does not classify stationary noise as movement`() {
        val policy = AdaptiveTrackingPolicy()
        policy.update(sample(0L, lat = 26.0, speed = 0f))
        val mode = policy.update(sample(120_000L, lat = 26.00001, accuracy = 100f, speed = 10f))
        assertEquals(AdaptiveTrackingMode.STATIONARY, mode)
    }

    private fun sample(
        time: Long,
        lat: Double,
        accuracy: Float = 5f,
        speed: Float? = null,
    ) = TrackingSample(lat, 91.0, accuracy, speed, time)
}

class LocationFilterTest {
    @Test
    fun `filter sends first fix then suppresses insignificant stationary changes`() {
        val filter = LocationFilter()
        val first = TrackingSample(26.0, 91.0, 5f, 0f, 1_000L)
        assertTrue(filter.shouldTransmit(first))
        filter.markTransmitted(first)

        assertFalse(filter.shouldTransmit(first.copy(latitude = 26.00002, observedAtMillis = 5_000L))) // about 2m
        assertTrue(filter.shouldTransmit(first.copy(latitude = 26.0001, observedAtMillis = 10_000L))) // about 11m
    }

    @Test
    fun `filter sends a fresh position at the maximum upload age`() {
        val filter = LocationFilter()
        val first = TrackingSample(26.0, 91.0, 5f, 0f, 1_000L)
        filter.markTransmitted(first)

        assertTrue(filter.shouldTransmit(first.copy(observedAtMillis = 61_000L)))
        assertFalse(filter.shouldTransmit(first.copy(observedAtMillis = 1_000L)))
    }

    @Test
    fun `filter rejects inaccurate position samples`() {
        val filter = LocationFilter(maxAccuracyMeters = 100f)
        assertFalse(filter.shouldTransmit(TrackingSample(26.0, 91.0, 101f, null, 1_000L)))
    }
}
