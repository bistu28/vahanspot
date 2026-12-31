import { useEffect, useRef, useState } from 'react'
import L, { type CircleMarker, type LatLngBounds, type Map as LeafletMap, type Marker } from 'leaflet'
import Echo from 'laravel-echo'
import Pusher from 'pusher-js'
import { api } from '../api/client'
import { applyLocationRemoval, applyLocationUpdate } from './locationState'
import {
  createMapLayerInstance,
  getStoredMapLayer,
  prepareGoogleMapsLayer,
  type MapLayerId,
} from './mapLayers'
import { buildMarkerPopup, getVehicleDisplayName } from './vehicleUtils'
import { getVehicleMarkerHtml, resolveVehicleMarkerType } from './vehicleMarker'
import type { LiveLocation } from '../types'

interface LiveMapProps {
  ownId?: string
  sharingEnabled?: boolean
  onOwnPresence: (sharing: boolean) => void
  onConnectionError: () => void
  onMapReady?: (map: LeafletMap) => void
  locateRequestId?: number
  activeLayer?: MapLayerId
  onActiveLayerChange?: (layerId: MapLayerId) => void
}

const reverbKey = import.meta.env.VITE_REVERB_APP_KEY

declare global {
  interface Window {
    Pusher: typeof Pusher
  }
}
window.Pusher = Pusher

function createVehicleIcon(point: LiveLocation) {
  return L.divIcon({
    className: 'driver-vehicle-marker',
    html: getVehicleMarkerHtml(point),
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -16],
  })
}

export default function LiveMap({
  ownId,
  sharingEnabled = false,
  onOwnPresence,
  onConnectionError,
  onMapReady,
  locateRequestId,
  activeLayer: activeLayerProp,
  onActiveLayerChange,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const locationMarkerRef = useRef<Marker | null>(null)
  const privateLocationWatchRef = useRef<number | null>(null)
  const markersRef = useRef(new Map<string, Marker | CircleMarker>())
  const pointsRef = useRef(new Map<string, LiveLocation>())
  const sequenceRef = useRef(new Map<string, number>())
  const removedRef = useRef(new Set<string>())
  const markerAnimationRef = useRef(new Map<string, number>())
  const ownIdRef = useRef(ownId)
  const sharingEnabledRef = useRef(sharingEnabled)
  const callbacksRef = useRef({ onOwnPresence, onConnectionError, onMapReady })
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const [internalActiveLayer, setInternalActiveLayer] = useState<MapLayerId>(() => getStoredMapLayer())
  const activeLayer = activeLayerProp ?? internalActiveLayer
  const [, setLocating] = useState(false)
  const [, setLocationStatus] = useState('')

  const updateStatus = (msg: string, autoClear = false, delayMs = 4000) => {
    clearTimeout(statusTimerRef.current)
    setLocationStatus(msg)
    if (autoClear) {
      statusTimerRef.current = setTimeout(() => {
        setLocationStatus('')
      }, delayMs)
    }
  }

  useEffect(() => {
    ownIdRef.current = ownId
    sharingEnabledRef.current = sharingEnabled
    callbacksRef.current = { onOwnPresence, onConnectionError, onMapReady }

    if (sharingEnabled) {
      locationMarkerRef.current?.remove()
      locationMarkerRef.current = null
      if (privateLocationWatchRef.current !== null) {
        navigator.geolocation.clearWatch(privateLocationWatchRef.current)
        privateLocationWatchRef.current = null
      }
      if (ownIdRef.current) {
        const sharedMarker = markersRef.current.get(ownIdRef.current)
        if (sharedMarker) {
          sharedMarker.remove()
          markersRef.current.delete(ownIdRef.current)
        }
        pointsRef.current.delete(ownIdRef.current)
      }
    }
  }, [ownId, sharingEnabled, onOwnPresence, onConnectionError, onMapReady])

  useEffect(() => {
    if (!containerRef.current) return

    // Initialize Leaflet Map with smooth performance flags
    const map = L.map(containerRef.current, {
      minZoom: 2,
      maxZoom: 20,
      zoomControl: false,
      preferCanvas: true,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      inertia: true,
      inertiaDeceleration: 3000,
      inertiaMaxSpeed: 2000,
      wheelPxPerZoomLevel: 100,
    }).setView([20, 0], 2)
    mapRef.current = map

    if (callbacksRef.current.onMapReady) {
      callbacksRef.current.onMapReady(map)
    }

    // Load Google Maps through its official JavaScript API before adding the basemap.
    void (async () => {
      try {
        if (activeLayer.startsWith('google-')) await prepareGoogleMapsLayer()
        if (mapRef.current !== map) return
        const initialLayer = createMapLayerInstance(activeLayer)
        initialLayer.addTo(map)
      } catch {
        if (mapRef.current !== map) return
        const fallbackLayer = createMapLayerInstance('satellite-hybrid')
        fallbackLayer.addTo(map)
        setInternalActiveLayer('satellite-hybrid')
        onActiveLayerChange?.('satellite-hybrid')
        updateStatus('Google Maps could not load. Switched to the backup map.', true, 6000)
      }
    })()

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(containerRef.current)
    const handleWindowResize = () => {
      map.invalidateSize()
    }
    window.addEventListener('resize', handleWindowResize)
    window.addEventListener('orientationchange', handleWindowResize)

    const initialResizeTimer = setTimeout(() => {
      map.invalidateSize()
    }, 150)

    const inViewport = (point: LiveLocation, bounds: LatLngBounds) =>
      bounds.contains([point.latitude, point.longitude])

    const sync = () => {
      if (ownIdRef.current && !sharingEnabledRef.current) {
        const ownMarker = markersRef.current.get(ownIdRef.current)
        if (ownMarker) {
          ownMarker.remove()
          markersRef.current.delete(ownIdRef.current)
        }
        pointsRef.current.delete(ownIdRef.current)
      }
      // Remove markers that are no longer active
      for (const [id, marker] of markersRef.current) {
        if (!pointsRef.current.has(id)) {
          marker.remove()
          markersRef.current.delete(id)
        }
      }
      const bounds = map.getBounds()
      for (const point of pointsRef.current.values()) {
        if (point.id === ownIdRef.current) {
          if (!sharingEnabledRef.current) continue
        }
        if (!inViewport(point, bounds)) continue
        const existing = markersRef.current.get(point.id)
        const coordinates = L.latLng(point.latitude, point.longitude)
        const tooltipTitle =
          point.role === 'driver' ? getVehicleDisplayName(point) : (point.name?.trim() || 'User')
        const popupHtml = buildMarkerPopup(point)

        if (existing) {
          const from = existing.getLatLng()
          const distance = from.distanceTo(coordinates)
          if (distance > 0.5) {
            const activeAnimation = markerAnimationRef.current.get(point.id)
            if (activeAnimation) cancelAnimationFrame(activeAnimation)

            const startTime = performance.now()
            const duration = Math.min(800, Math.max(300, distance / 2.5))
            const animate = (now: number) => {
              const progress = Math.min(1, (now - startTime) / duration)
              const eased = 1 - Math.pow(1 - progress, 3)
              const latitude = from.lat + (coordinates.lat - from.lat) * eased
              const longitude = from.lng + (coordinates.lng - from.lng) * eased
              existing.setLatLng([latitude, longitude])
              if (progress < 1) {
                markerAnimationRef.current.set(point.id, requestAnimationFrame(animate))
              } else {
                existing.setLatLng(coordinates)
                markerAnimationRef.current.delete(point.id)
              }
            }
            markerAnimationRef.current.set(point.id, requestAnimationFrame(animate))
          } else {
            existing.setLatLng(coordinates)
          }

          // Avoid unnecessary DOM rebuilds: update bearing via CSS transform
          if (point.role === 'driver' && existing instanceof L.Marker) {
            const el = existing.getElement()
            const iconSpan = el?.querySelector<HTMLElement>('.vahan-vehicle-icon')
            const markerType = resolveVehicleMarkerType(point)
            if (iconSpan?.dataset.vehicleMarker !== markerType) {
              existing.setIcon(createVehicleIcon(point))
            } else if (iconSpan) {
              const newBearing = point.bearing ?? 0
              iconSpan.style.transform = `rotate(${newBearing}deg)`
            } else {
              existing.setIcon(createVehicleIcon(point))
            }
          }

          // Cache previous content to avoid layout thrashing
          const cachedTitle = (existing as unknown as { _cachedTooltip?: string })._cachedTooltip
          if (cachedTitle !== tooltipTitle) {
            existing.setTooltipContent(tooltipTitle)
            ;(existing as unknown as { _cachedTooltip?: string })._cachedTooltip = tooltipTitle
          }

          const cachedPopup = (existing as unknown as { _cachedPopup?: string })._cachedPopup
          if (cachedPopup !== popupHtml) {
            existing.setPopupContent(popupHtml)
            ;(existing as unknown as { _cachedPopup?: string })._cachedPopup = popupHtml
          }
        } else {
          const marker =
            point.role === 'driver'
              ? L.marker(coordinates, {
                  icon: createVehicleIcon(point),
                  keyboard: false,
                  riseOnHover: true,
                })
              : L.circleMarker(coordinates, {
                  radius: 8,
                  fillColor: '#0d9488',
                  fillOpacity: 1,
                  color: '#ffffff',
                  weight: 3,
                  className: 'user-location-marker',
                })

          marker
            .bindTooltip(tooltipTitle, { direction: 'top', offset: [0, -8] })
            .bindPopup(popupHtml, {
              className: 'vahan-marker-popup',
              autoPan: false,
              closeButton: true,
              offset: [0, -10],
            })
          ;(marker as unknown as { _cachedTooltip?: string })._cachedTooltip = tooltipTitle
          ;(marker as unknown as { _cachedPopup?: string })._cachedPopup = popupHtml

          marker.addTo(map)
          markersRef.current.set(point.id, marker)
        }
      }
    }

    let refreshGeneration = 0
    let refreshController: AbortController | null = null
    let moveTimer: ReturnType<typeof setTimeout> | undefined
    let isRequesting = false

    const refresh = async (isBackground = false) => {
      if (isRequesting) {
        refreshController?.abort()
      }
      isRequesting = true
      const generation = ++refreshGeneration
      const controller = new AbortController()
      refreshController = controller

      const bounds = map.getBounds()
      const requestedAt = new Map(sequenceRef.current)
      const east = bounds.getEast()
      const west = bounds.getWest()
      const viewport =
        east - west >= 360
          ? undefined
          : {
              west,
              east,
              south: bounds.getSouth(),
              north: bounds.getNorth(),
            }

      try {
        const result = await api.live(viewport, controller.signal)
        if (generation !== refreshGeneration || controller.signal.aborted) return

        const refreshed = new Map<string, LiveLocation>()
        for (const point of result.locations) {
          const knownSequence = sequenceRef.current.get(point.id) ?? 0
          if (removedRef.current.has(point.id) && point.sequence <= knownSequence) continue
          if (point.sequence >= knownSequence) {
            removedRef.current.delete(point.id)
            refreshed.set(point.id, point)
            sequenceRef.current.set(point.id, point.sequence)
          } else {
            const newer = pointsRef.current.get(point.id)
            if (newer && inViewport(newer, bounds)) refreshed.set(point.id, newer)
          }
        }
        for (const [id, point] of pointsRef.current) {
          const unchanged = (sequenceRef.current.get(id) ?? 0) === (requestedAt.get(id) ?? 0)
          if (!refreshed.has(id) && !unchanged && inViewport(point, bounds))
            refreshed.set(id, point)
        }
        pointsRef.current = refreshed
        sync()
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (!isBackground) {
          callbacksRef.current.onConnectionError()
        }
      } finally {
        if (generation === refreshGeneration) {
          isRequesting = false
        }
      }
    }

    map.on('moveend', () => {
      clearTimeout(moveTimer)
      moveTimer = setTimeout(() => void refresh(), 120)
      sync()
    })
    void refresh()

    // REST is the recovery path while realtime is unavailable, not a parallel poll loop.
    let wsConnected = false
    const pollingInterval = setInterval(() => {
      if (!wsConnected && document.visibilityState === 'visible') void refresh(true)
    }, 15_000)

    let echo: Echo<'reverb'> | undefined
    let refreshOnReconnect: (() => void) | undefined
    let handleConnectionState: ((state: { current: string }) => void) | undefined
    let handleDisconnected: (() => void) | undefined
    let handleVisibilityChange: (() => void) | undefined
    if (reverbKey) {
      echo = new Echo({
        broadcaster: 'reverb',
        key: reverbKey,
        wsHost: import.meta.env.VITE_REVERB_HOST ?? 'localhost',
        wsPort: Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
        wssPort: Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
        forceTLS: (import.meta.env.VITE_REVERB_SCHEME ?? 'http') === 'https',
      })
      echo
        .channel('live-map')
        .listen('.live.location.updated', (event: LiveLocation) => {
          const accepted = applyLocationUpdate(
            pointsRef.current,
            sequenceRef.current,
            removedRef.current,
            event,
            inViewport(event, map.getBounds()),
          )
          if (!accepted) return
          sync()
          if (event.id === ownIdRef.current) callbacksRef.current.onOwnPresence(true)
        })
        .listen('.live.location.removed', (event: { id: string; sequence: number }) => {
          const accepted = applyLocationRemoval(
            pointsRef.current,
            sequenceRef.current,
            removedRef.current,
            event,
          )
          if (!accepted) return
          sync()
          if (event.id === ownIdRef.current) callbacksRef.current.onOwnPresence(false)
        })
      const pusher = echo.connector.pusher
      refreshOnReconnect = () => {
        wsConnected = true
        void refresh()
      }
      handleConnectionState = (state: { current: string }) => {
        wsConnected = state.current === 'connected'
      }
      handleDisconnected = () => {
        wsConnected = false
      }
      handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          wsConnected = false
          pusher.disconnect()
        } else {
          pusher.connect()
          void refresh()
        }
      }
      pusher.connection.bind('state_change', handleConnectionState)
      pusher.connection.bind('connected', refreshOnReconnect)
      pusher.connection.bind('disconnected', handleDisconnected)
      pusher.connection.bind('unavailable', handleDisconnected)
      pusher.connection.bind('failed', handleDisconnected)
      wsConnected = pusher.connection.state === 'connected'
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    return () => {
      markerAnimationRef.current.forEach((frame) => cancelAnimationFrame(frame))
      markerAnimationRef.current.clear()
      clearInterval(pollingInterval)
      clearTimeout(moveTimer)
      clearTimeout(initialResizeTimer)
      clearTimeout(statusTimerRef.current)
      resizeObserver.disconnect()
      window.removeEventListener('resize', handleWindowResize)
      window.removeEventListener('orientationchange', handleWindowResize)
      refreshController?.abort()
      if (echo) {
        const pusher = echo.connector.pusher
        if (refreshOnReconnect) pusher.connection.unbind('connected', refreshOnReconnect)
        if (handleConnectionState) pusher.connection.unbind('state_change', handleConnectionState)
        if (handleDisconnected) {
          pusher.connection.unbind('disconnected', handleDisconnected)
          pusher.connection.unbind('unavailable', handleDisconnected)
          pusher.connection.unbind('failed', handleDisconnected)
        }
        if (handleVisibilityChange) document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
      echo?.disconnect()
      if (privateLocationWatchRef.current !== null) {
        navigator.geolocation.clearWatch(privateLocationWatchRef.current)
        privateLocationWatchRef.current = null
      }
      locationMarkerRef.current?.remove()
      locationMarkerRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [activeLayer])

  // Get Location – Automatic Centering and Smooth FlyTo
  const detectCurrentLocation = () => {
    if (!navigator.geolocation) {
      updateStatus('Location is not supported by this browser.', true, 5000)
      return
    }
    setLocating(true)
    updateStatus('Detecting your location...')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const map = mapRef.current
        if (!map) {
          setLocating(false)
          updateStatus('The map is still loading. Please try again.', true, 4000)
          return
        }
        const coordinates: [number, number] = [position.coords.latitude, position.coords.longitude]
        if (!sharingEnabledRef.current) {
          locationMarkerRef.current?.remove()
          locationMarkerRef.current = L.marker(coordinates, {
            icon: L.divIcon({
              className: 'current-location-marker',
              iconSize: [20, 20],
              iconAnchor: [10, 10],
            }),
          })
            .bindTooltip('You are here', { direction: 'top', offset: [0, -10] })
            .addTo(map)
        } else {
          locationMarkerRef.current?.remove()
          locationMarkerRef.current = null
        }

        // Smooth map animation with suitable zoom level (16)
        map.stop()
        map.flyTo(coordinates, 16, { duration: 0.8, easeLinearity: 0.25 })
        setLocating(false)
        updateStatus('Map centered on your current location.', true, 4000)
      },
      (error) => {
        const messages: Record<number, string> = {
          1: 'Location permission was denied. Please allow location access in your browser settings.',
          2: 'Your location is currently unavailable. Ensure GPS is enabled.',
          3: 'Location detection timed out. Please try again.',
        }
        setLocating(false)
        updateStatus(messages[error.code] ?? 'Could not detect your location.', true, 5000)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  useEffect(() => {
    if (locateRequestId) detectCurrentLocation()
  }, [locateRequestId])

  useEffect(() => {
    const recenterOnEntry = () => {
      window.setTimeout(() => detectCurrentLocation(), 350)
    }
    recenterOnEntry()
    window.addEventListener('pageshow', recenterOnEntry)

    return () => {
      window.removeEventListener('pageshow', recenterOnEntry)
    }
  }, [])

  useEffect(() => {
    if (!navigator.geolocation) return

    if (sharingEnabled) {
      locationMarkerRef.current?.remove()
      locationMarkerRef.current = null
      if (privateLocationWatchRef.current !== null) {
        navigator.geolocation.clearWatch(privateLocationWatchRef.current)
        privateLocationWatchRef.current = null
      }
      return
    }

    if (privateLocationWatchRef.current !== null) return
    privateLocationWatchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        if (sharingEnabledRef.current) return
        const map = mapRef.current
        if (!map) return
        const coordinates: [number, number] = [position.coords.latitude, position.coords.longitude]
        if (locationMarkerRef.current) {
          locationMarkerRef.current.setLatLng(coordinates)
        } else {
          locationMarkerRef.current = L.marker(coordinates, {
            icon: L.divIcon({
              className: 'current-location-marker',
              iconSize: [20, 20],
              iconAnchor: [10, 10],
            }),
          })
            .bindTooltip('You are here', { direction: 'top', offset: [0, -10] })
            .addTo(map)
        }
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          locationMarkerRef.current?.remove()
          locationMarkerRef.current = null
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    )

    return () => {
      if (privateLocationWatchRef.current !== null) {
        navigator.geolocation.clearWatch(privateLocationWatchRef.current)
        privateLocationWatchRef.current = null
      }
    }
  }, [sharingEnabled])

  return (
    <div className="live-map">
      <div
        ref={containerRef}
        className="map-canvas"
        aria-label="Interactive live vehicle location map"
      />
    </div>
  )
}
