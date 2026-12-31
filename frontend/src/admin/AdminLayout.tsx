import { useState, type ReactNode } from 'react'
import {
  Compass,
  Download,
  LogOut,
  Menu,
  Radio,
  Smartphone,
  Truck,
  Users,
  X,
  Zap,
} from 'lucide-react'
import type { Account, AdminStatsResponse } from '../types'
import './admin.css'

interface AdminLayoutProps {
  currentPath: string
  onNavigate: (path: string) => void
  account: Account | null
  onLogout: () => void
  wsConnected: boolean
  lastEventTime: number | null
  stats: AdminStatsResponse | null
  children: ReactNode
}

export default function AdminLayout({
  currentPath,
  onNavigate,
  account,
  onLogout,
  wsConnected,
  lastEventTime,
  stats,
  children,
}: AdminLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isUsers = currentPath === '/admin/live-users'
  const isDrivers = currentPath === '/admin/live-drivers'
  const isDiagnostics = currentPath === '/admin/device-diagnostics'

  const formattedLastSync = lastEventTime
    ? new Date(lastEventTime).toLocaleTimeString()
    : 'Connecting...'

  return (
    <div className="admin-layout">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.6)',
            zIndex: 90,
          }}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className="admin-sidebar"
        style={{
          position: mobileMenuOpen ? 'fixed' : undefined,
          left: 0,
          top: 0,
          bottom: 0,
          transform: mobileMenuOpen || window.innerWidth > 900 ? 'none' : 'translateX(-100%)',
        }}
      >
        <div className="admin-brand">
          <div className="admin-brand-icon">
            <Radio size={22} />
          </div>
          <div>
            <div className="admin-brand-title">VahanSpot</div>
            <div className="admin-brand-subtitle">Admin Live Telematics</div>
          </div>
        </div>

        <nav className="admin-nav">
          <div className="admin-nav-heading">Live Monitoring Streams</div>
          <button
            type="button"
            className={`admin-nav-item ${isUsers ? 'active' : ''}`}
            onClick={() => {
              onNavigate('/admin/live-users')
              setMobileMenuOpen(false)
            }}
          >
            <div className="admin-nav-link-content">
              <Users size={18} />
              <span>Live Users</span>
            </div>
            {stats && (
              <span className="admin-nav-badge">
                {stats.users.online}/{stats.users.total}
              </span>
            )}
          </button>

          <button type="button" className={`admin-nav-item ${isDiagnostics ? 'active' : ''}`} onClick={() => { onNavigate('/admin/device-diagnostics'); setMobileMenuOpen(false) }}>
            <div className="admin-nav-link-content"><Smartphone size={18} /><span>Device Diagnostics</span></div>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${isDrivers ? 'active' : ''}`}
            onClick={() => {
              onNavigate('/admin/live-drivers')
              setMobileMenuOpen(false)
            }}
          >
            <div className="admin-nav-link-content">
              <Truck size={18} />
              <span>Live Drivers</span>
            </div>
            {stats && (
              <span className="admin-nav-badge">
                {stats.drivers.online}/{stats.drivers.total}
              </span>
            )}
          </button>

          <div className="admin-nav-heading">Platform Access</div>
          <button
            type="button"
            className="admin-nav-item"
            onClick={() => {
              onNavigate('/')
              setMobileMenuOpen(false)
            }}
          >
            <div className="admin-nav-link-content">
              <Compass size={18} />
              <span>Public Live Map</span>
            </div>
          </button>

          <a
            href="/download/"
            className="admin-nav-item"
            target="_blank"
            rel="noreferrer"
          >
            <div className="admin-nav-link-content">
              <Download size={18} />
              <span>Android APK</span>
            </div>
          </a>
        </nav>

        {/* Sidebar Status & Admin Profile */}
        <div className="admin-sidebar-status">
          <div className="admin-sync-chip">
            <span className={`pulse-dot ${wsConnected ? '' : 'warning'}`} />
            <div>
              <div style={{ fontWeight: 700 }}>
                {wsConnected ? '1s WebSocket Active' : 'HTTP Fallback (1s)'}
              </div>
              <div style={{ fontSize: '0.68rem', color: '#6ee7b7' }}>
                Synced: {formattedLastSync}
              </div>
            </div>
          </div>

          <div className="admin-user-card">
            <img
              src={
                account?.avatar ||
                'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
              }
              alt={account?.name || 'Admin'}
              className="admin-user-avatar"
            />
            <div className="admin-user-info">
              <div className="admin-user-name">{account?.name || 'Administrator'}</div>
              <div className="admin-user-role">SUPER ADMIN</div>
            </div>
            <button
              type="button"
              className="admin-logout-btn"
              title="Sign Out"
              onClick={onLogout}
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <main className="admin-main">
        {/* Header */}
        <header className="admin-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              className="admin-map-btn"
              style={{ display: window.innerWidth <= 900 ? 'flex' : 'none', padding: '0.4rem 0.6rem' }}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <h1 className="admin-header-title">
              {isUsers ? (
                <>
                  <Users size={22} color="#10b981" />
                  <span>Live Users Monitoring</span>
                </>
              ) : (
                <>
                  <Truck size={22} color="#10b981" />
                  <span>Live Drivers Fleet Monitoring</span>
                </>
              )}
            </h1>
            <span className="admin-header-badge">
              <Zap size={12} style={{ display: 'inline', marginRight: '3px' }} />
              1s Live Sync
            </span>
          </div>

          <div className="admin-header-actions">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.78rem',
                color: '#94a3b8',
              }}
            >
              <span className={`pulse-dot ${wsConnected ? '' : 'warning'}`} />
              <span style={{ fontWeight: 600 }}>
                {wsConnected ? 'Stream: CONNECTED' : 'Stream: RECONNECTING'}
              </span>
            </div>
          </div>
        </header>

        {/* Content View */}
        {children}
      </main>
    </div>
  )
}
