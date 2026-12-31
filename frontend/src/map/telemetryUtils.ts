/**
 * Telemetry and speedometer calculation utilities.
 */

export interface TelemetryData {
  isActive: boolean
  sharingEnabled: boolean
  speedKmh: number
  accuracyMeters: number | null
  heading: number | null
  altitude: number | null
  latitude: number | null
  longitude: number | null
  lastFixTime: number | null
  status: 'active' | 'searching' | 'off' | 'error'
  statusMessage?: string
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000 // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

export function calculateBearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const y = Math.sin(((lon2 - lon1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180)
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lon2 - lon1) * Math.PI) / 180)
  const bearing = (Math.atan2(y, x) * 180) / Math.PI
  return (bearing + 360) % 360
}

export function formatCompassBearing(degrees: number | null | undefined): string {
  if (degrees === null || degrees === undefined || Number.isNaN(degrees)) return '--'
  const normalized = (Math.round(degrees) % 360 + 360) % 360
  const directions = [
    'N', 'NNE', 'NE', 'ENE',
    'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW',
    'W', 'WNW', 'NW', 'NNW',
  ]
  const index = Math.round(normalized / 22.5) % 16
  return `${normalized}° ${directions[index]}`
}

export function computeSpeedFromPosition(
  current: GeolocationPosition,
  previous: { lat: number; lng: number; time: number } | null,
): { speedKmh: number; calculatedHeading: number | null } {
  // If native browser coords.speed is available (in m/s) and valid
  const rawSpeed = current.coords.speed
  if (rawSpeed !== null && rawSpeed !== undefined && !Number.isNaN(rawSpeed) && rawSpeed >= 0) {
    const kmh = Math.round(rawSpeed * 3.6)
    return {
      speedKmh: kmh,
      calculatedHeading: current.coords.heading ?? null,
    }
  }

  // Fallback: Haversine distance between consecutive position fixes
  if (!previous) return { speedKmh: 0, calculatedHeading: null }
  const elapsedSeconds = (current.timestamp - previous.time) / 1000
  if (elapsedSeconds < 0.5 || elapsedSeconds > 45) return { speedKmh: 0, calculatedHeading: null }

  const distMeters = haversineDistanceMeters(
    previous.lat,
    previous.lng,
    current.coords.latitude,
    current.coords.longitude,
  )

  // Filter out stationary GPS drift noise (< 2.5 meters)
  if (distMeters < 2.5) return { speedKmh: 0, calculatedHeading: null }

  const mps = distMeters / elapsedSeconds
  const kmh = Math.min(220, Math.round(mps * 3.6))
  const heading = calculateBearingDegrees(
    previous.lat,
    previous.lng,
    current.coords.latitude,
    current.coords.longitude,
  )

  return { speedKmh: kmh, calculatedHeading: heading }
}

export function formatSpeedDisplay(speedKmh: number, unit: 'kmh' | 'mph' = 'kmh'): {
  value: number
  unit: string
} {
  if (unit === 'mph') {
    return { value: Math.round(speedKmh * 0.621371), unit: 'MPH' }
  }
  return { value: Math.round(speedKmh), unit: 'KM/H' }
}

export function formatAccuracyText(accuracyMeters: number | null | undefined): string {
  if (accuracyMeters === null || accuracyMeters === undefined || Number.isNaN(accuracyMeters)) {
    return 'GPS'
  }
  if (accuracyMeters <= 5) return `±${Math.round(accuracyMeters)}m (High)`
  if (accuracyMeters <= 20) return `±${Math.round(accuracyMeters)}m (Good)`
  return `±${Math.round(accuracyMeters)}m`
}
