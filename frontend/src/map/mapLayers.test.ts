import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
const mockLocalStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, val: string) => store.set(key, String(val)),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
}

beforeAll(() => {
  if (typeof (globalThis as any).window === 'undefined') {
    ;(globalThis as any).window = {
      location: { href: '' },
      navigator: { userAgent: 'node' },
      screen: { deviceXDPI: 96, deviceYDPI: 96 },
      document: {
        createElement: () => ({ style: {} }),
        documentElement: { style: {} },
      },
      localStorage: mockLocalStorage,
    }
    ;(globalThis as any).document = (globalThis as any).window.document
  } else if (!(globalThis as any).window.screen) {
    ;(globalThis as any).window.screen = { deviceXDPI: 96, deviceYDPI: 96 }
  }
  ;(globalThis as any).localStorage = mockLocalStorage
})

afterAll(() => {
  vi.unstubAllEnvs()
})

describe('mapLayers', () => {
  let mapLayers: typeof import('./mapLayers')

  beforeEach(async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
    mockLocalStorage.clear()
    mapLayers = await import('./mapLayers')
  })

  it('lists expected map layer options including Satellite Hybrid and Google Maps', () => {
    const layerIds = mapLayers.MAP_LAYERS.map((l) => l.id)
    expect(layerIds).toContain('satellite-hybrid')
    expect(layerIds).toContain('osm-streets')
    expect(layerIds).toContain('carto-voyager')
    expect(layerIds).toContain('google-hybrid')
    expect(layerIds).toContain('google-roadmap')
    expect(layerIds).toContain('google-satellite')
  })

  it('stores and retrieves user selected layer preference', () => {
    mapLayers.setStoredMapLayer('carto-voyager')
    expect(mapLayers.getStoredMapLayer()).toBe('carto-voyager')
  })

  it('stores and retrieves Google Maps API key', () => {
    mapLayers.setStoredGoogleApiKey('AIzaSyD-dummy-key-12345')
    expect(mapLayers.getStoredGoogleApiKey()).toBe('AIzaSyD-dummy-key-12345')

    mapLayers.setStoredGoogleApiKey('')
    expect(mapLayers.getStoredGoogleApiKey()).toBe('')
  })
})
