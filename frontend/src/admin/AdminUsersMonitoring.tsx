import { useEffect, useMemo, useRef, useState } from 'react'
import L, { type Map as LeafletMap, type Marker } from 'leaflet'
import Echo from 'laravel-echo'
import {
  Activity,
  Clock,
  Compass,
  Crosshair,
  Phone,
  Radio,
  Search,
  ShieldCheck,
  Smartphone,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { api } from '../api/client'
import { createMapLayerInstance } from '../map/mapLayers'
import type { AdminDriverMonitoringItem, AdminStatsResponse, AdminUserMonitoringItem } from '../types'

interface AdminUsersMonitoringProps {
  echoInstance: Echo<'reverb'> | null
  wsConnected: boolean
  onEventReceived: () => void
  onStatsUpdate: (stats: AdminStatsResponse) => void
}

type FilterType = 'all' | 'online' | 'tracking' | 'offline'

export default function AdminUsersMonitoring({
  echoInstance,
  onEventReceived,
  onStatsUpdate,
}: AdminUsersMonitoringProps) {
  const [users, setUsers] = useState<Map<string, AdminUserMonitoringItem>>(new Map())
  const [nearbyVehicles, setNearbyVehicles] = useState<Map<string, AdminDriverMonitoringItem>>(new Map())
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filter, setFilter] = useState<FilterType>('all')
  const [stats, setStats] = useState<AdminStatsResponse['users']>({
    total: 0,
    online: 0,
    tracking: 0,
    offline: 0,
  })

  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const markersRef = useRef<Map<string, Marker>>(new Map())
  const vehicleMarkersRef = useRef<Map<string, Marker>>(new Map())
  const hasAutoFittedRef = useRef(false)
  const usersRef = useRef<Map<string, AdminUserMonitoringItem>>(new Map())
  const selectedUserIdRef = useRef<string | null>(null)

  useEffect(() => {
    usersRef.current = users
  }, [users])

  useEffect(() => {
    selectedUserIdRef.current = selectedUserId
  }, [selectedUserId])

  // 1. Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return

    const map = L.map(mapContainerRef.current, {
      minZoom: 3,
      maxZoom: 19,
      zoomControl: false,
    }).setView([26.1445, 91.7362], 13) // Default to city center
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
      vehicleMarkersRef.current.clear()
    }
  }, [])

  // 2. Helper to create or update Leaflet marker in place
  const updateMapMarker = (user: AdminUserMonitoringItem) => {
    const map = mapRef.current
    if (!map) return

    // If no coordinates, remove marker if exists
    if (user.latitude === null || user.longitude === null) {
      if (markersRef.current.has(user.id)) {
        markersRef.current.get(user.id)?.remove()
        markersRef.current.delete(user.id)
      }
      return
    }

    const latLng = L.latLng(user.latitude, user.longitude)
    let marker = markersRef.current.get(user.id)

    const statusClass = !user.is_online ? 'stale' : user.is_stale ? 'delayed' : 'online'
    const rotation = user.bearing || 0

    const iconHtml = `
      <div class="admin-marker-pin ${statusClass}" title="${user.name}">
        ${
          user.bearing > 0
            ? `<div class="admin-marker-arrow" style="transform: translateX(-50%) rotate(${rotation}deg);"></div>`
            : ''
        }
        <span style="font-size: 13px; font-weight: 800;">${user.name.charAt(0)}</span>
      </div>
    `

    const customIcon = L.divIcon({
      className: 'user-marker-icon',
      html: iconHtml,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
      popupAnchor: [0, -20],
    })

    const popupHtml = `
      <div style="font-family: inherit; font-size: 13px; color: #0f172a; min-width: 200px;">
        <div style="font-weight: 700; font-size: 14px; margin-bottom: 2px;">${user.name}</div>
        <div style="font-size: 11px; color: #64748b; margin-bottom: 6px;">ID: ${user.user_id}</div>
        <div style="display: flex; gap: 8px; margin-bottom: 6px; font-size: 12px;">
          <span><strong>Speed:</strong> ${user.speed.toFixed(1)} km/h</span>
          <span><strong>Acc:</strong> ±${user.accuracy.toFixed(0)}m</span>
        </div>
        <div style="font-size: 11px; color: #059669; font-weight: 600;">
          ${user.activity_status}
        </div>
        <div style="font-size: 11px; color: #475569; margin-top: 4px;">
          <strong>Phone:</strong> ${user.phone}
        </div>
      </div>
    `

    if (!marker) {
      marker = L.marker(latLng, { icon: customIcon }).addTo(map)
      marker.bindPopup(popupHtml)
      marker.on('click', () => {
        setSelectedUserId(user.id)
      })
      markersRef.current.set(user.id, marker)
    } else {
      // In-place update: do NOT recreate marker, do NOT reset map zoom
      marker.setLatLng(latLng)
      marker.setIcon(customIcon)
      marker.setPopupContent(popupHtml)
    }

    const label = document.createElement('span')
    label.textContent = user.name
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

  const updateVehicleMarker = (driver: AdminDriverMonitoringItem) => {
    const map = mapRef.current
    const marker = vehicleMarkersRef.current.get(driver.id)
    if (!map || !driver.is_online || driver.latitude === null || driver.longitude === null) {
      marker?.remove()
      vehicleMarkersRef.current.delete(driver.id)
      return
    }

    const latLng = L.latLng(driver.latitude, driver.longitude)
    const icon = L.divIcon({
      className: 'admin-nearby-vehicle-icon',
      html: '<div class="admin-nearby-vehicle-pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v11H3zM14 10h4l3 3v4h-7zM7 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm11 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg></div>',
      iconSize: [42, 42],
      iconAnchor: [21, 21],
      popupAnchor: [0, -22],
    })
    const popupHtml = `
      <div style="font-family: inherit; font-size: 13px; color: #0f172a; min-width: 200px;">
        <div style="font-weight: 700; font-size: 14px;">${driver.vehicle_name}</div>
        <div style="font-size: 11px; color: #166534; font-weight: 700; margin-bottom: 5px;">${driver.vehicle_reg_number}</div>
        <div style="font-size: 12px;"><strong>Driver:</strong> ${driver.name}</div>
        <div style="font-size: 12px;"><strong>Status:</strong> ${driver.driver_status}</div>
        <div style="font-size: 12px;"><strong>Speed:</strong> ${driver.speed.toFixed(1)} km/h</div>
      </div>
    `

    let nextMarker = marker
    if (!nextMarker) {
      nextMarker = L.marker(latLng, { icon, zIndexOffset: 500, riseOnHover: true }).addTo(map)
      nextMarker.bindPopup(popupHtml)
      vehicleMarkersRef.current.set(driver.id, nextMarker)
    } else {
      nextMarker.setLatLng(latLng)
      nextMarker.setIcon(icon)
      nextMarker.setPopupContent(popupHtml)
    }

    const label = document.createElement('span')
    label.textContent = `${driver.vehicle_name} · ${driver.vehicle_reg_number}`
    if (nextMarker.getTooltip()) {
      nextMarker.setTooltipContent(label)
    } else {
      nextMarker.bindTooltip(label, {
        permanent: true,
        direction: 'top',
        offset: [0, -20],
        className: 'admin-marker-label admin-vehicle-label',
      })
    }
  }

  // 3. Process incoming real-time user event (WebSocket)
  const handleUserLocationUpdate = (payload: AdminUserMonitoringItem) => {
    onEventReceived()
    setUsers((prev) => {
      const next = new Map(prev)
      const existing = next.get(payload.id)
      if (existing && payload.sequence && payload.sequence < existing.sequence) {
        return prev // ignore out of order
      }
      next.set(payload.id, { ...(existing || {}), ...payload })
      return next
    })
    updateMapMarker(payload)
  }

  const handleUserLocationRemoved = (payload: { id: string }) => {
    onEventReceived()
    setUsers((prev) => {
      const next = new Map(prev)
      const existing = next.get(payload.id)
      if (existing) {
        const updated: AdminUserMonitoringItem = {
          ...existing,
          is_online: false,
          is_stale: true,
          sharing_enabled: false,
          activity_status: 'Sharing Paused / Offline',
        }
        next.set(payload.id, updated)
        updateMapMarker(updated)
      }
      return next
    })
  }

  // 4. WebSocket Echo subscription to admin.users.live
  useEffect(() => {
    if (!echoInstance) return

    const channel = echoInstance.channel('admin.users.live')
    channel.listen('.user.location.updated', (event: AdminUserMonitoringItem) => {
      handleUserLocationUpdate(event)
    })
    channel.listen('.user.location.removed', (event: { id: string }) => {
      handleUserLocationRemoved(event)
    })

    return () => {
      channel.stopListening('.user.location.updated')
      channel.stopListening('.user.location.removed')
    }
  }, [echoInstance])

  // 5. REST 1-Second Synchronization Poll
  useEffect(() => {
    let active = true
    let isFetching = false

    const fetchLiveUsers = async () => {
      if (isFetching) return
      isFetching = true
      try {
        const [usersRes, driversRes, statsRes] = await Promise.all([
          api.adminLiveUsers(),
          api.adminLiveDrivers(),
          api.adminStats(),
        ])
        if (!active) return

        onEventReceived()
        onStatsUpdate(statsRes)
        setStats(statsRes.users)

        const activeVehicles = new Map<string, AdminDriverMonitoringItem>()
        for (const driver of driversRes.drivers) {
          if (driver.is_online && driver.latitude !== null && driver.longitude !== null) {
            activeVehicles.set(driver.id, driver)
            updateVehicleMarker(driver)
          } else {
            updateVehicleMarker(driver)
          }
        }
        setNearbyVehicles(activeVehicles)

        setUsers((prev) => {
          const next = new Map(prev)
          for (const u of usersRes.users) {
            next.set(u.id, u)
            updateMapMarker(u)
          }
          return next
        })

        if (!hasAutoFittedRef.current && mapRef.current) {
          const userLocations = usersRes.users
            .filter((user) => user.latitude !== null && user.longitude !== null)
            .map((user) => L.latLng(user.latitude!, user.longitude!))
          const vehicleLocations = driversRes.drivers
            .filter((driver) => driver.is_online && driver.latitude !== null && driver.longitude !== null)
            .map((driver) => L.latLng(driver.latitude!, driver.longitude!))
          const locations = [...userLocations, ...vehicleLocations]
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
        // Handled silently to avoid interrupting the map
      } finally {
        isFetching = false
      }
    }

    // Initial fetch
    void fetchLiveUsers()

    // 1-second synchronization interval
    const interval = setInterval(() => {
      void fetchLiveUsers()
    }, 1000)

    return () => {
      active = false
      clearInterval(interval)
    }
  }, [])

  // 6. Filter & Search records
  const filteredUsers = useMemo(() => {
    const list = Array.from(users.values())
    return list.filter((user) => {
      // Filter tab
      if (filter === 'online' && !user.is_online) return false
      if (filter === 'tracking' && (!user.sharing_enabled || !user.is_online)) return false
      if (filter === 'offline' && user.is_online) return false

      // Search query
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase().trim()
      const matchName = user.name?.toLowerCase().includes(q)
      const matchId = user.user_id?.toLowerCase().includes(q) || user.id?.toLowerCase().includes(q)
      const matchPhone = user.phone?.toLowerCase().includes(q)
      return matchName || matchId || matchPhone
    })
  }, [users, filter, searchQuery])

  // 7. Locate user on map
  const locateUser = (user: AdminUserMonitoringItem) => {
    if (user.latitude === null || user.longitude === null || !mapRef.current) return
    setSelectedUserId(user.id)
    mapRef.current.setView([user.latitude, user.longitude], 16, { animate: true })
    const marker = markersRef.current.get(user.id)
    marker?.setZIndexOffset(1000)
    marker?.openPopup()
  }

  const selectedUser = selectedUserId ? users.get(selectedUserId) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Real-time Counters Bar */}
      <section className="admin-stats-bar">
        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Total Users</div>
            <div className="admin-stat-val">{stats.total}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
            <Users size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Online Users</div>
            <div className="admin-stat-val" style={{ color: '#10b981' }}>{stats.online}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
            <UserCheck size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Actively Tracking</div>
            <div className="admin-stat-val" style={{ color: '#34d399' }}>{stats.tracking}</div>
          </div>
          <div className="admin-stat-icon" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399' }}>
            <Radio size={20} />
          </div>
        </div>

        <div className="admin-stat-card">
          <div>
            <div className="admin-stat-label">Offline Users</div>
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
            <div className="admin-map-vehicle-count" aria-live="polite">
              <Truck size={14} />
              <span>Nearby vehicles: {nearbyVehicles.size}</span>
            </div>
            <button
              type="button"
              className="admin-map-btn"
              onClick={() => {
                if (!mapRef.current) return
                const validCoords: L.LatLngExpression[] = []
                for (const u of users.values()) {
                  if (u.latitude !== null && u.longitude !== null) {
                    validCoords.push([u.latitude, u.longitude])
                  }
                }
                for (const driver of nearbyVehicles.values()) {
                  if (driver.latitude !== null && driver.longitude !== null) {
                    validCoords.push([driver.latitude, driver.longitude])
                  }
                }
                if (validCoords.length > 0) {
                  mapRef.current.fitBounds(L.latLngBounds(validCoords), { padding: [50, 50], maxZoom: 16 })
                }
              }}
            >
              <Compass size={14} />
              <span>Fit All Users &amp; Vehicles</span>
            </button>
          </div>
        </div>

        {/* Live Users Table / Cards Panel */}
        <div className="admin-panel">
          <div className="admin-panel-toolbar">
            <div className="admin-search-box">
              <Search size={16} className="admin-search-icon" />
              <input
                type="text"
                placeholder="Search by name, ID, or phone..."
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
                All ({users.size})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'online' ? 'active' : ''}`}
                onClick={() => setFilter('online')}
              >
                Online ({stats.online})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${filter === 'tracking' ? 'active' : ''}`}
                onClick={() => setFilter('tracking')}
              >
                Tracking ({stats.tracking})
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
            {filteredUsers.length === 0 ? (
              <div className="admin-empty-state">
                <Users size={32} />
                <div>No users match your criteria.</div>
              </div>
            ) : (
              filteredUsers.map((user) => {
                const isSelected = selectedUserId === user.id
                const statusBadgeClass = !user.is_online ? 'offline' : user.is_stale ? 'delayed' : 'online'
                const statusText = !user.is_online ? 'Offline' : user.is_stale ? 'Delayed' : 'Online (1s)'

                return (
                  <div
                    key={user.id}
                    className={`admin-record-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => user.latitude !== null && user.longitude !== null
                      ? locateUser(user)
                      : setSelectedUserId(user.id)}
                  >
                    <div className="admin-record-header">
                      <div className="admin-record-title-group">
                        <img
                          src={
                            user.avatar ||
                            'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
                          }
                          alt={user.name}
                          className="admin-record-avatar"
                        />
                        <div>
                          <div className="admin-record-name">{user.name}</div>
                          <div className="admin-record-id">ID: {user.user_id.slice(0, 16)}...</div>
                        </div>
                      </div>

                      <span className={`admin-status-badge ${statusBadgeClass}`}>
                        <span className={`pulse-dot ${!user.is_online ? 'danger' : user.is_stale ? 'warning' : ''}`} style={{ width: 6, height: 6 }} />
                        {statusText}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.8rem', color: '#6ee7b7', margin: '4px 0', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Activity size={13} />
                      <span>{user.activity_status}</span>
                    </div>

                    {user.has_location && (
                      <div className="admin-record-telematics">
                        <div>
                          <div className="admin-tele-col-label">Speed</div>
                          <div className="admin-tele-col-val">{user.speed.toFixed(1)} km/h</div>
                        </div>
                        <div>
                          <div className="admin-tele-col-label">Accuracy</div>
                          <div className="admin-tele-col-val">±{user.accuracy.toFixed(0)} m</div>
                        </div>
                        <div>
                          <div className="admin-tele-col-label">Heading</div>
                          <div className="admin-tele-col-val">{user.bearing > 0 ? `${Math.round(user.bearing)}°` : '0°'}</div>
                        </div>
                      </div>
                    )}

                    <div className="admin-record-footer">
                      <a
                        href={`tel:${user.phone}`}
                        className="admin-record-phone"
                        onClick={(e) => e.stopPropagation()}
                        title="Call User (Admin Authorized)"
                      >
                        <Phone size={13} />
                        <span>{user.phone}</span>
                      </a>

                      {user.latitude !== null && (
                        <button
                          type="button"
                          className="admin-locate-btn"
                          onClick={(e) => {
                            e.stopPropagation()
                            locateUser(user)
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
      {selectedUser && (
        <div className="admin-drawer">
          <div className="admin-drawer-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <img
                src={
                  selectedUser.avatar ||
                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
                }
                alt={selectedUser.name}
                style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }}
              />
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                  {selectedUser.name}
                </h3>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{selectedUser.email}</div>
              </div>
            </div>
            <button
              type="button"
              className="admin-logout-btn"
              onClick={() => setSelectedUserId(null)}
            >
              <X size={20} />
            </button>
          </div>

          <div className="admin-drawer-body">
            {/* Live Status Card */}
            <div
              style={{
                background: 'rgba(0,0,0,0.25)',
                border: '1px solid var(--admin-border)',
                borderRadius: 8,
                padding: '0.875rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Status</span>
                <span
                  className={`admin-status-badge ${
                    !selectedUser.is_online ? 'offline' : selectedUser.is_stale ? 'delayed' : 'online'
                  }`}
                >
                  {!selectedUser.is_online ? 'Offline' : selectedUser.is_stale ? 'Stale GPS' : 'Live Transmitting (1s)'}
                </span>
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#f3fbf7' }}>
                {selectedUser.activity_status}
              </div>
            </div>

            {/* Coordinates & Accuracy */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                GPS Telematics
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
                    {selectedUser.latitude?.toFixed(6) ?? 'N/A'}
                  </div>
                </div>
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Longitude</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>
                    {selectedUser.longitude?.toFixed(6) ?? 'N/A'}
                  </div>
                </div>
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Speed</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#10b981' }}>
                    {selectedUser.speed.toFixed(1)} km/h
                  </div>
                </div>
                <div style={{ background: '#132821', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--admin-border)' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Accuracy</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#38bdf8' }}>
                    ±{selectedUser.accuracy.toFixed(0)} meters
                  </div>
                </div>
              </div>
            </div>

            {/* Device Info & Contact */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Device & Contact Info
              </div>
              <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.875rem', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Smartphone size={15} color="#94a3b8" />
                  <span>{selectedUser.device_info}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Phone size={15} color="#10b981" />
                  <a href={`tel:${selectedUser.phone}`} style={{ color: '#34d399', fontWeight: 600 }}>
                    {selectedUser.phone}
                  </a>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={15} color="#38bdf8" />
                  <span>Admin Verified Account</span>
                </div>
              </div>
            </div>

            {/* Timestamps */}
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700, marginBottom: '0.5rem' }}>
                Sync Timestamps
              </div>
              <div style={{ fontSize: '0.78rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div>Observed GPS Fix: {selectedUser.observed_at ? new Date(selectedUser.observed_at).toLocaleString() : 'Never'}</div>
                <div>Server Heartbeat: {selectedUser.heartbeat_at ? new Date(selectedUser.heartbeat_at).toLocaleString() : 'Never'}</div>
              </div>
            </div>

            {/* Focus on Map Button */}
            {selectedUser.latitude !== null && (
              <button
                type="button"
                className="admin-map-btn"
                style={{ width: '100%', justifyContent: 'center', padding: '0.75rem' }}
                onClick={() => locateUser(selectedUser)}
              >
                <Crosshair size={16} />
                <span>Focus User on Map</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
