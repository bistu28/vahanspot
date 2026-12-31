import { useEffect, useMemo, useRef, useState } from 'react'
import type Echo from 'laravel-echo'
import { Activity, Circle, Copy, KeyRound, Radio, RefreshCw, Search, Smartphone, Trash2 } from 'lucide-react'
import { api, type DiagnosticDevice, type DiagnosticEvent } from '../api/client'

export default function AdminDeviceDiagnostics({ echoInstance }: { echoInstance: Echo<'reverb'> | null }) {
  const [devices, setDevices] = useState<DiagnosticDevice[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [events, setEvents] = useState<DiagnosticEvent[]>([])
  const [filter, setFilter] = useState('')
  const [pairing, setPairing] = useState<{ code: string; expires_at: string } | null>(null)
  const [error, setError] = useState('')
  const lastEventId = useRef(0)

  async function loadDevices() {
    try { const result = await api.diagnosticDevices(); setDevices(result.devices); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load devices') }
  }
  async function loadEvents(deviceId: string, after?: number) {
    try {
      const result = await api.diagnosticEvents(deviceId, after)
      if (after) setEvents((current) => [...current, ...result.events.filter((event) => !current.some((item) => item.id === event.id))])
      else setEvents(result.events)
      if (result.events.length) lastEventId.current = Math.max(lastEventId.current, ...result.events.map((event) => event.id))
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load event history') }
  }
  useEffect(() => { void loadDevices(); const timer = window.setInterval(() => void loadDevices(), 5000); return () => window.clearInterval(timer) }, [])
  useEffect(() => {
    setEvents([])
    lastEventId.current = 0
    if (!selected) return
    void loadEvents(selected)
    const channel = echoInstance?.private(`diagnostics.device.${selected}`)
      .listen('.diagnostics.event', (event: DiagnosticEvent) => setEvents((current) => current.some((item) => item.id === event.id) ? current : [...current, event].slice(-300)))
    const timer = window.setInterval(() => void loadEvents(selected, lastEventId.current || undefined), 5000)
    return () => { window.clearInterval(timer); if (channel) echoInstance?.leave(`diagnostics.device.${selected}`) }
  }, [selected, echoInstance])

  const selectedDevice = devices.find((device) => device.id === selected)
  const visibleEvents = useMemo(() => events.filter((event) => `${event.type} ${JSON.stringify(event.payload ?? {})}`.toLowerCase().includes(filter.toLowerCase())), [events, filter])

  return <section style={{ padding: '1.5rem', color: '#e5eee9' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
      <div><h1 style={{ margin: 0 }}>Remote device diagnostics</h1><p style={{ color: '#9aa9a2' }}>Paired debug builds stream sanitized events over authenticated TLS.</p></div>
      <button className="admin-map-btn" onClick={async () => { try { const code = await api.createDiagnosticPairingCode(); setPairing(code); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Could not create code') } }}><KeyRound size={16}/> Generate pairing code</button>
    </header>
    {pairing && <div style={{ padding: 16, margin: '1rem 0', borderRadius: 12, background: '#15372d' }}>
      Pair in the Android GPS diagnostics screen within 5 minutes: <strong style={{ fontSize: 24, letterSpacing: 4 }}>{pairing.code}</strong>
      <button aria-label="Copy pairing code" onClick={() => void navigator.clipboard?.writeText(pairing.code)}><Copy size={15}/></button>
      <span style={{ marginLeft: 12, color: '#9aa9a2' }}>Expires {new Date(pairing.expires_at).toLocaleTimeString()}</span>
    </div>}
    {error && <p role="alert" style={{ color: '#ff8d8d' }}>{error}</p>}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(230px, 320px) 1fr', gap: 16 }}>
      <aside style={{ background: '#111d19', borderRadius: 14, padding: 14 }}>
        <h2 style={{ fontSize: 16 }}>Devices <button title="Refresh" onClick={() => void loadDevices()}><RefreshCw size={14}/></button></h2>
        {devices.length === 0 && <p style={{ color: '#9aa9a2' }}>No paired debug devices.</p>}
        {devices.map((device) => <button key={device.id} onClick={() => setSelected(device.id)} style={{ width: '100%', textAlign: 'left', padding: 12, marginBottom: 8, borderRadius: 10, border: selected === device.id ? '1px solid #10b981' : '1px solid #33413b', background: '#172822', color: 'inherit' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Circle size={10} fill={device.online ? '#10b981' : '#89928e'} color={device.online ? '#10b981' : '#89928e'}/><Smartphone size={16}/><strong>{device.name}</strong></span>
          <small style={{ display: 'block', color: '#9aa9a2', marginTop: 5 }}>{device.model ?? 'Android'} · {device.app_version ?? 'debug'} · {device.online ? 'Online' : 'Offline'}</small>
          <small style={{ color: '#78867f' }}>Seen {device.last_seen_at ? new Date(device.last_seen_at).toLocaleString() : 'never'}</small>
        </button>)}
      </aside>
      <main style={{ minWidth: 0, background: '#111d19', borderRadius: 14, padding: 16 }}>
        {!selectedDevice ? <div style={{ padding: 40, textAlign: 'center', color: '#9aa9a2' }}><Radio size={28}/><p>Select a paired device to inspect its timeline.</p></div> : <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div><h2 style={{ margin: 0 }}>{selectedDevice.name}</h2><small style={{ color: '#9aa9a2' }}>{selectedDevice.model} · Android {selectedDevice.android_version} · app {selectedDevice.app_version} · session {selectedDevice.session_id ?? 'not connected'}</small></div>
            <button title="Revoke diagnostic access" onClick={async () => { if (confirm('Disconnect and revoke this debug device?')) { await api.revokeDiagnosticDevice(selectedDevice.id); setSelected(null); await loadDevices() } }}><Trash2 size={16}/> Revoke</button>
          </div>
          {(() => {
            const lastFix = events.filter((event) => event.type === 'gps.fix').at(-1)
            const staleFix = selectedDevice.online && (!lastFix || Date.now() - new Date(lastFix.occurred_at).getTime() > 60_000)
            return staleFix ? <p role="status" style={{ padding: 10, color: '#ffe0a8', background: '#49351b', borderRadius: 8 }}>GPS warning: no fix diagnostic has arrived in the last 60 seconds.</p> : null
          })()}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '1rem 0' }}><Activity size={17}/><span>{selectedDevice.online ? 'Device heartbeat is current' : 'Device heartbeat is stale'}</span><label style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><Search size={16}/><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter event history" /></label></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {([['snapshot', 'Request snapshot'], ['backend_health', 'Check backend health'], ['permission_snapshot', 'Check permissions'], ['reverb_check', 'Check Reverb']] as const).map(([command, label]) => <button key={command} onClick={async () => { try { await api.sendDiagnosticCommand(selectedDevice.id, command); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Command could not be sent') } }}>{label}</button>)}
            <small style={{ alignSelf: 'center', color: '#9aa9a2' }}>GPS sharing start/stop remains a visible action on the phone.</small>
          </div>
          <div style={{ maxHeight: '65vh', overflow: 'auto' }}>
            {visibleEvents.length === 0 ? <p style={{ color: '#9aa9a2' }}>Waiting for diagnostic events. The device reports coordinates only when coordinate consent is enabled.</p> : visibleEvents.slice().reverse().map((event) => <article key={event.id} style={{ borderTop: '1px solid #293730', padding: '10px 4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><strong>{event.type}{Number(event.payload?.status) >= 400 ? <span style={{ color: '#ff9292', marginLeft: 8 }}>HTTP failure {String(event.payload?.status)}</span> : event.type.includes('failed') || event.type.includes('timeout') ? <span style={{ color: '#ff9292', marginLeft: 8 }}>Warning</span> : null}</strong><time style={{ color: '#9aa9a2', whiteSpace: 'nowrap' }}>{new Date(event.occurred_at).toLocaleString()}</time></div>
              {event.payload && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#b9c8c0', fontSize: 12, marginBottom: 4 }}>{JSON.stringify(event.payload, null, 2)}</pre>}
              <small style={{ color: '#78867f' }}>Session {event.session_id}</small>
            </article>)}
          </div>
        </>}
      </main>
    </div>
  </section>
}
