import { describe, expect, it } from 'vitest'
import { getVehicleMarkerHtml, resolveVehicleMarkerType } from './vehicleMarker'

describe('vehicle marker icons', () => {
  it.each([
    ['tracker', 'tracker'],
    ['auto', 'auto'],
    ['maximo', 'maximo'],
  ] as const)('uses the %s silhouette for the registered selection', (registeredChoice, markerType) => {
    expect(resolveVehicleMarkerType({ vehicle_type: 'Public Transport', vehicle_name: registeredChoice }))
      .toBe(markerType)

    const html = getVehicleMarkerHtml({ vehicle_type: 'Public Transport', vehicle_name: registeredChoice })
    expect(html).toContain(`data-vehicle-marker="${markerType}"`)
    expect(html).toContain('<svg viewBox="0 0 24 24"')
  })

  it('uses a concrete recognized vehicle type before the shared classification', () => {
    expect(resolveVehicleMarkerType({ vehicle_type: ' AUTO ', vehicle_name: 'tracker' })).toBe('auto')
  })

  it('keeps the default vehicle icon for unrelated and legacy values', () => {
    expect(resolveVehicleMarkerType({ vehicle_type: 'Public Transport', vehicle_name: 'Tata 407' })).toBe('default')
    expect(getVehicleMarkerHtml({ vehicle_type: 'Public Transport', vehicle_name: 'Tata 407' }))
      .toContain('data-vehicle-marker="default"')
  })
})
