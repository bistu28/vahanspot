import type { LiveLocation } from '../types'

export interface LocationRemoval {
  id: string
  sequence: number
}

export function applyLocationUpdate(
  points: Map<string, LiveLocation>,
  sequences: Map<string, number>,
  removed: Set<string>,
  point: LiveLocation,
  isVisible: boolean,
): boolean {
  if ((sequences.get(point.id) ?? 0) >= point.sequence) return false

  sequences.set(point.id, point.sequence)
  removed.delete(point.id)
  if (isVisible) points.set(point.id, point)
  else points.delete(point.id)
  return true
}

export function applyLocationRemoval(
  points: Map<string, LiveLocation>,
  sequences: Map<string, number>,
  removed: Set<string>,
  event: LocationRemoval,
): boolean {
  if ((sequences.get(event.id) ?? 0) > event.sequence) return false

  sequences.set(event.id, event.sequence)
  removed.add(event.id)
  points.delete(event.id)
  return true
}