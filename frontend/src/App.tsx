import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Map as LeafletMap } from 'leaflet'
import type Echo from 'laravel-echo'
import { Compass, X } from 'lucide-react'
import { ApiError, api, getStoredAccount, clearAuthSession } from './api/client'
import LiveMap from './map/LiveMap'
import { computeSpeedFromPosition, type TelemetryData } from './map/telemetryUtils'
import { getStoredMapLayer, setStoredMapLayer, type MapLayerId } from './map/mapLayers'
import BottomNavigation, { type MapControl } from './BottomNavigation'
import AdminLayout from './admin/AdminLayout'
import AdminUsersMonitoring from './admin/AdminUsersMonitoring'
import AdminDriversMonitoring from './admin/AdminDriversMonitoring'
import AdminLoginModal from './admin/AdminLoginModal'
import AdminDeviceDiagnostics from './admin/AdminDeviceDiagnostics'
import { getEchoInstance } from './utils/echo'
import type { Account, AccountRole, AdminStatsResponse, LiveLocation } from './types'
import {
  requestWakeLock,
  releaseWakeLock,
  startSilentAudio,
  stopSilentAudio,
  startBackgroundWorker,
  stopBackgroundWorker,
} from './utils/backgroundKeepalive'
import './App.css'

type AuthMode = 'login' | 'register'
type AuthState = 'INITIALIZING' | 'AUTHENTICATED' | 'UNAUTHENTICATED'

function initialAuthRequest(): { role: AccountRole; mode: AuthMode | null } {
  const params = new URLSearchParams(window.location.search)
  const role = params.get('login')
  if (role !== 'user' && role !== 'driver') return { role: 'user', mode: null }
  return { role, mode: 'login' }
}

function accountMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
}

function positionMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) return 'Location permission was denied. Allow it in your browser settings to share.'
  if (error.code === error.POSITION_UNAVAILABLE) return 'Your location is unavailable right now. Try again outdoors.'
  return 'GPS took too long to respond. Please try again.'
}

function App() {
  const androidBridge = window.AndroidBridge
  const isNativeAndroid = androidBridge?.isNativeApp() === true
  const initialAuth = initialAuthRequest()
  const [currentPath, setCurrentPath] = useState(window.location.pathname)
  const [adminStats, setAdminStats] = useState<AdminStatsResponse | null>(null)
  const [lastAdminEventTime, setLastAdminEventTime] = useState<number | null>(null)
  const [wsConnected, setWsConnected] = useState(false)
  const echoInstanceRef = useRef<Echo<'reverb'> | null>(null)
  const [echoInstance, setEchoInstance] = useState<Echo<'reverb'> | null>(null)
  const isAdminPath = currentPath === '/admin/live-users'
    || currentPath === '/admin/live-drivers'
    || currentPath === '/admin/device-diagnostics'

  const cachedAccount = getStoredAccount()
  const [account, setAccount] = useState<Account | null>(cachedAccount)
  const [authState, setAuthState] = useState<AuthState>(cachedAccount ? 'INITIALIZING' : 'INITIALIZING')
  const [authLoading, setAuthLoading] = useState(!cachedAccount)
  const [authMode, setAuthMode] = useState<AuthMode | null>(initialAuth.mode)
  const [authRole, setAuthRole] = useState<AccountRole>(initialAuth.role)
  const [registerRole, setRegisterRole] = useState<AccountRole>(initialAuth.role)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [sharingBusy, setSharingBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigate = (path: string) => {
    window.history.pushState({}, '', path)
    setCurrentPath(path)
  }

  useEffect(() => {
    if (!isAdminPath || account?.role !== 'admin') {
      echoInstanceRef.current?.disconnect()
      setEchoInstance(null)
      setWsConnected(false)
      return
    }

    const echo = getEchoInstance()
    if (!echo) return
    echoInstanceRef.current = echo
    echo.connector.pusher.connect()
    setEchoInstance(echo)
    const pusher = echo.connector?.pusher
    if (!pusher) return

    const handleConnected = () => setWsConnected(true)
    const handleDisconnected = () => setWsConnected(false)

    pusher.connection.bind('connected', handleConnected)
    pusher.connection.bind('disconnected', handleDisconnected)
    pusher.connection.bind('unavailable', handleDisconnected)

    if (pusher.connection.state === 'connected') {
      setWsConnected(true)
    }

    return () => {
      pusher.connection.unbind('connected', handleConnected)
      pusher.connection.unbind('disconnected', handleDisconnected)
      pusher.connection.unbind('unavailable', handleDisconnected)
      pusher.disconnect()
    }
  }, [isAdminPath, account?.role])
  const operationRef = useRef(0)
  const watchRef = useRef<number | null>(null)
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pendingUpdatesRef = useRef(new Set<AbortController>())
  const accountRef = useRef<Account | null>(account)
  const inFlightRef = useRef(false)
  const pendingPositionRef = useRef<GeolocationPosition | null>(null)
  const lastKnownPositionRef = useRef<GeolocationPosition | null>(null)
  const previousPositionRef = useRef<{ lat: number; lng: number; time: number } | null>(null)
  const lastSentTimeRef = useRef(0)
  const consecutiveErrorsRef = useRef(0)
  const workerCleanupRef = useRef<(() => void) | null>(null)
  const throttleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastFixTimeRef = useRef(Date.now())
  const leafletMapRef = useRef<LeafletMap | null>(null)
  const [activeControl, setActiveControl] = useState<MapControl>(null)
  const [locateRequestId, setLocateRequestId] = useState(0)
  const [activeLayer, setActiveLayer] = useState<MapLayerId>(() => getStoredMapLayer())

  const [telemetry, setTelemetry] = useState<TelemetryData>({
    isActive: Boolean(cachedAccount?.sharing_enabled),
    sharingEnabled: Boolean(cachedAccount?.sharing_enabled),
    speedKmh: 0,
    accuracyMeters: null,
    heading: null,
    altitude: null,
    latitude: null,
    longitude: null,
    lastFixTime: null,
    status: cachedAccount?.sharing_enabled ? 'searching' : 'off',
  })

  useEffect(() => {
    accountRef.current = account
    if (isNativeAndroid && account) {
      androidBridge?.syncAuthSession?.(JSON.stringify(account))
    }
  }, [account])

  useEffect(() => {
    if (!isNativeAndroid) return
    const refreshNativeSharing = (event: Event) => {
      const detail = (event as CustomEvent<{ active: boolean; sharingEnabled: boolean }>).detail
      setSharingBusy(false)
      if (!detail.active) {
        setAccount((current) => current ? { ...current, sharing_enabled: false } : current)
        setTelemetry((prev) => ({ ...prev, isActive: false, sharingEnabled: false, speedKmh: 0, status: 'off' }))
      } else if (detail.sharingEnabled) {
        api.me().then(({ account: latest }) => setAccount(latest)).catch(() => undefined)
        setTelemetry((prev) => ({ ...prev, isActive: true, sharingEnabled: true, status: 'active' }))
      }
    }
    window.addEventListener('vahanspot:trackingChanged', refreshNativeSharing)
    return () => window.removeEventListener('vahanspot:trackingChanged', refreshNativeSharing)
  }, [isNativeAndroid])

  // Listen to native Android live location updates if running inside Android APK
  useEffect(() => {
    const handleNativeLocation = (event: Event) => {
      const detail = (event as CustomEvent<LiveLocation>).detail
      if (detail) {
        setTelemetry((prev) => ({
          ...prev,
          isActive: true,
          sharingEnabled: true,
          speedKmh: detail.speed ? Math.round(detail.speed * 3.6) : prev.speedKmh,
          accuracyMeters: detail.accuracy ?? prev.accuracyMeters,
          heading: detail.bearing ?? prev.heading,
          latitude: detail.latitude ?? prev.latitude,
          longitude: detail.longitude ?? prev.longitude,
          lastFixTime: Date.now(),
          status: 'active',
        }))
      }
    }
    window.addEventListener('vahanspot:locationUpdate', handleNativeLocation)
    return () => window.removeEventListener('vahanspot:locationUpdate', handleNativeLocation)
  }, [])

  useEffect(() => {
    let active = true

    const handleAuthRestored = (event: Event) => {
      const detail = (event as CustomEvent<{ token: string; account: Account }>).detail
      if (detail?.account && active) {
        setAccount(detail.account)
        setAuthState('AUTHENTICATED')
        setAuthLoading(false)
      }
    }
    window.addEventListener('vahanspot:authRestored', handleAuthRestored)

    api.me()
      .then(({ account: current }) => {
        if (!active) return
        setAccount(current)
        setAuthState('AUTHENTICATED')
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ApiError && error.status === 401) {
          api.refresh()
            .then(({ account: refreshed }) => {
              if (!active) return
              setAccount(refreshed)
              setAuthState('AUTHENTICATED')
            })
            .catch(() => {
              if (!active) return
              clearAuthSession()
              setAccount(null)
              setAuthState('UNAUTHENTICATED')
            })
        } else if (getStoredAccount()) {
          setAuthState('AUTHENTICATED')
        } else {
          setAuthState('UNAUTHENTICATED')
          if (!(error instanceof ApiError) || error.status !== 401) {
            setMessage(accountMessage(error))
          }
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })

    return () => {
      active = false
      window.removeEventListener('vahanspot:authRestored', handleAuthRestored)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    const isUnapprovedDriver = account?.role === 'driver' && account.driver_approval_status !== 'approved'
    if (isUnapprovedDriver) {
      if (watchRef.current !== null || heartbeatRef.current !== null) stopTracking()
      return
    }
    if (isNativeAndroid) {
      if (account?.sharing_enabled && !androidBridge?.isTrackingActive()) androidBridge?.startTracking()
      return
    }
    if (account?.sharing_enabled && watchRef.current === null && navigator.geolocation) {
      startTracking(operationRef.current)
    } else if (!account?.sharing_enabled && (watchRef.current !== null || heartbeatRef.current !== null)) {
      stopTracking()
    }
  }, [account?.id, account?.sharing_enabled, account?.driver_approval_status, authLoading])

  // Handle visibility change: when mobile screen turns back on or app is foregrounded
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (isNativeAndroid) return
      if (document.visibilityState === 'visible' && accountRef.current?.sharing_enabled) {
        void requestWakeLock()
        if (navigator.geolocation && operationRef.current > 0) {
          navigator.geolocation.getCurrentPosition(
            (pos) => publish(pos, operationRef.current),
            () => undefined,
            { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 },
          )
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  function stopTracking(): number {
    const operation = ++operationRef.current
    if (isNativeAndroid) androidBridge?.stopTracking()
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current)
    }
    if (heartbeatRef.current !== null) {
      clearInterval(heartbeatRef.current)
    }
    if (throttleTimerRef.current !== null) {
      clearTimeout(throttleTimerRef.current)
    }
    watchRef.current = null
    heartbeatRef.current = null
    throttleTimerRef.current = null
    inFlightRef.current = false
    pendingPositionRef.current = null
    consecutiveErrorsRef.current = 0

    // Stop background keepalive workers, audio and wake lock
    workerCleanupRef.current?.()
    workerCleanupRef.current = null
    stopBackgroundWorker()
    stopSilentAudio()
    void releaseWakeLock()

    for (const controller of pendingUpdatesRef.current) controller.abort()
    pendingUpdatesRef.current.clear()

    setTelemetry((prev) => ({
      ...prev,
      isActive: false,
      sharingEnabled: false,
      speedKmh: 0,
      status: 'off',
    }))

    return operation
  }

  function sendUpdate(position: GeolocationPosition, operation: number): void {
    if (operation !== operationRef.current) return
    inFlightRef.current = true
    lastSentTimeRef.current = Date.now()

    const controller = new AbortController()
    pendingUpdatesRef.current.add(controller)

    api.update(position, controller.signal)
      .then(({ sharing_enabled }) => {
        if (operation !== operationRef.current) return
        consecutiveErrorsRef.current = 0
        setMessage('') // Clear any previous error on successful transmission
        if (sharing_enabled) {
          setAccount((current) => current ? { ...current, sharing_enabled: true } : current)
          setTelemetry((prev) => ({ ...prev, isActive: true, sharingEnabled: true, status: 'active' }))
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || operation !== operationRef.current) return
        if (error instanceof ApiError && error.status === 409) {
          // Presence expired on server due to TTL or temporary drop. Auto-recover immediately without dropping GPS!
          if (operation === operationRef.current && accountRef.current?.sharing_enabled) {
            api.enable(position)
              .then((result) => {
                if (operation !== operationRef.current) return
                consecutiveErrorsRef.current = 0
                setMessage('')
                if (result.sharing_enabled) {
                  setAccount((current) => current ? { ...current, sharing_enabled: true } : current)
                  setTelemetry((prev) => ({ ...prev, isActive: true, sharingEnabled: true, status: 'active' }))
                }
              })
              .catch(() => {
                if (error instanceof ApiError && error.status === 403) {
          stopTracking()
          setMessage(accountMessage(error))
          api.me().then(({ account: latest }) => setAccount(latest)).catch(() => undefined)
          return
        }
        consecutiveErrorsRef.current++
              })
          }
          return
        }
        if (error instanceof ApiError && error.status === 403) {
          stopTracking()
          setMessage(accountMessage(error))
          api.me().then(({ account: latest }) => setAccount(latest)).catch(() => undefined)
          return
        }
        consecutiveErrorsRef.current++
        // Only show status message if 3 consecutive failures occur (avoids transient cellular blip flashing)
        if (consecutiveErrorsRef.current >= 3) {
          setMessage(accountMessage(error))
        }
      })
      .finally(() => {
        pendingUpdatesRef.current.delete(controller)
        inFlightRef.current = false

        if (operation === operationRef.current && pendingPositionRef.current) {
          const nextPos = pendingPositionRef.current
          pendingPositionRef.current = null
          const elapsed = Date.now() - lastSentTimeRef.current
          if (elapsed >= 1000) {
            sendUpdate(nextPos, operation)
          } else {
            throttleTimerRef.current = setTimeout(() => {
              throttleTimerRef.current = null
              sendUpdate(nextPos, operation)
            }, 1000 - elapsed)
          }
        }
      })
  }

  function publish(position: GeolocationPosition, operation: number): void {
    if (operation !== operationRef.current) return
    lastFixTimeRef.current = Date.now()

    // Calculate real-time speed in km/h and heading from movement
    const speedInfo = computeSpeedFromPosition(position, previousPositionRef.current)
    previousPositionRef.current = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      time: position.timestamp,
    }
    lastKnownPositionRef.current = position

    setTelemetry((prev) => ({
      ...prev,
      isActive: true,
      sharingEnabled: true,
      speedKmh: speedInfo.speedKmh,
      accuracyMeters: position.coords.accuracy,
      heading: speedInfo.calculatedHeading ?? position.coords.heading ?? prev.heading,
      altitude: position.coords.altitude ?? prev.altitude,
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      lastFixTime: Date.now(),
      status: 'active',
    }))

    // If a request is already in flight, queue this position and don't flood the server
    if (inFlightRef.current) {
      pendingPositionRef.current = position
      return
    }

    const elapsed = Date.now() - lastSentTimeRef.current
    if (elapsed < 1000) {
      pendingPositionRef.current = position
      if (!throttleTimerRef.current) {
        throttleTimerRef.current = setTimeout(() => {
          throttleTimerRef.current = null
          if (pendingPositionRef.current && operation === operationRef.current && !inFlightRef.current) {
            const nextPos = pendingPositionRef.current
            pendingPositionRef.current = null
            sendUpdate(nextPos, operation)
          }
        }, 1000 - elapsed)
      }
      return
    }

    sendUpdate(position, operation)
  }

  function startTracking(operation: number): void {
    if (isNativeAndroid) {
      androidBridge?.startTracking()
      return
    }
    // 1. Keep mobile screen awake
    void requestWakeLock()

    // 2. Start silent audio loop to preserve background execution on mobile iOS/Android
    startSilentAudio()

    lastFixTimeRef.current = Date.now()
    setTelemetry((prev) => ({ ...prev, isActive: true, sharingEnabled: true, status: 'searching' }))

    // 3. High-accuracy GPS watch
    watchRef.current = navigator.geolocation.watchPosition(
      (position) => publish(position, operation),
      (error) => {
        if (operation === operationRef.current) {
          if (error instanceof ApiError && error.status === 403) {
          stopTracking()
          setMessage(accountMessage(error))
          api.me().then(({ account: latest }) => setAccount(latest)).catch(() => undefined)
          return
        }
        consecutiveErrorsRef.current++
          if (consecutiveErrorsRef.current >= 3) {
            setMessage(positionMessage(error))
          }
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
    )

    // 4. Background Web Worker keepalive timer (ticks unthrottled even with screen off)
    workerCleanupRef.current = startBackgroundWorker(() => {
      if (operation !== operationRef.current || !accountRef.current?.sharing_enabled) return

      const now = Date.now()

      // Watchdog: If watchPosition was suspended by mobile OS screen-off (>5s since last fix), poll GPS
      if (now - lastFixTimeRef.current > 5000 && !inFlightRef.current && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => publish(pos, operation),
          () => undefined,
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 2000 },
        )
      }

      // If watchPosition went completely silent for > 16s, restart watch to awaken browser GPS engine
      if (now - lastFixTimeRef.current > 16000 && navigator.geolocation && operation === operationRef.current) {
        if (watchRef.current !== null) {
          navigator.geolocation.clearWatch(watchRef.current)
        }
        watchRef.current = navigator.geolocation.watchPosition(
          (pos) => publish(pos, operation),
          () => undefined,
          { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
        )
      }

      // Heartbeat & Stationary Keepalive: Send every 18s so backend TTL (60s/120s) never expires while stopped
      if (now - lastSentTimeRef.current > 18000) {
        lastSentTimeRef.current = now
        if (lastKnownPositionRef.current) {
          sendUpdate(lastKnownPositionRef.current, operation)
        } else {
          api.heartbeat()
            .then(() => {
              if (operation === operationRef.current) setMessage('')
            })
            .catch((error: unknown) => {
              if (operation !== operationRef.current) return
              if (error instanceof ApiError && error.status === 409 && lastKnownPositionRef.current) {
                // Auto-revive session
                api.enable(lastKnownPositionRef.current)
                  .then((res) => {
                    if (res.sharing_enabled) {
                      setAccount((curr) => curr ? { ...curr, sharing_enabled: true } : curr)
                      setTelemetry((prev) => ({ ...prev, isActive: true, sharingEnabled: true, status: 'active' }))
                    }
                  })
                  .catch(() => undefined)
              }
            })
        }
      }
    })
  }

  function activateSharing(): void {
    if (isNativeAndroid) androidBridge?.recordDiagnosticEvent?.('sharing.start_requested')
    const currentAccount = accountRef.current
    if (!currentAccount) {
      setAuthMode('login')
      return
    }
    if (currentAccount.role === 'driver' && currentAccount.driver_approval_status !== 'approved') {
      const reason = currentAccount.rejection_reason ? ` Reason: ${currentAccount.rejection_reason}` : ''
      setMessage(
        currentAccount.driver_approval_status === 'rejected'
          ? `Your driver account was rejected by an admin and cannot go live.${reason}`
          : 'Your driver account is pending admin approval before you can go live.'
      )
      return
    }
    if (isNativeAndroid) {
      setSharingBusy(true)
      setMessage('Starting secure background location sharing…')
      androidBridge?.startTracking()
      return
    }
    if (!navigator.geolocation) {
      setMessage('This browser does not support GPS location.')
      return
    }

    const operation = ++operationRef.current
    setSharingBusy(true)
    setMessage('')

    // Immediately trigger user-gesture authorized wake lock and silent audio
    void requestWakeLock()
    startSilentAudio()

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (operation !== operationRef.current) {
          setSharingBusy(false)
          return
        }

        try {
          const result = await api.enable(position)
          if (operation !== operationRef.current) {
            await api.disable().catch(() => undefined)
            return
          }
          if (result.sharing_enabled) {
            setAccount((current) => current ? { ...current, sharing_enabled: true } : current)
            lastKnownPositionRef.current = position
            publish(position, operation)
            setMessage('') // ensure no lingering error message
          }
        } catch (error) {
          if (operation === operationRef.current) setMessage(accountMessage(error))
        } finally {
          setSharingBusy(false)
        }
      },
      (error) => {
        if (operation === operationRef.current) {
          setMessage(positionMessage(error))
        }
        setSharingBusy(false)
        void releaseWakeLock()
        stopSilentAudio()
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    )
  }

  async function disableSharing(): Promise<void> {
    if (isNativeAndroid) androidBridge?.recordDiagnosticEvent?.('sharing.stop_requested')
    if (isNativeAndroid) {
      stopTracking()
      setSharingBusy(true)
      setMessage('Stopping live location sharing…')
      return
    }
    const operation = stopTracking()
    setSharingBusy(true)
    setMessage('')
    try {
      const result = await api.disable()
      if (operation === operationRef.current && !result.sharing_enabled) {
        setAccount((current) => current ? { ...current, sharing_enabled: false } : current)
      }
    } catch (error) {
      if (operation === operationRef.current) {
        setMessage(isNativeAndroid
          ? 'Location sharing stopped on this device. The server will be notified when the connection returns.'
          : `${accountMessage(error)} Location updates have stopped on this device.`)
        setAccount((current) => current ? { ...current, sharing_enabled: false } : current)
      }
    } finally {
      setSharingBusy(false)
    }
  }

  function toggleSharing(): void {
    if (sharingBusy) {
      void disableSharing()
      return
    }
    if (account?.sharing_enabled) {
      void disableSharing()
      return
    }
    if (!account) {
      setAuthMode('login')
      return
    }
    if (account.role === 'driver' && account.driver_approval_status !== 'approved') {
      const reason = account.rejection_reason ? ` Reason: ${account.rejection_reason}` : ''
      setMessage(
        account.driver_approval_status === 'rejected'
          ? `Your driver account was rejected by an admin and cannot go live.${reason}`
          : 'Your driver account is pending admin approval before you can go live.'
      )
      return
    }

    const consentKey = `vahanspot:privacy:${account.id}`
    if (localStorage.getItem(consentKey)) activateSharing()
    else setPrivacyOpen(true)
  }

  function acceptPrivacy(): void {
    if (account) localStorage.setItem(`vahanspot:privacy:${account.id}`, 'accepted')
    setPrivacyOpen(false)
    activateSharing()
  }

  async function logout(): Promise<void> {
    if (isNativeAndroid) androidBridge?.recordDiagnosticEvent?.('auth.logout_requested')
    stopTracking()
    setSharingBusy(true)
    try {
      await api.logout()
    } catch {
      // ignore
    } finally {
      clearAuthSession()
      setAccount(null)
      setAuthState('UNAUTHENTICATED')
      setMessage('')
      setSharingBusy(false)
      if (isNativeAndroid) {
        androidBridge?.onUserLogout?.()
      }
    }
  }

  function handleOwnPresence(sharing: boolean): void {
    if (!sharing && (watchRef.current !== null || isNativeAndroid) && accountRef.current?.sharing_enabled) {
      // Backend expired presence due to TTL, but device is actively tracking!
      // Immediately revive session with latest position instead of killing tracking!
      if (lastKnownPositionRef.current) {
        api.enable(lastKnownPositionRef.current)
          .then((res) => {
            if (res.sharing_enabled) {
              setAccount((curr) => (curr ? { ...curr, sharing_enabled: true } : curr))
              setTelemetry((prev) => ({ ...prev, isActive: true, sharingEnabled: true, status: 'active' }))
            }
          })
          .catch(() => undefined)
      }
      return
    }
    setAccount((current) => current ? { ...current, sharing_enabled: sharing } : current)
    if (!sharing && watchRef.current !== null) stopTracking()
  }

  function openLogin(role: AccountRole): void {
    setAuthRole(role)
    setRegisterRole(role)
    setAuthMode('login')
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>, mode: AuthMode): Promise<void> {
    event.preventDefault()
    if (isNativeAndroid) androidBridge?.recordDiagnosticEvent?.(mode === 'login' ? 'auth.login_submitted' : 'auth.registration_submitted')
    const form = new FormData(event.currentTarget)
    setMessage('')
    try {
      const role = (form.get('role') as AccountRole) || registerRole || authRole
      const rawAadhaar = form.get('aadhaar_number') ? String(form.get('aadhaar_number')).replace(/[\s-]+/g, '').trim() : ''
      const rawDocument = form.get('aadhaar_document')
      const aadhaarDocument = rawDocument instanceof File && rawDocument.size > 0 ? rawDocument : null
      if (mode === 'register' && role === 'driver') {
        if (!/^\d{12}$/.test(rawAadhaar)) {
          setMessage('Please enter a valid 12-digit Aadhaar number for KYC.')
          return
        }
        if (!aadhaarDocument) {
          setMessage('Please upload your Aadhaar image or PDF document for KYC.')
          return
        }
        if (aadhaarDocument.size > 5 * 1024 * 1024) {
          setMessage('The Aadhaar document must be 5 MB or smaller.')
          return
        }
      }
      const vehicleDetails = role === 'driver' ? {
        vehicle_name: form.get('vehicle_name') ? String(form.get('vehicle_name')).trim() : undefined,
        vehicle_reg_number: form.get('vehicle_reg_number') ? String(form.get('vehicle_reg_number')).trim() : undefined,
        vehicle_type: form.get('vehicle_type') ? String(form.get('vehicle_type')).trim() : undefined,
        aadhaar_number: rawAadhaar || undefined,
        aadhaar_document: aadhaarDocument,
      } : undefined

      const result = mode === 'login'
        ? await api.login(String(form.get('email')), String(form.get('password')), authRole)
        : await api.register(
          String(form.get('name')),
          String(form.get('email')),
          String(form.get('password')),
          String(form.get('password_confirmation')),
          role,
          vehicleDetails,
        )
      setAccount(result.account)
      setAuthState('AUTHENTICATED')
      setAuthMode(null)
      if (mode === 'register' && result.account.role === 'driver' && result.account.driver_approval_status !== 'approved') {
        setMessage('Account created. An admin must approve your driver profile before you can go live.')
        setActiveControl('share')
      }
      if (isNativeAndroid) androidBridge?.recordDiagnosticEvent?.(mode === 'login' ? 'auth.login_succeeded' : 'auth.registration_succeeded')
    } catch (error) {
      if (isNativeAndroid) androidBridge?.recordDiagnosticEvent?.(mode === 'login' ? 'auth.login_failed' : 'auth.registration_failed')
      setMessage(accountMessage(error))
    }
  }

  if (currentPath === '/admin/live-users' || currentPath === '/admin/live-drivers' || currentPath === '/admin/device-diagnostics') {
    if (authLoading) {
      return (
        <div style={{ background: '#0b1512', color: '#10b981', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'DM Sans, sans-serif', gap: '0.75rem', fontWeight: 600 }}>
          <div className="pulse-dot" />
          <span>Initializing VahanSpot Admin Telematics...</span>
        </div>
      )
    }

    if (!account || account.role !== 'admin') {
      return (
        <div style={{ background: '#0b1512', height: '100vh', width: '100vw' }}>
          <AdminLoginModal
            onSuccess={(loggedAdmin) => {
              setAccount(loggedAdmin)
            }}
            onCancel={() => navigate('/')}
          />
        </div>
      )
    }

    return (
      <AdminLayout
        currentPath={currentPath}
        onNavigate={navigate}
        account={account}
        onLogout={() => void logout()}
        wsConnected={wsConnected}
        lastEventTime={lastAdminEventTime}
        stats={adminStats}
      >
        {currentPath === '/admin/device-diagnostics' ? (
          <AdminDeviceDiagnostics echoInstance={echoInstance} />
        ) : currentPath === '/admin/live-drivers' ? (
          <AdminDriversMonitoring
            echoInstance={echoInstance}
            wsConnected={wsConnected}
            onEventReceived={() => setLastAdminEventTime(Date.now())}
            onStatsUpdate={(newStats) => setAdminStats(newStats)}
          />
        ) : (
          <AdminUsersMonitoring
            echoInstance={echoInstance}
            wsConnected={wsConnected}
            onEventReceived={() => setLastAdminEventTime(Date.now())}
            onStatsUpdate={(newStats) => setAdminStats(newStats)}
          />
        )}
      </AdminLayout>
    )
  }

  if (authState === 'INITIALIZING' && !account) {
    return (
      <div style={{ background: '#0B0F19', color: '#F8FAFC', height: '100vh', width: '100vw', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'DM Sans, sans-serif', gap: '1.25rem' }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg, #0EA5E9 0%, #10B981 100%)', display: 'grid', placeItems: 'center', boxShadow: '0 8px 24px rgba(14, 165, 233, 0.35)' }}>
          <Compass size={28} color="#fff" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div className="vahan-pulse-dot" style={{ width: 10, height: 10, borderRadius: '50%', background: '#10B981' }} />
          <span style={{ fontSize: '0.95rem', color: '#94A3B8', fontWeight: 600, letterSpacing: '0.02em' }}>Restoring secure session...</span>
        </div>
      </div>
    )
  }

  return (
    <>
      <main className="app-shell">
        <LiveMap
          ownId={account?.id}
          sharingEnabled={Boolean(account?.sharing_enabled)}
          onOwnPresence={handleOwnPresence}
          onConnectionError={() =>
            setMessage('The map is reconnecting. Current locations will refresh automatically.')
          }
          onMapReady={(map) => {
            leafletMapRef.current = map
          }}
          locateRequestId={locateRequestId}
          activeLayer={activeLayer}
          onActiveLayerChange={(layerId) => {
            setActiveLayer(layerId)
            setStoredMapLayer(layerId)
          }}
        />

      {authMode && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthMode(null) }}>
          <section className="dialog auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button type="button" className="icon-close" aria-label="Close" onClick={() => setAuthMode(null)}><X size={18} /></button>
            <p className="dialog-kicker">VAHANSPOT {authRole.toUpperCase()} ACCOUNT</p>
            <h1 id="auth-title">{authMode === 'login' ? 'Welcome back.' : 'Create your account.'}</h1>
            <div className="auth-tabs" role="tablist" aria-label="Account access">
              <button type="button" role="tab" aria-selected={authMode === 'login'} onClick={() => setAuthMode('login')}>Sign in</button>
              <button type="button" role="tab" aria-selected={authMode === 'register'} onClick={() => setAuthMode('register')}>Register</button>
            </div>
            <form className="auth-form" onSubmit={(event) => void handleAuthSubmit(event, authMode)}>
              {authMode === 'register' && <label>Name<input name="name" autoComplete="name" maxLength={120} required /></label>}
              <label>Email<input name="email" type="email" autoComplete="email" required /></label>
              <label>Password<input name="password" type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={10} required /></label>
              {authMode === 'register' && <>
                <label>Confirm password<input name="password_confirmation" type="password" autoComplete="new-password" minLength={10} required /></label>
                <fieldset className="role-picker">
                  <legend>Account type</legend>
                  <label><input type="radio" name="role" value="user" checked={registerRole === 'user'} onChange={() => setRegisterRole('user')} /> User</label>
                  <label><input type="radio" name="role" value="driver" checked={registerRole === 'driver'} onChange={() => setRegisterRole('driver')} /> Driver</label>
                </fieldset>
                {registerRole === 'driver' && (
                  <div className="driver-reg-fields">
                    <label>Vehicle Name
                      <select name="vehicle_name" defaultValue="">
                        <option value="" disabled>Select a vehicle</option>
                        <option value="maximo">maximo</option>
                        <option value="tracker">tracker</option>
                        <option value="auto">auto</option>
                      </select>
                    </label>
                    <label>Registration Number<input name="vehicle_reg_number" placeholder="e.g. AS-11-DC-4821" maxLength={30} /></label>
                    <label>Vehicle Type<input name="vehicle_type" value="Public Transport" readOnly /></label>
                    <label>Aadhaar KYC Number<input name="aadhaar_number" type="text" inputMode="numeric" placeholder="12-digit Aadhaar number" maxLength={14} autoComplete="off" required /></label>
                    <label>Aadhaar Image / Document
                      <input
                        name="aadhaar_document"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                        required
                      />
                      <span className="field-hint">JPG, PNG, WebP, or PDF (max 5 MB)</span>
                    </label>
                  </div>
                )}
              </>}
              {message && <p className="form-error" role="alert">{message}</p>}
              <button className="form-submit" type="submit">{authMode === 'login' ? 'Sign in' : 'Create account'}</button>
            </form>
          </section>
        </div>
      )}

      {privacyOpen && (
        <div className="modal-backdrop">
          <section className="dialog privacy-dialog" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
            <button type="button" className="icon-close" aria-label="Close" onClick={() => setPrivacyOpen(false)}><X size={18} /></button>
            <p className="dialog-kicker">BEFORE YOU GO LIVE</p>
            <h1 id="privacy-title">Your location will be public.</h1>
            <p className="privacy-copy">Turning LIVE on shares your current GPS coordinates with map viewers worldwide. Your name, email, and location history are not shown. Turn sharing OFF at any time to remove your marker.</p>
            <div className="privacy-actions">
              <button type="button" className="secondary-action" onClick={() => setPrivacyOpen(false)}>Not now</button>
              <button type="button" className="form-submit" onClick={acceptPrivacy}>I understand, share location</button>
            </div>
          </section>
        </div>
      )}
      <BottomNavigation
        activeControl={activeControl}
        onControlChange={setActiveControl}
        account={account}
        telemetry={telemetry}
        sharingBusy={sharingBusy}
        message={message}
        activeLayer={activeLayer}
        onSelectLayer={(layerId) => {
          setActiveLayer(layerId)
          setStoredMapLayer(layerId)
          setActiveControl(null)
        }}
        onLocate={() => setLocateRequestId((value) => value + 1)}
        onZoomIn={() => leafletMapRef.current?.zoomIn()}
        onZoomOut={() => leafletMapRef.current?.zoomOut()}
        onToggleSharing={toggleSharing}
        onOpenLogin={(role) => {
          setActiveControl(null)
          openLogin(role)
        }}
        onOpenAdmin={() => {
          setActiveControl(null)
          navigate('/admin/live-users')
        }}
        onLogout={() => {
          setActiveControl(null)
          void logout()
        }}
      />
    </main>
    </>
  )
}

export default App
