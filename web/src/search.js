// Society search: every query word must appear in name, developer or locality.
export const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function searchSocieties(societies, query, limit = 8) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const s of societies) {
    const name = norm(s.name);
    const hay = `${name} ${norm(s.developer)} ${norm(s.locality)}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const q = words.join(' ');
    const score = (name.startsWith(q) ? 4 : 0) + (name.includes(q) ? 2 : 0) + (words.every((w) => name.includes(w)) ? 1 : 0) + (s.verified ? 0.5 : 0);
    out.push({ s, score });
  }
  return out.sort((a, b) => b.score - a.score || a.s.name.length - b.s.name.length).slice(0, limit).map((r) => r.s);
}

/**
 * Parse coordinates from query string
 * Supports: "18.552, 73.945", "18.552 73.945", "73.945, 18.552"
 */
export function parseCoordinates(query) {
  if (!query || typeof query !== 'string') return null;
  const trimmed = query.trim();
  const match = trimmed.match(/^([-+]?\d{1,2}(?:\.\d+)?)[,\s]+([-+]?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  let val1 = parseFloat(match[1]);
  let val2 = parseFloat(match[2]);
  if (isNaN(val1) || isNaN(val2)) return null;

  // Determine latitude (typically ~18.x in Pune) vs longitude (~73.x in Pune)
  let lat, lng;
  if (val1 >= -90 && val1 <= 90 && val2 >= -180 && val2 <= 180) {
    if (val1 < 40 && val2 > 60) {
      // standard lat, lng for India
      lat = val1;
      lng = val2;
    } else if (val2 < 40 && val1 > 60) {
      // lng, lat format
      lat = val2;
      lng = val1;
    } else {
      lat = val1;
      lng = val2;
    }
    return {
      type: 'coord',
      name: `Coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      subtitle: 'GPS Location · Click to fly & measure',
      lat,
      lng,
      formatted: `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    };
  }
  return null;
}

/**
 * Universal search combining coordinates, localities, benchmark parcels, societies, and live geocoding
 */
export function searchLocalities(localities, query, limit = 5) {
  const q = norm(query);
  if (!q) return [];
  const matches = [];
  for (const loc of localities) {
    const rawName = loc.name || loc.properties?.name || '';
    const n = norm(rawName);
    if (!n) continue;
    if (n.startsWith(q)) {
      matches.push({ score: 10, loc, name: rawName });
    } else if (n.includes(q)) {
      matches.push({ score: 5, loc, name: rawName });
    }
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, limit).map((m) => {
    const lat = m.loc.lat ?? m.loc.geometry?.coordinates?.[1];
    const lng = m.loc.lng ?? m.loc.geometry?.coordinates?.[0];
    return {
      type: 'locality',
      name: m.name,
      subtitle: 'Pune Locality / Zone',
      lat,
      lng,
      locality: m.loc
    };
  });
}

export function searchBenchmarkParcels(parcels, query, limit = 5) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const p of parcels) {
    const hay = `${norm(p.name)} ${norm(p.loc)} ${norm(p.zone)}`;
    if (words.every((w) => hay.includes(w))) {
      out.push({
        type: 'plot',
        name: p.name,
        subtitle: `${p.loc} · ${p.area?.toLocaleString() || ''} m² · Zone ${p.zone || 'R2'}`,
        lat: p.lat,
        lng: p.lng,
        parcel: p
      });
    }
  }
  return out.slice(0, limit);
}

/**
 * Live geocode via Photon (Komoot / OpenStreetMap)
 */
export async function geocodeLocation(query, { lat = 18.5204, lon = 73.8567, limit = 4 } = {}) {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lon}&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.features || []).map((f) => {
      const p = f.properties || {};
      const parts = [p.name, p.street, p.district, p.city || p.county, p.state].filter(Boolean);
      return {
        type: 'place',
        name: p.name || parts[0] || 'Location',
        subtitle: parts.slice(1).join(', ') || 'Pune Region',
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
        feature: f
      };
    });
  } catch {
    return [];
  }
}
