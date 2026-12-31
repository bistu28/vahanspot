import { describe, expect, it } from 'vitest'
import { buildMarkerPopup, escapeHtml, getVehicleDisplayName } from './vehicleUtils'
import type { LiveLocation } from '../types'

describe('vehicleUtils', () => {
  describe('getVehicleDisplayName', () => {
    it('returns vehicle_name when present', () => {
      const point: LiveLocation = {
        id: '1',
        role: 'driver',
        vehicle_name: 'Mahindra Bolero Maxi Truck',
        vehicle_reg_number: 'AS-11-DC-4821',
        latitude: 24.69,
        longitude: 92.74,
        observed_at: '2026-10-30T18:00:00Z',
        sequence: 1,
      }
      expect(getVehicleDisplayName(point)).toBe('Mahindra Bolero Maxi Truck')
    })

    it('falls back to vehicle_reg_number when vehicle_name is missing or whitespace', () => {
      const point: LiveLocation = {
        id: '2',
        role: 'driver',
        vehicle_name: '   ',
        vehicle_reg_number: 'AS-11-EA-9912',
        latitude: 24.69,
        longitude: 92.74,
        observed_at: '2026-10-30T18:00:00Z',
        sequence: 1,
      }
      expect(getVehicleDisplayName(point)).toBe('AS-11-EA-9912')
    })

    it('falls back to "Unknown Vehicle" when both vehicle_name and vehicle_reg_number are missing', () => {
      const point: LiveLocation = {
        id: '3',
        role: 'driver',
        vehicle_name: null,
        vehicle_reg_number: null,
        latitude: 24.69,
        longitude: 92.74,
        observed_at: '2026-10-30T18:00:00Z',
        sequence: 1,
      }
      expect(getVehicleDisplayName(point)).toBe('Unknown Vehicle')
    })
  })

  describe('escapeHtml', () => {
    it('escapes special characters to prevent XSS in popups', () => {
      expect(escapeHtml('<script>alert("xss")&\'</script>')).toBe(
        '&lt;script&gt;alert(&quot;xss&quot;)&amp;&#039;&lt;/script&gt;'
      )
    })
  })

  describe('buildMarkerPopup', () => {
    it('renders vehicle popup with registered name, registration plate, and live status', () => {
      const point: LiveLocation = {
        id: '4',
        role: 'driver',
        name: 'John Doe',
        vehicle_name: 'Tata 407 Gold',
        vehicle_reg_number: 'AS-11-EA-9912',
        vehicle_type: 'Light Commercial Vehicle',
        latitude: 24.69,
        longitude: 92.74,
        observed_at: new Date().toISOString(),
        sequence: 10,
      }

      const popupHtml = buildMarkerPopup(point)
      expect(popupHtml).toContain('Tata 407 Gold')
      expect(popupHtml).toContain('AS-11-EA-9912')
      expect(popupHtml).toContain('Light Commercial Vehicle')
      expect(popupHtml).toContain('John Doe')
      expect(popupHtml).toContain('Live Now')
    })

    it('renders fallback Unknown Vehicle in popup when no vehicle details provided', () => {
      const point: LiveLocation = {
        id: '5',
        role: 'driver',
        vehicle_name: null,
        vehicle_reg_number: null,
        latitude: 24.69,
        longitude: 92.74,
        observed_at: new Date().toISOString(),
        sequence: 1,
      }

      const popupHtml = buildMarkerPopup(point)
      expect(popupHtml).toContain('Unknown Vehicle')
      expect(popupHtml).toContain('Live Now')
    })

    it('renders user popup for user role', () => {
      const point: LiveLocation = {
        id: '6',
        role: 'user',
        name: 'Alice Smith',
        latitude: 24.69,
        longitude: 92.74,
        observed_at: new Date().toISOString(),
        sequence: 1,
      }

      const popupHtml = buildMarkerPopup(point)
      expect(popupHtml).toContain('Alice Smith')
      expect(popupHtml).toContain('Customer')
    })
  })
})
