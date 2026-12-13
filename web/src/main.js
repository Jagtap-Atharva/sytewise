import './style.css';
import maplibregl from 'maplibre-gl';
import { addBaseLayers, addSocietyLayers, addConstructionLayers, setConstructionData, setConstructionVisible, BASE_MODES, createMap, OVERVIEW, PUNE_LOCALITIES_GEO, setBaseMode, setHighlights } from './map.js';
import { searchSocieties, parseCoordinates, searchLocalities, searchBenchmarkParcels, geocodeLocation } from './search.js';
import { PlotMeasureEngine } from './plot_measure.js';
import {
  generateLandIntelligenceDossier,
  fetchLiveOsmAmenities,
  fetchLiveOsmRoadIntel,
  fetchLiveTerrainElevation,
  fetchLiveRainfallAndRwh,
  fetchLiveGroundwaterBaseline,
  fetchLiveReverseGeocode,
  filterOngoingConstructionProjects,
  fetchLiveOsmConstructionZones
} from './plot_intelligence.js';
import { renderPlotIntelligenceDrawer } from './plot_ui.js';
import { getOrBuildSocietyGrid, queryNearbyGrid } from './spatial_index.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mobile = matchMedia('(max-width: 700px)').matches;
const params = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
};

let benchmarkParcels = [];
let savedPlots = store.get('ff-saved-plots', []);
let targetMarker = null;
let currentFeasibilityOptions = {
  dealModel: 'outright',
  buildingType: 'midrise',
  specTier: 'mid',
  propertyUse: 'residential',
  floorsOverride: null,
  tdrLoadedFsi: 0.0,
  salePricePsfOverride: null,
  commercialSalePsfOverride: null,
  constructionCostPsfOverride: null,
  saleableEfficiencyOverride: null,
  landRatePerSqFtOverride: null,
  unitMix: null,
  verificationVault: {},
};

let baseMode = BASE_MODES.includes(params.get('map')) ? params.get('map') : store.get('ff-mode', 'light');
let data = { city: { id: 'pune', name: 'Pune', center: [73.86, 18.52], zoom: 12.8 }, counts: { on_map: 6682 }, societies: [] };
let societyGrid = null;
let map, cityId = 'pune';
let measureEngine = null;
let currentDossier = null;
let currentPlotRoadWidth = null;
let currentPlotQuality = 'standard';
let activeDossierReqId = 0;
let lastLiveGeoKey = '';
let ongoingFilterActive = false;
let ongoingPopup = null;
let cachedReraOngoing = [];
let cachedOsmOngoing = [];
let ongoingSubFilter = 'all';
const highlights = { labels: true, ...store.get('ff-highlights', {}) };

function loadCityDatasetOffThread(url) {
  return new Promise((resolve, reject) => {
    if (typeof Worker !== 'undefined') {
      try {
        const w = new Worker(new URL('./workers/city_loader.worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (ev) => {
          w.terminate();
          if (ev.data?.ok) resolve(ev.data.city);
          else reject(new Error(ev.data?.error || 'Worker load failed'));
        };
        w.onerror = () => {
          w.terminate();
          fetch(url).then((r) => r.json()).then(resolve, reject);
        };
        w.postMessage({ url: new URL(url, location.href).href });
        return;
      } catch {
        /* fallback to fetch */
      }
    }
    fetch(url).then((r) => r.json()).then(resolve, reject);
  });
}

async function boot() {
  document.body.dataset.base = (baseMode === 'light' || baseMode === 'satellite-light') ? 'light' : baseMode;
  cityId = params.get('city') === 'pune' ? 'pune' : 'pune';
  OVERVIEW.center = data.city.center;
  OVERVIEW.zoom = data.city.zoom || OVERVIEW.zoom;

  const citiesSelect = $('city-pick');
  if (citiesSelect) {
    citiesSelect.replaceChildren(new Option('Pune', 'pune', true, true));
    citiesSelect.onchange = () => { location.search = `?city=${citiesSelect.value}`; };
  }

  $('note').textContent = 'Sytewise · UDCPR 2020 Feasibility · Pune (loading live spatial & RERA parcel index…)';

  $('sidebar-btn-measure')?.addEventListener('click', startMeasuring);
  loadBenchmarkParcels();
  loadSavedPlots();
  buildSearch();
  buildControls();
  buildOnboarding();
  buildMobile();
  hintTilt();

  // Map-first boot: initialize WebGL map immediately without blocking on JSON fetch
  try {
    map = createMap('map', { mobile });
    window.__map = map;
  } catch {
    $('note').textContent = 'WebGL is unavailable in this browser. Benchmark parcel analysis and reports remain active.';
    return;
  }

  map.once('style.load', () => {
    addSocietyLayers(map);
    addBaseLayers(map);
    addConstructionLayers(map);
    setBaseMode(map, baseMode);
    setHighlights(map, highlights);
    initPlotMeasurement();
    initOngoingConstructionFilter();
    map.jumpTo(OVERVIEW);
  });

  // Hydrate city RERA & comparables index asynchronously off the main thread
  loadCityDatasetOffThread(`/data/${cityId}.json`).then((city) => {
    if (!city) return;
    data = city;
    societyGrid = getOrBuildSocietyGrid(city.societies || []);
    cachedReraOngoing = filterOngoingConstructionProjects(city.societies || []);
    $('note').textContent = `Sytewise · UDCPR 2020 Feasibility · ${city.city?.name || 'Pune'} (${(city.counts?.on_map || city.societies?.length || 0).toLocaleString()} indexed parcels for comps & RERA)`;
    if (ongoingFilterActive) updateConstructionMapLayer();
    // Refresh open dossier once if it initially opened before background hydration completed
    if (currentDossier && currentDossier.market && (!currentDossier.market.nearbyComps || !currentDossier.market.nearbyComps.length)) {
      const wrap = document.getElementById('plot-intel-drawer-wrap');
      if (wrap && !wrap.hidden) {
        const curPane = wrap.querySelector('.tab-pane.active')?.id?.replace(/^pane-/, '') || 'tp-zoning';
        openPlotDossier(currentDossier.metrics, currentDossier.locality?.name || null, curPane);
      }
    }
  }).catch((err) => {
    console.warn('Background city dataset hydration warning:', err);
  });
}

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($('toast').hidden = true), 2600);
}

// ---------- Mobile & Controls ----------
function buildMobile() {
  const collapse = () => {
    const c = document.body.classList.toggle('m-collapsed');
    if ($('m-collapse')) $('m-collapse').textContent = c ? '⌃' : '⌄';
    if ($('btn-mhide')) $('btn-mhide').textContent = c ? 'Show panel' : 'Hide panel';
  };
  $('m-collapse')?.addEventListener('click', collapse);
  $('btn-mhide')?.addEventListener('click', collapse);
}

function hintTilt() {
  if (store.get('ff-tilt-seen', false)) return;
  const b = $('ctl-tilt');
  if (!b) return;
  b.classList.add('pulse');
  b.dataset.tip = 'Flat map or 3D';
  const done = () => { b.classList.remove('pulse'); store.set('ff-tilt-seen', true); };
  b.addEventListener('click', done, { once: true });
  setTimeout(done, 15000);
}

let is3d = true, youMarker = null;
const SUN = '<svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="1.8"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

function setBase(mode) {
  baseMode = mode;
  store.set('ff-mode', mode);
  const isLightUi = mode === 'light' || mode === 'satellite-light';
  document.body.dataset.base = isLightUi ? 'light' : mode;
  if (map?.getLayer?.('st-bg')) setBaseMode(map, mode);
  document.querySelectorAll('#layers button[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('btn-theme').innerHTML = isLightUi ? MOON : SUN;
  $('btn-theme').title = isLightUi ? 'Dark mode' : 'Light mode';
  const q = new URLSearchParams(location.search);
  mode === 'light' ? q.delete('map') : q.set('map', mode);
  history.replaceState(null, '', q.toString() ? `?${q}` : location.pathname);
}

function buildControls() {
  $('ctl-in').onclick = () => map?.zoomIn();
  $('ctl-out').onclick = () => map?.zoomOut();
  $('ctl-tilt').onclick = () => { is3d = !is3d; $('ctl-tilt').textContent = is3d ? '2D' : '3D'; map?.easeTo({ pitch: is3d ? 50 : 0, bearing: 0, duration: 800 }); };
  $('ctl-home').onclick = () => map?.flyTo({ ...OVERVIEW, pitch: is3d ? OVERVIEW.pitch : 0, duration: 2000 });
  $('ctl-locate').onclick = () => {
    if (!navigator.geolocation) return;
    $('ctl-locate').classList.add('busy');
    navigator.geolocation.getCurrentPosition((p) => {
      $('ctl-locate').classList.remove('busy');
      const at = [p.coords.longitude, p.coords.latitude];
      if (!youMarker) { const el = document.createElement('div'); el.className = 'you'; youMarker = new maplibregl.Marker({ element: el }); }
      youMarker.setLngLat(at).addTo(map);
      map.flyTo({ center: at, zoom: 15, bearing: 0, duration: 2000 });
    }, () => { $('ctl-locate').classList.remove('busy'); toast('Could not get your location.'); }, { enableHighAccuracy: true, timeout: 10000 });
  };
  $('btn-hide')?.addEventListener('click', () => document.body.classList.toggle('bare'));
  $('layers-btn').onclick = () => $('layers').classList.toggle('open');
  document.querySelectorAll('#layers button[data-mode]').forEach((b) => (b.onclick = () => { setBase(b.dataset.mode); $('layers').classList.remove('open'); }));
  $('btn-theme').onclick = () => {
    if (baseMode === 'night') setBase('satellite-light');
    else if (baseMode === 'satellite-light') setBase('night');
    else setBase(baseMode === 'light' ? 'streets' : 'light');
  };
  const lblBox = $('hl-labels');
  if (lblBox) {
    lblBox.checked = highlights.labels !== false;
    lblBox.onchange = () => { highlights.labels = lblBox.checked; store.set('ff-highlights', highlights); if (map) setHighlights(map, highlights); };
  }
  setBase(baseMode);
}

function buildOnboarding() {
  const steps = [
    ['Welcome to Sytewise', 'Measure any plot or select a Pune benchmark parcel to run UDCPR 2020 FSI, setbacks, future DP corridor clearance, Cost & BOQ, and 3D BIM projection.'],
    ['Measure or Auto-Snap Any Plot', 'Click "Measure Plot" to trace custom corners on the satellite map, or click "⚡ Snap Plot" to auto-snap near map center and detect abutting road width.'],
    ['Project 3D Massing & Export Feasibility Reports', 'In the 7-module dossier, simulate Outright vs JDA vs Commercial strategies, toggle 3D BIM element layers, verify 7/12 & soil tests in the Vault, and preview a 15-section Feasibility Report.'],
  ];
  let i = 0;
  const show = () => {
    $('ob-steps').innerHTML = steps.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('');
    $('ob-body').innerHTML = `<h3>${steps[i][0]}</h3><p>${steps[i][1]}</p>`;
    $('ob-back').hidden = i === 0;
    $('ob-next').textContent = i === steps.length - 1 ? 'Start analyzing' : 'Next';
  };
  const done = () => { $('onboard').hidden = true; store.set('ff-land-onboarded', true); };
  $('ob-next').onclick = () => (i === steps.length - 1 ? done() : (i++, show()));
  $('ob-back').onclick = () => { i = Math.max(0, i - 1); show(); };
  $('ob-skip').onclick = done;
  $('btn-guide').onclick = () => { i = 0; show(); $('onboard').hidden = false; };
  if (!store.get('ff-land-onboarded', false) && !params.has('nointro')) { show(); $('onboard').hidden = false; }
}

// ---------- Benchmark & Saved Plots ----------
async function loadBenchmarkParcels() {
  try {
    const res = await fetch('/data/pune_benchmark_parcels.json');
    if (res.ok) {
      benchmarkParcels = await res.json();
      renderBenchmarkParcelsList();
    }
  } catch {
    benchmarkParcels = [];
  }
}

function renderBenchmarkParcelsList() {
  const container = $('benchmark-parcel-list');
  if (!container || !benchmarkParcels.length) return;
  container.replaceChildren(...benchmarkParcels.map((p) => {
    const item = document.createElement('div');
    item.className = 'benchmark-parcel-item';
    item.innerHTML = `
      <div class="p-title">📍 ${esc(p.name)}</div>
      <div class="p-meta">${esc(p.loc)} · ${p.area.toLocaleString()} m² · Road ${p.road}m · ${p.zone}</div>
    `;
    item.onclick = () => flyToBenchmarkParcel(p);
    return item;
  }));
}

function closePlotDrawer() {
  const container = document.getElementById('plot-intel-drawer-wrap');
  if (container) container.hidden = true;
}

function loadSavedPlots() {
  renderSavedPlotsList();
}

function saveCurrentPlot(customName = null) {
  const d = measureEngine?.getPlotData();
  if (!d || !d.points.length) {
    toast('Please trace plot corners on the map first.');
    return;
  }

  const defaultName = typeof customName === 'string' && customName
    ? customName
    : `Plot at ${currentDossier?.locality?.name || 'Pune'} (${d.areaSqFt.toLocaleString()} sq ft)`;
  const name = prompt('Enter a name for this plot:', defaultName);
  if (!name) return;

  const newPlot = {
    id: 'plot-' + Date.now(),
    name,
    locality: currentDossier?.locality?.name || 'Pune',
    areaSqFt: d.areaSqFt,
    areaGuntha: d.areaGuntha,
    perimeterM: d.perimeterM,
    points: d.points,
    centroid: d.centroid || d.points[0],
    roadWidthM: currentPlotRoadWidth,
    verificationVault: currentFeasibilityOptions.verificationVault || {},
    timestamp: new Date().toISOString()
  };

  savedPlots.unshift(newPlot);
  store.set('ff-saved-plots', savedPlots);
  renderSavedPlotsList();
  toast(`✅ Plot "${name}" saved to your portfolio!`);
}

function renderSavedPlotsList() {
  const countEl = $('saved-plots-count');
  const container = $('saved-plots-list');
  const compareBtn = $('btn-compare-saved-plots');
  if (countEl) countEl.textContent = savedPlots.length;
  if (compareBtn) {
    compareBtn.hidden = savedPlots.length < 2;
    compareBtn.onclick = () => openComparePlotsModal();
  }
  if (!container) return;

  if (!savedPlots.length) {
    container.innerHTML = '<div style="font-size:11px;color:var(--muted);padding:4px 0;">No saved plots yet. Trace a plot and click "Save".</div>';
    return;
  }

  container.replaceChildren(...savedPlots.map((p, idx) => {
    const item = document.createElement('div');
    item.className = 'benchmark-parcel-item';
    item.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div class="p-title">📍 ${esc(p.name)}</div>
        <button class="iconbtn del-plot-btn" title="Delete plot" style="font-size:11px;padding:2px 4px;color:var(--muted);">✕</button>
      </div>
      <div class="p-meta">${esc(p.locality)} · ${p.areaSqFt.toLocaleString()} sq ft (${p.areaGuntha} Guntha) · Road ${p.roadWidthM}m</div>
    `;

    item.querySelector('.del-plot-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      savedPlots.splice(idx, 1);
      store.set('ff-saved-plots', savedPlots);
      renderSavedPlotsList();
    });

    item.onclick = () => flyToSavedPlot(p);
    return item;
  }));
}

function flyToSavedPlot(p) {
  closePlotDrawer();
  const lat = p.centroid?.[1] || p.points[0][1];
  const lng = p.centroid?.[0] || p.points[0][0];

  map?.flyTo({
    center: [lng, lat],
    zoom: 17.0,
    pitch: 50,
    duration: 2000,
    essential: true
  });

  if (measureEngine) {
    measureEngine.setPoints(p.points);
    startMeasuring();
    updateMeasureBar(measureEngine.getPlotData());
  }

  currentPlotRoadWidth = p.roadWidthM || 18;
  currentFeasibilityOptions = { ...currentFeasibilityOptions, verificationVault: p.verificationVault || {}, floorsOverride: null };
  const plotData = {
    points: p.points,
    coordinates: p.points,
    areaSqFt: p.areaSqFt,
    areaGuntha: p.areaGuntha,
    perimeterM: p.perimeterM,
    centroid: [lng, lat],
    isClosed: true,
  };
  openPlotDossier(plotData, p.locality);
}

function flyToLocation(lat, lng, label) {
  closePlotDrawer();
  if (targetMarker) targetMarker.remove();
  targetMarker = new maplibregl.Marker({ color: '#ffaa00' })
    .setLngLat([lng, lat])
    .addTo(map);
  map?.flyTo({
    center: [lng, lat],
    zoom: 16.5,
    pitch: 45,
    duration: 2000,
    essential: true
  });
  toast(`📍 Centered on ${label}. Click "Measure Plot" or "Snap Plot" to analyze land.`);
}

function flyToBenchmarkParcel(parcel) {
  closePlotDrawer();
  if (targetMarker) {
    targetMarker.remove();
    targetMarker = null;
  }

  const lat = parcel.lat, lng = parcel.lng;
  map?.flyTo({
    center: [lng, lat],
    zoom: 17.0,
    pitch: 45,
    duration: 2000,
    essential: true
  });

  const sideM = Math.sqrt(parcel.area);
  const dLat = (sideM / 111320.0) / 2;
  const dLng = (sideM / (111320.0 * Math.cos((lat * Math.PI) / 180))) / 2;
  const poly = [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat - dLat],
    [lng + dLng, lat + dLat],
    [lng - dLng, lat + dLat],
    [lng - dLng, lat - dLat],
  ];

  currentPlotRoadWidth = parcel.road || 18;
  currentFeasibilityOptions = {
    ...currentFeasibilityOptions,
    landRatePerSqFtOverride: parcel.market,
    floorsOverride: null,
    verificationVault: {},
  };

  if (measureEngine) {
    measureEngine.clear3DMassing();
    measureEngine.setPoints(poly.slice(0, 4));
    startMeasuring();
    updateMeasureBar(measureEngine.getPlotData());
  }
  toast(`📍 ${parcel.name}: Plot highlighted. Click "Sytewise Dossier" to view feasibility.`);
}

// ---------- Universal Location, Plot & Reference Search ----------
function buildSearch() {
  const input = $('q'), list = $('q-results');
  let items = [], active = -1;
  let geocodeDebounce = null;
  const close = () => { list.hidden = true; active = -1; };

  const render = async () => {
    const q = input.value.trim();
    if (!q) { close(); return; }

    const results = [];
    const coord = parseCoordinates(q);
    if (coord) results.push(coord);
    results.push(...searchLocalities(PUNE_LOCALITIES_GEO.features, q, 3));
    results.push(...searchBenchmarkParcels(benchmarkParcels, q, 3));
    results.push(...searchSocieties(data.societies, q, 4).map(s => ({
      type: 'society',
      name: s.name,
      subtitle: `${s.locality || ''} · Context Landmark`,
      lat: s.lat,
      lng: s.lng,
      society: s
    })));
    items = results.slice(0, 8);

    if (!items.length && q.length >= 3) {
      list.innerHTML = '<li class="empty">Searching map locations...</li>';
      list.hidden = false;
      clearTimeout(geocodeDebounce);
      geocodeDebounce = setTimeout(async () => {
        const places = await geocodeLocation(q, { lat: OVERVIEW.center[1], lon: OVERVIEW.center[0], limit: 4 });
        if (places.length && input.value.trim() === q) {
          items = places;
          drawRows();
        } else if (!items.length) {
          list.innerHTML = '<li class="empty">No location or parcel found</li>';
          list.hidden = false;
        }
      }, 350);
      return;
    }
    drawRows();
  };

  const drawRows = () => {
    if (!items.length) { list.innerHTML = '<li class="empty">No match found</li>'; list.hidden = false; return; }
    const rows = items.map((item, i) => {
      const li = document.createElement('li');
      li.className = i === active ? 'on' : '';
      const typeBadge = { coord: '🧭 Coordinates', locality: '📍 Locality', plot: '📐 Land Plot', society: '🏢 Landmark', place: '🌐 Map Place' }[item.type] || '';
      li.innerHTML = `<div style="display:flex;flex-direction:column;gap:2px;"><span style="font-weight:600;">${esc(item.name)}</span><span style="font-size:11px;color:var(--muted);">${esc(item.subtitle)}</span></div><span class="tag ${item.type === 'plot' ? 'match' : 'likely'}">${typeBadge}</span>`;
      li.onmousedown = (e) => { e.preventDefault(); pickItem(item); };
      return li;
    });
    list.replaceChildren(...rows);
    list.hidden = false;
  };

  const pickItem = (item) => {
    input.value = item.name;
    close();
    input.blur();
    if (mobile) window.scrollTo(0, 0);
    if (item.type === 'plot') flyToBenchmarkParcel(item.parcel);
    else flyToLocation(item.lat, item.lng, item.name);
  };

  input.oninput = () => { active = -1; render(); };
  input.onfocus = render;
  input.onblur = close;
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      drawRows();
    } else if (e.key === 'Enter' && items.length) {
      pickItem(items[Math.max(0, active)]);
    } else if (e.key === 'Escape') {
      close();
      input.blur();
    }
  };
  addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); input.focus(); }
  });
}

function formatCompactPrice(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1).replace(/\.0$/, '')} L`;
  return `₹${n.toLocaleString()}`;
}

function getFilteredConstructionItems() {
  const all = [...cachedReraOngoing, ...cachedOsmOngoing];
  if (ongoingSubFilter === 'rera') return cachedReraOngoing;
  if (ongoingSubFilter === 'osm') return cachedOsmOngoing;
  if (ongoingSubFilter === 'commercial') return all.filter((x) => String(x.kind || '').toLowerCase().includes('commercial') || String(x.configText || '').toLowerCase().includes('office'));
  if (ongoingSubFilter === 'near27') return all.filter((x) => /^(2025|2026|2027)$/.test(String(x.possession || '').trim()));
  return all;
}

function updateConstructionMapLayer() {
  if (!map) return;
  const visibleItems = getFilteredConstructionItems();
  setConstructionData(map, visibleItems);
  const btn = $('btn-ongoing');
  if (btn) {
    btn.textContent = ongoingFilterActive ? `🚧 Construction (${visibleItems.length})` : '🚧 Ongoing Construction';
  }
  const statEl = $('uc-nearby-stat');
  if (statEl && ongoingFilterActive) {
    const c = map.getCenter();
    const kLng = Math.cos((c.lat * Math.PI) / 180) * 111.32;
    const within2Km = visibleItems.filter((it) => Math.hypot((it.lat - c.lat) * 111.32, (it.lng - c.lng) * kLng) <= 2.0).length;
    statEl.textContent = `🚧 ${within2Km} active within 2 km · ${cachedReraOngoing.length.toLocaleString()} MahaRERA + ${cachedOsmOngoing.length} Live OSM`;
  }
}

function initOngoingConstructionFilter() {
  if (!map) return;
  const btn = $('btn-ongoing');
  const filterBar = $('uc-filter-bar');
  if (!btn) return;

  cachedReraOngoing = filterOngoingConstructionProjects(data?.societies || []);

  let moveTimer = null;
  const refreshOsmZones = () => {
    if (!ongoingFilterActive || !map) return;
    updateConstructionMapLayer();
    clearTimeout(moveTimer);
    moveTimer = setTimeout(async () => {
      const osmItems = await fetchLiveOsmConstructionZones(map.getBounds());
      if (!ongoingFilterActive) return;
      if (osmItems?.length) {
        const seen = new Set(cachedOsmOngoing.map((x) => x.id));
        let added = 0;
        for (const it of osmItems) {
          if (!seen.has(it.id)) {
            seen.add(it.id);
            cachedOsmOngoing.push(it);
            added++;
          }
        }
        if (added > 0) updateConstructionMapLayer();
      }
    }, 350);
  };

  map.on('moveend', refreshOsmZones);

  filterBar?.querySelectorAll('.uc-pill').forEach((pill) => {
    pill.onclick = () => {
      ongoingSubFilter = pill.dataset.uc || 'all';
      filterBar.querySelectorAll('.uc-pill').forEach((p) => p.classList.toggle('on', p === pill));
      updateConstructionMapLayer();
    };
  });

  map.on('mouseenter', 'uc-pin', () => { if (!measureEngine?.isActive) map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'uc-pin', () => { if (!measureEngine?.isActive) map.getCanvas().style.cursor = ''; });
  map.on('click', 'uc-pin', (e) => {
    if (measureEngine?.isActive || !e.features?.length) return;
    const f = e.features[0];
    const p = f.properties || {};
    const coords = f.geometry.coordinates.slice();
    const reraList = p.reraId ? String(p.reraId).split('/').map((s) => s.trim()).filter(Boolean) : [];
    const priceRange = p.priceMin && p.priceMax
      ? `${formatCompactPrice(p.priceMin)} – ${formatCompactPrice(p.priceMax)}`
      : (p.priceMin ? `From ${formatCompactPrice(p.priceMin)}` : '');

    ongoingPopup?.remove();
    ongoingPopup = new maplibregl.Popup({ className: 'uc-popup', closeButton: true, maxWidth: '350px' })
      .setLngLat(coords)
      .setHTML(`
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;flex-wrap:wrap;">
          <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:${reraList.length ? 'rgba(245,158,11,0.18)' : 'rgba(14,165,233,0.18)'};color:${reraList.length ? '#f59e0b' : '#38bdf8'};">${esc(p.status)}</span>
          ${p.kind ? `<span style="font-size:10px;text-transform:uppercase;color:var(--muted);font-weight:700;">${esc(p.kind)}</span>` : ''}
          ${p.possession ? `<span style="font-size:10.5px;color:var(--muted);">Poss: <b>${esc(p.possession)}</b></span>` : ''}
        </div>
        <div style="font-size:14px;font-weight:700;margin-bottom:2px;">🚧 ${esc(p.name)}</div>
        <div style="font-size:11px;color:var(--muted);margin-bottom:7px;">📍 ${esc(p.locality)}${p.developer ? ` · By <b>${esc(p.developer)}</b>` : ''}</div>

        ${reraList.length ? `
          <div style="background:rgba(245,158,11,0.10);border:1px solid rgba(245,158,11,0.3);border-radius:7px;padding:6px 8px;margin-bottom:7px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;margin-bottom:3px;">
              <b style="color:#f59e0b;">✓ MahaRERA Reg (${reraList.length} Phase${reraList.length > 1 ? 's' : ''})</b>
              <a href="https://maharerait.maharashtra.gov.in/" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700;">Verify Portal ↗</a>
            </div>
            <div style="font-family:monospace;font-size:10px;word-break:break-word;">${reraList.map((id) => esc(id)).join(' · ')}</div>
          </div>
        ` : ''}

        ${(p.acres || p.towers || p.units || p.psfNow || priceRange) ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;font-size:10.5px;background:var(--chip);padding:6px 8px;border-radius:7px;margin-bottom:7px;">
            ${p.acres ? `<div>Land Area: <b>${esc(p.acres)} Acres</b></div>` : ''}
            ${p.towers ? `<div>Towers: <b>${esc(p.towers)}</b></div>` : ''}
            ${p.units ? `<div>Sanctioned Units: <b>${Number(p.units).toLocaleString()}</b></div>` : ''}
            ${p.psfNow ? `<div>Quoted Rate: <b>₹${Number(p.psfNow).toLocaleString()}/ft²</b></div>` : ''}
            ${priceRange ? `<div style="grid-column:1/-1;">Ticket Size: <b>${esc(priceRange)}</b></div>` : ''}
            ${p.configText ? `<div style="grid-column:1/-1;color:var(--muted);">${esc(p.configText)}</div>` : ''}
          </div>
        ` : (p.configText ? `<div style="font-size:10.5px;color:var(--muted);margin-bottom:6px;">${esc(p.configText)}</div>` : '')}

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:7px;">
          ${p.brochureUrl ? `<a href="${esc(p.brochureUrl)}" target="_blank" rel="noopener" style="font-size:10.5px;padding:4px 8px;border-radius:6px;border:1px solid var(--chip-line);background:var(--chip);color:var(--text);font-weight:600;">📄 Brochure PDF ↗</a>` : ''}
          ${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener" style="font-size:10.5px;padding:4px 8px;border-radius:6px;border:1px solid var(--chip-line);background:var(--chip);color:var(--text);font-weight:600;">🔗 Source Record ↗</a>` : ''}
          <button type="button" class="btn-measure-near-uc" style="font-size:10.5px;padding:4px 8px;border-radius:6px;border:none;background:#d97706;color:#fff;font-weight:600;cursor:pointer;">📐 Measure Plot Here</button>
        </div>

        <div style="font-size:10px;color:var(--muted);border-top:1px solid var(--line);padding-top:4px;">Verified Source: ${esc(p.source)}</div>
      `)
      .addTo(map);

    ongoingPopup.getElement()?.querySelector('.btn-measure-near-uc')?.addEventListener('click', () => {
      ongoingPopup?.remove();
      map.flyTo({ center: coords, zoom: 16.5, duration: 900 });
      startMeasuring();
    });
  });

  btn.onclick = () => {
    ongoingFilterActive = !ongoingFilterActive;
    btn.classList.toggle('on', ongoingFilterActive);
    if (filterBar) filterBar.hidden = !ongoingFilterActive;
    setConstructionVisible(map, ongoingFilterActive);
    if (ongoingFilterActive) {
      updateConstructionMapLayer();
      refreshOsmZones();
      toast(`🚧 Showing ${cachedReraOngoing.length.toLocaleString()} MahaRERA ongoing sites + live OSM construction zones.`);
    } else {
      ongoingPopup?.remove();
      updateConstructionMapLayer();
    }
  };
}

// ---------- Plot Measurement & Land Intelligence ----------
function initPlotMeasurement() {
  if (!map) return;
  measureEngine = new PlotMeasureEngine(map, {
    onChange: (metrics) => updateMeasureBar(metrics),
    onComplete: (d) => {
      updateMeasureBar(d);
      $('m-analyze').disabled = false;
    }
  });

  $('btn-measure')?.addEventListener('click', () => {
    if (measureEngine.isActive) stopMeasuring();
    else startMeasuring();
  });

  $('m-close')?.addEventListener('click', stopMeasuring);
  $('m-clear')?.addEventListener('click', () => {
    measureEngine.clear();
    $('m-analyze').disabled = true;
    updateMeasureBar(measureEngine.getPlotData());
  });
  $('m-save')?.addEventListener('click', () => saveCurrentPlot());
  $('m-undo')?.addEventListener('click', () => {
    measureEngine.undo();
    const d = measureEngine.getPlotData();
    $('m-analyze').disabled = !d.isClosed && d.points.length < 3;
    updateMeasureBar(d);
  });
  $('m-snap')?.addEventListener('click', () => {
    const snap = measureEngine?.autoSnapPlotAt();
    if (!snap) return;
    currentPlotRoadWidth = snap.inferredRoadM || 18;
    updateMeasureBar(snap.data);
    $('m-analyze').disabled = false;
    toast(snap.snappedToFeature
      ? `⚡ Snapped to map footprint · Road: ${currentPlotRoadWidth}m`
      : `📐 Placed starter 72×56m box (no parcel polygon under crosshair — drag corners to match site)`);
  });
  $('m-analyze')?.addEventListener('click', () => {
    const d = measureEngine.getPlotData();
    if (!d.points.length) return;
    openPlotDossier(d);
  });
}

function startMeasuring() {
  $('measure-bar').hidden = false;
  $('btn-measure').classList.add('on');
  $('btn-measure').textContent = '✕ Stop Measuring';
  measureEngine?.start();
}

function stopMeasuring() {
  $('measure-bar').hidden = true;
  $('btn-measure').classList.remove('on');
  $('btn-measure').textContent = '📐 Measure Plot';
  measureEngine?.stop();
}

function updateMeasureBar(metrics) {
  if (!metrics) return;
  $('m-pts').textContent = metrics.points.length;
  $('m-area').textContent = metrics.areaSqFt > 0
    ? `${metrics.areaSqFt.toLocaleString()} sq ft (${metrics.areaGuntha} Guntha)`
    : '0 sq ft';
  $('m-peri').textContent = `${metrics.perimeterM} m (${metrics.perimeterFt} ft)`;
  $('m-analyze').disabled = !(metrics.isClosed || metrics.points.length >= 3);
}

function openPlotDossier(plotData, localityHint = null, activeTab = 'tp-zoning') {
  let loc = localityHint;
  if (!loc && data?.societies?.length && plotData.centroid) {
    const c = plotData.centroid;
    const cLng = Array.isArray(c) ? (c[0] > 70 ? c[0] : c[1]) : (c.lng ?? 73.85);
    const cLat = Array.isArray(c) ? (c[0] > 70 ? c[1] : c[0]) : (c.lat ?? 18.52);
    const localPool = societyGrid ? queryNearbyGrid(societyGrid, cLng, cLat, 3.0) : data.societies;
    let minD = Infinity;
    let bestLoc = null;
    for (const s of localPool) {
      const d = (s.lng - cLng) ** 2 + (s.lat - cLat) ** 2;
      if (d < minD) { minD = d; bestLoc = s.locality; }
    }
    // Only trust society locality when within ~2.5km; otherwise let ASR/locality coordinates resolve cleanly
    if (bestLoc && minD < 0.0005) loc = bestLoc;
  }

  const c = plotData.centroid || [73.85, 18.52];
  const coordLng = Array.isArray(c) ? (c[0] > 70 ? c[0] : c[1]) : (c.lng ?? 73.85);
  const coordLat = Array.isArray(c) ? (c[0] > 70 ? c[1] : c[0]) : (c.lat ?? 18.52);
  const geoKey = `${coordLat.toFixed(3)},${coordLng.toFixed(3)}`;
  if (lastLiveGeoKey && lastLiveGeoKey !== geoKey) {
    delete currentFeasibilityOptions.liveOsm;
    delete currentFeasibilityOptions.liveOsmRoads;
    delete currentFeasibilityOptions.liveElevation;
    delete currentFeasibilityOptions.liveRainfall;
    delete currentFeasibilityOptions.liveGroundwater;
    delete currentFeasibilityOptions.reverseGeo;
    delete currentFeasibilityOptions.roadWidthConfirmed;
    currentPlotRoadWidth = null;
  }
  lastLiveGeoKey = geoKey;

  if (!currentFeasibilityOptions.liveOsmRoads) {
    const vecRoad = measureEngine?.getAbuttingRoadAt([coordLng, coordLat]);
    if (vecRoad) {
      currentFeasibilityOptions.liveOsmRoads = { success: true, count: 1, primaryRoad: vecRoad, roads: [vecRoad], source: vecRoad.source };
    }
  }

  currentDossier = generateLandIntelligenceDossier(plotData, {
    localityName: loc || '',
    roadWidthM: currentPlotRoadWidth,
    roadWidthConfirmed: Boolean(currentFeasibilityOptions.roadWidthConfirmed || currentPlotRoadWidth),
    quality: currentPlotQuality,
    nearbySocieties: data?.societies || [],
    ...currentFeasibilityOptions
  });
  showPlotDrawer(activeTab);

  // Auto-fetch real-time OSM amenities, abutting OSM roads, multi-point DEM grid, Open-Meteo rainfall/RWH, India-WRIS groundwater & Nominatim reverse geocode
  if (!currentFeasibilityOptions.liveOsm || !currentFeasibilityOptions.liveOsmRoads || !currentFeasibilityOptions.liveElevation || !currentFeasibilityOptions.liveRainfall || !currentFeasibilityOptions.liveGroundwater || !currentFeasibilityOptions.reverseGeo) {
    const reqId = ++activeDossierReqId;
    const estRoofSqM = Math.max(150, Math.round((currentDossier?.tpZoning?.maxGroundCoverageSqFt || 4000) / 10.7639));
    Promise.allSettled([
      fetchLiveOsmAmenities(coordLat, coordLng, 3500),
      fetchLiveOsmRoadIntel(coordLat, coordLng, 90),
      fetchLiveTerrainElevation(coordLat, coordLng, plotData.points || plotData.polygon, plotData.areaSqM || plotData.areaM2),
      fetchLiveRainfallAndRwh(coordLat, coordLng, estRoofSqM, plotData.areaSqM || plotData.areaM2 || 4000),
      fetchLiveGroundwaterBaseline(coordLat, coordLng),
      fetchLiveReverseGeocode(coordLat, coordLng)
    ]).then(([osmRes, roadRes, elevRes, rainRes, gwRes, revRes]) => {
      if (reqId !== activeDossierReqId) return;
      const updates = {};
      if (osmRes.status === 'fulfilled' && osmRes.value?.success) updates.liveOsm = osmRes.value;
      if (roadRes.status === 'fulfilled' && roadRes.value?.success) updates.liveOsmRoads = roadRes.value;
      if (elevRes.status === 'fulfilled' && elevRes.value?.success) updates.liveElevation = elevRes.value;
      if (rainRes.status === 'fulfilled' && rainRes.value) updates.liveRainfall = rainRes.value;
      if (gwRes.status === 'fulfilled' && gwRes.value) updates.liveGroundwater = gwRes.value;
      if (revRes.status === 'fulfilled' && revRes.value?.success) updates.reverseGeo = revRes.value;
      if (!Object.keys(updates).length) return;

      currentFeasibilityOptions = { ...currentFeasibilityOptions, ...updates };
      currentDossier = generateLandIntelligenceDossier(plotData, {
        localityName: loc || '',
        roadWidthM: currentPlotRoadWidth,
        roadWidthConfirmed: Boolean(currentFeasibilityOptions.roadWidthConfirmed || currentPlotRoadWidth),
        quality: currentPlotQuality,
        nearbySocieties: data?.societies || [],
        ...currentFeasibilityOptions
      });

      const wrap = document.getElementById('plot-intel-drawer-wrap');
      if (wrap && !wrap.hidden) {
        const curPane = wrap.querySelector('.tab-pane.active')?.id?.replace(/^pane-/, '') || activeTab;
        showPlotDrawer(curPane);
      }
    });
  }
}

function openComparePlotsModal() {
  if (!savedPlots || savedPlots.length < 2) return;
  document.getElementById('compare-plots-modal')?.remove();

  const evaluated = savedPlots.slice(0, 4).map((p) => {
    const d = generateLandIntelligenceDossier(
      { points: p.points, areaSqM: p.areaSqFt / 10.7639, perimeterM: p.perimeterM, centroid: p.centroid },
      { localityName: p.locality, roadWidthM: p.roadWidthM || 18, nearbySocieties: data?.societies || [] }
    );
    return { saved: p, dossier: d };
  });

  const bestRoiIdx = evaluated.reduce((best, cur, i, arr) =>
    cur.dossier.costFeasibility.roiPercent > arr[best].dossier.costFeasibility.roiPercent ? i : best, 0);

  const modal = document.createElement('div');
  modal.id = 'compare-plots-modal';
  modal.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(2,6,23,0.78);backdrop-filter:blur(8px);display:grid;place-items:center;padding:20px;';
  modal.innerHTML = `
    <div style="width:min(980px,100%);max-height:88vh;overflow:auto;background:var(--plot-bg);color:var(--text);border:1px solid var(--plot-panel-border);border-radius:16px;padding:18px 22px;box-shadow:0 24px 60px rgba(0,0,0,0.55);">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:14px;">
        <div>
          <h3 style="margin:0;font-size:17px;">⚖️ Multi-Plot Portfolio Comparison (${evaluated.length} Saved Sites)</h3>
          <div style="font-size:11.5px;color:var(--muted);">Side-by-side UDCPR FSI, CapEx, IRR, Profit &amp; Road Clearance benchmarking</div>
        </div>
        <button id="btn-close-compare" class="iconbtn" style="font-size:16px;">✕</button>
      </div>
      <div style="overflow-x:auto;">
        <table class="info-table" style="min-width:680px;">
          <tr>
            <th>Metric / Site</th>
            ${evaluated.map((e, i) => `<th>${esc(e.saved.name)} ${i === bestRoiIdx ? '<span class="badge match">TOP ROI</span>' : ''}<br><small style="color:var(--muted);">${esc(e.saved.locality)}</small></th>`).join('')}
          </tr>
          <tr><td>Plot Area</td>${evaluated.map(e => `<td><b>${e.dossier.metrics.areaSqFt.toLocaleString()} ft²</b> (${e.dossier.metrics.areaGuntha}G)</td>`).join('')}</tr>
          <tr><td>Road Width &amp; FSI</td>${evaluated.map(e => `<td>${e.dossier.tpZoning.roadWidthM}m · <b>${e.dossier.tpZoning.totalAchievableFsi.toFixed(2)} FSI</b></td>`).join('')}</tr>
          <tr><td>Gross Constructed BUA</td>${evaluated.map(e => `<td><b>${e.dossier.costFeasibility.grossBuaSqFt.toLocaleString()} ft²</b></td>`).join('')}</tr>
          <tr><td>Est. Market Land Cost</td>${evaluated.map(e => `<td>₹${(e.dossier.costFeasibility.totalLandCost / 1e7).toFixed(2)} Cr <small>(₹${e.dossier.costFeasibility.landRate.toLocaleString()}/ft²)</small></td>`).join('')}</tr>
          <tr><td>Total Dev. CapEx</td>${evaluated.map(e => `<td><b>₹${(e.dossier.costFeasibility.totalDevelopmentCapEx / 1e7).toFixed(2)} Cr</b></td>`).join('')}</tr>
          <tr><td>Peak Capital Needed</td>${evaluated.map(e => `<td>₹${(e.dossier.costFeasibility.cashflow.peakCapitalNeeded / 1e7).toFixed(2)} Cr (${e.dossier.costFeasibility.cashflow.peakNegativeQuarter})</td>`).join('')}</tr>
          <tr><td>Projected Revenue</td>${evaluated.map(e => `<td>₹${(e.dossier.costFeasibility.projectedRevenue / 1e7).toFixed(2)} Cr</td>`).join('')}</tr>
          <tr class="highlight-row"><td><b>Net Profit &amp; Project ROI</b></td>${evaluated.map(e => `<td><b style="color:${e.dossier.costFeasibility.projectedProfit >= 0 ? '#10b981' : '#ef4444'};">₹${(e.dossier.costFeasibility.projectedProfit / 1e7).toFixed(2)} Cr</b> · <b>${e.dossier.costFeasibility.roiPercent}% ROI</b></td>`).join('')}</tr>
          <tr><td>Annualized Cashflow IRR</td>${evaluated.map(e => `<td><b>${e.dossier.costFeasibility.cashflow.cashflowIrrPercent}% p.a.</b></td>`).join('')}</tr>
          <tr><td>Future DP Road Clearance</td>${evaluated.map(e => `<td>${e.dossier.tpZoning.futureRoads?.nearestRoad ? `${e.dossier.tpZoning.futureRoads.nearestRoad.distanceMeters}m (${e.dossier.tpZoning.futureRoads.nearestRoad.statusLabel})` : 'Clear'}</td>`).join('')}</tr>
          <tr>
            <td>Open Dossier</td>
            ${evaluated.map((e, i) => `<td><button class="road-btn on btn-jump-compare" data-idx="${i}">Open Site →</button></td>`).join('')}
          </tr>
        </table>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector('#btn-close-compare')?.addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  modal.querySelectorAll('.btn-jump-compare').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = +btn.dataset.idx;
      modal.remove();
      flyToSavedPlot(savedPlots[idx]);
    });
  });
}

function showPlotDrawer(activeTab = 'tp-zoning') {
  if (!currentDossier) return;
  renderPlotIntelligenceDrawer(currentDossier, {
    initialTab: activeTab,
    onRoadWidthChange: (w) => {
      currentPlotRoadWidth = w;
      currentFeasibilityOptions = { ...currentFeasibilityOptions, roadWidthConfirmed: true, floorsOverride: null };
      openPlotDossier(currentDossier.metrics, currentDossier.locality.name, 'tp-zoning');
    },
    onQualityChange: (q) => {
      currentPlotQuality = q;
      currentFeasibilityOptions.specTier = q === 'budget' ? 'affordable' : q === 'premium' ? 'premium' : 'mid';
      openPlotDossier(currentDossier.metrics, currentDossier.locality.name, 'cost');
    },
    onFeasibilityChange: (opts, tab = 'cost') => {
      currentFeasibilityOptions = { ...currentFeasibilityOptions, ...opts };
      openPlotDossier(currentDossier.metrics, currentDossier.locality.name, tab);
    },
    onSavePlot: (dossier) => saveCurrentPlot(`${dossier.locality.name} Gat Plot`),
    onHighlightFutureRoad: (roadId) => measureEngine?.highlightFutureRoad(roadId),
    onShowcaseTour: () => {
      if (measureEngine && currentDossier) {
        if ((!measureEngine.points || measureEngine.points.length < 3) && currentDossier?.metrics?.points) {
          measureEngine.setPoints(currentDossier.metrics.points);
        }
        const h = (currentDossier.costFeasibility.activeFloors || currentDossier.tpZoning.maxFloors || 12) * (currentDossier.tpZoning.propertyUse === 'commercial' ? 3.6 : 3.0);
        measureEngine.show3DMassing(h, {
          dossier: currentDossier,
          totalFloors: currentDossier.costFeasibility.activeFloors || currentDossier.tpZoning.maxFloors,
          propertyUse: currentFeasibilityOptions.propertyUse || 'residential',
          futureRoads: currentDossier.tpZoning.futureRoads,
        });
        measureEngine.startShowcaseTour(currentDossier);
      }
    },
    onGetMapSnapshot: () => new Promise((resolve) => {
      if (!map) { resolve(null); return; }
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        try {
          resolve(map.getCanvas().toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      map.once('render', done);
      map.triggerRepaint();
      setTimeout(done, 180);
    }),
    onShow3D: (heightM, options = {}) => {
      if (measureEngine) {
        if ((!measureEngine.points || measureEngine.points.length < 3) && currentDossier?.metrics?.points) {
          measureEngine.setPoints(currentDossier.metrics.points);
        }
        measureEngine.show3DMassing(heightM, {
          dossier: currentDossier,
          propertyUse: currentFeasibilityOptions.propertyUse || 'residential',
          onModelParamsChange: ({ floors, propertyUse } = {}) => {
            currentFeasibilityOptions = {
              ...currentFeasibilityOptions,
              ...(propertyUse ? { propertyUse } : {}),
              ...(Number.isFinite(floors) ? { floorsOverride: floors } : {}),
            };
            if (currentDossier?.metrics) {
              currentDossier = generateLandIntelligenceDossier(currentDossier.metrics, {
                localityName: currentDossier.locality?.name || (cityId === 'pune' ? 'Baner' : 'Sector 54'),
                roadWidthM: currentPlotRoadWidth,
                quality: currentPlotQuality,
                nearbySocieties: data?.societies || [],
                ...currentFeasibilityOptions,
              });
            }
          },
          ...options,
        });
        if (map && currentDossier?.metrics?.centroid) {
          map.flyTo({
            center: currentDossier.metrics.centroid,
            pitch: 60,
            zoom: Math.max(map.getZoom(), 16.8),
            bearing: -20,
            duration: 2200
          });
        }
      }
    },
    onClose: () => {}
  });
}

boot().catch((e) => { console.error(e); document.title = 'ERR ' + e.message; });
