import type { LiveLocation } from '../types'

export type VehicleMarkerType = 'tracker' | 'auto' | 'maximo' | 'default'

const vehicleMarkerSvgs: Record<VehicleMarkerType, string> = {
  tracker: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2.5 15.8h1.2l1.5-5a2 2 0 0 1 1.9-1.4h8.2l3.3 2.6h1.7l1.2 3.8h.5v2.1h-2.7a2.2 2.2 0 0 0-4.3 0H9a2.2 2.2 0 0 0-4.3 0H2.5v-2.1Z"/><path d="M6.2 10.2 5.1 14h6.1v-4.6H7.1a1 1 0 0 0-.9.8ZM12.8 9.4V14h6.1l-3.1-2.5-2.3-2.1h-.7Z"/><circle cx="6.8" cy="17.8" r="1.4"/><circle cx="16.4" cy="17.8" r="1.4"/></svg>`,
  auto: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m3.1 15.8 1.5-3.2 2.2-1.1 1.4-4.1a1 1 0 0 1 1-.7h6.2a1 1 0 0 1 1 .8l.7 3 2.5 1.1 1.1 3.4v1.4h-1a2 2 0 0 0-3.9 0h-5.2a2 2 0 0 0-3.9 0H3.1v-.6Z"/><path d="m8.6 11.4 1.1-3.3h5.2l.8 3.3h-7.1Z"/><circle cx="7.5" cy="16.9" r="1.3"/><circle cx="17.7" cy="16.9" r="1.3"/><path d="M3.4 14.1h2.2M18 13.1l1.8.8"/></svg>`,
  maximo: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2.5 15.8V9.7a1.5 1.5 0 0 1 1.5-1.5h11.2l3.3 3h1.3a1.7 1.7 0 0 1 1.7 1.7v3.9h-2.7a2.2 2.2 0 0 0-4.3 0H9a2.2 2.2 0 0 0-4.3 0H2.5v-1Z"/><path d="M5.2 9.5v4h4.2v-4H5.2ZM10.8 9.5v4h4.5v-4h-4.5ZM16.7 10.2v3.3h4.1l-.5-1.5-2.1-1.8h-1.5Z"/><circle cx="6.8" cy="17.8" r="1.4"/><circle cx="16.4" cy="17.8" r="1.4"/></svg>`,
  default: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.8 15.2h16.4l-1.1-5.1a2 2 0 0 0-2-1.6H6.9a2 2 0 0 0-2 1.6l-1.1 5.1Z"/><path d="M5 15.2v2.6h3v-2.6M16 15.2v2.6h3v-2.6"/><circle cx="7.1" cy="16.8" r="1.3"/><circle cx="16.9" cy="16.8" r="1.3"/></svg>`,
}

const supportedTypes = new Set<VehicleMarkerType>(['tracker', 'auto', 'maximo'])

function normalizeVehicleType(value?: string | null): VehicleMarkerType | null {
  const normalized = value?.trim().toLowerCase()
  return normalized && supportedTypes.has(normalized as VehicleMarkerType)
    ? normalized as VehicleMarkerType
    : null
}

/**
 * Registration currently stores the selected tracker/auto/maximo option in vehicle_name,
 * while vehicle_type remains the shared "Public Transport" classification. Prefer a
 * recognized concrete vehicle_type for accounts using that field, then use the exact
 * registered dropdown value. Unknown and legacy values retain the standard vehicle icon.
 */
export function resolveVehicleMarkerType(
  point: Pick<LiveLocation, 'vehicle_type' | 'vehicle_name'>,
): VehicleMarkerType {
  return normalizeVehicleType(point.vehicle_type)
    ?? normalizeVehicleType(point.vehicle_name)
    ?? 'default'
}

export function getVehicleMarkerHtml(
  point: Pick<LiveLocation, 'vehicle_type' | 'vehicle_name' | 'bearing'>,
): string {
  const markerType = resolveVehicleMarkerType(point)
  const bearing = Number.isFinite(point.bearing)
    ? Math.max(0, Math.min(360, point.bearing ?? 0))
    : 0

  return `<span class="vahan-vehicle-icon" data-vehicle-marker="${markerType}" style="transform:rotate(${bearing}deg);">${vehicleMarkerSvgs[markerType]}</span>`
}
