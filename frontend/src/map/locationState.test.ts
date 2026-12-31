import { describe, expect, it } from 'vitest'
import { applyLocationRemoval, applyLocationUpdate } from './locationState'
import { resolveVehicleMarkerType } from './vehicleMarker'
import type { LiveLocation } from '../types'

const marker: LiveLocation = {
  id: 'public-1',
  role: 'driver',
  latitude: 47.6,
  longitude: -122.3,
  observed_at: '2026-10-28T10:00:00Z',
  sequence: 4,
}

describe('live marker ordering', () => {
  it('ignores a delayed update after a newer OFF removal', () => {
    const points = new Map<string, LiveLocation>([[marker.id, marker]])
    const sequences = new Map([[marker.id, marker.sequence]])
    const removed = new Set<string>()

    expect(applyLocationRemoval(points, sequences, removed, { id: marker.id, sequence: 5 })).toBe(true)
    expect(applyLocationUpdate(points, sequences, removed, marker, true)).toBe(false)
    expect(points.has(marker.id)).toBe(false)
    expect(removed.has(marker.id)).toBe(true)
  })

  it('ignores older removal events after a newer coordinate update', () => {
    const points = new Map<string, LiveLocation>()
    const sequences = new Map<string, number>()
    const removed = new Set<string>()
    const newest = { ...marker, sequence: 8 }

    expect(applyLocationUpdate(points, sequences, removed, newest, true)).toBe(true)
    expect(applyLocationRemoval(points, sequences, removed, { id: marker.id, sequence: 7 })).toBe(false)
    expect(points.get(marker.id)).toEqual(newest)
    expect(removed.has(marker.id)).toBe(false)
  })

  it('accepts updated registered vehicle data from a newer live event', () => {
    const points = new Map<string, LiveLocation>([[marker.id, {
      ...marker,
      role: 'driver',
      vehicle_name: 'tracker',
      vehicle_type: 'Public Transport',
    }]])
    const sequences = new Map([[marker.id, marker.sequence]])
    const removed = new Set<string>()
    const updated = {
      ...marker,
      role: 'driver' as const,
      vehicle_name: 'auto',
      vehicle_type: 'Public Transport',
      sequence: marker.sequence + 1,
    }

    expect(applyLocationUpdate(points, sequences, removed, updated, true)).toBe(true)
    expect(resolveVehicleMarkerType(points.get(marker.id)!)).toBe('auto')
  })
})
