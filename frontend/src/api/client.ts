import type {
  Account,
  AdminDriverMonitoringItem,
  AdminStatsResponse,
  AdminUserMonitoringItem,
  AuthResponse,
  LiveLocation,
} from '../types'

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

const TOKEN_KEY = 'vahanspot_auth_token'
const REFRESH_TOKEN_KEY = 'vahanspot_refresh_token'
const CACHED_ACCOUNT_KEY = 'vahanspot_cached_account'

const memoryStorage: Record<string, string> = {}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const val = localStorage.getItem(key)
      if (val !== null) return val
    }
  } catch {
    // localStorage restricted or unavailable
  }
  return memoryStorage[key] ?? null
}

function storageSet(key: string, value: string): void {
  memoryStorage[key] = value
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, value)
    }
  } catch {
    // localStorage restricted or unavailable
  }
}

function storageRemove(key: string): void {
  delete memoryStorage[key]
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(key)
    }
  } catch {
    // localStorage restricted or unavailable
  }
}

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export function getStoredToken(): string | null {
  if (typeof window !== 'undefined' && window.AndroidBridge?.getStoredAuthToken) {
    try {
      const nativeToken = window.AndroidBridge.getStoredAuthToken()
      if (nativeToken) return nativeToken
    } catch {
      // ignore bridge failure
    }
  }
  return null
}

export function getStoredRefreshToken(): string | null {
  if (typeof window !== 'undefined' && window.AndroidBridge?.getStoredRefreshToken) {
    try {
      const nativeRefresh = window.AndroidBridge.getStoredRefreshToken()
      if (nativeRefresh) return nativeRefresh
    } catch {
      // ignore
    }
  }
  return null
}

export function getStoredAccount(): Account | null {
  if (typeof window !== 'undefined' && window.AndroidBridge?.getStoredAccount) {
    try {
      const nativeAccountJson = window.AndroidBridge.getStoredAccount()
      if (nativeAccountJson) {
        return JSON.parse(nativeAccountJson) as Account
      }
    } catch {
      // ignore
    }
  }
  const saved = storageGet(CACHED_ACCOUNT_KEY)
  if (saved) {
    try {
      return JSON.parse(saved) as Account
    } catch {
      // ignore
    }
  }
  return null
}

export function saveAuthSession(token?: string, refreshToken?: string, account?: Account): void {
  if (account) storageSet(CACHED_ACCOUNT_KEY, JSON.stringify(account))

  if (typeof window !== 'undefined') {
    if (window.AndroidBridge?.saveAuthSession) {
      try {
        window.AndroidBridge.saveAuthSession(
          token ?? '',
          refreshToken ?? '',
          account ? JSON.stringify(account) : ''
        )
      } catch {
        // ignore
      }
    } else if (account && window.AndroidBridge?.syncAuthSession) {
      try {
        window.AndroidBridge.syncAuthSession(JSON.stringify(account))
      } catch {
        // ignore
      }
    }
  }
}

export function clearAuthSession(): void {
  storageRemove(TOKEN_KEY)
  storageRemove(REFRESH_TOKEN_KEY)
  storageRemove(CACHED_ACCOUNT_KEY)

  if (typeof window !== 'undefined' && window.AndroidBridge?.clearAuthSession) {
    try {
      window.AndroidBridge.clearAuthSession()
    } catch {
      // ignore
    }
  }
}

function xsrfToken(): string | undefined {
  const cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-TOKEN='))
  return cookie ? decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)) : undefined
}

async function ensureCsrfCookie(): Promise<void> {
  const response = await fetch(`${apiBase}/sanctum/csrf-cookie`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new ApiError('Could not initialize a secure session. Please try again.', response.status)
  }

  if (!xsrfToken()) {
    throw new ApiError('The browser did not accept the secure-session cookie. Check cookie settings and try again.', 401)
  }
}

let refreshPromise: Promise<string | null> | null = null

async function refreshAuthToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    try {
      const currentRefresh = getStoredRefreshToken()
      const currentToken = getStoredToken()

      if (!currentToken && !currentRefresh) {
        await ensureCsrfCookie()
      }

      const headers = new Headers({
        Accept: 'application/json',
        'Content-Type': 'application/json',
      })
      const cookieToken = xsrfToken()
      if (cookieToken) {
        headers.set('X-XSRF-TOKEN', cookieToken)
      }
      if (currentToken) {
        headers.set('Authorization', `Bearer ${currentToken}`)
      }

      const response = await fetch(`${apiBase}/api/v1/auth/refresh`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ refresh_token: currentRefresh ?? undefined }),
      })

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          clearAuthSession()
        }
        return null
      }

      const payload = (await response.json()) as AuthResponse
      if (payload.token) {
        saveAuthSession(payload.token, payload.refresh_token, payload.account)
        return payload.token
      }
      return null
    } catch {
      return null
    } finally {
      refreshPromise = null
    }
  })()

  return refreshPromise
}

async function request<T>(path: string, options: RequestInit = {}, isRetry = false): Promise<T> {
  const method = options.method ?? 'GET'
  const isStateChanging = method !== 'GET' && method !== 'HEAD'

  let response: Response | undefined
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = getStoredToken()

      // Only require CSRF cookie if not using Bearer token authentication
      if (isStateChanging && !token) {
        await ensureCsrfCookie()
      }

      const headers = new Headers(options.headers)
      headers.set('Accept', 'application/json')
      if (options.body && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json')
      }

      if (token) {
        headers.set('Authorization', `Bearer ${token}`)
      }

      const cookieToken = xsrfToken()
      if (cookieToken) {
        headers.set('X-XSRF-TOKEN', cookieToken)
      }

      response = await fetch(`${apiBase}/api/v1${path}`, {
        ...options,
        method,
        headers,
        credentials: 'include',
      })

      if (response.status !== 419 || !isStateChanging || attempt === 1) break
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (options.signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError')
    throw new ApiError('The server could not be reached. Check your connection.', 0)
  }

  if (!response) throw new ApiError('The server could not be reached. Check your connection.', 0)

  // Handle 401 automatic token recovery
  if (response.status === 401 && !isRetry && (getStoredToken() || getStoredRefreshToken())) {
    const newToken = await refreshAuthToken()
    if (newToken) {
      return request<T>(path, options, true)
    }
  }

  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const validationMessage = payload.errors
      ? Object.values(payload.errors as Record<string, string[]>).flat()[0]
      : undefined
    throw new ApiError(validationMessage ?? payload.message ?? 'The request could not be completed.', response.status)
  }

  return payload as T
}

export const api = {
  me: async () => {
    const result = await request<AuthResponse>('/auth/me')
    if (result.account) {
      saveAuthSession(
        typeof window !== 'undefined' && window.AndroidBridge ? getStoredToken() ?? undefined : undefined,
        typeof window !== 'undefined' && window.AndroidBridge ? getStoredRefreshToken() ?? undefined : undefined,
        result.account,
      )
    }
    return result
  },
  login: async (email: string, password: string, role?: Account['role']) => {
    const result = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, role }),
    })
    saveAuthSession(result.token, result.refresh_token, result.account)
    return result
  },
  register: async (
    name: string,
    email: string,
    password: string,
    password_confirmation: string,
    role: Account['role'],
    vehicleDetails?: {
      vehicle_name?: string
      vehicle_reg_number?: string
      vehicle_type?: string
      aadhaar_number?: string
      aadhaar_document?: File | null
    }
  ) => {
    const hasDocument = Boolean(vehicleDetails?.aadhaar_document)
    let body: BodyInit
    if (hasDocument && vehicleDetails?.aadhaar_document) {
      const formData = new FormData()
      formData.append('name', name)
      formData.append('email', email)
      formData.append('password', password)
      formData.append('password_confirmation', password_confirmation)
      formData.append('role', role)
      if (vehicleDetails.vehicle_name) formData.append('vehicle_name', vehicleDetails.vehicle_name)
      if (vehicleDetails.vehicle_reg_number) formData.append('vehicle_reg_number', vehicleDetails.vehicle_reg_number)
      if (vehicleDetails.vehicle_type) formData.append('vehicle_type', vehicleDetails.vehicle_type)
      if (vehicleDetails.aadhaar_number) formData.append('aadhaar_number', vehicleDetails.aadhaar_number)
      formData.append('aadhaar_document', vehicleDetails.aadhaar_document)
      body = formData
    } else {
      const jsonDetails = { ...(vehicleDetails ?? {}) }
      delete jsonDetails.aadhaar_document
      body = JSON.stringify({
        name,
        email,
        password,
        password_confirmation,
        role,
        ...jsonDetails,
      })
    }

    const result = await request<AuthResponse>('/auth/register', {
      method: 'POST',
      body,
    })
    saveAuthSession(result.token, result.refresh_token, result.account)
    return result
  },
  refresh: async () => {
    const currentRefresh = getStoredRefreshToken()
    const result = await request<AuthResponse>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: currentRefresh ?? undefined }),
    })
    saveAuthSession(result.token, result.refresh_token, result.account)
    return result
  },
  logout: async () => {
    try {
      await request<{ message: string }>('/auth/logout', { method: 'POST', body: '{}' })
    } finally {
      clearAuthSession()
    }
    return { message: 'Signed out.' }
  },
  enable: (position: GeolocationPosition) =>
    request<{ sharing_enabled: boolean; location: LiveLocation }>('/location/enable', {
      method: 'POST',
      body: JSON.stringify(positionPayload(position)),
    }),
  update: (position: GeolocationPosition, signal?: AbortSignal) =>
    request<{ sharing_enabled: boolean; location: LiveLocation }>('/location/update', {
      method: 'POST',
      body: JSON.stringify(positionPayload(position)),
      signal,
    }),
  disable: () => request<{ sharing_enabled: boolean }>('/location/disable', { method: 'POST', body: '{}' }),
  heartbeat: () => request<{ sharing_enabled: boolean }>('/location/heartbeat', { method: 'POST', body: '{}' }),
  live: (bounds?: { west: number; east: number; south: number; north: number }, signal?: AbortSignal) => {
    const query = bounds
      ? `?${new URLSearchParams(Object.entries(bounds).map(([key, value]) => [key, String(value)]))}`
      : ''
    return request<{ locations: LiveLocation[] }>(`/locations/live${query}`, { signal })
  },
  adminStats: (signal?: AbortSignal) => request<AdminStatsResponse>('/admin/stats', { signal }),
  adminLiveUsers: (since?: string, signal?: AbortSignal) => {
    const query = since ? `?since=${encodeURIComponent(since)}` : ''
    return request<{ users: AdminUserMonitoringItem[]; server_time: string }>(`/admin/users/live${query}`, { signal })
  },
  adminLiveDrivers: (since?: string, signal?: AbortSignal) => {
    const query = since ? `?since=${encodeURIComponent(since)}` : ''
    return request<{ drivers: AdminDriverMonitoringItem[]; server_time: string }>(`/admin/drivers/live${query}`, { signal })
  },
  adminDriverAadhaarDocument: async (driverId: string): Promise<{ blob: Blob; contentType: string }> => {
    const headers = new Headers({ Accept: 'image/*,application/pdf,application/json' })
    const token = getStoredToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    const response = await fetch(`${apiBase}/api/v1/admin/drivers/${encodeURIComponent(driverId)}/aadhaar-document`, {
      method: 'GET',
      headers,
      credentials: 'include',
    })
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      throw new ApiError(payload.message ?? 'Could not load Aadhaar document.', response.status)
    }
    return {
      blob: await response.blob(),
      contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
    }
  },
  adminApproveDriver: (driverId: string) =>
    request<{
      driver_id: string
      driver_approval_status: string
      approved_at: string | null
      rejection_reason: string | null
      message: string
    }>(`/admin/drivers/${encodeURIComponent(driverId)}/approve`, {
      method: 'POST',
      body: '{}',
    }),
  adminRejectDriver: (driverId: string, reason?: string) =>
    request<{
      driver_id: string
      driver_approval_status: string
      approved_at: string | null
      rejection_reason: string | null
      message: string
    }>(`/admin/drivers/${encodeURIComponent(driverId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason?.trim() || undefined }),
    }),
  diagnosticDevices: () => request<{ devices: DiagnosticDevice[] }>('/admin/diagnostics/devices'),
  diagnosticEvents: (deviceId: string, after?: number) => request<{ events: DiagnosticEvent[] }>(`/admin/diagnostics/devices/${encodeURIComponent(deviceId)}/events${after ? `?after=${after}` : ''}`),
  createDiagnosticPairingCode: () => request<{ code: string; expires_at: string }>('/admin/diagnostics/pairing-codes', { method: 'POST', body: '{}' }),
  revokeDiagnosticDevice: (deviceId: string) => request<{ revoked: boolean }>(`/admin/diagnostics/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' }),
  sendDiagnosticCommand: (deviceId: string, command: 'snapshot' | 'backend_health' | 'permission_snapshot' | 'reverb_check') => request<{ accepted: boolean }>(`/admin/diagnostics/devices/${encodeURIComponent(deviceId)}/commands`, { method: 'POST', body: JSON.stringify({ command }) }),
}

export interface DiagnosticDevice {
  id: string; name: string; model: string | null; android_version: string | null;
  app_version: string | null; online: boolean; last_seen_at: string | null;
  session_id: string | null;
}
export interface DiagnosticEvent {
  id: number; session_id: string; type: string; occurred_at: string; payload: Record<string, unknown> | null;
}

function positionPayload(position: GeolocationPosition) {
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy,
    observed_at: new Date(position.timestamp).toISOString(),
  }
}
