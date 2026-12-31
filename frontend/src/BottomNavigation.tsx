import {
  Activity,
  ChevronUp,
  Compass,
  Crosshair,
  Gauge,
  Layers,
  LogIn,
  MapPin,
  Minus,
  MoreHorizontal,
  Plus,
  Radio,
  ShieldCheck,
  Share2,
  Truck,
  UserRound,
  X,
} from 'lucide-react'
import {
  MAP_LAYERS,
  type MapLayerId,
} from './map/mapLayers'
import { formatAccuracyText, formatSpeedDisplay, formatCompassBearing, type TelemetryData } from './map/telemetryUtils'
import type { Account, AccountRole } from './types'
import './BottomNavigation.css'

export type MapControl =
  | 'layers'
  | 'location'
  | 'share'
  | 'gps'
  | 'zoom'
  | 'more'
  | null

interface BottomNavigationProps {
  activeControl: MapControl
  onControlChange: (control: MapControl) => void
  account: Account | null
  telemetry: TelemetryData
  sharingBusy: boolean
  message: string
  activeLayer: MapLayerId
  onSelectLayer: (layerId: MapLayerId) => void
  onLocate: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onToggleSharing: () => void
  onOpenLogin: (role: AccountRole) => void
  onOpenAdmin: () => void
  onLogout: () => void
}

export default function BottomNavigation({
  activeControl,
  onControlChange,
  account,
  telemetry,
  sharingBusy,
  message,
  activeLayer,
  onSelectLayer,
  onLocate,
  onZoomIn,
  onZoomOut,
  onToggleSharing,
  onOpenLogin,
  onOpenAdmin,
  onLogout,
}: BottomNavigationProps) {
  const gpsActive = telemetry.status === 'active' || telemetry.sharingEnabled
  const speed = formatSpeedDisplay(telemetry.speedKmh, 'kmh')

  const toggle = (control: Exclude<MapControl, null>) => {
    onControlChange(activeControl === control ? null : control)
  }

  const closePopup = () => onControlChange(null)

  const copyCoordinates = async () => {
    if (telemetry.latitude === null || telemetry.longitude === null) return
    await navigator.clipboard?.writeText(`${telemetry.latitude.toFixed(6)}, ${telemetry.longitude.toFixed(6)}`)
  }

  return (
    <>
      {activeControl && (
        <div className="map-control-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closePopup()
        }} />
      )}

      {activeControl && (
        <section className="map-control-popup" role="dialog" aria-modal="true" aria-label={`${activeControl} controls`}>
          <div className="map-control-popup-header">
            <div>
              <span className="map-control-kicker">VahanSpot Controls</span>
              <h2>
                {activeControl === 'layers' && 'Map View'}
                {activeControl === 'location' && 'My Location'}
                {activeControl === 'share' && 'Location Sharing'}
                {activeControl === 'gps' && 'GPS Statistics'}
                {activeControl === 'zoom' && 'Map Zoom'}
                {activeControl === 'more' && 'More Options'}
              </h2>
            </div>
            <button type="button" className="map-control-close" onClick={closePopup} aria-label="Close controls">
              <X size={18} />
            </button>
          </div>

          <div className="map-control-popup-content">
            {activeControl === 'layers' && (
              <div className="map-layer-grid">
                {MAP_LAYERS.map((layer) => (
                  <button
                    type="button"
                    key={layer.id}
                    className={`map-layer-option ${activeLayer === layer.id ? 'is-active' : ''}`}
                    onClick={() => onSelectLayer(layer.id)}
                  >
                    <span className="map-layer-icon">
                      {layer.category === 'google' ? <Radio size={18} /> : layer.category === 'satellite' ? <Compass size={18} /> : <Layers size={18} />}
                    </span>
                    <span>
                      <strong>{layer.name}</strong>
                      <small>{layer.description}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {activeControl === 'location' && (
              <div className="location-control">
                <div className="location-coordinate-card">
                  <MapPin size={20} />
                  <div>
                    <span>Current position</span>
                    <strong>
                      {telemetry.latitude !== null && telemetry.longitude !== null
                        ? `${telemetry.latitude.toFixed(5)}, ${telemetry.longitude.toFixed(5)}`
                        : 'Location not detected'}
                    </strong>
                  </div>
                </div>
                <div className="map-control-actions">
                  <button type="button" className="primary-control-action" onClick={onLocate}>
                    <Crosshair size={17} /> Recenter map
                  </button>
                  <button type="button" className="secondary-control-action" onClick={() => void copyCoordinates()} disabled={telemetry.latitude === null}>
                    Copy coordinates
                  </button>
                </div>
              </div>
            )}

            {activeControl === 'share' && (() => {
              const isUnapprovedDriver = account?.role === 'driver' && account.driver_approval_status !== 'approved'
              const isRejectedDriver = isUnapprovedDriver && account?.driver_approval_status === 'rejected'
              return (
                <div className="share-control">
                  <div className={`share-status-row ${account?.sharing_enabled ? 'is-live' : ''}`}>
                    <span className="share-status-dot" />
                    <div>
                      <span>Status</span>
                      <strong>
                        {isRejectedDriver
                          ? 'Approval rejected'
                          : isUnapprovedDriver
                          ? 'Pending admin approval'
                          : account?.sharing_enabled
                          ? 'Sharing live'
                          : 'Location off'}
                      </strong>
                    </div>
                  </div>
                  <p>
                    {isRejectedDriver
                      ? `Your driver application was rejected by an admin.${account?.rejection_reason ? ` Reason: ${account.rejection_reason}` : ''}`
                      : isUnapprovedDriver
                      ? 'An admin must review your Aadhaar KYC and approve your driver account before you can go live.'
                      : account
                      ? 'Your location is shared securely while live sharing is enabled.'
                      : 'Sign in to enable live GPS location sharing.'}
                  </p>
                  {message && <div className="control-status-message" role="status">{message}</div>}
                  <button
                    type="button"
                    className={`primary-control-action sharing-action ${account?.sharing_enabled ? 'is-off' : ''}`}
                    onClick={onToggleSharing}
                    disabled={sharingBusy || isUnapprovedDriver}
                  >
                    <Share2 size={17} />
                    {isRejectedDriver
                      ? 'Not approved'
                      : isUnapprovedDriver
                      ? 'Pending approval'
                      : sharingBusy
                      ? 'Updating...'
                      : account?.sharing_enabled
                      ? 'Turn sharing off'
                      : 'Start sharing'}
                  </button>
                </div>
              )
            })()}

            {activeControl === 'gps' && (
              <div className="gps-control">
                <div className="gps-live-row">
                  <span className={`gps-status-dot ${gpsActive ? 'is-live' : ''}`} />
                  <strong>{gpsActive ? 'GPS tracking active' : 'GPS standby'}</strong>
                </div>
                <div className="gps-metrics">
                  <div><Gauge size={17} /><span>Speed</span><strong>{speed.value} {speed.unit}</strong></div>
                  <div><Activity size={17} /><span>Accuracy</span><strong>{formatAccuracyText(telemetry.accuracyMeters)}</strong></div>
                  <div><Compass size={17} /><span>Heading</span><strong>{formatCompassBearing(telemetry.heading)}</strong></div>
                  <div><ChevronUp size={17} /><span>Altitude</span><strong>{telemetry.altitude !== null ? `${Math.round(telemetry.altitude)} m` : '--'}</strong></div>
                  <div><Radio size={17} /><span>Last fix</span><strong>{telemetry.lastFixTime ? `${Math.max(0, Math.floor((Date.now() - telemetry.lastFixTime) / 1000))}s ago` : 'Waiting'}</strong></div>
                </div>
              </div>
            )}

            {activeControl === 'zoom' && (
              <div className="zoom-control">
                <button type="button" onClick={onZoomIn}><Plus size={22} /><span>Zoom in</span></button>
                <button type="button" onClick={onZoomOut}><Minus size={22} /><span>Zoom out</span></button>
              </div>
            )}

            {activeControl === 'more' && (
              <div className="more-control">
                {account ? (
                  <>
                    <button type="button" onClick={onLogout}><UserRound size={18} /><span><strong>{account.name}</strong><small>Sign out</small></span></button>
                    {account.role === 'admin' && (
                      <button type="button" onClick={onOpenAdmin}><ShieldCheck size={18} /><span><strong>Admin Portal</strong><small>Live monitoring</small></span></button>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => onOpenLogin('user')}><LogIn size={18} /><span><strong>User Login</strong><small>Sign in or register</small></span></button>
                    <button type="button" onClick={() => onOpenLogin('driver')}><Truck size={18} /><span><strong>Driver Login</strong><small>Sign in or register</small></span></button>
                    <button type="button" onClick={onOpenAdmin}><ShieldCheck size={18} /><span><strong>Admin Portal</strong><small>Restricted access</small></span></button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <nav className="bottom-map-navigation" aria-label="Map navigation">
        <button type="button" className={activeControl === 'layers' ? 'is-active' : ''} onClick={() => toggle('layers')}>
          <Layers size={20} /><span>Map</span>
        </button>
        <button type="button" className={activeControl === 'location' ? 'is-active' : ''} onClick={() => toggle('location')}>
          <Crosshair size={20} /><span>Locate</span>
        </button>
        <button type="button" className={activeControl === 'share' ? 'is-active' : ''} onClick={() => toggle('share')}>
          <Share2 size={20} /><span>Share</span>
          <i className={`nav-status-dot ${account?.sharing_enabled ? 'is-live' : ''}`} />
        </button>
        <button type="button" className={activeControl === 'gps' ? 'is-active' : ''} onClick={() => toggle('gps')}>
          <Gauge size={20} /><span>GPS</span>
          <i className={`nav-status-dot ${gpsActive ? 'is-live' : ''}`} />
        </button>
        <button type="button" className={activeControl === 'zoom' ? 'is-active' : ''} onClick={() => toggle('zoom')}>
          <Plus size={20} /><span>Zoom</span>
        </button>
        <button type="button" className="desktop-login-nav" onClick={() => account ? toggle('more') : onOpenLogin('user')}>
          <LogIn size={20} /><span>{account ? 'Account' : 'User'}</span>
        </button>
        <button type="button" className="desktop-login-nav" onClick={() => onOpenLogin('driver')}>
          <Truck size={20} /><span>Driver</span>
        </button>
        <button type="button" className="desktop-login-nav" onClick={onOpenAdmin}>
          <ShieldCheck size={20} /><span>Admin</span>
        </button>
        <button type="button" className={`mobile-more-nav ${activeControl === 'more' ? 'is-active' : ''}`} onClick={() => toggle('more')}>
          <MoreHorizontal size={20} /><span>More</span>
        </button>
      </nav>
    </>
  )
}
