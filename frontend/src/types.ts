export type AccountRole = 'user' | 'driver' | 'admin'
export type DriverApprovalStatus = 'pending' | 'approved' | 'rejected'

export interface Account {
  id: string
  name: string
  email: string
  role: AccountRole
  phone?: string | null
  avatar?: string | null
  sharing_enabled: boolean
  vehicle_name?: string | null
  vehicle_reg_number?: string | null
  vehicle_type?: string | null
  aadhaar_masked?: string | null
  has_aadhaar_document?: boolean
  driver_approval_status?: DriverApprovalStatus | null
  approved_at?: string | null
  rejection_reason?: string | null
  driver_status?: 'available' | 'busy' | 'offline' | null
  current_trip_status?: string | null
}

export interface AuthResponse {
  account: Account
  token?: string
  refresh_token?: string
  token_type?: string
  expires_at?: string
}

export interface NativeAndroidBridge {
  isNativeApp(): boolean
  isTrackingActive(): boolean
  startTracking(): boolean
  stopTracking(): boolean
  getPermissionStatus(): string
  requestPermissions(): void
  openBatterySettings?(): void
  openDiagnostics?(): void
  recordDiagnosticEvent?(action: string): void
  getStoredAuthToken?(): string | null
  getStoredRefreshToken?(): string | null
  getStoredAccount?(): string | null
  isUserLoggedIn?(): boolean
  saveAuthSession?(token: string, refreshToken: string, accountJson: string): void
  syncAuthSession?(accountJson: string): void
  clearAuthSession?(): void
  onUserLogout?(): void
}

declare global {
  interface Window {
    AndroidBridge?: NativeAndroidBridge
    AndroidGPS?: NativeAndroidBridge
  }
}

export interface LiveLocation {
  id: string
  role: AccountRole
  name?: string | null
  vehicle_name?: string | null
  vehicle_reg_number?: string | null
  vehicle_type?: string | null
  latitude: number
  longitude: number
  observed_at: string
  sequence: number
  speed?: number | null
  bearing?: number | null
  accuracy?: number | null
  device_info?: string | null
}

export interface AdminUserMonitoringItem {
  id: string
  user_id: string
  name: string
  email: string
  phone: string
  avatar?: string | null
  role: 'user'
  sharing_enabled: boolean
  is_online: boolean
  is_stale: boolean
  has_location: boolean
  activity_status: string
  device_info: string
  latitude: number | null
  longitude: number | null
  accuracy: number
  speed: number
  bearing: number
  observed_at: string | null
  heartbeat_at: string | null
  sequence: number
}

export interface AdminDriverMonitoringItem {
  id: string
  driver_id: string
  name: string
  email: string
  phone: string
  avatar?: string | null
  role: 'driver'
  vehicle_name: string
  vehicle_reg_number: string
  vehicle_type: string
  aadhaar_masked?: string | null
  has_aadhaar_document?: boolean
  aadhaar_document_name?: string | null
  aadhaar_document_mime?: string | null
  driver_approval_status?: DriverApprovalStatus | string
  approved_at?: string | null
  rejection_reason?: string | null
  driver_status: 'available' | 'busy' | 'offline' | string
  current_trip_status: string
  sharing_enabled: boolean
  is_online: boolean
  is_stale: boolean
  has_location: boolean
  device_info: string
  latitude: number | null
  longitude: number | null
  accuracy: number
  speed: number
  bearing: number
  observed_at: string | null
  heartbeat_at: string | null
  sequence: number
}

export interface AdminStatsResponse {
  users: {
    total: number
    online: number
    tracking: number
    offline: number
  }
  drivers: {
    total: number
    online: number
    available: number
    busy: number
    offline: number
    pending?: number
    rejected?: number
  }
  server_time: string
}
