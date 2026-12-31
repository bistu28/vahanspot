import { useEffect, useState } from 'react'
import {
  Activity,
  Compass,
  Copy,
  Check,
  Gauge,
  Layers,
  MapPin,
  Radio,
  Share2,
  X,
  ChevronUp,
} from 'lucide-react'
import {
  formatAccuracyText,
  formatCompassBearing,
  formatSpeedDisplay,
  type TelemetryData,
} from './telemetryUtils'

interface StickyGpsWidgetProps {
  telemetry: TelemetryData
  onCenterOnMe?: () => void
  onToggleSharing?: () => void
  onOpenLayers?: () => void
}

export default function StickyGpsWidget({
  telemetry,
  onCenterOnMe,
  onToggleSharing,
  onOpenLayers,
}: StickyGpsWidgetProps) {
  const [expanded, setExpanded] = useState(false)
  const [speedUnit, setSpeedUnit] = useState<'kmh' | 'mph'>('kmh')
  const [copied, setCopied] = useState(false)
  const [secondsAgo, setSecondsAgo] = useState(0)

  // Live timer counting seconds since last fix
  useEffect(() => {
    if (!telemetry.lastFixTime) {
      setSecondsAgo(0)
      return
    }

    const interval = setInterval(() => {
      const elapsed = Math.max(0, Math.floor((Date.now() - telemetry.lastFixTime!) / 1000))
      setSecondsAgo(elapsed)
    }, 1000)

    return () => clearInterval(interval)
  }, [telemetry.lastFixTime])

  const speedDisplay = formatSpeedDisplay(telemetry.speedKmh, speedUnit)
  const accuracyText = formatAccuracyText(telemetry.accuracyMeters)
  const bearingText = formatCompassBearing(telemetry.heading)

  const isGpsActive = telemetry.status === 'active' || telemetry.sharingEnabled
  const isMoving = telemetry.speedKmh > 2

  const handleCopyCoords = async () => {
    if (telemetry.latitude !== null && telemetry.longitude !== null) {
      const text = `${telemetry.latitude.toFixed(6)}, ${telemetry.longitude.toFixed(6)}`
      try {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } catch {
        // ignore
      }
    }
  }

  return (
    <>
      {/* Sticky hovering icon / pill on phone screen side / corner */}
      <div
        className={`sticky-gps-widget ${isGpsActive ? 'is-active' : 'is-off'} ${isMoving ? 'is-moving' : ''}`}
        role="region"
        aria-label="Live GPS and Speed Indication"
      >
        <button
          type="button"
          className="sticky-gps-pill"
          onClick={() => setExpanded((prev) => !prev)}
          title="Click to view live GPS & Speed telematics"
          aria-expanded={expanded}
        >
          {/* GPS Status Indicator */}
          <div className="sticky-gps-status">
            <span className="gps-beacon-ring" aria-hidden="true">
              <span className="gps-beacon-dot" />
            </span>
            <Radio size={16} className="gps-icon-radio" />
            <span className="gps-pill-label">
              {isGpsActive ? 'GPS ON' : telemetry.status === 'searching' ? 'GPS WAIT' : 'GPS OFF'}
            </span>
            <span className="gps-accuracy-chip">{accuracyText}</span>
          </div>

          <div className="sticky-pill-divider" aria-hidden="true" />

          {/* Speed Indicator */}
          <div className="sticky-speed-indicator">
            <Gauge size={16} className="speed-icon-gauge" />
            <span className="speed-value">{speedDisplay.value}</span>
            <span className="speed-unit">{speedDisplay.unit}</span>
          </div>

          <span className="sticky-expand-chevron" aria-hidden="true">
            <ChevronUp size={14} className={expanded ? 'chevron-rotated' : ''} />
          </span>
        </button>
      </div>

      {/* Expanded Telematics HUD Modal / Drawer */}
      {expanded && (
        <div className="telematics-modal-backdrop" onClick={() => setExpanded(false)}>
          <div
            className="telematics-hud-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hud-title"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="hud-header">
              <div className="hud-title-wrap">
                <div className={`hud-live-pill ${isGpsActive ? 'is-live' : 'is-off'}`}>
                  <span className="hud-live-dot" />
                  <span>{isGpsActive ? 'GPS TRACKING ACTIVE' : 'GPS STANDBY'}</span>
                </div>
                <h3 id="hud-title" className="hud-title">Live Telematics</h3>
              </div>
              <button
                type="button"
                className="hud-close-btn"
                onClick={() => setExpanded(false)}
                aria-label="Close telemetry HUD"
              >
                <X size={18} />
              </button>
            </div>

            {/* Big Speedometer Gauge Section */}
            <div className="hud-speedometer-box">
              <div className="speed-main-display">
                <span className="speed-huge-number">{speedDisplay.value}</span>
                <div className="speed-unit-controls">
                  <span className="speed-unit-label">{speedDisplay.unit}</span>
                  <button
                    type="button"
                    className="speed-unit-toggle"
                    onClick={() => setSpeedUnit((u) => (u === 'kmh' ? 'mph' : 'kmh'))}
                    title="Switch speed unit"
                  >
                    Switch to {speedUnit === 'kmh' ? 'MPH' : 'KM/H'}
                  </button>
                </div>
              </div>
              <div className="speed-state-badge">
                <Activity size={14} />
                <span>
                  {telemetry.speedKmh > 50
                    ? 'High-Speed Transit'
                    : telemetry.speedKmh > 3
                    ? 'Cruising'
                    : 'Stationary / Idling'}
                </span>
              </div>
            </div>

            {/* Telemetry Metrics Grid */}
            <div className="hud-metrics-grid">
              <div className="hud-metric-tile">
                <span className="hud-metric-label">Precision</span>
                <span className="hud-metric-val">{accuracyText}</span>
              </div>

              <div className="hud-metric-tile">
                <span className="hud-metric-label">Heading</span>
                <div className="hud-metric-row">
                  <Compass
                    size={14}
                    style={{
                      transform: telemetry.heading ? `rotate(${telemetry.heading}deg)` : 'none',
                      transition: 'transform 0.3s ease',
                    }}
                  />
                  <span className="hud-metric-val">{bearingText}</span>
                </div>
              </div>

              <div className="hud-metric-tile">
                <span className="hud-metric-label">Altitude</span>
                <span className="hud-metric-val">
                  {telemetry.altitude !== null ? `${Math.round(telemetry.altitude)} m` : '--'}
                </span>
              </div>

              <div className="hud-metric-tile">
                <span className="hud-metric-label">Last Fix</span>
                <span className="hud-metric-val">
                  {telemetry.lastFixTime ? `${secondsAgo}s ago` : 'Waiting'}
                </span>
              </div>
            </div>

            {/* Coordinates with Copy button */}
            {telemetry.latitude !== null && telemetry.longitude !== null && (
              <div className="hud-coords-bar">
                <div className="hud-coords-text">
                  <MapPin size={15} />
                  <span>
                    {telemetry.latitude.toFixed(5)}, {telemetry.longitude.toFixed(5)}
                  </span>
                </div>
                <button
                  type="button"
                  className="hud-copy-btn"
                  onClick={handleCopyCoords}
                  title="Copy coordinates"
                >
                  {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            {/* Quick Action Buttons */}
            <div className="hud-actions-row">
              {onCenterOnMe && (
                <button
                  type="button"
                  className="hud-action-primary"
                  onClick={() => {
                    onCenterOnMe()
                    setExpanded(false)
                  }}
                >
                  <MapPin size={16} />
                  <span>Center On Me</span>
                </button>
              )}

              {onToggleSharing && (
                <button
                  type="button"
                  className={`hud-action-secondary ${isGpsActive ? 'action-stop' : 'action-start'}`}
                  onClick={onToggleSharing}
                >
                  <Share2 size={16} />
                  <span>{isGpsActive ? 'Turn Off Sharing' : 'Start Sharing'}</span>
                </button>
              )}

              {onOpenLayers && (
                <button
                  type="button"
                  className="hud-action-tertiary"
                  onClick={() => {
                    onOpenLayers()
                    setExpanded(false)
                  }}
                  title="Change Map Layers"
                >
                  <Layers size={16} />
                  <span>Map Layers</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
