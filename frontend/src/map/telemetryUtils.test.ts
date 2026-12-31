import { describe, expect, it } from 'vitest'
import {
  calculateBearingDegrees,
  computeSpeedFromPosition,
  formatAccuracyText,
  formatCompassBearing,
  formatSpeedDisplay,
  haversineDistanceMeters,
} from './telemetryUtils'

describe('telemetryUtils', () => {
  describe('haversineDistanceMeters', () => {
    it('calculates accurate distance between two nearby coordinates', () => {
      // 1 degree latitude is approx 111,139 meters
      const distance = haversineDistanceMeters(24.0, 92.0, 24.01, 92.0)
      expect(Math.round(distance)).toBeCloseTo(1112, -1)
    })

    it('returns zero for identical points', () => {
      expect(haversineDistanceMeters(10, 20, 10, 20)).toBe(0)
    })
  })

  describe('calculateBearingDegrees and formatCompassBearing', () => {
    it('calculates northward heading as 0 degrees N', () => {
      const bearing = calculateBearingDegrees(20, 0, 21, 0)
      expect(Math.round(bearing)).toBe(0)
      expect(formatCompassBearing(bearing)).toContain('0° N')
    })

    it('calculates eastward heading as 90 degrees E', () => {
      const bearing = calculateBearingDegrees(0, 0, 0, 1)
      expect(Math.round(bearing)).toBe(90)
      expect(formatCompassBearing(bearing)).toContain('90° E')
    })

    it('formats null bearing gracefully', () => {
      expect(formatCompassBearing(null)).toBe('--')
    })
  })

  describe('computeSpeedFromPosition', () => {
    it('uses native coords.speed when present and valid', () => {
      const pos = {
        coords: {
          latitude: 24.69,
          longitude: 92.74,
          speed: 15.0, // 15 m/s = 54 km/h
          heading: 180,
          accuracy: 5,
          altitude: 50,
          altitudeAccuracy: null,
        },
        timestamp: 10000,
      } as GeolocationPosition

      const result = computeSpeedFromPosition(pos, null)
      expect(result.speedKmh).toBe(54)
      expect(result.calculatedHeading).toBe(180)
    })

    it('computes speed from distance delta when coords.speed is null', () => {
      const prev = { lat: 24.0, lng: 92.0, time: 1000 }
      // moved ~111m north in 5 seconds = ~22.2 m/s = ~80 km/h
      const current = {
        coords: {
          latitude: 24.001,
          longitude: 92.0,
          speed: null,
          heading: null,
          accuracy: 5,
          altitude: null,
          altitudeAccuracy: null,
        },
        timestamp: 6000,
      } as unknown as GeolocationPosition

      const result = computeSpeedFromPosition(current, prev)
      expect(result.speedKmh).toBeGreaterThan(70)
      expect(result.speedKmh).toBeLessThan(90)
    })

    it('filters stationary drift noise as 0 km/h', () => {
      const prev = { lat: 24.0, lng: 92.0, time: 1000 }
      // Tiny drift under 2 meters in 2 seconds
      const current = {
        coords: {
          latitude: 24.00001,
          longitude: 92.0,
          speed: null,
          heading: null,
          accuracy: 5,
          altitude: null,
          altitudeAccuracy: null,
        },
        timestamp: 3000,
      } as unknown as GeolocationPosition

      const result = computeSpeedFromPosition(current, prev)
      expect(result.speedKmh).toBe(0)
    })
  })

  describe('formatSpeedDisplay and formatAccuracyText', () => {
    it('formats km/h and mph properly', () => {
      expect(formatSpeedDisplay(60, 'kmh')).toEqual({ value: 60, unit: 'KM/H' })
      expect(formatSpeedDisplay(60, 'mph')).toEqual({ value: 37, unit: 'MPH' })
    })

    it('formats accuracy text with quality tiers', () => {
      expect(formatAccuracyText(4.2)).toBe('±4m (High)')
      expect(formatAccuracyText(12)).toBe('±12m (Good)')
      expect(formatAccuracyText(35)).toBe('±35m')
      expect(formatAccuracyText(null)).toBe('GPS')
    })
  })
})
