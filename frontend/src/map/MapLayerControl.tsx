import { useState } from 'react'
import { Check, Globe, Key, Layers, Satellite, ShieldAlert, X } from 'lucide-react'
import {
  MAP_LAYERS,
  getEnvironmentGoogleApiKey,
  getStoredGoogleApiKey,
  setStoredGoogleApiKey,
  type MapLayerId,
} from './mapLayers'

interface MapLayerControlProps {
  activeLayer: MapLayerId
  onSelectLayer: (layerId: MapLayerId) => void
  isOpen?: boolean
  onToggleOpen?: (open: boolean) => void
}

export default function MapLayerControl({
  activeLayer,
  onSelectLayer,
  isOpen,
  onToggleOpen,
}: MapLayerControlProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = isOpen ?? internalOpen
  const setOpen = onToggleOpen ?? setInternalOpen

  const [showKeyModal, setShowKeyModal] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState(() => getStoredGoogleApiKey())
  const [keySavedMessage, setKeySavedMessage] = useState('')

  const hasGoogleKey = Boolean(getStoredGoogleApiKey())
  const environmentKeyConfigured = Boolean(getEnvironmentGoogleApiKey())

  const handleSelect = (layerId: MapLayerId, requiresKey: boolean) => {
    if (requiresKey && !hasGoogleKey) {
      // Prompt user to add their Google Maps API Key
      setShowKeyModal(true)
      return
    }
    onSelectLayer(layerId)
    setOpen(false)
  }

  const handleSaveKey = () => {
    setStoredGoogleApiKey(apiKeyInput)
    setKeySavedMessage('API Key saved successfully!')
    setTimeout(() => setKeySavedMessage(''), 2500)
    if (apiKeyInput.trim()) {
      setShowKeyModal(false)
      // If currently on non-google and user had selected a google layer, switch to google-hybrid
      if (activeLayer.startsWith('google-')) {
        onSelectLayer(activeLayer)
      } else {
        onSelectLayer('google-hybrid')
      }
    }
  }

  const handleClearKey = () => {
    setApiKeyInput('')
    setStoredGoogleApiKey('')
    setKeySavedMessage('API Key removed.')
    setTimeout(() => setKeySavedMessage(''), 2500)
    if (activeLayer.startsWith('google-')) {
      onSelectLayer('satellite-hybrid')
    }
  }

  return (
    <>
      {/* Floating Map Layers Trigger Button */}
      <div className="map-layer-control-wrap">
        <button
          type="button"
          className="map-layer-button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label="Map layers and satellite view"
          title="Change map style / satellite view"
        >
          <Layers size={18} />
          <span className="layer-btn-label">Layers</span>
          {activeLayer === 'satellite-hybrid' && <span className="layer-badge-dot" />}
        </button>

        {/* Floating Layer Dropdown Card */}
        {open && (
          <>
            <div className="layer-menu-backdrop" onClick={() => setOpen(false)} />
            <div className="map-layer-dropdown" role="dialog" aria-label="Choose Map Layer">
              <div className="layer-dropdown-header">
                <div className="layer-dropdown-title-row">
                  <span className="layer-title-icon">
                    <Globe size={16} />
                  </span>
                  <h4>Map View & Satellite</h4>
                </div>
                <button
                  type="button"
                  className="layer-close-btn"
                  onClick={() => setOpen(false)}
                  aria-label="Close layers menu"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="layer-options-list">
                {MAP_LAYERS.map((layer) => {
                  const isSelected = activeLayer === layer.id
                  const isGoogle = layer.category === 'google'

                  return (
                    <button
                      key={layer.id}
                      type="button"
                      className={`layer-option-card ${isSelected ? 'is-selected' : ''} ${
                        isGoogle && !hasGoogleKey ? 'needs-key' : ''
                      }`}
                      onClick={() => handleSelect(layer.id, layer.requiresGoogleKey)}
                    >
                      <div className="layer-card-left">
                        <span className="layer-type-icon">
                          {layer.category === 'satellite' ? (
                            <Satellite size={17} />
                          ) : isGoogle ? (
                            <Globe size={17} />
                          ) : (
                            <Layers size={17} />
                          )}
                        </span>
                        <div className="layer-text-wrap">
                          <div className="layer-name-row">
                            <span className="layer-name">{layer.name}</span>
                            {layer.badge && (
                              <span
                                className={`layer-badge ${
                                  layer.badge === 'Recommended' ? 'badge-rec' : 'badge-google'
                                }`}
                              >
                                {layer.badge}
                              </span>
                            )}
                          </div>
                          <span className="layer-desc">{layer.description}</span>
                        </div>
                      </div>

                      <div className="layer-card-right">
                        {isSelected ? (
                          <span className="layer-check-icon">
                            <Check size={16} />
                          </span>
                        ) : isGoogle && !hasGoogleKey ? (
                          <span className="layer-key-icon" title="API key required">
                            <Key size={14} />
                          </span>
                        ) : null}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Footer with Google Maps Key configuration shortcut */}
              <div className="layer-dropdown-footer">
                <button
                  type="button"
                  className="btn-configure-key"
                  disabled={environmentKeyConfigured}
                  onClick={() => setShowKeyModal(true)}
                >
                  <Key size={14} />
                  <span>
                    {environmentKeyConfigured
                      ? 'Google Maps API key configured by app'
                      : hasGoogleKey
                        ? 'Edit Google Maps API Key'
                        : 'Add Google Maps API Key (Optional)'}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Google Maps API Key Configuration Modal */}
      {showKeyModal && (
        <div className="modal-backdrop" onClick={() => setShowKeyModal(false)}>
          <div
            className="dialog google-key-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="google-key-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="icon-close"
              aria-label="Close"
              onClick={() => setShowKeyModal(false)}
            >
              <X size={18} />
            </button>

            <div className="google-key-kicker">
              <Globe size={16} />
              <span>OPTIONAL MAP PROVIDER</span>
            </div>

            <h2 id="google-key-title">Google Maps API Key</h2>
            <p className="google-key-explainer">
              Google Maps uses the Maps JavaScript API. If the app has no environment key configured,
              you can provide a browser-specific key here.
            </p>

            <div className="google-key-form">
              <label htmlFor="google-api-key-input">
                Google Maps API Key
                <input
                  id="google-api-key-input"
                  type="text"
                  placeholder="AIzaSy..."
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>

              {keySavedMessage && (
                <p className="key-saved-msg" role="status">
                  {keySavedMessage}
                </p>
              )}

              <div className="google-key-actions">
                <button
                  type="button"
                  className="form-submit"
                  onClick={handleSaveKey}
                  disabled={!apiKeyInput.trim()}
                >
                  Save & Enable Google Maps
                </button>
                {hasGoogleKey && (
                  <button type="button" className="secondary-action" onClick={handleClearKey}>
                    Remove Key
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => setShowKeyModal(false)}
                >
                  Cancel
                </button>
              </div>
            </div>

            <div className="google-key-note">
              <ShieldAlert size={14} />
              <span>
                The key is sent to Google&apos;s Maps JavaScript API to display the map.
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
