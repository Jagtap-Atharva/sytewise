import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const COLORS = { match: '#ffd9a0', likely: '#c99a5c', probable: '#9a8463', unknown: '#55545c', no: '#1b1b1e' };
export const OVERVIEW = { center: [73.8567, 18.5204], zoom: 12.8, pitch: 50, bearing: 0 };

const stateColor = (fallback) => ['case',
  ['boolean', ['feature-state', 'sel'], false], '#ffffff',
  ['match', ['feature-state', 'st'], 'match', COLORS.match, 'likely', COLORS.likely, 'probable', COLORS.probable, 'unknown', COLORS.unknown, 'no', COLORS.no, fallback]];

export const PUNE_LOCALITIES_GEO = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: 'Kharadi' }, geometry: { type: 'Point', coordinates: [73.9450, 18.5525] } },
    { type: 'Feature', properties: { name: 'Koregaon Park' }, geometry: { type: 'Point', coordinates: [73.8950, 18.5360] } },
    { type: 'Feature', properties: { name: 'Kalyani Nagar' }, geometry: { type: 'Point', coordinates: [73.9050, 18.5470] } },
    { type: 'Feature', properties: { name: 'Viman Nagar' }, geometry: { type: 'Point', coordinates: [73.9140, 18.5670] } },
    { type: 'Feature', properties: { name: 'Hadapsar' }, geometry: { type: 'Point', coordinates: [73.9280, 18.5020] } },
    { type: 'Feature', properties: { name: 'Magarpatta' }, geometry: { type: 'Point', coordinates: [73.9280, 18.5150] } },
    { type: 'Feature', properties: { name: 'Baner' }, geometry: { type: 'Point', coordinates: [73.7850, 18.5590] } },
    { type: 'Feature', properties: { name: 'Balewadi' }, geometry: { type: 'Point', coordinates: [73.7720, 18.5750] } },
    { type: 'Feature', properties: { name: 'Aundh' }, geometry: { type: 'Point', coordinates: [73.8080, 18.5600] } },
    { type: 'Feature', properties: { name: 'Kothrud' }, geometry: { type: 'Point', coordinates: [73.8050, 18.5070] } },
    { type: 'Feature', properties: { name: 'Hinjewadi' }, geometry: { type: 'Point', coordinates: [73.7380, 18.5910] } },
    { type: 'Feature', properties: { name: 'Wakad' }, geometry: { type: 'Point', coordinates: [73.7650, 18.5980] } },
    { type: 'Feature', properties: { name: 'Pimpri-Chinchwad' }, geometry: { type: 'Point', coordinates: [73.8050, 18.6270] } },
    { type: 'Feature', properties: { name: 'Pimple Saudagar' }, geometry: { type: 'Point', coordinates: [73.7920, 18.5980] } },
    { type: 'Feature', properties: { name: 'Shivajinagar' }, geometry: { type: 'Point', coordinates: [73.8520, 18.5310] } },
    { type: 'Feature', properties: { name: 'Deccan Gymkhana' }, geometry: { type: 'Point', coordinates: [73.8420, 18.5160] } },
    { type: 'Feature', properties: { name: 'Camp' }, geometry: { type: 'Point', coordinates: [73.8820, 18.5120] } },
    { type: 'Feature', properties: { name: 'Yerawada' }, geometry: { type: 'Point', coordinates: [73.8850, 18.5520] } },
    { type: 'Feature', properties: { name: 'Wagholi' }, geometry: { type: 'Point', coordinates: [73.9850, 18.5800] } },
    { type: 'Feature', properties: { name: 'Bavdhan' }, geometry: { type: 'Point', coordinates: [73.7750, 18.5150] } },
    { type: 'Feature', properties: { name: 'Pashan' }, geometry: { type: 'Point', coordinates: [73.7920, 18.5380] } },
    { type: 'Feature', properties: { name: 'Katraj' }, geometry: { type: 'Point', coordinates: [73.8580, 18.4550] } },
    { type: 'Feature', properties: { name: 'Kondhwa' }, geometry: { type: 'Point', coordinates: [73.8920, 18.4750] } },
    { type: 'Feature', properties: { name: 'NIBM' }, geometry: { type: 'Point', coordinates: [73.9050, 18.4780] } },
    { type: 'Feature', properties: { name: 'Warje' }, geometry: { type: 'Point', coordinates: [73.7950, 18.4850] } },
    { type: 'Feature', properties: { name: 'Karve Nagar' }, geometry: { type: 'Point', coordinates: [73.8180, 18.4920] } },
    { type: 'Feature', properties: { name: 'Sinhagad Road' }, geometry: { type: 'Point', coordinates: [73.8250, 18.4780] } },
    { type: 'Feature', properties: { name: 'Dhanori' }, geometry: { type: 'Point', coordinates: [73.8890, 18.5860] } },
    { type: 'Feature', properties: { name: 'Lohegaon' }, geometry: { type: 'Point', coordinates: [73.9180, 18.6010] } },
    { type: 'Feature', properties: { name: 'Chakan' }, geometry: { type: 'Point', coordinates: [73.8560, 18.7580] } },
    { type: 'Feature', properties: { name: 'Bhosari' }, geometry: { type: 'Point', coordinates: [73.8420, 18.6250] } },
  ]
};

export function createMap(container, { mobile }) {
  const map = new maplibregl.Map({
    container,
    antialias: true,
    preserveDrawingBuffer: true,
    attributionControl: { compact: true },
    center: mobile ? OVERVIEW.center : [78.5, 22.5],
    zoom: mobile ? 11.6 : 2.2,
    pitch: mobile ? 45 : 0,
    bearing: 0,
    maxPitch: 70,
    dragRotate: false,      // north stays up, like Google Maps
    pitchWithRotate: false,
    touchPitch: false,
    style: {
      version: 8,
      projection: { type: 'globe' },
      glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
      sky: { 'sky-color': '#cfe5fc', 'horizon-color': '#eff5fb', 'fog-color': '#f5f3ef', 'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.2, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0] },
      sources: {
        osm: {
          type: 'raster',
          tileSize: 256,
          maxzoom: 19,
          attribution: '© OpenStreetMap contributors',
          tiles: [
            'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
          ],
        },
        sat: { type: 'raster', tileSize: 256, maxzoom: 18, attribution: 'Imagery © Esri',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] },
        omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap contributors · OpenFreeMap' },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#f5f3ef' } },
        { id: 'base-osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 1 } },
        { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' }, paint: { 'raster-brightness-max': 0.35, 'raster-saturation': -0.75, 'raster-contrast': 0.15 } },
        { id: 'roads', type: 'line', source: 'omt', 'source-layer': 'transportation', layout: { visibility: 'none' },
          filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
          paint: { 'line-color': '#ffcf8a', 'line-opacity': 0.2, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 2.5], 'line-blur': 1 } },
        { id: 'city', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 12,
          paint: { 'fill-extrusion-color': '#e5e2dc', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.65,
            'fill-extrusion-vertical-gradient': true } },
      ],
    },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 90 }), 'bottom-right');
  return map;
}

export function addSocietyLayers(map) {
  map.addSource('localities', { type: 'geojson', data: PUNE_LOCALITIES_GEO });

  // Prominent Pune Localities (Kharadi, Kothrud, Viman Nagar, Hinjewadi, Hadapsar, etc.)
  map.addLayer({
    id: 'localities-label',
    type: 'symbol',
    source: 'localities',
    minzoom: 9.5,
    maxzoom: 16,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 14, 14],
      'text-transform': 'uppercase',
      'text-letter-spacing': 0.1,
      'text-allow-overlap': false,
    },
    paint: {
      'text-color': '#1f2937',
      'text-halo-color': 'rgba(255,255,255,0.95)',
      'text-halo-width': 2,
    },
  });
}

// Legacy no-op exports kept for API compatibility
export function startPulse() {}
export function setStates() {}

export function setSelected(map, sid, prev) {
  if (prev) for (const src of ['shapes', 'pts']) map.setFeatureState({ source: src, id: prev }, { sel: false });
  if (sid) for (const src of ['shapes', 'pts']) map.setFeatureState({ source: src, id: sid }, { sel: true });
}

// ---------- Streets view: day and dark street map with road and area names, from OpenFreeMap vector tiles ----------
const ROAD_W = (major, minor) => ['interpolate', ['exponential', 1.45], ['zoom'],
  10, ['match', ['get', 'class'], ['motorway', 'trunk'], major * 0.55, ['primary', 'secondary'], minor * 0.45, 0.8],
  13, ['match', ['get', 'class'], ['motorway', 'trunk'], major * 1.8, ['primary', 'secondary'], minor * 1.5, ['tertiary'], 2.4, 1.6],
  17, ['match', ['get', 'class'], ['motorway', 'trunk'], major * 5.2, ['primary', 'secondary'], minor * 4.8, ['tertiary', 'minor'], 9, 6]];

const STREET_LAYERS = [
  { id: 'st-bg', type: 'background', paint: { 'background-color': '#202124' } },
  { id: 'st-landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
    filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'education', 'hospital']]],
    paint: { 'fill-color': '#232428', 'fill-opacity': 0.3 } },
  { id: 'st-green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland']]], paint: { 'fill-color': '#1f2a22', 'fill-opacity': 0.8 } },
  { id: 'st-park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#22311f', 'fill-opacity': 0.9 } },
  { id: 'st-water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#15233a' } },
  { id: 'st-waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
    paint: { 'line-color': '#15233a', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 4, 17, 10] } },
  { id: 'st-casing', type: 'line', source: 'omt', 'source-layer': 'transportation',
    filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']]],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0f0f11', 'line-width': ROAD_W(5.8, 4.8), 'line-gap-width': 0 } },
  { id: 'st-road', type: 'line', source: 'omt', 'source-layer': 'transportation',
    filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#a08a66', ['primary', 'secondary'], '#646a75', ['tertiary'], '#4d5159', '#3d4047'], 'line-width': ROAD_W(4.6, 3.6) } },
  { id: 'st-rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'],
    paint: { 'line-color': '#5b5b66', 'line-width': 1.2, 'line-dasharray': [3, 2] } },
];
// Names: shown in both views so people can tell which road is which.
const LABEL_LAYERS = [
  { id: 'lbl-road', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 11.5,
    filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
    layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 10, 17, 13], 'text-letter-spacing': 0.04, 'text-max-angle': 30 },
    paint: { 'text-color': '#4d5156', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } },
  { id: 'lbl-place', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 7,
    filter: ['in', ['get', 'class'], ['literal', ['country', 'state', 'province', 'city', 'town', 'suburb', 'neighbourhood', 'quarter', 'village']]],
    layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Bold'],
      'text-size': ['match', ['get', 'class'], 'country', 18, 'state', 15, ['city', 'town'], 14, 11.5], 'text-transform': 'uppercase', 'text-letter-spacing': 0.1 },
    paint: { 'text-color': '#33373b', 'text-halo-color': 'rgba(255,255,255,.95)', 'text-halo-width': 1.6 } },
  { id: 'lbl-metro', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 12.5,
    filter: ['in', ['get', 'class'], ['literal', ['railway']]],
    layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 0.8] },
    paint: { 'text-color': '#1a73e8', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } },
];

export function addBaseLayers(map) {
  for (const l of STREET_LAYERS) {
    map.addLayer({ ...l, layout: { ...(l.layout || {}), visibility: 'visible' } }, 'city');
  }
  for (const l of LABEL_LAYERS) map.addLayer(l); // above everything, including societies
}

// Building colours per base map. Light needs darker "match" colours and pale "no" colours.
const PALETTES = {
  night: { match: '#ffd9a0', likely: '#c99a5c', probable: '#9a8463', unknown: '#55545c', no: '#1b1b1e', sel: '#ffffff', city: '#17171a', label: '#f2f0ec', halo: 'rgba(0,0,0,.85)' },
  'satellite-light': { match: '#d96b14', likely: '#e8902d', probable: '#f0b26b', unknown: '#9e9b94', no: '#e2dfd8', sel: '#1a73e8', city: '#f1efe9', label: '#202124', halo: 'rgba(255,255,255,.95)' },
  streets: { match: '#ffd9a0', likely: '#c99a5c', probable: '#9a8463', unknown: '#5d5c64', no: '#2c2d31', sel: '#ffffff', city: '#2a2b30', label: '#f2f0ec', halo: 'rgba(0,0,0,.85)' },
  light: { match: '#d96b14', likely: '#e8902d', probable: '#f0b26b', unknown: '#9e9b94', no: '#e2dfd8', sel: '#1a73e8', city: '#e5e2dc', label: '#202124', halo: 'rgba(255,255,255,.95)' },
};
const LIGHT = { // Google-like day map matching user preference
  'st-bg': { 'background-color': '#f5f3ef' },
  'st-landuse': { 'fill-color': '#f0eeea', 'fill-opacity': 0.6 },
  'st-green': { 'fill-color': '#d8ead2', 'fill-opacity': 0.88 },
  'st-park': { 'fill-color': '#cbe6c4', 'fill-opacity': 0.95 },
  'st-water': { 'fill-color': '#7dbdfa' },
  'st-waterway': { 'line-color': '#7dbdfa' },
  'st-casing': { 'line-color': '#cfccc5' },
  'st-road': { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#fed776', ['primary', 'secondary'], '#ffffff', '#ffffff'] },
  'st-rail': { 'line-color': '#b0aeb8' },
  'lbl-road': { 'text-color': '#4d5156', 'text-halo-color': '#ffffff' },
  'lbl-place': { 'text-color': '#33373b', 'text-halo-color': '#ffffff' },
  'lbl-metro': { 'text-color': '#1a73e8', 'text-halo-color': '#ffffff' },
};
const DARK = {
  'st-bg': { 'background-color': '#202124' },
  'st-landuse': { 'fill-color': '#232428', 'fill-opacity': 0.3 },
  'st-green': { 'fill-color': '#1f2a22', 'fill-opacity': 0.8 },
  'st-park': { 'fill-color': '#22311f', 'fill-opacity': 0.9 },
  'st-water': { 'fill-color': '#15233a' },
  'st-waterway': { 'line-color': '#15233a' },
  'st-casing': { 'line-color': '#0f0f11' },
  'st-road': { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#a08a66', ['primary', 'secondary'], '#646a75', ['tertiary'], '#4d5159', '#3d4047'] },
  'st-rail': { 'line-color': '#5b5b66' },
  'lbl-road': { 'text-color': '#e4dfd5', 'text-halo-color': 'rgba(0,0,0,.9)' },
  'lbl-place': { 'text-color': '#9d988e', 'text-halo-color': 'rgba(0,0,0,.85)' },
  'lbl-metro': { 'text-color': '#8fb4ff', 'text-halo-color': 'rgba(0,0,0,.85)' },
};

const colorBy = (c) => ['case', ['boolean', ['feature-state', 'sel'], false], c.sel,
  ['match', ['feature-state', 'st'], 'match', c.match, 'likely', c.likely, 'probable', c.probable, 'unknown', c.unknown, 'no', c.no, c.match]];

export const BASE_MODES = ['night', 'satellite-light', 'streets', 'light'];

export function setBaseMode(map, mode) {
  const isSatellite = mode === 'night' || mode === 'satellite-light';
  const isLightUi = mode === 'light' || mode === 'satellite-light';
  if (map.getLayer('base-osm')) {
    map.setLayoutProperty('base-osm', 'visibility', 'none');
  }
  for (const l of STREET_LAYERS) {
    if (map.getLayer(l.id)) map.setLayoutProperty(l.id, 'visibility', isSatellite ? 'none' : 'visible');
  }
  if (map.getLayer('sat')) {
    map.setLayoutProperty('sat', 'visibility', isSatellite ? 'visible' : 'none');
    if (mode === 'satellite-light') {
      map.setPaintProperty('sat', 'raster-brightness-min', 0.04);
      map.setPaintProperty('sat', 'raster-brightness-max', 1.0);
      map.setPaintProperty('sat', 'raster-saturation', 0.05);
      map.setPaintProperty('sat', 'raster-contrast', 0.06);
    } else if (mode === 'night') {
      map.setPaintProperty('sat', 'raster-brightness-min', 0);
      map.setPaintProperty('sat', 'raster-brightness-max', 0.35);
      map.setPaintProperty('sat', 'raster-saturation', -0.75);
      map.setPaintProperty('sat', 'raster-contrast', 0.15);
    }
  }
  if (map.getLayer('roads')) {
    map.setLayoutProperty('roads', 'visibility', isSatellite ? 'visible' : 'none');
    map.setPaintProperty('roads', 'line-color', mode === 'satellite-light' ? '#ffffff' : '#ffcf8a');
    map.setPaintProperty('roads', 'line-opacity', mode === 'satellite-light' ? 0.32 : 0.2);
  }
  if (map.getLayer('lbl-metro')) map.setLayoutProperty('lbl-metro', 'visibility', isSatellite ? 'none' : 'visible');

  for (const [id, props] of Object.entries(isLightUi ? LIGHT : DARK)) {
    for (const [k, v] of Object.entries(props)) {
      if (map.getLayer(id)) map.setPaintProperty(id, k, v);
    }
  }

  const c = PALETTES[mode] || PALETTES.light;
  if (map.getLayer('city')) {
    map.setPaintProperty('city', 'fill-extrusion-color', c.city);
    map.setPaintProperty('city', 'fill-extrusion-opacity', mode === 'satellite-light' ? 0.55 : isLightUi ? 0.65 : 0.85);
  }
  if (map.getLayer('localities-label')) {
    map.setPaintProperty('localities-label', 'text-color', isLightUi ? '#111215' : '#f2f0ec');
    map.setPaintProperty('localities-label', 'text-halo-color', isLightUi ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.9)');
  }
  if (map.getLayer('uc-label')) {
    map.setPaintProperty('uc-label', 'text-color', isLightUi ? '#92400e' : '#fbbf24');
    map.setPaintProperty('uc-label', 'text-halo-color', isLightUi ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,42,0.92)');
  }
  map.setSky(isLightUi
    ? { 'sky-color': '#cfe5fc', 'horizon-color': '#eff5fb', 'fog-color': '#f5f3ef', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.2, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0] }
    : { 'sky-color': '#07080b', 'horizon-color': '#1a1712', 'fog-color': '#07080b', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.2, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0] });
}

export function setHighlights(map, { labels = true } = {}) {
  const vis = labels ? 'visible' : 'none';
  for (const id of ['localities-label', 'lbl-road', 'lbl-place', 'lbl-metro']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

export function addConstructionLayers(map) {
  if (!map || map.getSource('ongoing-construction-src')) return;
  map.addSource('ongoing-construction-src', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] }
  });
  map.addLayer({
    id: 'uc-halo',
    type: 'circle',
    source: 'ongoing-construction-src',
    layout: { visibility: 'none' },
    paint: {
      'circle-color': ['case', ['==', ['get', 'sourceKind'], 'osm'], '#0ea5e9', '#f59e0b'],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 7, 14, 13, 17, 18],
      'circle-opacity': 0.28
    }
  });
  map.addLayer({
    id: 'uc-pin',
    type: 'circle',
    source: 'ongoing-construction-src',
    layout: { visibility: 'none' },
    paint: {
      'circle-color': ['case', ['==', ['get', 'sourceKind'], 'osm'], '#0284c7', '#f59e0b'],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 6.5, 17, 9],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.8
    }
  });
  map.addLayer({
    id: 'uc-label',
    type: 'symbol',
    source: 'ongoing-construction-src',
    minzoom: 12.2,
    layout: {
      visibility: 'none',
      'text-field': ['concat', '🚧 ', ['get', 'name']],
      'text-font': ['Noto Sans Bold'],
      'text-size': 11,
      'text-offset': [0, -1.4],
      'text-optional': true
    },
    paint: {
      'text-color': '#fbbf24',
      'text-halo-color': 'rgba(15, 23, 42, 0.92)',
      'text-halo-width': 1.5
    }
  });
}

export function setConstructionData(map, items = []) {
  const src = map?.getSource('ongoing-construction-src');
  if (!src) return;
  src.setData({
    type: 'FeatureCollection',
    features: items.map((it) => ({
      type: 'Feature',
      properties: {
        id: it.id,
        name: it.name,
        developer: it.developer || '',
        locality: it.locality || '',
        status: it.status || 'Under Construction',
        kind: it.kind || 'apartment',
        possession: it.possession || '',
        reraId: it.reraId || '',
        acres: it.acres ?? '',
        towers: it.towers ?? '',
        units: it.units ?? '',
        configText: it.configText || '',
        priceMin: it.priceMin ?? '',
        priceMax: it.priceMax ?? '',
        psfNow: it.psfNow ?? '',
        brochureUrl: it.brochureUrl || '',
        url: it.url || '',
        source: it.source || '',
        sourceKind: it.reraId ? 'rera' : 'osm'
      },
      geometry: { type: 'Point', coordinates: [it.lng, it.lat] }
    }))
  });
}

export function setConstructionVisible(map, visible) {
  if (!map) return;
  const vis = visible ? 'visible' : 'none';
  for (const id of ['uc-halo', 'uc-pin', 'uc-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}
