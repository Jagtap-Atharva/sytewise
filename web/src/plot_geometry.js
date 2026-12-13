/**
 * Geodesic Local-Metre Polygon Setback & Containment Geometry for Sytewise
 * Replaces rectangular bounding-box approximations with true edge-by-edge
 * inward polygon offsets following every vertex and frontage angle of a parcel.
 */

const M_PER_DEG_LAT = 111320.0;

function mPerDegLng(lat) {
  return M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

function signedAreaM2(ptsM) {
  let area2 = 0;
  for (let i = 0; i < ptsM.length; i++) {
    const a = ptsM[i];
    const b = ptsM[(i + 1) % ptsM.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return area2 / 2;
}

function lineIntersect2D(p1, d1, p2, d2) {
  const denom = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(denom) < 1e-8) return null;
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const t = (dx * d2[1] - dy * d2[0]) / denom;
  return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
}

/**
 * Computes an inward mitered setback polygon for any traced plot parcel [lng, lat][].
 * Edge with `frontEdgeIndex` (or longest edge by default) receives `frontSetbackM`;
 * remaining edges receive `sideRearSetbackM`.
 */
export function computeInwardSetbackPolygon(points = [], frontSetbackM = 4.5, sideRearSetbackM = 3.0, frontEdgeIndex = null) {
  if (!Array.isArray(points) || points.length < 3) {
    return { valid: false, insetRing: [], buildableAreaSqM: 0, edgeMids: null, buildableWidthM: 0, buildableHeightM: 0 };
  }

  // Strip duplicate closing vertex if present
  const open = (points.length > 3 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1])
    ? points.slice(0, -1)
    : points.slice();

  if (open.length < 3) {
    return { valid: false, insetRing: [], buildableAreaSqM: 0, edgeMids: null, buildableWidthM: 0, buildableHeightM: 0 };
  }

  const cLng = open.reduce((s, p) => s + p[0], 0) / open.length;
  const cLat = open.reduce((s, p) => s + p[1], 0) / open.length;
  const kLng = mPerDegLng(cLat);
  const kLat = M_PER_DEG_LAT;

  let ptsM = open.map(([lng, lat]) => [(lng - cLng) * kLng, (lat - cLat) * kLat]);
  const rawArea = signedAreaM2(ptsM);
  if (Math.abs(rawArea) < 1) {
    return { valid: false, insetRing: [], buildableAreaSqM: 0, edgeMids: null, buildableWidthM: 0, buildableHeightM: 0 };
  }

  // Enforce counter-clockwise ordering so left-hand normal (-dy, dx) ALWAYS points inward
  if (rawArea < 0) {
    ptsM = ptsM.reverse();
  }

  const n = ptsM.length;
  let longestIdx = 0;
  let longestLen = -1;
  const edges = [];

  for (let i = 0; i < n; i++) {
    const a = ptsM[i];
    const b = ptsM[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1e-6;
    if (len > longestLen) {
      longestLen = len;
      longestIdx = i;
    }
    edges.push({ a, b, dir: [dx / len, dy / len], normalIn: [-dy / len, dx / len], len });
  }

  const frontIdx = Number.isInteger(frontEdgeIndex) && frontEdgeIndex >= 0 && frontEdgeIndex < n ? frontEdgeIndex : longestIdx;

  // Compute inward-shifted line origin for each edge
  const shifted = edges.map((e, i) => {
    const inset = i === frontIdx ? Math.max(0, frontSetbackM) : Math.max(0, sideRearSetbackM);
    return {
      p: [e.a[0] + e.normalIn[0] * inset, e.a[1] + e.normalIn[1] * inset],
      dir: e.dir,
      inset,
    };
  });

  // Intersect adjacent shifted edges to get inset corners (miter clamped for acute angles)
  const insetPtsM = [];
  for (let i = 0; i < n; i++) {
    const prev = shifted[(i - 1 + n) % n];
    const curr = shifted[i];
    const orig = ptsM[i];
    let pt = lineIntersect2D(prev.p, prev.dir, curr.p, curr.dir);
    if (!pt) {
      pt = curr.p;
    } else {
      const dist = Math.hypot(pt[0] - orig[0], pt[1] - orig[1]);
      const maxMiter = Math.max(prev.inset, curr.inset) * 3.0;
      if (dist > maxMiter && dist > 1e-6) {
        pt = [
          orig[0] + ((pt[0] - orig[0]) / dist) * maxMiter,
          orig[1] + ((pt[1] - orig[1]) / dist) * maxMiter,
        ];
      }
    }
    insetPtsM.push(pt);
  }

  const buildableAreaSqM = Math.max(0, signedAreaM2(insetPtsM));
  // Guard against degenerate inversion when a tiny parcel collapses completely under setbacks
  const origAreaSqM = Math.abs(rawArea);
  if (buildableAreaSqM < 10 || buildableAreaSqM > origAreaSqM * 1.02) {
    return { valid: false, insetRing: [], buildableAreaSqM: 0, edgeMids: null, buildableWidthM: 0, buildableHeightM: 0 };
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of insetPtsM) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const toLngLat = ([x, y]) => [cLng + x / kLng, cLat + y / kLat];
  const insetOpen = insetPtsM.map(toLngLat);
  const insetRing = [...insetOpen, insetOpen[0]];

  const frontMid = toLngLat([
    (insetPtsM[frontIdx][0] + insetPtsM[(frontIdx + 1) % n][0]) / 2,
    (insetPtsM[frontIdx][1] + insetPtsM[(frontIdx + 1) % n][1]) / 2,
  ]);
  const sideIdx = (frontIdx + 1) % n;
  const sideMid = toLngLat([
    (insetPtsM[sideIdx][0] + insetPtsM[(sideIdx + 1) % n][0]) / 2,
    (insetPtsM[sideIdx][1] + insetPtsM[(sideIdx + 1) % n][1]) / 2,
  ]);
  const rearIdx = (frontIdx + Math.max(1, Math.floor(n / 2))) % n;
  const rearMid = toLngLat([
    (insetPtsM[rearIdx][0] + insetPtsM[(rearIdx + 1) % n][0]) / 2,
    (insetPtsM[rearIdx][1] + insetPtsM[(rearIdx + 1) % n][1]) / 2,
  ]);

  return {
    valid: true,
    insetRing,
    buildableAreaSqM: Math.round(buildableAreaSqM),
    buildableWidthM: +(maxX - minX).toFixed(2),
    buildableHeightM: +(maxY - minY).toFixed(2),
    edgeMids: { front: frontMid, side: sideMid, rear: rearMid },
  };
}

/**
 * Ray-casting point-in-polygon check for [lng, lat] containment inside parcel rings.
 */
export function pointInPolygon(point, polygon = []) {
  if (!Array.isArray(point) || !Array.isArray(polygon) || polygon.length < 3) return false;
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}
