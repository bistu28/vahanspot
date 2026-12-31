/**
 * Background Keepalive utilities for mobile browsers (iOS Safari & Android Chrome)
 * - WakeLock API: keeps screen awake during active GPS tracking
 * - Silent Audio loop: keeps iOS Safari background execution active when screen turns off
 * - Background Web Worker: unthrottled timer ticks even when the main thread is backgrounded
 */

let wakeLockSentinel: WakeLockSentinel | null = null
let silentAudioElement: HTMLAudioElement | null = null
let backgroundWorker: Worker | null = null

// Minimal silent 1-second WAV audio data URI
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

export async function requestWakeLock(): Promise<void> {
  if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
    try {
      if (!wakeLockSentinel || wakeLockSentinel.released) {
        wakeLockSentinel = await navigator.wakeLock.request('screen')
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null
        })
      }
    } catch {
      // Wake lock request failed (e.g., low battery mode)
    }
  }
}

export async function releaseWakeLock(): Promise<void> {
  if (wakeLockSentinel && !wakeLockSentinel.released) {
    try {
      await wakeLockSentinel.release()
    } catch {
      // ignore
    }
  }
  wakeLockSentinel = null
}

export function startSilentAudio(): void {
  try {
    if (!silentAudioElement && typeof Audio !== 'undefined') {
      silentAudioElement = new Audio(SILENT_WAV)
      silentAudioElement.loop = true
      silentAudioElement.volume = 0.01 // effectively silent
    }
    silentAudioElement?.play().catch(() => {
      // Autoplay might need user gesture; will start on next button click
    })
  } catch {
    // ignore
  }
}

export function stopSilentAudio(): void {
  try {
    if (silentAudioElement) {
      silentAudioElement.pause()
      silentAudioElement.currentTime = 0
    }
  } catch {
    // ignore
  }
}

export function startBackgroundWorker(onTick: () => void): () => void {
  stopBackgroundWorker()

  try {
    const workerScript = `
      let intervalId = null;
      self.onmessage = function(e) {
        if (e.data === 'start') {
          if (!intervalId) {
            intervalId = setInterval(function() {
              self.postMessage('tick');
            }, 1000);
          }
        } else if (e.data === 'stop') {
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
        }
      };
    `
    const blob = new Blob([workerScript], { type: 'application/javascript' })
    const workerUrl = URL.createObjectURL(blob)
    backgroundWorker = new Worker(workerUrl)

    backgroundWorker.onmessage = (event) => {
      if (event.data === 'tick') {
        onTick()
      }
    }

    backgroundWorker.postMessage('start')

    return () => {
      stopBackgroundWorker()
      URL.revokeObjectURL(workerUrl)
    }
  } catch {
    // Fallback to standard interval if Worker is not supported in environment
    const fallbackTimer = setInterval(onTick, 1000)
    return () => clearInterval(fallbackTimer)
  }
}

export function stopBackgroundWorker(): void {
  if (backgroundWorker) {
    try {
      backgroundWorker.postMessage('stop')
      backgroundWorker.terminate()
    } catch {
      // ignore
    }
    backgroundWorker = null
  }
}
