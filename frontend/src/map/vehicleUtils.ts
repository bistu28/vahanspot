import type { LiveLocation } from '../types'

export function getVehicleDisplayName(point: LiveLocation): string {
  if (point.vehicle_name && point.vehicle_name.trim().length > 0) {
    return point.vehicle_name.trim()
  }
  if (point.vehicle_reg_number && point.vehicle_reg_number.trim().length > 0) {
    return point.vehicle_reg_number.trim()
  }
  return 'Unknown Vehicle'
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function formatRelativeTime(isoString: string): string {
  try {
    const timestamp = new Date(isoString).getTime()
    if (Number.isNaN(timestamp)) return 'Recently'
    const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
    if (diffSeconds < 6) return 'Just now'
    if (diffSeconds < 60) return `${diffSeconds}s ago`
    const diffMinutes = Math.floor(diffSeconds / 60)
    if (diffMinutes < 60) return `${diffMinutes}m ago`
    return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return 'Recently'
  }
}

export function buildMarkerPopup(point: LiveLocation): string {
  const isDriver = point.role === 'driver'
  const timeAgo = formatRelativeTime(point.observed_at)

  if (isDriver) {
    const vehicleName = getVehicleDisplayName(point)
    const regNumber = point.vehicle_reg_number?.trim()
    const vehicleType = point.vehicle_type?.trim()
    const driverName = point.name?.trim()

    return `
      <div class="vahan-popup-card vehicle-card">
        <div class="vahan-popup-header">
          <div class="vahan-popup-title-row">
            <span class="vahan-vehicle-badge">🚗 Vehicle</span>
            <div class="vahan-live-pill">
              <span class="vahan-pulse-dot"></span>
              <span>Live Now</span>
            </div>
          </div>
          <h4 class="vahan-popup-title">${escapeHtml(vehicleName)}</h4>
        </div>
        <div class="vahan-popup-body">
          ${regNumber ? `
          <div class="vahan-popup-row">
            <span class="vahan-popup-label">Registration</span>
            <span class="vahan-plate-badge">${escapeHtml(regNumber)}</span>
          </div>` : ''}
          ${vehicleType ? `
          <div class="vahan-popup-row">
            <span class="vahan-popup-label">Type / Model</span>
            <span class="vahan-popup-value">${escapeHtml(vehicleType)}</span>
          </div>` : ''}
          ${driverName ? `
          <div class="vahan-popup-row">
            <span class="vahan-popup-label">Driver</span>
            <span class="vahan-popup-value">${escapeHtml(driverName)}</span>
          </div>` : ''}
          <div class="vahan-popup-footer">
            <span>Status: <strong style="color: #16a34a;">Active Tracking</strong></span>
            <span>${escapeHtml(timeAgo)}</span>
          </div>
        </div>
      </div>
    `
  }

  const userName = point.name?.trim() || 'User'
  return `
    <div class="vahan-popup-card user-card">
      <div class="vahan-popup-header">
        <div class="vahan-popup-title-row">
          <span class="vahan-user-badge">👤 User</span>
          <div class="vahan-live-pill">
            <span class="vahan-pulse-dot"></span>
            <span>Online</span>
          </div>
        </div>
        <h4 class="vahan-popup-title">${escapeHtml(userName)}</h4>
      </div>
      <div class="vahan-popup-body">
        <div class="vahan-popup-row">
          <span class="vahan-popup-label">Account Role</span>
          <span class="vahan-popup-value">Customer</span>
        </div>
        <div class="vahan-popup-footer">
          <span>Status: <strong style="color: #0d9488;">Live Location</strong></span>
          <span>${escapeHtml(timeAgo)}</span>
        </div>
      </div>
    </div>
  `
}
