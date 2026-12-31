enum MapLayerId {
  osmStreets,
  satelliteHybrid,
  cartoVoyager,
  googleRoadmap,
  googleHybrid,
}

class MapLayerSpec {
  const MapLayerSpec({
    required this.id,
    required this.name,
    required this.description,
    required this.tileUrls,
    this.subdomains = const [],
    this.maxZoom = 19,
  });

  final MapLayerId id;
  final String name;
  final String description;
  final List<String> tileUrls;
  final List<String> subdomains;
  final double maxZoom;
}

const List<MapLayerSpec> kMapLayers = [
  MapLayerSpec(
    id: MapLayerId.googleRoadmap,
    name: 'Google Maps Streets',
    description: 'Standard street and transit view',
    tileUrls: ['https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}'],
    maxZoom: 20,
  ),
  MapLayerSpec(
    id: MapLayerId.satelliteHybrid,
    name: 'Satellite Hybrid',
    description: 'High-res Esri imagery with roads & labels',
    tileUrls: [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    ],
    maxZoom: 19,
  ),
  MapLayerSpec(
    id: MapLayerId.osmStreets,
    name: 'OpenStreetMap',
    description: 'Community-maintained street map',
    tileUrls: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    maxZoom: 19,
  ),
  MapLayerSpec(
    id: MapLayerId.cartoVoyager,
    name: 'Carto Voyager',
    description: 'Clean high-contrast road map',
    tileUrls: [
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
    ],
    subdomains: ['a', 'b', 'c', 'd'],
    maxZoom: 20,
  ),
  MapLayerSpec(
    id: MapLayerId.googleHybrid,
    name: 'Google Hybrid',
    description: 'Satellite imagery with street labels',
    tileUrls: ['https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'],
    maxZoom: 20,
  ),
];

MapLayerSpec findMapLayer(MapLayerId id) =>
    kMapLayers.firstWhere((l) => l.id == id, orElse: () => kMapLayers.first);
