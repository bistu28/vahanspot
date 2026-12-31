import { describe, it, expect, beforeEach } from 'vitest'
import {
  getStoredToken,
  getStoredRefreshToken,
  getStoredAccount,
  saveAuthSession,
  clearAuthSession,
} from './client'
import type { Account } from '../types'

describe('Frontend Authentication Session Persistence', () => {
  beforeEach(() => {
    clearAuthSession()
  })

  it('does not persist access or refresh credentials in browser storage', () => {
    expect(getStoredToken()).toBeNull()
    expect(getStoredRefreshToken()).toBeNull()

    saveAuthSession('test-access-token-123', 'test-refresh-token-456')

    expect(getStoredToken()).toBeNull()
    expect(getStoredRefreshToken()).toBeNull()
  })

  it('persists and restores cached user profile and role', () => {
    const mockDriver: Account = {
      id: 'driver-uuid-123',
      name: 'Test Driver',
      email: 'driver@test.com',
      role: 'driver',
      sharing_enabled: true,
      vehicle_name: 'Mahindra Bolero',
      vehicle_reg_number: 'DL-01-V-0001',
    }

    saveAuthSession('token-abc', 'refresh-xyz', mockDriver)

    const retrieved = getStoredAccount()
    expect(retrieved).not.toBeNull()
    expect(retrieved?.id).toBe('driver-uuid-123')
    expect(retrieved?.role).toBe('driver')
    expect(retrieved?.vehicle_name).toBe('Mahindra Bolero')
    expect(retrieved?.sharing_enabled).toBe(true)
  })

  it('clears cached account state upon explicit logout', () => {
    const mockUser: Account = {
      id: 'user-uuid-999',
      name: 'Test User',
      email: 'user@test.com',
      role: 'user',
      sharing_enabled: false,
    }

    saveAuthSession('token-1', 'refresh-1', mockUser)
    expect(getStoredAccount()).not.toBeNull()

    clearAuthSession()

    expect(getStoredToken()).toBeNull()
    expect(getStoredRefreshToken()).toBeNull()
    expect(getStoredAccount()).toBeNull()
  })
})

