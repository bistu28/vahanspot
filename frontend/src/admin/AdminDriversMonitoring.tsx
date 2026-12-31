import { useEffect, useMemo, useRef, useState } from 'react'
import L, { type Map as LeafletMap, type Marker } from 'leaflet'
import Echo from 'laravel-echo'
import {
  Activity,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Phone,
  Radio,
  Search,
  ShieldCheck,
  Smartphone,
  Truck,
  X,
} from 'lucide-react'
import { api } from '../api/client'
import { createMapLayerInstance } from '../map/mapLayers'
import type { AdminDriverMonitoringItem, AdminStatsResponse } from '../types'

interface AdminDriversMonitoringProps {
  echoInstance: Echo<'reverb'> | null
  wsConnected: boolean
  onEventReceived: () => void
  onStatsUpdate: (stats: AdminStatsResponse) => void
}

type DriverFilterType = 'all' | 'pending' | 'available' | 'busy' | 'offline' | 'tracking'

export default function AdminDriversMonitoring({
  echoInstance,
  onEventReceived,
  onStatsUpdate,
}: AdminDriversMonitoringProps) {
  const [drivers, setDrivers] = useState<Map<string, AdminDriverMonitoringItem>>(new Map())
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filter, setFilter] = useState<DriverFilterType>('all')
  const [stats, setStats] = useState<AdminStatsResponse['drivers']>({
    total: 0,
    online: 0,
    available: 0,
    busy: 0,
    offline: 0,
    pending: 0,
    rejected: 0,
  })
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null)
  const [approvalMessage, setApprovalMessage] = useState<{ driverId: string; text: string; isError?: boolean } | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [kycDocState, setKycDocState] = useState<{
    driverId: string | null
    url: string | null
    contentType: string | null
    loading: boolean
    error: string | null
  }>({
    driverId: null,
    url: null,
    contentType: null,
    loading: false,
    error: null,
  })

  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const markersRef = useRef<Map<string, Marker>>(new Map())
  const hasAutoFittedRef = useRef(false)
  const driversRef = useRef<Map<string, AdminDriverMonitoringItem>>(new Map())

  useEffect(() => {
    driversRef.current = drivers
  }, [drivers])

  // 1. Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return

    const map = L.map(mapContainerRef.current, {
      minZoom: 3,
      maxZoom: 19,
      zoomControl: false,
    }).setView([26.1445, 91.7362], 13)
    mapRef.current = map

    L.control.zoom({ position: 'bottomright' }).addTo(map)

    createMapLayerInstance('satellite-hybrid').addTo(map)

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(mapContainerRef.current)

    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      markersRef.current.clear()
    }
  }, [])

  // 2. Helper to create or update Leaflet marker in place
  const updateMapMarker = (driver: AdminDriverMonitoringItem) => {
    const map = mapRef.current
    if (!map) return

    if (driver.latitude === null || driver.longitude === null) {
      if (markersRef.current.has(driver.id)) {
        markersRef.current.get(driver.id)?.remove()
        markersRef.current.delete(driver.id)
      }
      return
    }

    const latLng = L.latLng(driver.latitude, driver.longitude)
    let marker = markersRef.current.get(driver.id)

    const statusClass = !driver.is_online
      ? 'stale'
      : driver.driver_status === 'busy'
      ? 'busy'
      : 'online'

    const rotation = driver.bearing || 0

    const iconHtml = `
      <div class="admin-marker-pin ${statusClass}" title="${driver.name} - ${driver.vehicle_name}">
        ${
          driver.bearing > 0
            ? `<div class="admin-marker-arrow" style="transform: translateX(-50%) rotate(${rotation}deg); ${
                statusClass === 'busy' ? 'border-bottom-color: #f59e0b;' : ''
              }"></div>`
            : ''
        }
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"></path>
          <path d="M15 18H9"></path>
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"></path>
          <circle cx="17" cy="18" r="2"></circle>
          <circle cx="7" cy="18" r="2"></circle>
        </svg>
      </div>
    `

    const customIcon = L.divIcon({
      className: 'driver-marker-icon',
      html: iconHtml,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
      popupAnchor: [0, -20],
    })

    const popupHtml = `
      <div style="font-family: inherit; font-size: 13px; color: #0f172a; min-width: 220px;">
        <div style="font-weight: 700; font-size: 14px;">${driver.name}</div>
        <div style="font-size: 11px; color: #166534; font-weight: 700; margin-bottom: 4px;">
          ${driver.vehicle_name} (${driver.vehicle_reg_number})
        </div>
        <div style="display: flex; gap: 8px; margin-bottom: 6px; font-size: 12px;">
          <span><strong>Speed:</strong> ${driver.speed.toFixed(1)} km/h</span>
          <span><strong>Status:</strong> ${driver.driver_status.toUpperCase()}</span>
        </div>
        <div style="font-size: 11px; color: #475569;">
          <strong>Trip:</strong> ${driver.current_trip_status}
        </div>
        <div style="font-size: 11px; color: #475569; margin-top: 4px;">
          <strong>Phone:</strong> ${driver.phone}
        </div>
      </div>
    `

    if (!marker) {
      marker = L.marker(latLng, { icon: customIcon }).addTo(map)
      marker.bindPopup(popupHtml)
      marker.on('click', () => {
        setSelectedDriverId(driver.id)
      })
      markersRef.current.set(driver.id, marker)
    } else {
      marker.setLatLng(latLng)
      marker.setIcon(customIcon)
      marker.setPopupContent(popupHtml)
    }

    const label = document.createElement('span')
    label.textContent = `${driver.name} · ${driver.vehicle_reg_number}`
    if (marker.getTooltip()) {
      marker.setTooltipContent(label)
    } else {
      marker.bindTooltip(label, {
        permanent: true,
        direction: 'top',
        offset: [0, -18],
        className: 'admin-marker-label',
      })
    }
  }

  // 3. Process incoming real-time driver event
  const handleDriverLocationUpdate = (payload: AdminDriverMonitoringItem) => {
    onEventReceived()
    setDrivers((prev) => {
      const next = new Map(prev)
      const existing = next.get(payload.id)
      if (existing && payload.sequence && payload.sequence < existing.sequence) {
        return prev
      }
      next.set(payload.id, { ...(existing || {}), ...payload })
      return next
    })
    updateMapMarker(payload)
  }

  const handleDriverLocationRemoved = (payload: { id: string }) => {
    onEventReceived()
    setDrivers((prev) => {
      const next = new Map(prev)
      const existing = next.get(payload.id)
      if (existing) {
        const updated: AdminDriverMonitoringItem = {
          ...existing,
          is_online: false,
          is_stale: true,
          sharing_enabled: false,
          driver_status: 'offline',
          current_trip_status: 'Shift Ended / Offline',
        }
        next.set(payload.id, updated)
        updateMapMarker(updated)
      }
      return next
    })
  }

  // 4. WebSocket Echo subscription to admin.drivers.live
  useEffect(() => {
    if (!echoInstance) return

    const channel = echoInstance.channel('admin.drivers.live')
    channel.listen('.driver.location.updated', (event: AdminDriverMonitoringItem) => {
      handleDriverLocationUpdate(event)
    })
    channel.listen('.driver.location.removed', (event: { id: string }) => {
      handleDriverLocationRemoved(event)
    })

    return () => {
      channel.stopListening('.driver.location.updated')
      channel.stopListening('.driver.location.removed')
    }
  }, [echoInstance])

  // 5. REST 1-Second Synchronization Poll
  useEffect(() => {
    let active = true
    let isFetching = false

    const fetchLiveDrivers = async () => {
      if (isFetching) return
      isFetching = true
      try {
        const [driversRes, statsRes] = await Promise.all([
          api.adminLiveDrivers(),
          api.adminStats(),
        ])
        if (!active) return

        onEventReceived()
        onStatsUpdate(statsRes)
        setStats(statsRes.drivers)

        setDrivers((prev) => {
          const next = new Map(prev)
          for (const d of driversRes.drivers) {
            next.set(d.id, d)
            updateMapMarker(d)
          }
          return next
        })

        if (!hasAutoFittedRef.current && mapRef.current) {
          const locations = driversRes.drivers
            .filter((driver) => driver.latitude !== null && driver.longitude !== null)
            .map((driver) => L.latLng(driver.latitude!, driver.longitude!))
          if (locations.length > 0) {
            hasAutoFittedRef.current = true
            if (locations.length === 1) {
              mapRef.current.setView(locations[0], 16)
            } else {
              mapRef.current.fitBounds(L.latLngBounds(locations), { padding: [56, 56], maxZoom: 16 })
            }
          }
        }
      } catch {
        // Handled silently
      } finally {
        isFetching = false
      }
    }

    void fetchLiveDrivers()

    const interval = setInterval(() => {
      void fetchLiveDrivers()
    }, 1000)

    return () => {
      active = false
      clearInterval(interval)
    }
  }, [])

  // 6. Filter & Search records
  const filteredDrivers = useMemo(() => {
    const list = Array.from(drivers.values())
    return list.filter((driver) => {
      if (filter === 'pending' && (driver.driver_approval_status ?? 'pending') !== 'pending') return false
      if (filter === 'available' && (driver.driver_status !== 'available' || !driver.is_online)) return false
      if (filter === 'busy' && driver.driver_status !== 'busy') return false
      if (filter === 'offline' && driver.is_online) return false
      if (filter === 'tracking' && (!driver.sharing_enabled || !driver.is_online)) return false

      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase().trim()
      const matchName = driver.name?.toLowerCase().includes(q)
      const matchId = driver.driver_id?.toLowerCase().includes(q) || driver.id?.toLowerCase().includes(q)
      const matchVehicle = driver.vehicle_name?.toLowerCase().includes(q) || driver.vehicle_reg_number?.toLowerCase().includes(q)
      const matchPhone = driver.phone?.toLowerCase().includes(q)
      return matchName || matchId || matchVehicle || matchPhone
    })
  }, [drivers, filter, searchQuery])

  // 7. Locate driver on map
  const locateDriver = (driver: AdminDriverMonitoringItem) => {
    if (driver.latitude === null || driver.longitude === null || !mapRef.current) return
    setSelectedDriverId(driver.id)
    mapRef.current.setView([driver.latitude, driver.longitude], 16, { animate: true })
    const marker = markersRef.current.get(driver.id)
    marker?.setZIndexOffset(1000)
    marker?.openPopup()
  }

  const selectedDriver = selectedDriverId ? drivers.get(selectedDriverId) : null

  useEffect(() => {
    setKycDocState((prev) => {
      if (prev.url) URL.revokeObjectURL(prev.url)
      return { driverId: null, url: null, contentType: null, loading: false, error: null }
    })
    setRejectReason('')
    setApprovalMessage(null)
  }, [selectedDriverId])

  const handleApproveDriver = async (driver: AdminDriverMonitoringItem) => {
    setApprovalBusyId(driver.id)
    setApprovalMessage(null)
    try {
      const res = await api.adminApproveDriver(driver.id)
      setDrivers((prev) => {
        const next = new Map(prev)
        const existing = next.get(driver.id)
        if (existing) {
          next.set(driver.id, {
            ...existing,
            driver_approval_status: res.driver_approval_status,
            approved_at: res.approved_at,
            rejection_reason: null,
          })
        }
        return next
      })
      setApprovalMessage({ driverId: driver.id, text: res.message })
    } catch (error) {
      setApprovalMessage({
        driverId: driver.id,
        text: error instanceof Error ? error.message : 'Failed to approve driver.',
        isError: true,
      })
    } finally {
      setApprovalBusyId(null)
    }
  }

  const handleRejectDriver = async (driver: AdminDriverMonitoringItem) => {
    setApprovalBusyId(driver.id)
    setApprovalMessage(null)
    try {
      const res = await api.adminRejectDriver(driver.id, rejectReason)
      setDrivers((prev) => {
        const next = new Map(prev)
        const existing = next.get(driver.id)
        if (existing) {
          next.set(driver.id, {
            ...existing,
            driver_approval_status: res.driver_approval_status,
            approved_at: null,
            rejection_reason: res.rejection_reason,
            sharing_enabled: false,
            is_online: false,
          })
        }
        return next
      })
      setRejectReason('')
      setApprovalMessage({ driverId: driver.id, text: res.message })
    } catch (error) {
      setApprovalMessage({
        driverId: driver.id,
        text: error instanceof Error ? error.message : 'Failed to reject driver.',
        isError: true,
      })
    } finally {
      setApprovalBusyId(null)
    }
  }

  const loadAadhaarDocument = async (driver: AdminDriverMonitoringItem) => {
    setKycDocState((prev) => {
      if (prev.url) URL.revokeObjectURL(prev.url)
      return { driverId: driver.id, url: null, contentType: null, loading: true, error: null }
    })
    try {
      const { blob, contentType } = await api.adminDriverAadhaarDocument(driver.id)
      const url = URL.createObjectURL(blob)
      setKycDocState({ driverId: driver.id, url, contentType, loading: false, error: null })
    } catch (error) {
      setKycDocState({
        driverId: driver.id,
        url: null,
        contentType: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load Aadhaar document.',
      })
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Real-time Counters Bar */}
      <section className="admin-stats-bar">
        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Total Fleet</div>
            <div className="admin-stat-val">{stats.total}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
            <Truck size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Online Drivers</div>
            <div className="admin-stat-val" style={{ color: '#10b981' }}>{stats.online}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Available</div>
            <div className="admin-stat-val" style={{ color: '#34d399' }}>{stats.available}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399' }}>
            <Radio size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Busy / On Trip</div>
            <div className="admin-stat-val" style={{ color: '#f59e0b' }}>{stats.busy}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
            <Activity size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Offline Fleet</div>
            <div className="admin-stat-val" style={{ color: '#94a3b8' }}>{stats.offline}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(100, 116, 139, 0.15)', color: '#94a3b8' }}>
            <Clock size={20} />
          </div>
        </div>
      </section>

      {/* Main Split View: Map + Panel */}
      <div className="admin-content-split">
        {/* Interactive Map */}
        <div className="admin-map-container">
          <div ref={mapContainerRef} className="admin-map-element" />

          <div className="admin-map-overlay-controls">
            <button
              type="button"
              className="admin-map-btn"
              onClick={() => {
                if (!mapRef.current) return
                const validCoords: L.LatLngExpression[] = []
                for (const d of drivers.values()) {
                  if (d.latitude !== null && d.longitude !== null) {
                    validCoords.push([d.latitude, d.longitude])
                  }
                }
                if (validCoords.length > 0) {
                  mapRef.current.fitBounds(L.latLngBounds(validCoords), { padding: [50, 50], maxZoom: 16 })
                }
              }}
            >
              <Compass size={14} />
              <span>Fit All Fleet</span>
            </button>
          </div>
        </div>

        {/* Live Drivers Table / Cards Panel */}
        <div className="admin-panel">
          <div className="admin-panel-toolbar">
            <div className="admin-search-box">
              <Search size={16} className="admin-search-icon" />
              <input
                type="text"
                placeholder="Search by driver, ID, vehicle or reg number..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="admin-search-input"
              />
            </div>

            <div className="admin-filter-pills">
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setFilter('all')}
              >
                All ({drivers.size})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'pending' ? 'active' : ''}`}
                onClick={() => setFilter('pending')}
              >
                Pending ({stats.pending ?? 0})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'available' ? 'active' : ''}`}
                onClick={() => setFilter('available')}
              >
                Available ({stats.available})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'busy' ? 'active' : ''}`}
                onClick={() => setFilter('busy')}
              >
                Busy ({stats.busy})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'tracking' ? 'active' : ''}`}
                onClick={() => setFilter('tracking')}
              >
                Live Tracking ({stats.online})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'offline' ? 'active' : ''}`}
                onClick={() => setFilter('offline')}
              >
                Offline ({stats.offline})
              </button>
            </div>
          </div>

          {/* Records List */}
          <div className="admin-records-list">
            {filteredDrivers.length === 0 ? (
              <div className="admin-empty-state">
                <Truck size={32} />
                <div>No drivers match your search filters.</div>
              </div>
            ) : (
              filteredDrivers.map((driver) => {
                const isSelected = selectedDriverId === driver.id
                const approvalStatus = driver.driver_approval_status ?? 'pending'
                const isBusy = driver.driver_status === 'busy'
                const statusBadgeClass = approvalStatus === 'rejected'
                  ? 'offline'
                  : approvalStatus === 'pending'
                  ? 'delayed'
                  : !driver.is_online
                  ? 'offline'
                  : isBusy
                  ? 'delayed'
                  : 'online'
                const statusLabel = approvalStatus === 'rejected'
                  ? 'Rejected'
                  : approvalStatus === 'pending'
                  ? 'Pending Approval'
                  : !driver.is_online
                  ? 'Offline'
                  : isBusy
                  ? 'Busy • On Trip'
                  : 'Available'

                return (
                  <div
                    key={driver.id}
                    className={`admin-record-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => driver.latitude !== null && driver.longitude !== null
                      ? locateDriver(driver)
                      : setSelectedDriverId(driver.id)}
                  >
                    <div className="admin-record-header">
                      <div className="admin-record-title-group">
                        <img
                          src={
                            driver.avatar ||
                            'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80'
                          }
                          alt={driver.name}
                          className="admin-record-avatar"
                        />
                        <div>
                          <div className="admin-record-name">{driver.name}</div>
                          <div className="admin-record-id">
                            {driver.vehicle_reg_number} • {driver.vehicle_name}
                          </div>
                        </div>
                      </div>

                      <span className={`admin-status-badge ${statusBadgeClass}`}>
                        <span
                          className={`pulse-dot ${
                            !driver.is_online ? 'danger' : isBusy ? 'warning' : ''
                          }`}
                          style={{ width: 6, height: 6 }}
                        />
                        {statusLabel}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: isBusy ? '#fbbf24' : '#6ee7b7',
                        margin: '4px 0',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <Activity size={13} />
                      <span>{driver.current_trip_status}</span>
                    </div>

                    {driver.has_location && (
                      <div className="admin-record-telematics">
                        <div>
                          <div className="admin-tele-col-label">Speed</div>
                          <div className="admin-tele-col-val">{driver.speed.toFixed(1)} km/h</div>
                        </div>
                        <div>
                          <div className="admin-tele-col-label">Accuracy</div>
                          <div className="admin-tele-col-val">±{driver.accuracy.toFixed(0)} m</div>
                        </div>
                        <div>
                          <div className="admin-tele-col-label">Heading</div>
                          <div className="admin-tele-col-val">
                            {driver.bearing > 0 ? `${Math.round(driver.bearing)}°` : '0°'}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="admin-record-footer">
                      <a
                        href={`tel:${driver.phone}`}
                        className="admin-record-phone"
                        onClick={(e) => e.stopPropagation()}
                        title="Call Driver"
                      >
                        <Phone size={13} />
                        <span>{driver.phone}</span>
                      </a>

                      {driver.latitude !== null && (
                        <button
                          type="button"
                          className="admin-locate-btn"
                          onClick={(e) => {
                            e.stopPropagation()
                            locateDriver(driver)
                          }}
                        >
                          <Crosshair size={12} />
                          <span>Locate</span>
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Detail Inspection Drawer */}
      {selectedDriver && (
        <div className="admin-drawer">
          <div className="admin-drawer-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <img
                src={
                  selectedDriver.avatar ||
                  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80'
                }
                alt={selectedDriver.name}
                style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }}
              />
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                  {selectedDriver.name}
                </h3>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{selectedDriver.email}</div>
              </div>
            </div>
            <button
              type="button"
              className="admin-logout-btn"
              onClick={() => setSelectedDriverId(null)}
            >
              <X size={20} />
            </button>
          </div>

          <div className="admin-drawer-body">
            {/* Vehicle Card */}
            <div
              style={{
                background: 'rgba(0,0,0,0.25)',
                border: '1px solid var(--admin-border)',
                borderRadius: 8,
                padding: '0.875rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                <Truck size={18} color="#10b981" />
                <span style={{ fontWeight: 700, color: '#fff' }}>{selectedDriver.vehicle_name}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.8rem' }}>
                <div>
                  <span style={{ color: '#94a3b8' }}>Reg Plate: </span>
                  <span style={{ fontWeight: 700, color: '#38bdf8' }}>{selectedDriver.vehicle_reg_number}</span>
                </div>
                <div>
                  <span style={{ color: '#94a3b8' }}>Type: </span>
                  <span style={{ fontWeight: 600, color: '#e2e8f0' }}>{selectedDriver.vehicle_type}</span>
                </div>
              </div>
            </div>

            {/* Trip / Booking Status */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Trip & Availability
              </div>
              <div
                style={{
                  background: '#132821',
                  padding: '0.875rem',
                  borderRadius: 8,
                  border: '1px solid var(--admin-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                  <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Status</span>
                  <span
                    className={`admin-status-badge ${
                      !selectedDriver.is_online
                        ? 'offline'
                        : selectedDriver.driver_status === 'busy'
                        ? 'delayed'
                        : 'online'
                    }`}
                  >
                    {selectedDriver.driver_status.toUpperCase()}
                  </span>
                </div>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#f3fbf7' }}>
                  {selectedDriver.current_trip_status}
                </div>
              </div>
            </div>

            {/* GPS Telematics */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Live GPS Telematics
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.625rem',
                }}
              >
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Latitude</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>
                    {selectedDriver.latitude?.toFixed(6) ?? 'N/A'}
                  </div>
                </div>
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Longitude</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>
                    {selectedDriver.longitude?.toFixed(6) ?? 'N/A'}
                  </div>
                </div>
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Speed</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#10b981' }}>
                    {selectedDriver.speed.toFixed(1)} km/h
                  </div>
                </div>
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Heading / Bearing</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#f59e0b' }}>
                    {selectedDriver.bearing > 0 ? `${Math.round(selectedDriver.bearing)}°` : '0°'}
                  </div>
                </div>
              </div>
            </div>

            {/* Device & Contact */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Driver & Hardware Information
              </div>
              <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.875rem', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Smartphone size={15} color="#94a3b8" />
                  <span>{selectedDriver.device_info}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Phone size={15} color="#10b981" />
                  <a href={`tel:${selectedDriver.phone}`} style={{ color: '#34d399', fontWeight: 600 }}>
                    {selectedDriver.phone}
                  </a>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={15} color="#38bdf8" />
                  <span>Licensed Commercial Driver</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={15} color={selectedDriver.aadhaar_masked ? '#10b981' : '#f59e0b'} />
                  <span>
                    Aadhaar KYC:{' '}
                    <strong style={{ color: selectedDriver.aadhaar_masked ? '#e2e8f0' : '#fbbf24' }}>
                      {selectedDriver.aadhaar_masked ?? 'Not submitted'}
                    </strong>
                  </span>
                </div>
                {selectedDriver.has_aadhaar_document ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="admin-locate-btn"
                        disabled={kycDocState.loading && kycDocState.driverId === selectedDriver.id}
                        onClick={() => void loadAadhaarDocument(selectedDriver)}
                      >
                        {kycDocState.loading && kycDocState.driverId === selectedDriver.id
                          ? 'Loading Document...'
                          : kycDocState.url && kycDocState.driverId === selectedDriver.id
                          ? 'Reload Aadhaar Document'
                          : 'View Aadhaar Document'}
                      </button>
                      {kycDocState.url && kycDocState.driverId === selectedDriver.id && (
                        <a
                          href={kycDocState.url}
                          download={selectedDriver.aadhaar_document_name || 'aadhaar-document'}
                          style={{ color: '#38bdf8', fontSize: '0.78rem', fontWeight: 600 }}
                        >
                          Download
                        </a>
                      )}
                    </div>
                    {kycDocState.error && kycDocState.driverId === selectedDriver.id && (
                      <div style={{ color: '#f87171', fontSize: '0.76rem' }}>{kycDocState.error}</div>
                    )}
                    {kycDocState.url && kycDocState.driverId === selectedDriver.id && (
                      kycDocState.contentType?.startsWith('image/') ? (
                        <img
                          src={kycDocState.url}
                          alt="Aadhaar KYC Document"
                          style={{
                            width: '100%',
                            maxHeight: 220,
                            objectFit: 'contain',
                            borderRadius: 6,
                            border: '1px solid var(--admin-border)',
                            background: '#0f172a',
                          }}
                        />
                      ) : (
                        <a
                          href={kycDocState.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#34d399', fontSize: '0.78rem', fontWeight: 600 }}
                        >
                          Open PDF Document ({selectedDriver.aadhaar_document_name || 'aadhaar.pdf'})
                        </a>
                      )
                    )}
                  </div>
                ) : (
                  <div style={{ color: '#94a3b8', fontSize: '0.76rem' }}>
                    Aadhaar document: Not uploaded
                  </div>
                )}
              </div>
            </div>

            {/* Admin Approval Controls */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Driver Approval Status
              </div>
              <div
                style={{
                  background: 'rgba(0,0,0,0.22)',
                  border: '1px solid var(--admin-border)',
                  borderRadius: 8,
                  padding: '0.875rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  fontSize: '0.82rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Current Status</span>
                  <span
                    className={`admin-status-badge ${
                      (selectedDriver.driver_approval_status ?? 'pending') === 'approved'
                        ? 'online'
                        : (selectedDriver.driver_approval_status ?? 'pending') === 'rejected'
                        ? 'offline'
                        : 'delayed'
                    }`}
                  >
                    {(selectedDriver.driver_approval_status ?? 'pending').toUpperCase()}
                  </span>
                </div>
                {selectedDriver.rejection_reason && (
                  <div style={{ color: '#fca5a5', fontSize: '0.78rem' }}>
                    Rejection reason: {selectedDriver.rejection_reason}
                  </div>
                )}
                <input
                  type="text"
                  placeholder="Optional rejection reason..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  maxLength={255}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.65rem',
                    borderRadius: 6,
                    border: '1px solid var(--admin-border)',
                    background: '#0f172a',
                    color: '#e2e8f0',
                    fontSize: '0.78rem',
                    boxSizing: 'border-box',
                  }}
                />
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    disabled={
                      approvalBusyId === selectedDriver.id ||
                      selectedDriver.driver_approval_status === 'approved'
                    }
                    onClick={() => void handleApproveDriver(selectedDriver)}
                    style={{
                      flex: 1,
                      padding: '0.55rem 0.75rem',
                      borderRadius: 6,
                      border: 0,
                      background:
                        selectedDriver.driver_approval_status === 'approved' ? '#1e3a34' : '#10b981',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor:
                        approvalBusyId === selectedDriver.id ||
                        selectedDriver.driver_approval_status === 'approved'
                          ? 'not-allowed'
                          : 'pointer',
                      opacity: selectedDriver.driver_approval_status === 'approved' ? 0.65 : 1,
                    }}
                  >
                    {selectedDriver.driver_approval_status === 'approved' ? 'Approved' : 'Approve Driver'}
                  </button>
                  <button
                    type="button"
                    disabled={approvalBusyId === selectedDriver.id}
                    onClick={() => void handleRejectDriver(selectedDriver)}
                    style={{
                      flex: 1,
                      padding: '0.55rem 0.75rem',
                      borderRadius: 6,
                      border: '1px solid rgba(239,68,68,0.45)',
                      background: 'rgba(239,68,68,0.16)',
                      color: '#fca5a5',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: approvalBusyId === selectedDriver.id ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {selectedDriver.driver_approval_status === 'approved' ? 'Revoke / Reject' : 'Reject'}
                  </button>
                </div>
                {approvalMessage && approvalMessage.driverId === selectedDriver.id && (
                  <div
                    style={{
                      fontSize: '0.76rem',
                      color: approvalMessage.isError ? '#f87171' : '#34d399',
                    }}
                  >
                    {approvalMessage.text}
                  </div>
                )}
              </div>
            </div>

            {/* Timestamps */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Sync Timestamps
              </div>
              <div style={{ fontSize: '0.78rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div>Observed GPS Fix: {selectedDriver.observed_at ? new Date(selectedDriver.observed_at).toLocaleString() : 'Never'}</div>
                <div>Server Heartbeat: {selectedDriver.heartbeat_at ? new Date(selectedDriver.heartbeat_at).toLocaleString() : 'Never'}</div>
              </div>
            </div>

            {/* Focus on Map Button */}
            {selectedDriver.latitude !== null && (
              <button
                type="button"
                className="admin-map-btn"
                style={{ width: '100%', justifyContent: 'center', padding: '0.75rem' }}
                onClick={() => locateDriver(selectedDriver)}
              >
                <Crosshair size={16} />
                <span>Focus Driver on Map</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
