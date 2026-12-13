/**
 * Google Maps-Style Plot Measurement & Land Drawing Engine
 * Interacts with MapLibre GL instance:
 * - Click to add plot vertices with live rubberband line
 * - Live edge distance labels (metres & feet)
 * - Click start point or double-click to close polygon
 * - Draggable vertices to refine plot boundaries
 * - Geodesic area calculation (Sq M, Sq Ft, Gunthas, Acres)
 * - 3D Massing Extrusion preview on map
 */

import { calculateFeasibility } from './plot_intelligence.js';
import { computeInwardSetbackPolygon } from './plot_geometry.js';
import planningMasterGeoJson from './data/pune_planning_master.json';

let _bimModulePromise = null;
let _bimMod = null;
async function loadBim3DModule() {
  if (!_bimModulePromise) {
    _bimModulePromise = import('./map_3d_model.js').then((mod) => {
      _bimMod = mod;
      return mod;
    });
  }
  return _bimModulePromise;
}

const M_PER_DEG_LAT = 111320.0;
function mPerDegLng(lat) {
  return M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

export function calcDistance(p1, p2) {
  const avgLat = (p1[1] + p2[1]) / 2;
  const dx = (p2[0] - p1[0]) * mPerDegLng(avgLat);
  const dy = (p2[1] - p1[1]) * M_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

export function calcPlotOrientation(pts) {
  if (!pts || pts.length < 2) return 0;
  let maxLen = 0;
  let bestAngle = 0;
  const avgLat = pts[0][1];
  const kLng = mPerDegLng(avgLat);
  const kLat = M_PER_DEG_LAT;

  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const dx = (p2[0] - p1[0]) * kLng;
    const dy = (p2[1] - p1[1]) * kLat;
    const len = Math.hypot(dx, dy);
    if (len > maxLen) {
      maxLen = len;
      bestAngle = Math.atan2(dy, dx);
    }
  }
  return bestAngle;
}

export function calcPerimeter(pts) {
  if (pts.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += calcDistance(pts[i], pts[i + 1]);
  }
  if (pts.length >= 3 && (pts[0][0] !== pts.at(-1)[0] || pts[0][1] !== pts.at(-1)[1])) {
    total += calcDistance(pts.at(-1), pts[0]);
  }
  return total;
}

export function calcPolygonArea(pts) {
  if (pts.length < 3) return 0;
  const ring = [...pts];
  if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) {
    ring.push(ring[0]);
  }
  const avgLat = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
  const k = mPerDegLng(avgLat);
  let area = 0.0;
  for (let i = 0; i < ring.length - 1; i++) {
    const x1 = ring[i][0] * k;
    const y1 = ring[i][1] * M_PER_DEG_LAT;
    const x2 = ring[i + 1][0] * k;
    const y2 = ring[i + 1][1] * M_PER_DEG_LAT;
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2.0;
}

export function calcCentroid(pts) {
  if (!pts.length) return [0, 0];
  const l = pts.length;
  const sum = pts.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / l, sum[1] / l];
}

export class PlotMeasureEngine {
  constructor(map, { onChange, onComplete }) {
    this.map = map;
    this.onChange = onChange || (() => {});
    this.onComplete = onComplete || (() => {});
    this.points = [];
    this.isClosed = false;
    this.isActive = false;
    this.hoverPos = null;
    this.draggedIndex = null;
    this.isFallbackRect = false;
    this.bimLayer = null;

    this.initLayers();
    this.bindEvents();
  }

  initLayers() {
    const map = this.map;
    // Measurement Poly Fill & Line
    if (!map.getSource('plot-measure-poly')) {
      map.addSource('plot-measure-poly', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-measure-fill',
        type: 'fill',
        source: 'plot-measure-poly',
        paint: {
          'fill-color': '#ffaa00',
          'fill-opacity': 0.22,
        }
      });
      map.addLayer({
        id: 'plot-measure-line',
        type: 'line',
        source: 'plot-measure-poly',
        paint: {
          'line-color': '#ffaa00',
          'line-width': 2.5,
          'line-dasharray': [1, 0]
        }
      });
    }

    // Measurement Points (Vertices)
    if (!map.getSource('plot-measure-pts')) {
      map.addSource('plot-measure-pts', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-measure-pts',
        type: 'circle',
        source: 'plot-measure-pts',
        paint: {
          'circle-radius': ['case', ['get', 'isStart'], 9, 6.5],
          'circle-color': ['case', ['get', 'isStart'], '#00f0ff', '#ffffff'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffaa00',
        }
      });
    }

    // Edge Measurement Distance Labels
    if (!map.getSource('plot-measure-labels')) {
      map.addSource('plot-measure-labels', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-measure-labels',
        type: 'symbol',
        source: 'plot-measure-labels',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 0.6],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#111116',
          'text-halo-width': 2.0,
        }
      });
    }

    // 3D Massing Extrusion Layer (Glass Facade + Floor Slabs)
    if (!map.getSource('plot-3d-massing-src')) {
      map.addSource('plot-3d-massing-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-3d-massing-layer',
        type: 'fill-extrusion',
        source: 'plot-3d-massing-src',
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'class'],
            'podium', '#0284c7',
            'floor-slab', '#ffffff',
            'roof-crown', '#eab308',
            '#f59e0b'
          ],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': ['coalesce', ['get', 'base_height'], 0],
          'fill-extrusion-opacity': 0.65,
          'fill-extrusion-vertical-gradient': true,
        }
      });
    }

    // UDCPR Setback Boundary Lines (Buildable Footprint)
    if (!map.getSource('plot-setback-src')) {
      map.addSource('plot-setback-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-setback-line',
        type: 'line',
        source: 'plot-setback-src',
        paint: {
          'line-color': '#00f0ff',
          'line-width': 1.8,
          'line-dasharray': [4, 2]
        }
      });
      map.addLayer({
        id: 'plot-setback-labels',
        type: 'symbol',
        source: 'plot-setback-src',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 10,
          'text-offset': [0, 0.6],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#00f0ff',
          'text-halo-color': '#0a101d',
          'text-halo-width': 2.0
        }
      });
    }

    // 10% Recreational Open Space (ROS) Green Area
    if (!map.getSource('plot-ros-src')) {
      map.addSource('plot-ros-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-ros-fill',
        type: 'fill',
        source: 'plot-ros-src',
        paint: {
          'fill-color': '#22c55e',
          'fill-opacity': 0.25
        }
      });
      map.addLayer({
        id: 'plot-ros-line',
        type: 'line',
        source: 'plot-ros-src',
        paint: {
          'line-color': '#22c55e',
          'line-width': 1.5,
          'line-dasharray': [2, 1]
        }
      });
      map.addLayer({
        id: 'plot-ros-labels',
        type: 'symbol',
        source: 'plot-ros-src',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9.5,
          'text-offset': [0, 0],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#22c55e',
          'text-halo-color': '#0a101d',
          'text-halo-width': 2.0
        }
      });
    }

    // Future Master DP Roads & Transit Corridors (PMC / PCMC / PMRDA 2025-2041)
    if (!map.getSource('plot-future-roads-src')) {
      const roadFeatures = (planningMasterGeoJson?.features || []).filter(
        (f) =>
          f.geometry?.type === 'LineString' &&
          (f.properties?.type === 'proposed_dp_road' ||
            f.properties?.type === 'ring_road' ||
            f.properties?.type === 'hcmtr' ||
            f.properties?.type === 'road_widening')
      );

      map.addSource('plot-future-roads-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: roadFeatures }
      });

      // Casing / Right-of-Way Buffer
      map.addLayer({
        id: 'plot-future-roads-casing',
        type: 'line',
        source: 'plot-future-roads-src',
        paint: {
          'line-color': [
            'match',
            ['get', 'type'],
            'ring_road', '#a855f7',
            'hcmtr', '#ec4899',
            '#f59e0b'
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4, 15, 12, 18, 22],
          'line-opacity': 0.18
        }
      });

      // Centerline Dashed Track
      map.addLayer({
        id: 'plot-future-roads-line',
        type: 'line',
        source: 'plot-future-roads-src',
        paint: {
          'line-color': [
            'match',
            ['get', 'type'],
            'ring_road', '#c084fc',
            'hcmtr', '#f472b6',
            '#ffaa00'
          ],
          'line-width': 2.4,
          'line-dasharray': [4, 2],
          'line-opacity': 0.95
        }
      });

      // Corridor Name & Width Labels
      map.addLayer({
        id: 'plot-future-roads-labels',
        type: 'symbol',
        source: 'plot-future-roads-src',
        minzoom: 12,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['concat', '🛣️ ', ['get', 'name'], ' (', ['get', 'sanctionedWidthM'], 'm DP)'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 10.5,
          'text-offset': [0, 0.7],
          'text-allow-overlap': false
        },
        paint: {
          'text-color': '#ffaa00',
          'text-halo-color': '#0a101d',
          'text-halo-width': 2.0
        }
      });
    }

    // Dynamic Distance Measurement Line to Nearest Future Road
    if (!map.getSource('plot-future-road-dist-src')) {
      map.addSource('plot-future-road-dist-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      map.addLayer({
        id: 'plot-future-road-dist-line',
        type: 'line',
        source: 'plot-future-road-dist-src',
        paint: {
          'line-color': '#f59e0b',
          'line-width': 2.0,
          'line-dasharray': [3, 2]
        }
      });

      map.addLayer({
        id: 'plot-future-road-dist-label',
        type: 'symbol',
        source: 'plot-future-road-dist-src',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-offset': [0, -0.6],
          'text-allow-overlap': true
        },
        paint: {
          'text-color': '#fef08a',
          'text-halo-color': '#090d16',
          'text-halo-width': 2.5
        }
      });
    }

    // 3D Context Overlays: AAI/UDCPR Height Ceiling Plane, 500m TOD Halo & Amenity Geodesic Arcs
    if (!map.getSource('plot-context-cap-src')) {
      map.addSource('plot-context-cap-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-context-cap-layer',
        type: 'fill-extrusion',
        source: 'plot-context-cap-src',
        paint: {
          'fill-extrusion-color': '#38bdf8',
          'fill-extrusion-height': ['get', 'capHeight'],
          'fill-extrusion-base': ['get', 'baseHeight'],
          'fill-extrusion-opacity': 0.16,
        }
      });
    }

    if (!map.getSource('plot-context-arcs-src')) {
      map.addSource('plot-context-arcs-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'plot-context-tod-ring',
        type: 'line',
        source: 'plot-context-arcs-src',
        filter: ['==', ['get', 'kind'], 'tod-ring'],
        paint: {
          'line-color': '#a855f7',
          'line-width': 2.0,
          'line-dasharray': [4, 3],
          'line-opacity': 0.78
        }
      });
      map.addLayer({
        id: 'plot-context-arc-line',
        type: 'line',
        source: 'plot-context-arcs-src',
        filter: ['==', ['get', 'kind'], 'amenity-arc'],
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#38bdf8'],
          'line-width': 1.8,
          'line-dasharray': [3, 2],
          'line-opacity': 0.85
        }
      });
      map.addLayer({
        id: 'plot-context-arc-label',
        type: 'symbol',
        source: 'plot-context-arcs-src',
        filter: ['==', ['get', 'kind'], 'amenity-label'],
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 10.5,
          'text-offset': [0, -0.5],
          'text-allow-overlap': true
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#0f172a',
          'text-halo-width': 2.0
        }
      });
    }
  }

  bindEvents() {
    this.onClickHandler = (e) => this.handleClick(e);
    this.onMouseMoveHandler = (e) => this.handleMouseMove(e);
    this.onMouseDownHandler = (e) => this.handleMouseDown(e);
    this.onMouseUpHandler = (e) => this.handleMouseUp(e);
  }

  start() {
    this.isActive = true;
    this.isClosed = false;
    this.points = [];
    this.hoverPos = null;
    this.map.getCanvas().style.cursor = 'crosshair';

    this.map.on('click', this.onClickHandler);
    this.map.on('mousemove', this.onMouseMoveHandler);
    this.map.on('mousedown', 'plot-measure-pts', this.onMouseDownHandler);
    this.map.on('mouseup', this.onMouseUpHandler);

    this.updateMapLayers();
    this.notify();
  }

  stop() {
    this.isActive = false;
    this.map.getCanvas().style.cursor = '';
    this.map.off('click', this.onClickHandler);
    this.map.off('mousemove', this.onMouseMoveHandler);
    this.map.off('mousedown', 'plot-measure-pts', this.onMouseDownHandler);
    this.map.off('mouseup', this.onMouseUpHandler);
  }

  clear() {
    this.points = [];
    this.isClosed = false;
    this.hoverPos = null;
    this.updateMapLayers();
    this.clear3DMassing();
    this.notify();
  }

  undo() {
    if (this.points.length > 0) {
      this.points.pop();
      this.isClosed = false;
      this.updateMapLayers();
      this.notify();
    }
  }

  closePolygon() {
    if (this.points.length >= 3) {
      this.isClosed = true;
      this.hoverPos = null;
      this.updateMapLayers();
      this.notify();
      this.onComplete(this.getPlotData());
    }
  }

  handleClick(e) {
    if (!this.isActive || this.draggedIndex !== null || this.bimLayer) return;
    const coords = [e.lngLat.lng, e.lngLat.lat];

    if (this.isClosed) {
      // User clicks after already closed: start fresh polygon
      this.points = [coords];
      this.isClosed = false;
      this.updateMapLayers();
      this.notify();
      return;
    }

    // Check if clicked close to the first point (snapping to close polygon)
    if (this.points.length >= 3) {
      const distToStart = calcDistance(coords, this.points[0]);
      if (distToStart < 25) { // within 25 metres
        this.closePolygon();
        return;
      }
    }

    this.points.push(coords);
    this.updateMapLayers();
    this.notify();
  }

  handleMouseMove(e) {
    if (!this.isActive) return;
    const coords = [e.lngLat.lng, e.lngLat.lat];

    if (this.draggedIndex !== null) {
      this.points[this.draggedIndex] = coords;
      this.updateMapLayers();
      this.notify();
      return;
    }

    if (this.points.length > 0 && !this.isClosed) {
      this.hoverPos = coords;
      this.updateMapLayers();
    }
  }

  handleMouseDown(e) {
    if (!this.isActive || !e.features || !e.features.length) return;
    const idx = e.features[0].properties.index;
    if (idx != null) {
      e.originalEvent.preventDefault();
      this.draggedIndex = idx;
      this.map.dragPan.disable();
    }
  }

  handleMouseUp() {
    if (this.draggedIndex !== null) {
      this.draggedIndex = null;
      this.isFallbackRect = false;
      this.map.dragPan.enable();
      this.updateMapLayers();
      this.notify();
      if (this.isClosed) {
        this.onComplete(this.getPlotData());
      }
    }
  }

  setPoints(pts) {
    this.points = pts.map(p => [...p]);
    this.isClosed = true;
    this.isFallbackRect = false;
    this.hoverPos = null;
    this.updateMapLayers();
    this.notify();
  }

  getPlotData() {
    const pts = [...this.points];
    const areaM2 = calcPolygonArea(pts);
    const perimeterM = calcPerimeter(pts);
    const centroid = calcCentroid(pts);

    return {
      points: pts,
      isClosed: this.isClosed,
      isFallbackRect: Boolean(this.isFallbackRect),
      areaM2,
      areaSqFt: Math.round(areaM2 * 10.7639),
      areaGuntha: +(areaM2 * 10.7639 / 1089).toFixed(2),
      areaAcres: +(areaM2 * 10.7639 / 43560).toFixed(3),
      perimeterM: Math.round(perimeterM),
      perimeterFt: Math.round(perimeterM * 3.28084),
      centroid
    };
  }

  notify() {
    this.onChange(this.getPlotData());
  }

  updateMapLayers() {
    const pts = [...this.points];
    const tempPts = [...pts];
    if (this.hoverPos && !this.isClosed) {
      tempPts.push(this.hoverPos);
    }

    // 1. Polygon Feature
    const polyFeatures = [];
    if (pts.length >= 3 && this.isClosed) {
      const ring = [...pts, pts[0]];
      polyFeatures.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [ring] }
      });
    } else if (tempPts.length >= 2) {
      polyFeatures.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: tempPts }
      });
    }

    this.map.getSource('plot-measure-poly')?.setData({
      type: 'FeatureCollection',
      features: polyFeatures
    });

    // 2. Vertex Points
    const ptFeatures = pts.map((p, idx) => ({
      type: 'Feature',
      properties: { index: idx, isStart: idx === 0 },
      geometry: { type: 'Point', coordinates: p }
    }));

    this.map.getSource('plot-measure-pts')?.setData({
      type: 'FeatureCollection',
      features: ptFeatures
    });

    // 3. Edge Measurement Distance Labels
    const labelFeatures = [];
    const loopPts = this.isClosed && pts.length >= 3 ? [...pts, pts[0]] : pts;

    for (let i = 0; i < loopPts.length - 1; i++) {
      const a = loopPts[i], b = loopPts[i + 1];
      const dist = calcDistance(a, b);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      labelFeatures.push({
        type: 'Feature',
        properties: {
          label: `${dist.toFixed(1)} m (${Math.round(dist * 3.28084)} ft)`
        },
        geometry: { type: 'Point', coordinates: mid }
      });
    }

    this.map.getSource('plot-measure-labels')?.setData({
      type: 'FeatureCollection',
      features: labelFeatures
    });
  }

  async show3DMassing(heightM = 24.0, options = {}) {
    if (!this.points || this.points.length < 3) return;
    const { Bim3DMapLayer, IFC_MATERIALS_RESIDENTIAL, IFC_MATERIALS_COMMERCIAL } = await loadBim3DModule();
    const {
      customPolygon = null,
      podiumFloors = 2,
      totalFloors = 12,
      setbackRatio = 0.78,
      uploadedLayoutDataUrl = null,
      uploadedLayoutFileName = null,
      aspectRatio = null,
      activeObjUrl = null,
      propertyUse = 'residential',
      dossier = null,
      onModelParamsChange = null
    } = options;

    const centroid = calcCentroid(this.points);
    const avgLat = centroid[1];
    const kLng = mPerDegLng(avgLat);
    const kLat = M_PER_DEG_LAT;

    let maxDxM = 0;
    let maxDyM = 0;
    for (const p of this.points) {
      const dx = Math.abs(p[0] - centroid[0]) * kLng;
      const dy = Math.abs(p[1] - centroid[1]) * kLat;
      if (dx > maxDxM) maxDxM = dx;
      if (dy > maxDyM) maxDyM = dy;
    }

    const envWidthM = maxDxM * 2 * setbackRatio;
    const envHeightM = maxDyM * 2 * setbackRatio;

    let footprintW = envWidthM;
    let footprintH = envHeightM;
    if (aspectRatio && aspectRatio > 0) {
      if (envWidthM / envHeightM > aspectRatio) {
        footprintH = envHeightM;
        footprintW = footprintH * aspectRatio;
      } else {
        footprintW = envWidthM;
        footprintH = footprintW / aspectRatio;
      }
    }

    const dLng = (footprintW / 2) / kLng;
    const dLat = (footprintH / 2) / kLat;

    // 4 corners of the building footprint
    const nw = [centroid[0] - dLng, centroid[1] + dLat];
    const ne = [centroid[0] + dLng, centroid[1] + dLat];
    const se = [centroid[0] + dLng, centroid[1] - dLat];
    const sw = [centroid[0] - dLng, centroid[1] - dLat];
    const towerRing = [nw, ne, se, sw, nw];

    // Podium footprint (slightly wider foundation terrace)
    const dLngPod = dLng * 1.12;
    const dLatPod = dLat * 1.12;
    const nwPod = [centroid[0] - dLngPod, centroid[1] + dLatPod];
    const nePod = [centroid[0] + dLngPod, centroid[1] + dLatPod];
    const sePod = [centroid[0] + dLngPod, centroid[1] - dLatPod];
    const swPod = [centroid[0] - dLngPod, centroid[1] - dLatPod];
    const podiumRing = [nwPod, nePod, sePod, swPod, nwPod];

    const frontSetbackNum = dossier?.tpZoning?.frontSetbackM != null ? Number(dossier.tpZoning.frontSetbackM) : 4.5;
    const sideSetbackNum = dossier?.tpZoning?.sideRearSetbackM != null ? Number(dossier.tpZoning.sideRearSetbackM) : 3.0;
    const setbackPoly = computeInwardSetbackPolygon(this.points, frontSetbackNum, sideSetbackNum);

    const activeRing = setbackPoly.valid ? setbackPoly.insetRing : towerRing;
    const activeW = setbackPoly.valid && setbackPoly.buildableWidthM > 4 ? Math.min(footprintW, setbackPoly.buildableWidthM) : footprintW;
    const activeH = setbackPoly.valid && setbackPoly.buildableHeightM > 4 ? Math.min(footprintH, setbackPoly.buildableHeightM) : footprintH;

    // 1. If user uploaded a 2D floor plan image, project it directly onto the plot ground!
    if (uploadedLayoutDataUrl) {
      if (this.map.getSource('plot-layout-img-src')) {
        if (this.map.getLayer('plot-layout-img-layer')) {
          this.map.removeLayer('plot-layout-img-layer');
        }
        this.map.removeSource('plot-layout-img-src');
      }

      this.map.addSource('plot-layout-img-src', {
        type: 'image',
        url: uploadedLayoutDataUrl,
        coordinates: [nw, ne, se, sw] // Top-left, top-right, bottom-right, bottom-left
      });

      this.map.addLayer({
        id: 'plot-layout-img-layer',
        type: 'raster',
        source: 'plot-layout-img-src',
        paint: {
          'raster-opacity': 0.98,
          'raster-fade-duration': 0
        }
      });
    }

    // 2. High-fidelity 3D BIM Architectural Layer (Three.js custom layer on MapLibre)
    const objToLoad = activeObjUrl || '/bim/out/P13d.obj';
    if (this.bimLayer) {
      if (this.map.getLayer(this.bimLayer.id)) {
        this.map.removeLayer(this.bimLayer.id);
      }
      this.bimLayer = null;
    }

    const plotOrientation = calcPlotOrientation(this.points);
    const activeUse = propertyUse === 'commercial' ? 'commercial' : 'residential';
    this.bimLayer = new Bim3DMapLayer({
      id: 'plot-3d-bim-model-layer',
      centroid,
      modelUrl: objToLoad,
      targetHeight: heightM,
      plotBounds: { widthM: activeW, heightM: activeH },
      rotationRad: plotOrientation,
      propertyUse: activeUse
    });

    try {
      this.map.addLayer(this.bimLayer);
    } catch (e) {
      console.warn('Could not add Bim3DMapLayer:', e);
    }

    // Reduce flat 2D yellow plot wash while 3D architectural BIM model is projected
    if (this.map.getLayer('plot-measure-fill')) {
      this.map.setPaintProperty('plot-measure-fill', 'fill-opacity', 0.04);
    }

    // Enable 3D pitch and camera rotation controls
    this.map.dragRotate?.enable();
    this.map.touchPitch?.enable();

    // Always clear yellow/blue box masking so the realistic rendered 3D BIM model stands cleanly
    this.map.getSource('plot-3d-massing-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });

    // When BIM model finishes loading, keep rendered model cleanly visible
    this.bimLayer.addOnLoad(() => {
      this.map.getSource('plot-3d-massing-src')?.setData({
        type: 'FeatureCollection',
        features: []
      });
      this.map.triggerRepaint();
    });

    // 3. UDCPR Setback Boundary (polygon-contoured when valid) and Mandatory 10% ROS Area on ground
    const frontEdgeMid = setbackPoly.valid && setbackPoly.edgeMids ? setbackPoly.edgeMids.front : [(nw[0] + ne[0]) / 2, (nw[1] + ne[1]) / 2];
    const sideEdgeMid = setbackPoly.valid && setbackPoly.edgeMids ? setbackPoly.edgeMids.side : [(ne[0] + se[0]) / 2, (ne[1] + se[1]) / 2];
    const rearEdgeMid = setbackPoly.valid && setbackPoly.edgeMids ? setbackPoly.edgeMids.rear : [(se[0] + sw[0]) / 2, (se[1] + sw[1]) / 2];

    const frontSetbackStr = dossier?.tpZoning?.frontSetbackM != null ? `${dossier.tpZoning.frontSetbackM}m` : '4.5m';
    const sideSetbackStr = dossier?.tpZoning?.sideRearSetbackM != null ? `${dossier.tpZoning.sideRearSetbackM}m` : '3.0m';

    const setbackFeatures = [
      {
        type: 'Feature',
        properties: { label: 'UDCPR Building Envelope' },
        geometry: { type: 'LineString', coordinates: activeRing }
      },
      {
        type: 'Feature',
        properties: { label: `Front Setback: ${frontSetbackStr}` },
        geometry: { type: 'Point', coordinates: frontEdgeMid }
      },
      {
        type: 'Feature',
        properties: { label: `Side Setback: ${sideSetbackStr}` },
        geometry: { type: 'Point', coordinates: sideEdgeMid }
      },
      {
        type: 'Feature',
        properties: { label: `Rear Setback: ${sideSetbackStr}` },
        geometry: { type: 'Point', coordinates: rearEdgeMid }
      }
    ];

    const rosW = dLng * 0.45;
    const rosH = dLat * 0.45;
    const r1 = [swPod[0] - rosW * 0.3, swPod[1] - rosH * 0.3];
    const r2 = [swPod[0] + rosW * 0.7, swPod[1] - rosH * 0.3];
    const r3 = [swPod[0] + rosW * 0.7, swPod[1] + rosH * 0.7];
    const r4 = [swPod[0] - rosW * 0.3, swPod[1] + rosH * 0.7];
    const rosRing = [r1, r2, r3, r4, r1];

    const rosFeatures = [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [rosRing] }
      },
      {
        type: 'Feature',
        properties: { label: '10% Mandatory ROS' },
        geometry: { type: 'Point', coordinates: [swPod[0] + rosW * 0.2, swPod[1] + rosH * 0.2] }
      }
    ];

    this.map.getSource('plot-setback-src')?.setData({
      type: 'FeatureCollection',
      features: setbackFeatures
    });
    this.map.getSource('plot-ros-src')?.setData({
      type: 'FeatureCollection',
      features: rosFeatures
    });

    // 4. Future Master DP Road Proximity Connector
    const futureRoads = options.futureRoads;
    const nr = futureRoads?.nearestRoad;
    if (nr && nr.coordinates && nr.coordinates.length > 0 && nr.distanceMeters <= 500) {
      let closestPt = nr.coordinates[0];
      let minD = Infinity;
      for (const pt of nr.coordinates) {
        const d = calcDistance(centroid, pt);
        if (d < minD) {
          minD = d;
          closestPt = pt;
        }
      }
      const mid = [(centroid[0] + closestPt[0]) / 2, (centroid[1] + closestPt[1]) / 2];
      const distFeatures = [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [centroid, closestPt] }
        },
        {
          type: 'Feature',
          properties: {
            label: `🛣️ ${nr.distanceMeters}m to ${nr.name} · Maintain ${nr.buildingLineSetbackM}m Setback`
          },
          geometry: { type: 'Point', coordinates: mid }
        }
      ];
      this.map.getSource('plot-future-road-dist-src')?.setData({
        type: 'FeatureCollection',
        features: distFeatures
      });
    } else {
      this.map.getSource('plot-future-road-dist-src')?.setData({
        type: 'FeatureCollection',
        features: []
      });
    }

    // 5. 3D Context Overlays (AAI Ceiling Plane + TOD Halo + Geodesic Amenity Connectors)
    this.updateContextOverlays(centroid, towerRing, dossier);

    this.renderOnMapHud({
      totalFloors,
      heightM,
      hasLayout: !!uploadedLayoutDataUrl,
      layoutName: uploadedLayoutFileName,
      bimLayer: this.bimLayer,
      footprintW,
      footprintH,
      propertyUse: activeUse,
      dossier,
      ifcMaterials: { residential: IFC_MATERIALS_RESIDENTIAL, commercial: IFC_MATERIALS_COMMERCIAL },
      onModelParamsChange,
      onChangePropertyUse: (use) => {
        this.bimLayer?.setPropertyUse(use);
      }
    });
  }

  renderOnMapHud({ totalFloors, heightM, hasLayout, layoutName, bimLayer, onChangePropertyUse, onModelParamsChange, dossier = null, footprintW, footprintH, propertyUse = 'residential', ifcMaterials = null }) {
    let hud = document.getElementById('plot-3d-hud-bar');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'plot-3d-hud-bar';
      hud.className = 'plot-3d-hud';
      document.body.appendChild(hud);
    }

    let currentFloors = totalFloors || 12;
    let currentHeightM = heightM || (currentFloors * 3.0);
    let currentUse = propertyUse === 'commercial' ? 'commercial' : 'residential';
    const footprintSqFt = Math.round((footprintW * footprintH) * 10.7639 * 0.82) || 45000;
    const maxFloorsCap = dossier?.tpZoning?.maxFloors || 24;
    const maxHeightCapM = dossier?.tpZoning?.maxHeightM || (maxFloorsCap * 3.0);
    const frontSetbackM = dossier?.tpZoning?.frontSetbackM ?? 4.5;
    const sideSetbackM = dossier?.tpZoning?.sideRearSetbackM ?? 3.0;

    const calcMetrics = (fl, use = currentUse) => {
      if (dossier?.metrics?.areaSqFt && dossier?.tpZoning && dossier?.locality) {
        const udcprCompat = {
          ...dossier.tpZoning,
          totalFsi: dossier.tpZoning.totalFsi ?? dossier.tpZoning.totalAchievableFsi,
          maxTdr: dossier.tpZoning.maxTdr ?? dossier.tpZoning.tdrFsi,
          ancillaryFsiRatio: dossier.tpZoning.ancillaryFsiRatio ?? ((dossier.tpZoning.ancillaryFsiPercent || 60) / 100),
        };
        const f = calculateFeasibility({
          plotAreaSqFt: dossier.metrics.areaSqFt,
          udcpr: udcprCompat,
          localityData: dossier.locality,
          propertyUse: use,
          floorsOverride: fl,
          tdrLoadedFsi: dossier.feasibility?.tdrLoadedFsi ?? (udcprCompat.maxTdr || 0),
          dealModel: dossier.feasibility?.dealModel || 'outright',
          buildingType: dossier.feasibility?.buildingType || 'midrise',
          specTier: dossier.feasibility?.specTier || 'mid',
        });
        return {
          buaSqFt: f.grossBuaSqFt,
          saleableSqFt: f.saleableAreaSqFt,
          concreteM3: f.boqConcreteM3,
          steelMt: f.boqSteelMt,
          cementBags: f.boqCementBags,
          costCr: (f.directConstructionCost / 1e7).toFixed(2),
          capexCr: (f.totalDevelopmentCapEx / 1e7).toFixed(2),
          revCr: (f.projectedRevenue / 1e7).toFixed(2),
          profitCr: (f.projectedProfit / 1e7).toFixed(2),
          roi: f.roiPercent,
          costRate: f.constructionCostPsf,
          saleRate: f.saleRatePsf,
          exceedsCap: fl > maxFloorsCap,
          isConnected: true,
        };
      }
      const buaSqFt = fl * footprintSqFt;
      const saleableSqFt = Math.round(buaSqFt * 0.72);
      const concreteM3 = Math.round(buaSqFt * 0.038);
      const steelMt = Math.round((buaSqFt * 3.85) / 1000);
      const cementBags = Math.round(concreteM3 * 7.5);
      const costRate = use === 'commercial' ? 2850 : 2450;
      const saleRate = use === 'commercial' ? 11500 : 8500;
      const costCr = ((buaSqFt * costRate) / 10000000).toFixed(1);
      const revCr = ((saleableSqFt * saleRate) / 10000000).toFixed(1);
      const profitCr = (revCr - costCr).toFixed(1);
      const roi = Math.round(((revCr - costCr) / costCr) * 100);
      return { buaSqFt, saleableSqFt, concreteM3, steelMt, cementBags, costCr, capexCr: costCr, revCr, profitCr, roi, costRate, saleRate, exceedsCap: fl > maxFloorsCap, isConnected: false };
    };

    let met = calcMetrics(currentFloors, currentUse);

    hud.innerHTML = `
      <div class="hud-info">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span id="hud-main-title" class="hud-title">${currentUse === 'commercial' ? '🏢 Conceptual Commercial BIM' : '🏡 Conceptual Residential BIM'}</span>
          <span id="hud-bim-stats" style="font-size: 10px; background: rgba(16, 185, 129, 0.2); color: #10b981; padding: 2px 8px; border-radius: 12px; border: 1px solid rgba(16, 185, 129, 0.4); font-weight: 600;">
            Loading 3D BIM...
          </span>
          <span id="hud-cap-warning" style="display: ${met.exceedsCap ? 'inline-block' : 'none'}; font-size: 10px; background: rgba(220, 38, 38, 0.25); color: #fca5a5; padding: 2px 8px; border-radius: 12px; border: 1px solid rgba(248, 113, 113, 0.5); font-weight: 700;">
            ⚠ Exceeds UDCPR/AAI Cap (${maxFloorsCap}F / ${maxHeightCapM}m)
          </span>
        </div>
        <span id="hud-sub-info" class="hud-sub">G+${currentFloors - 1} (${currentFloors} Storeys · ${currentHeightM.toFixed(1)}m) · ${hasLayout ? `Layout: <b>${layoutName || '2D Floor Plan'}</b>` : (currentUse === 'commercial' ? 'Grade-A IT / Commercial Massing' : 'Conceptual Massing Preview')} · ☀️ Sun: Pune 18.52°N Equinox</span>
      </div>

      <div class="hud-actions">
        <!-- Property Typology Switch (Residential vs Commercial Rendered BIM) -->
        <div class="hud-ctrl-group" style="padding: 2px; gap: 2px;">
          <button id="btn-seg-res" class="hud-btn ${currentUse === 'residential' ? 'active' : ''}" style="padding: 4px 8px; font-size: 11px;">🏡 Residential</button>
          <button id="btn-seg-comm" class="hud-btn ${currentUse === 'commercial' ? 'active' : ''}" style="padding: 4px 8px; font-size: 11px;">🏢 Commercial</button>
        </div>

        <!-- Interactive Storey Stepper -->
        <div class="hud-ctrl-group" style="gap: 5px;">
          <span class="hud-ctrl-lbl">Floors:</span>
          <button id="btn-fl-dec" class="hud-mini-btn">−</button>
          <b id="hud-fl-val" style="font-size: 11px; color: var(--plot-gold, #b45309); min-width: 62px; text-align: center;">G+${currentFloors - 1} (${currentFloors}F)</b>
          <button id="btn-fl-inc" class="hud-mini-btn">+</button>
        </div>

        <!-- Solar Simulation Controls (Time + Solstice Season) -->
        <div class="hud-ctrl-group" style="gap: 3px;">
          <span class="hud-ctrl-lbl">☀️ Sun:</span>
          <button class="hud-sun-btn" data-hour="9">9 AM</button>
          <button class="hud-sun-btn active" data-hour="12">12 PM</button>
          <button class="hud-sun-btn" data-hour="16">4 PM</button>
          <button class="hud-sun-btn" data-hour="17.5">Sunset</button>
          <select id="hud-sun-season" class="hud-season-sel" title="Solstice / Equinox Solar Angle">
            <option value="equinox">Equinox</option>
            <option value="winter">Winter (Dec)</option>
            <option value="summer">Summer (Jun)</option>
          </select>
        </div>

        <!-- Live Financial Feasibility Pill -->
        <div id="hud-boq-pill" class="hud-boq-pill" title="Click to view full Bill of Quantities & Feasibility">
          <span style="font-size: 11px; font-weight: 700; color: #10b981;">BUA <b id="hud-bua-val">${met.buaSqFt.toLocaleString()} sq ft</b></span>
          <span style="font-size: 11px;">· ${met.isConnected ? 'CapEx' : 'Cost'} <b id="hud-cost-val" style="color: #d97706;">₹${met.capexCr} Cr</b></span>
          <span style="font-size: 11px;">· Rev <b id="hud-rev-val" style="color: #2563eb;">₹${met.revCr} Cr</b></span>
          <span class="hud-boq-tag">📊 BOQ</span>
        </div>

        <!-- Architectural & Context Toggles -->
        <button id="btn-hud-layers" class="hud-btn active" title="Toggle individual BIM layers panel (Walls, Columns, Slabs, Windows, etc.)">🧱 Layers</button>
        <button id="btn-hud-context" class="hud-btn active" title="Toggle AAI Height Ceiling Plane, 500m TOD Halo & Amenity Arcs">🌐 Context</button>
        <button id="btn-hud-future-roads" class="hud-btn active" title="Toggle future planned DP roads & corridors overlay">🛣️ Future Roads</button>
        <button id="btn-hud-struct" class="hud-btn" title="Toggle structural frame (columns, beams, slabs)">🏗️ Structure</button>
        <button id="btn-hud-glass" class="hud-btn" title="Make exterior walls translucent glass">🪟 X-Ray Glass</button>
        <button id="btn-hud-cutaway" class="hud-btn" title="Cutaway upper floors to view floorplate layout">✂️ Cutaway</button>
        <button id="btn-hud-rot" class="hud-btn" title="Orbit 45° around plot">🔄 Rotate 45°</button>
        <button id="btn-hud-showcase" class="hud-btn hud-btn-showcase" title="Launch full-screen Boardroom 3D Fly-Around Showcase">🎥 Showcase</button>
        <button id="btn-hud-reopen-studio" class="hud-btn primary">📐 Design Studio</button>
        <button id="btn-hud-exit-3d" class="hud-btn close">✕ Exit 3D</button>
      </div>

      <!-- Expandable Floating BOQ & Financial Feasibility Popover -->
      <div id="hud-boq-popover" style="display: none; position: absolute; top: calc(100% + 10px); left: 50%; transform: translateX(-50%); width: min(460px, calc(100vw - 32px)); background: rgba(15, 23, 42, 0.96); backdrop-filter: blur(14px); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 10px; box-shadow: 0 16px 40px rgba(0,0,0,0.65); padding: 14px 18px; color: #f8fafc; z-index: 100; animation: hudSlideDown 0.2s ease-out;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.12); padding-bottom: 8px; margin-bottom: 10px;">
          <div>
            <b style="color: #ffaa00; font-size: 13px;">🏗️ Architectural BOQ & Feasibility Breakdown</b>
            <div style="font-size: 10.5px; color: #94a3b8;">Based on Pune Metro UDCPR 2020 & CPWD Cost Indices</div>
          </div>
          <button id="btn-close-boq-popover" style="background: none; border: none; color: #94a3b8; font-size: 16px; cursor: pointer;">✕</button>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 11px;">
          <div style="background: rgba(255,255,255,0.04); padding: 8px; border-radius: 6px;">
            <div style="color: #94a3b8;">Gross BUA (Super Built-Up)</div>
            <b id="boq-bua" style="font-size: 13px; color: #34d399;">${met.buaSqFt.toLocaleString()} sq ft</b>
          </div>
          <div style="background: rgba(255,255,255,0.04); padding: 8px; border-radius: 6px;">
            <div style="color: #94a3b8;">Total Storeys & Height</div>
            <b id="boq-height" style="font-size: 13px; color: #ffaa00;">${currentFloors} Floors (${currentHeightM.toFixed(1)}m)</b>
          </div>
          <div style="background: rgba(255,255,255,0.04); padding: 8px; border-radius: 6px;">
            <div style="color: #94a3b8;">RCC Concrete Volume</div>
            <b id="boq-concrete" style="font-size: 13px; color: #60a5fa;">${met.concreteM3.toLocaleString()} m³ (~${met.cementBags.toLocaleString()} bags)</b>
          </div>
          <div style="background: rgba(255,255,255,0.04); padding: 8px; border-radius: 6px;">
            <div style="color: #94a3b8;">TMT Reinforcement Steel</div>
            <b id="boq-steel" style="font-size: 13px; color: #f472b6;">${met.steelMt.toLocaleString()} Metric Tonnes</b>
          </div>
          <div style="background: rgba(255,255,255,0.04); padding: 8px; border-radius: 6px;">
            <div style="color: #94a3b8;">Direct Const. / Total CapEx</div>
            <b id="boq-cost" style="font-size: 13px; color: #f59e0b;">₹${met.costCr} Cr / ₹${met.capexCr} Cr (@ ₹${met.costRate.toLocaleString()}/sf)</b>
          </div>
          <div style="background: rgba(255,255,255,0.04); padding: 8px; border-radius: 6px;">
            <div style="color: #94a3b8;">Saleable Rev (${met.saleableSqFt.toLocaleString()} sf)</div>
            <b id="boq-rev" style="font-size: 13px; color: ${met.roi >= 0 ? '#10b981' : '#f87171'};">₹${met.revCr} Cr (ROI: ${met.roi >= 0 ? '+' : ''}${met.roi}%)</b>
          </div>
        </div>

        <div style="margin-top: 10px; padding: 6px 10px; background: rgba(0, 240, 255, 0.08); border: 1px solid rgba(0, 240, 255, 0.25); border-radius: 6px; font-size: 10px; color: #e2e8f0; display: flex; flex-direction: column; gap: 4px;">
          <div>📐 Setbacks: <b>Front ${frontSetbackM}m</b> · <b>Side/Rear ${sideSetbackM}m</b> · <b>10% Mandatory ROS</b> · Max Cap: <b>${maxFloorsCap}F (${maxHeightCapM}m)</b></div>
          <div style="color: #94a3b8;">☀️ Solar shadow study uses <b>Pune 18.52°N, 73.85°E · Equinox Baseline</b>. Conceptual BIM massing — subject to structural & statutory sanction.</div>
        </div>
      </div>
    `;

    hud.style.display = 'flex';

    const updateHudDisplay = () => {
      met = calcMetrics(currentFloors, currentUse);
      currentHeightM = currentFloors * 3.0;

      const mainTitle = hud.querySelector('#hud-main-title');
      if (mainTitle) {
        mainTitle.textContent = currentUse === 'commercial'
          ? '🏢 Conceptual Commercial BIM'
          : '🏡 Conceptual Residential BIM';
      }

      const capWarn = hud.querySelector('#hud-cap-warning');
      if (capWarn) capWarn.style.display = met.exceedsCap ? 'inline-block' : 'none';

      const subInfo = hud.querySelector('#hud-sub-info');
      if (subInfo) subInfo.innerHTML = `G+${currentFloors - 1} (${currentFloors} Storeys · ${currentHeightM.toFixed(1)}m) · ${hasLayout ? `Layout: <b>${layoutName || '2D Floor Plan'}</b>` : (currentUse === 'commercial' ? 'Grade-A IT / Commercial Massing' : 'Conceptual Massing Preview')} · ☀️ Sun: Pune 18.52°N Equinox`;

      const flVal = hud.querySelector('#hud-fl-val');
      if (flVal) flVal.textContent = `G+${currentFloors - 1} (${currentFloors}F)`;

      const buaVal = hud.querySelector('#hud-bua-val');
      if (buaVal) buaVal.textContent = `${met.buaSqFt.toLocaleString()} sq ft`;

      const costVal = hud.querySelector('#hud-cost-val');
      if (costVal) costVal.textContent = `₹${met.capexCr} Cr`;

      const revVal = hud.querySelector('#hud-rev-val');
      if (revVal) revVal.textContent = `₹${met.revCr} Cr`;

      // Update popover values
      const boqBua = hud.querySelector('#boq-bua');
      if (boqBua) boqBua.textContent = `${met.buaSqFt.toLocaleString()} sq ft`;

      const boqH = hud.querySelector('#boq-height');
      if (boqH) boqH.textContent = `${currentFloors} Floors (${currentHeightM.toFixed(1)}m)`;

      const boqC = hud.querySelector('#boq-concrete');
      if (boqC) boqC.textContent = `${met.concreteM3.toLocaleString()} m³ (~${met.cementBags.toLocaleString()} bags)`;

      const boqS = hud.querySelector('#boq-steel');
      if (boqS) boqS.textContent = `${met.steelMt.toLocaleString()} Metric Tonnes`;

      const boqCost = hud.querySelector('#boq-cost');
      if (boqCost) boqCost.textContent = `₹${met.costCr} Cr / ₹${met.capexCr} Cr (@ ₹${met.costRate.toLocaleString()}/sf)`;

      const boqRev = hud.querySelector('#boq-rev');
      if (boqRev) {
        boqRev.style.color = met.roi >= 0 ? '#10b981' : '#f87171';
        boqRev.textContent = `₹${met.revCr} Cr (ROI: ${met.roi >= 0 ? '+' : ''}${met.roi}%)`;
      }

      // Dynamically scale 3D BIM building height on map
      bimLayer?.setTargetHeight(currentHeightM);
    };

    // Storey Stepper controls
    hud.querySelector('#btn-fl-dec')?.addEventListener('click', () => {
      if (currentFloors > 2) {
        currentFloors--;
        updateHudDisplay();
        onModelParamsChange?.({ floors: currentFloors, propertyUse: currentUse });
      }
    });

    hud.querySelector('#btn-fl-inc')?.addEventListener('click', () => {
      if (currentFloors < Math.max(24, maxFloorsCap + 4)) {
        currentFloors++;
        updateHudDisplay();
        onModelParamsChange?.({ floors: currentFloors, propertyUse: currentUse });
      }
    });

    // Sun Simulator Buttons & Solstice Season Selector
    let currentSunHr = 12;
    let currentSunSeason = 'equinox';
    hud.querySelectorAll('.hud-sun-btn').forEach(btn => {
      btn.onclick = () => {
        hud.querySelectorAll('.hud-sun-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentSunHr = parseFloat(btn.dataset.hour);
        bimLayer?.setSunTime(currentSunHr, currentSunSeason);
      };
    });

    hud.querySelector('#hud-sun-season')?.addEventListener('change', (e) => {
      currentSunSeason = e.target.value || 'equinox';
      bimLayer?.setSunTime(currentSunHr, currentSunSeason);
      const subInfo = hud.querySelector('#hud-sub-info');
      const sLbl = currentSunSeason === 'winter' ? 'Winter Solstice (Dec)' : currentSunSeason === 'summer' ? 'Summer Solstice (Jun)' : 'Equinox';
      if (subInfo) subInfo.innerHTML = `G+${currentFloors - 1} (${currentFloors} Storeys · ${currentHeightM.toFixed(1)}m) · ${hasLayout ? `Layout: <b>${layoutName || '2D Floor Plan'}</b>` : (currentUse === 'commercial' ? 'Grade-A IT / Commercial Massing' : 'Conceptual Massing Preview')} · ☀️ Sun: Pune 18.52°N ${sLbl}`;
    });

    // Toggle BOQ Popover
    const boqPill = hud.querySelector('#hud-boq-pill');
    const boqPopover = hud.querySelector('#hud-boq-popover');
    if (boqPill && boqPopover) {
      boqPill.onclick = (e) => {
        e.stopPropagation();
        boqPopover.style.display = boqPopover.style.display === 'none' ? 'block' : 'none';
      };
      hud.querySelector('#btn-close-boq-popover')?.addEventListener('click', () => {
        boqPopover.style.display = 'none';
      });
    }

    // Mount Floating BIM Element Layers Panel on the Map Screen
    document.getElementById('hud-bim-layers-panel')?.remove();
    const layersPanel = document.createElement('div');
    layersPanel.id = 'hud-bim-layers-panel';
    layersPanel.className = 'hud-layers-panel';
    document.body.appendChild(layersPanel);

    let isStruct = false;
    const btnStruct = hud.querySelector('#btn-hud-struct');
    const STRUCTURAL_SET = new Set(['IfcColumn', 'IfcBeam', 'IfcSlab']);
    const renderLayersChecklist = () => {
      const palette = currentUse === 'commercial'
        ? (ifcMaterials?.commercial || _bimMod?.IFC_MATERIALS_COMMERCIAL || {})
        : (ifcMaterials?.residential || _bimMod?.IFC_MATERIALS_RESIDENTIAL || {});
      const items = bimLayer?.isLoaded && bimLayer.getLayersSummary().length > 0
        ? bimLayer.getLayersSummary()
        : Object.entries(palette).map(([ifcClass, spec]) => ({
            ifcClass,
            label: spec.label,
            color: `#${spec.c.toString(16).padStart(6, '0')}`,
            visible: !(bimLayer?.hiddenLayers?.has(ifcClass)),
          }));

      layersPanel.innerHTML = `
        <div class="hud-layers-hdr">
          <span>Layers</span>
          <div class="hud-layers-actions">
            <button type="button" class="hud-layers-mini" id="btn-layers-all">All</button>
            <button type="button" class="hud-layers-mini" id="btn-layers-none">None</button>
          </div>
        </div>
        <div class="hud-layers-list">
          ${items.map(it => {
            const isChecked = isStruct ? STRUCTURAL_SET.has(it.ifcClass) && it.visible : it.visible;
            return `
            <label class="hud-layer-row">
              <input type="checkbox" class="hud-layer-chk" data-ifc="${it.ifcClass}" ${isChecked ? 'checked' : ''} />
              <span class="hud-layer-swatch" style="background:${it.color};"></span>
              <span>${it.label}</span>
            </label>`;
          }).join('')}
        </div>
      `;

      layersPanel.querySelectorAll('.hud-layer-chk').forEach(chk => {
        chk.onchange = () => {
          const ifc = chk.dataset.ifc;
          if (isStruct) {
            // Leaving structure-only mode when user manually edits individual layers
            isStruct = false;
            btnStruct?.classList.remove('active');
            bimLayer?.setStructureOnly(false);
          }
          bimLayer?.setLayerVisibility(ifc, chk.checked);
        };
      });

      layersPanel.querySelector('#btn-layers-all')?.addEventListener('click', () => {
        isStruct = false;
        btnStruct?.classList.remove('active');
        bimLayer?.setStructureOnly(false);
        bimLayer?.setAllLayersVisible(true);
        renderLayersChecklist();
      });

      layersPanel.querySelector('#btn-layers-none')?.addEventListener('click', () => {
        isStruct = false;
        btnStruct?.classList.remove('active');
        bimLayer?.setStructureOnly(false);
        bimLayer?.setAllLayersVisible(false);
        renderLayersChecklist();
      });
    };

    let layersPanelVisible = true;
    const btnLayers = hud.querySelector('#btn-hud-layers');
    if (btnLayers) {
      btnLayers.onclick = () => {
        layersPanelVisible = !layersPanelVisible;
        btnLayers.classList.toggle('active', layersPanelVisible);
        layersPanel.style.display = layersPanelVisible ? 'block' : 'none';
      };
    }

    if (bimLayer) {
      const statsBadge = hud.querySelector('#hud-bim-stats');
      const updateStats = (s) => {
        if (statsBadge && s) {
          statsBadge.textContent = `${s.elements} groups · ${s.triangles.toLocaleString()} triangles`;
        }
        renderLayersChecklist();
      };
      bimLayer.addOnLoad(updateStats);
    }

    // Dynamically keep 3D HUD below Measure Bar / Topbar and Layers panel below 3D HUD (zero overlaps at any zoom)
    const syncHudLayout = () => {
      if (!document.body.contains(hud)) return;
      const mbar = document.getElementById('measure-bar');
      const tbar = document.querySelector('.topbar');
      let hudTop = 14;
      if (mbar && !mbar.hidden && mbar.offsetHeight > 0) {
        hudTop = Math.round(mbar.getBoundingClientRect().bottom + 8);
      } else if (tbar && window.innerWidth > 700 && !document.body.classList.contains('bare') && !document.body.classList.contains('boardroom-mode')) {
        const tbRect = tbar.getBoundingClientRect();
        if (tbRect.height > 0 && tbRect.top < 120) hudTop = Math.round(tbRect.bottom + 8);
      }
      hud.style.top = `${hudTop}px`;
      requestAnimationFrame(() => {
        if (!document.body.contains(hud) || !document.body.contains(layersPanel)) return;
        const hudRect = hud.getBoundingClientRect();
        const lTop = Math.round(hudRect.bottom + 8);
        layersPanel.style.top = `${lTop}px`;
        layersPanel.style.maxHeight = `${Math.max(160, window.innerHeight - lTop - 20)}px`;
      });
    };
    this._cleanupHudLayout?.();
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncHudLayout);
      ro.observe(hud);
      const mbar = document.getElementById('measure-bar');
      if (mbar) ro.observe(mbar);
    }
    window.addEventListener('resize', syncHudLayout);
    this._cleanupHudLayout = () => {
      window.removeEventListener('resize', syncHudLayout);
      ro?.disconnect();
    };
    syncHudLayout();
    renderLayersChecklist();

    const btnSegRes = hud.querySelector('#btn-seg-res');
    const btnSegComm = hud.querySelector('#btn-seg-comm');
    if (btnSegRes && btnSegComm) {
      btnSegRes.onclick = () => {
        currentUse = 'residential';
        btnSegRes.classList.add('active');
        btnSegComm.classList.remove('active');
        onChangePropertyUse?.('residential');
        updateHudDisplay();
        renderLayersChecklist();
        onModelParamsChange?.({ floors: currentFloors, propertyUse: currentUse });
      };
      btnSegComm.onclick = () => {
        currentUse = 'commercial';
        btnSegComm.classList.add('active');
        btnSegRes.classList.remove('active');
        onChangePropertyUse?.('commercial');
        updateHudDisplay();
        renderLayersChecklist();
        onModelParamsChange?.({ floors: currentFloors, propertyUse: currentUse });
      };
    }

    if (btnStruct) {
      btnStruct.onclick = () => {
        isStruct = !isStruct;
        bimLayer?.setStructureOnly(isStruct);
        btnStruct.classList.toggle('active', isStruct);
        renderLayersChecklist();
      };
    }

    let contextVisible = true;
    const btnContext = hud.querySelector('#btn-hud-context');
    if (btnContext) {
      btnContext.onclick = () => {
        contextVisible = !contextVisible;
        btnContext.classList.toggle('active', contextVisible);
        const vis = contextVisible ? 'visible' : 'none';
        ['plot-context-cap-layer', 'plot-context-tod-ring', 'plot-context-arc-line', 'plot-context-arc-label'].forEach(layerId => {
          if (this.map.getLayer(layerId)) {
            this.map.setLayoutProperty(layerId, 'visibility', vis);
          }
        });
      };
    }

    let futureRoadsVisible = true;
    const btnFutureRoads = hud.querySelector('#btn-hud-future-roads');
    if (btnFutureRoads) {
      btnFutureRoads.onclick = () => {
        futureRoadsVisible = !futureRoadsVisible;
        btnFutureRoads.classList.toggle('active', futureRoadsVisible);
        const vis = futureRoadsVisible ? 'visible' : 'none';
        ['plot-future-roads-line', 'plot-future-roads-casing', 'plot-future-roads-labels', 'plot-future-road-dist-line', 'plot-future-road-dist-label'].forEach(layerId => {
          if (this.map.getLayer(layerId)) {
            this.map.setLayoutProperty(layerId, 'visibility', vis);
          }
        });
      };
    }

    let isGlass = false;
    const btnGlass = hud.querySelector('#btn-hud-glass');
    if (btnGlass) {
      btnGlass.onclick = () => {
        isGlass = !isGlass;
        bimLayer?.setGlassMode(isGlass);
        btnGlass.classList.toggle('active', isGlass);
      };
    }

    let isCutaway = false;
    const btnCut = hud.querySelector('#btn-hud-cutaway');
    if (btnCut) {
      btnCut.onclick = () => {
        isCutaway = !isCutaway;
        bimLayer?.setCutaway(isCutaway);
        btnCut.classList.toggle('active', isCutaway);
      };
    }

    const btnRot = hud.querySelector('#btn-hud-rot');
    if (btnRot) {
      btnRot.onclick = () => {
        this.map.easeTo({ bearing: this.map.getBearing() + 45, duration: 800 });
      };
    }

    const btnShowcase = hud.querySelector('#btn-hud-showcase');
    if (btnShowcase) {
      btnShowcase.onclick = () => {
        if (this.isShowcasing) {
          this.stopShowcaseTour();
        } else {
          this.startShowcaseTour(dossier);
        }
      };
    }

    hud.querySelector('#btn-hud-reopen-studio')?.addEventListener('click', () => {
      const drawer = document.getElementById('plot-intel-drawer-wrap');
      if (drawer) {
        drawer.hidden = false;
        drawer.querySelectorAll('.p-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'design'));
        drawer.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === 'pane-design'));
      }
    });

    hud.querySelector('#btn-hud-exit-3d')?.addEventListener('click', () => {
      this.clear3DMassing();
      this.map.flyTo({ pitch: 0, bearing: 0, duration: 1200 });
    });
  }

  clear3DMassing() {
    this.stopShowcaseTour();
    if (this.bimLayer) {
      if (this.map.getLayer(this.bimLayer.id)) {
        this.map.removeLayer(this.bimLayer.id);
      }
      this.bimLayer = null;
    }

    if (this.map.getLayer('plot-measure-fill')) {
      this.map.setPaintProperty('plot-measure-fill', 'fill-opacity', 0.22);
    }

    this.map.getSource('plot-3d-massing-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });
    this.map.getSource('plot-setback-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });
    this.map.getSource('plot-ros-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });
    this.map.getSource('plot-future-road-dist-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });
    this.map.getSource('plot-context-cap-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });
    this.map.getSource('plot-context-arcs-src')?.setData({
      type: 'FeatureCollection',
      features: []
    });
    if (this.map.getLayer('plot-layout-img-layer')) {
      this.map.removeLayer('plot-layout-img-layer');
    }
    if (this.map.getSource('plot-layout-img-src')) {
      this.map.removeSource('plot-layout-img-src');
    }
    this._cleanupHudLayout?.();
    this._cleanupHudLayout = null;
    const hud = document.getElementById('plot-3d-hud-bar');
    if (hud) hud.remove();
    document.getElementById('hud-bim-layers-panel')?.remove();
  }

  highlightFutureRoad(roadId) {
    const feat = (planningMasterGeoJson?.features || []).find((f) => f.properties?.id === roadId);
    if (!feat || !feat.geometry?.coordinates) return;
    const coords = feat.geometry.coordinates;
    const mid = coords[Math.floor(coords.length / 2)];
    this.map?.flyTo({
      center: mid,
      zoom: 15.2,
      pitch: 45,
      bearing: -15,
      duration: 1800
    });
  }

  /**
   * 3D Context Overlays: AAI / UDCPR Height Ceiling Plane, 500m TOD Corridor Ring & Amenity Connectors
   */
  updateContextOverlays(centroid, towerRing, dossier) {
    if (!centroid || !towerRing) return;
    const maxCapM = dossier?.tpZoning?.maxHeightM || 36;
    const capFeatures = [
      {
        type: 'Feature',
        properties: { capHeight: maxCapM + 0.5, baseHeight: maxCapM },
        geometry: { type: 'Polygon', coordinates: [towerRing] }
      }
    ];
    this.map.getSource('plot-context-cap-src')?.setData({
      type: 'FeatureCollection',
      features: capFeatures
    });

    const arcFeatures = [];
    const kLng = mPerDegLng(centroid[1]);
    // 500m Metro TOD Corridor Halo Ring
    if (dossier?.tpZoning?.isTodZone || (dossier?.market?.nearestMetroDistKm != null && dossier.market.nearestMetroDistKm < 2.5)) {
      const rM = 500;
      const ring = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        ring.push([centroid[0] + (Math.cos(a) * rM) / kLng, centroid[1] + (Math.sin(a) * rM) / M_PER_DEG_LAT]);
      }
      arcFeatures.push({
        type: 'Feature',
        properties: { kind: 'tod-ring' },
        geometry: { type: 'LineString', coordinates: ring }
      });
    }

    // Nearest Amenity Geodesic Connector Arcs
    const amenities = dossier?.market?.amenities || {};
    const arcSpecs = [
      { key: 'hospitals', emoji: '🏥', color: '#ef4444' },
      { key: 'schools', emoji: '🎓', color: '#3b82f6' },
      { key: 'offices', emoji: '🏢', color: '#10b981' },
      { key: 'retail', emoji: '🛍️', color: '#f59e0b' },
    ];
    for (const sp of arcSpecs) {
      const item = amenities[sp.key]?.nearest;
      if (item && Number.isFinite(item.lng) && Number.isFinite(item.lat)) {
        const targetPt = [item.lng, item.lat];
        const midPt = [(centroid[0] + targetPt[0]) / 2, (centroid[1] + targetPt[1]) / 2];
        arcFeatures.push({
          type: 'Feature',
          properties: { kind: 'amenity-arc', color: sp.color },
          geometry: { type: 'LineString', coordinates: [centroid, targetPt] }
        });
        arcFeatures.push({
          type: 'Feature',
          properties: { kind: 'amenity-label', label: `${sp.emoji} ${item.distanceKm.toFixed(1)}km · ${item.name}` },
          geometry: { type: 'Point', coordinates: midPt }
        });
      }
    }

    this.map.getSource('plot-context-arcs-src')?.setData({
      type: 'FeatureCollection',
      features: arcFeatures
    });
  }

  /**
   * Queries rendered OpenFreeMap vector transportation features around a coordinate to infer abutting road width/class.
   */
  getAbuttingRoadAt(centerLngLat = null) {
    if (!this.map || !centerLngLat) return null;
    try {
      const ptPx = this.map.project(centerLngLat);
      const bbox = [[ptPx.x - 95, ptPx.y - 95], [ptPx.x + 95, ptPx.y + 95]];
      const features = this.map.queryRenderedFeatures(bbox) || [];
      const roadFeat = features.find(f => f.sourceLayer === 'transportation' || f.layer?.id?.includes('road'));
      const roadCls = roadFeat?.properties?.class || '';
      if (!roadCls) return null;
      const mapWidth = { motorway: 30, trunk: 30, primary: 24, secondary: 18, tertiary: 12, minor: 9, service: 9 };
      const udcprBracketM = mapWidth[roadCls] || 15;
      return {
        name: roadFeat?.properties?.name || `${roadCls} road`,
        highwayClass: roadCls,
        inferredWidthM: udcprBracketM,
        udcprBracketM,
        source: 'OpenFreeMap Vector Tiles'
      };
    } catch {
      return null;
    }
  }

  /**
   * Smart Auto-Snap Parcel & Road Width Inference near viewport center (or target coordinates)
   */
  autoSnapPlotAt(centerLngLat = null) {
    if (!this.map) return null;
    const c = centerLngLat || [this.map.getCenter().lng, this.map.getCenter().lat];
    const vecRoad = this.getAbuttingRoadAt(c);
    let inferredRoadM = vecRoad?.udcprBracketM || 18;
    let snappedPts = null;

    try {
      const ptPx = this.map.project(c);
      const bbox = [[ptPx.x - 95, ptPx.y - 95], [ptPx.x + 95, ptPx.y + 95]];
      const features = this.map.queryRenderedFeatures(bbox) || [];

      // Try snapping to rendered building/site footprint if present under crosshair
      const polyFeat = features.find(
        f => (f.layer?.id === 'site-fill' || f.layer?.id === 'st-landuse' || f.sourceLayer === 'building') &&
          f.geometry?.type === 'Polygon' && f.geometry.coordinates?.[0]?.length >= 4
      );
      if (polyFeat) {
        const ring = polyFeat.geometry.coordinates[0];
        const raw = ring.slice(0, Math.min(12, ring.length - 1));
        if (raw.length >= 3 && calcPolygonArea(raw) >= 350) {
          snappedPts = raw;
        }
      }
    } catch {
      // Fallback to clean frontage parcel around viewport center
    }

    let snappedToFeature = false;
    if (snappedPts) snappedToFeature = true;
    if (!snappedPts) {
      const kLng = mPerDegLng(c[1]);
      const halfW = 36 / kLng;
      const halfH = 28 / M_PER_DEG_LAT;
      snappedPts = [
        [c[0] - halfW, c[1] - halfH],
        [c[0] + halfW, c[1] - halfH],
        [c[0] + halfW, c[1] + halfH],
        [c[0] - halfW, c[1] + halfH],
      ];
    }

    this.setPoints(snappedPts);
    this.isFallbackRect = !snappedToFeature;
    return { points: snappedPts, snappedToFeature, isFallbackRect: !snappedToFeature, inferredRoadM, data: this.getPlotData() };
  }

  /**
   * Boardroom 3D Fly-Around Showcase Mode
   */
  startShowcaseTour(dossier = null) {
    if (!this.map || !this.points || this.points.length < 3) return;
    this.stopShowcaseTour();
    this.isShowcasing = true;

    const centroid = calcCentroid(this.points);
    document.body.classList.add('boardroom-mode');
    document.getElementById('plot-intel-drawer-wrap')?.setAttribute('hidden', 'true');

    const btn = document.querySelector('#btn-hud-showcase');
    if (btn) {
      btn.classList.add('active');
      btn.textContent = '⏹ Stop Tour';
    }

    // Executive Bottom Ticker Overlay
    let ticker = document.getElementById('boardroom-showcase-ticker');
    if (!ticker) {
      ticker = document.createElement('div');
      ticker.id = 'boardroom-showcase-ticker';
      ticker.className = 'boardroom-ticker';
      document.body.appendChild(ticker);
    }
    const m = dossier?.metrics || this.getPlotData();
    const cst = dossier?.costFeasibility;
    const tp = dossier?.tpZoning;
    ticker.innerHTML = `
      <div class="bt-brand">✨ EXECUTIVE PITCH SHOWCASE · ${dossier?.locality?.name || 'Pune'}</div>
      <div class="bt-stats">
        <span><b>${m.areaSqFt.toLocaleString()} ft²</b> (${m.areaGuntha}G) Plot</span>
        ${tp ? `<span><b>${tp.totalAchievableFsi.toFixed(2)} FSI</b> · ${tp.maxFloors}F Cap</span>` : ''}
        ${cst ? `<span>Gross BUA: <b>${cst.grossBuaSqFt.toLocaleString()} ft²</b></span>` : ''}
        ${cst ? `<span>CapEx: <b>₹${(cst.totalDevelopmentCapEx / 1e7).toFixed(2)} Cr</b></span>` : ''}
        ${cst ? `<span>Net Profit: <b style="color:${cst.projectedProfit >= 0 ? '#34d399' : '#f87171'};">₹${(cst.projectedProfit / 1e7).toFixed(2)} Cr (${cst.roiPercent}% ROI)</b></span>` : ''}
      </div>
      <button id="btn-exit-boardroom" class="bt-exit-btn">✕ Exit Showcase (Esc)</button>
    `;
    ticker.querySelector('#btn-exit-boardroom')?.addEventListener('click', () => this.stopShowcaseTour());

    this._boardroomEsc = (e) => {
      if (e.key === 'Escape') this.stopShowcaseTour();
    };
    window.addEventListener('keydown', this._boardroomEsc);

    this.map.flyTo({ center: centroid, zoom: Math.max(this.map.getZoom(), 17.1), pitch: 62, duration: 900 });
    let bearing = this.map.getBearing();
    const step = () => {
      if (!this.isShowcasing) return;
      bearing = (bearing + 0.28) % 360;
      this.map.setBearing(bearing);
      this._showcaseRaf = requestAnimationFrame(step);
    };
    this._showcaseTimer = setTimeout(() => {
      if (this.isShowcasing) this._showcaseRaf = requestAnimationFrame(step);
    }, 950);
  }

  stopShowcaseTour() {
    this.isShowcasing = false;
    if (this._showcaseRaf) cancelAnimationFrame(this._showcaseRaf);
    if (this._showcaseTimer) clearTimeout(this._showcaseTimer);
    if (this._boardroomEsc) {
      window.removeEventListener('keydown', this._boardroomEsc);
      this._boardroomEsc = null;
    }
    document.body.classList.remove('boardroom-mode');
    document.getElementById('boardroom-showcase-ticker')?.remove();
    const btn = document.querySelector('#btn-hud-showcase');
    if (btn) {
      btn.classList.remove('active');
      btn.textContent = '🎥 Showcase';
    }
  }
}
