import L from 'leaflet'

export type MapLayerId =
  | 'osm-streets'
  | 'satellite-hybrid'
  | 'carto-voyager'
  | 'google-roadmap'
  | 'google-satellite'
  | 'google-hybrid'
  | 'google-terrain'

export interface MapLayerConfig {
  id: MapLayerId
  name: string
  category: 'satellite' | 'streets' | 'google'
  description: string
  requiresGoogleKey: boolean
  badge?: string
}

export const MAP_LAYERS: MapLayerConfig[] = [
  {
    id: 'google-roadmap',
    name: 'Google Maps Streets',
    category: 'google',
    description: 'Standard Google Maps street and transit view',
    requiresGoogleKey: true,
    badge: 'Recommended',
  },
  {
    id: 'satellite-hybrid',
    name: 'Satellite Hybrid (OSM Roads)',
    category: 'satellite',
    description: 'High-res satellite imagery with crisp overlaid road network & street labels',
    requiresGoogleKey: false,
  },
  {
    id: 'osm-streets',
    name: 'OpenStreetMap Streets',
    category: 'streets',
    description: 'Standard community-maintained worldwide street map',
    requiresGoogleKey: false,
  },
  {
    id: 'carto-voyager',
    name: 'Carto Voyager',
    category: 'streets',
    description: 'Modern high-contrast street map with clean road styling',
    requiresGoogleKey: false,
  },
  {
    id: 'google-hybrid',
    name: 'Google Maps Hybrid',
    category: 'google',
    description: 'Official Google satellite imagery with road network & street labels',
    requiresGoogleKey: true,
    badge: 'Google',
  },
  {
    id: 'google-satellite',
    name: 'Google Maps Satellite',
    category: 'google',
    description: 'Pure Google satellite photography without labels',
    requiresGoogleKey: true,
    badge: 'Google',
  },
  {
    id: 'google-terrain',
    name: 'Google Maps Terrain',
    category: 'google',
    description: 'Google topographic relief map with elevation contours',
    requiresGoogleKey: true,
    badge: 'Google',
  },
]

const STORAGE_LAYER_KEY = 'vahanspot:map_layer'
const STORAGE_LAYER_EXPLICIT_KEY = 'vahanspot:map_layer_explicit'
const STORAGE_GOOGLE_KEY = 'vahanspot:google_maps_key'

export function getStoredGoogleApiKey(): string {
  const environmentKey = getEnvironmentGoogleApiKey()
  if (environmentKey) return environmentKey
  try {
    const local = localStorage.getItem(STORAGE_GOOGLE_KEY)?.trim()
    if (local) return local
  } catch {
    // ignore
  }
  return ''
}

export function getEnvironmentGoogleApiKey(): string {
  return (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || ''
}

export function setStoredGoogleApiKey(key: string): void {
  try {
    const trimmed = key.trim()
    if (trimmed) {
      localStorage.setItem(STORAGE_GOOGLE_KEY, trimmed)
    } else {
      localStorage.removeItem(STORAGE_GOOGLE_KEY)
    }
  } catch {
    // ignore
  }
}

export function getStoredMapLayer(): MapLayerId {
  try {
    const explicitlySelected = localStorage.getItem(STORAGE_LAYER_EXPLICIT_KEY) === 'true'
    const stored = localStorage.getItem(STORAGE_LAYER_KEY) as MapLayerId | null
    if (explicitlySelected && stored && MAP_LAYERS.some((layer) => layer.id === stored)) {
      const isGoogle = stored.startsWith('google-')
      if (!isGoogle || getStoredGoogleApiKey()) {
        return stored
      }
    }
  } catch {
    // ignore
  }
  return 'google-roadmap'
}

export function setStoredMapLayer(layerId: MapLayerId): void {
  try {
    localStorage.setItem(STORAGE_LAYER_KEY, layerId)
    localStorage.setItem(STORAGE_LAYER_EXPLICIT_KEY, 'true')
  } catch {
    // ignore
  }
}

export async function prepareGoogleMapsLayer(): Promise<void> {
  return Promise.resolve()
}

/**
 * Creates the Leaflet Layer instance for the requested layer ID.
 */
export function createMapLayerInstance(layerId: MapLayerId): L.Layer {
  switch (layerId) {
    case 'satellite-hybrid': {
      // 1. Base ESRI World Imagery (High-res satellite)
      const satellite = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution:
            '&copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics',
          maxZoom: 19,
          keepBuffer: 6,
          updateWhenIdle: false,
          updateWhenZooming: false,
        },
      )

      // 2. Clear Road Network Overlay (Transportation)
      const roads = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Roads &copy; Esri',
          maxZoom: 19,
          keepBuffer: 6,
          opacity: 0.95,
          zIndex: 5,
        },
      )

      // 3. Clear Street Names & City Labels Overlay
      const labels = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Labels &copy; Esri',
          maxZoom: 19,
          keepBuffer: 6,
          zIndex: 6,
        },
      )

      return L.layerGroup([satellite, roads, labels])
    }

    case 'carto-voyager': {
      return L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
        {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
          subdomains: 'abcd',
          maxZoom: 20,
          keepBuffer: 6,
          updateWhenIdle: false,
          updateWhenZooming: false,
        },
      )
    }

    case 'google-roadmap': {
      return L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
        attribution: '&copy; Google Maps',
        maxZoom: 20,
      })
    }

    case 'google-satellite': {
      return L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        attribution: '&copy; Google Maps',
        maxZoom: 20,
      })
    }

    case 'google-hybrid': {
      return L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        attribution: '&copy; Google Maps',
        maxZoom: 20,
      })
    }

    case 'google-terrain': {
      return L.tileLayer('https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}', {
        attribution: '&copy; Google Maps',
        maxZoom: 20,
      })
    }

    case 'osm-streets':
    default: {
      return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
        keepBuffer: 6,
        updateWhenIdle: false,
        updateWhenZooming: false,
      })
    }
  }
}
