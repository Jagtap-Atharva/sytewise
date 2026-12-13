import { describe, it, expect } from 'vitest';
import { computeInwardSetbackPolygon, pointInPolygon } from './plot_geometry.js';
import { createSocietyGridIndex, queryNearbyGrid } from './spatial_index.js';

describe('Sytewise Polygon Setback Geometry & Spatial Grid', () => {
  it('computes accurate inward setback polygon & buildable area on irregular polygons regardless of CW/CCW winding', () => {
    // Approx 100m x 80m tilted parcel around Kharadi Pune
    const cLng = 73.945;
    const cLat = 18.552;
    const dLng100 = 100 / (111320 * Math.cos((cLat * Math.PI) / 180));
    const dLat80 = 80 / 111320;
    const ccwParcel = [
      [cLng, cLat],
      [cLng + dLng100, cLat + dLat80 * 0.05],
      [cLng + dLng100 * 0.92, cLat + dLat80],
      [cLng + dLng100 * 0.04, cLat + dLat80 * 0.95],
    ];
    const cwParcel = [...ccwParcel].reverse();

    const resCcw = computeInwardSetbackPolygon(ccwParcel, 6.0, 4.5);
    const resCw = computeInwardSetbackPolygon(cwParcel, 6.0, 4.5);

    expect(resCcw.valid).toBe(true);
    expect(resCw.valid).toBe(true);
    expect(resCcw.insetRing).toHaveLength(5);
    // Remaining buildable area inside ~7,360m² parcel with 6m front & 4.5m side/rear setbacks should be strictly smaller (~5,700-6,200 m²)
    expect(resCcw.buildableAreaSqM).toBeGreaterThan(5000);
    expect(resCcw.buildableAreaSqM).toBeLessThan(7000);
    expect(Math.abs(resCcw.buildableAreaSqM - resCw.buildableAreaSqM)).toBeLessThan(15);

    // Every corner of the inset polygon must lie strictly inside the outer parcel boundary
    for (const pt of resCcw.insetRing.slice(0, -1)) {
      expect(pointInPolygon(pt, ccwParcel)).toBe(true);
    }
  });

  it('indexes and queries nearby Pune parcels via spatial grid in O(1) cell lookup', () => {
    const sample = [
      { id: '1', name: 'Kharadi Tower', lat: 18.553, lng: 73.946 },
      { id: '2', name: 'Viman Enclave', lat: 18.567, lng: 73.914 },
      { id: '3', name: 'Far Baner Site', lat: 18.559, lng: 73.785 },
    ];
    const grid = createSocietyGridIndex(sample);
    const nearKharadi = queryNearbyGrid(grid, 73.945, 18.552, 5.0);
    expect(nearKharadi.some((s) => s.id === '1')).toBe(true);
    expect(nearKharadi.some((s) => s.id === '3')).toBe(false);
  });
});
