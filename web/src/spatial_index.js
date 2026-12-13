/**
 * Lightweight 2D spatial grid hash (~0.025° ≈ 2.7 km cells) for O(1) nearby parcel
 * and RERA society catchment queries without linear scans over thousands of entries.
 */

const CELL_DEG = 0.025;
const gridCache = new WeakMap();

export function createSocietyGridIndex(societies = []) {
  const cells = new Map();
  if (!Array.isArray(societies)) return { cellDeg: CELL_DEG, cells };

  for (let i = 0; i < societies.length; i++) {
    const s = societies[i];
    if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lng)) continue;
    const cx = Math.floor(s.lng / CELL_DEG);
    const cy = Math.floor(s.lat / CELL_DEG);
    const key = `${cx},${cy}`;
    let bucket = cells.get(key);
    if (!bucket) {
      bucket = [];
      cells.set(key, bucket);
    }
    bucket.push(s);
  }

  return { cellDeg: CELL_DEG, cells };
}

export function getOrBuildSocietyGrid(societies) {
  if (!Array.isArray(societies)) return null;
  let cached = gridCache.get(societies);
  if (!cached) {
    cached = createSocietyGridIndex(societies);
    gridCache.set(societies, cached);
  }
  return cached;
}

export function queryNearbyGrid(indexOrArray, lng, lat, radiusKm = 5.5) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return [];
  const index = Array.isArray(indexOrArray) ? getOrBuildSocietyGrid(indexOrArray) : indexOrArray;
  if (!index || !index.cells) return [];

  const cellSpan = Math.max(1, Math.ceil((radiusKm / 100) / (index.cellDeg || CELL_DEG)));
  const cx0 = Math.floor(lng / (index.cellDeg || CELL_DEG));
  const cy0 = Math.floor(lat / (index.cellDeg || CELL_DEG));

  const out = [];
  for (let dx = -cellSpan; dx <= cellSpan; dx++) {
    for (let dy = -cellSpan; dy <= cellSpan; dy++) {
      const bucket = index.cells.get(`${cx0 + dx},${cy0 + dy}`);
      if (bucket) {
        for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
      }
    }
  }
  return out;
}
