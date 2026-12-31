import Echo from 'laravel-echo'
import Pusher from 'pusher-js'
import { getStoredToken } from '../api/client'

declare global {
  interface Window {
    Pusher: typeof Pusher
  }
}

window.Pusher = Pusher

let echoInstance: Echo<'reverb'> | null = null

export function getEchoInstance(): Echo<'reverb'> | null {
  const reverbKey = import.meta.env.VITE_REVERB_APP_KEY
  if (!reverbKey) return null

  if (!echoInstance) {
    const wsPort = Number(import.meta.env.VITE_REVERB_PORT ?? 443)
    const isHttps = (import.meta.env.VITE_REVERB_SCHEME ?? 'https') === 'https'

    echoInstance = new Echo({
      broadcaster: 'reverb',
      key: reverbKey,
      wsHost: import.meta.env.VITE_REVERB_HOST ?? window.location.hostname,
      wsPort: wsPort,
      wssPort: wsPort,
      forceTLS: isHttps,
      enabledTransports: ['ws', 'wss'],
      channelAuthorization: {
        endpoint: `${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')}/api/v1/admin/diagnostics/broadcast-auth`,
        customHandler: (params, callback) => {
          const token = getStoredToken()
          void fetch(`${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')}/api/v1/admin/diagnostics/broadcast-auth`, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            credentials: 'include',
            body: JSON.stringify({ socket_id: params.socketId, channel_name: params.channelName }),
          }).then(async (response) => {
            const data = await response.json()
            if (!response.ok) throw new Error(data.message ?? `Channel authorization failed (${response.status})`)
            callback(null, data)
          }).catch((error: Error) => callback(error, { auth: '' }))
        },
      },
    })
  }

  return echoInstance
}
