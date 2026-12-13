import { expect, it } from 'vitest';
import { searchSocieties, parseCoordinates, searchLocalities, searchBenchmarkParcels } from './search.js';

const S = [
  { name: 'M3M Golf Estate', developer: 'M3M India', locality: 'Sector 65' },
  { name: 'M3M Heights', developer: 'M3M India', locality: 'Sector 65' },
  { name: 'Conscient Heritage One', developer: 'Conscient', locality: 'Sector 62', verified: true },
  { name: 'Heritage Max', developer: 'Heritage', locality: 'Sector 102' },
];

it('finds by partial name, ignoring case and punctuation', () => {
  expect(searchSocieties(S, 'heritage one')[0].name).toBe('Conscient Heritage One');
  expect(searchSocieties(S, 'GOLF').map((s) => s.name)).toEqual(['M3M Golf Estate']);
});

it('matches developer and sector words together', () => {
  expect(searchSocieties(S, 'm3m 65').length).toBe(2);
  expect(searchSocieties(S, 'sector 62').map((s) => s.name)).toEqual(['Conscient Heritage One']);
});

it('ranks names that start with the query first', () => {
  expect(searchSocieties(S, 'heritage')[0].name).toBe('Heritage Max');
});

it('empty query returns nothing', () => {
  expect(searchSocieties(S, '  ')).toEqual([]);
});

it('parses valid coordinates correctly', () => {
  const c1 = parseCoordinates('18.552, 73.945');
  expect(c1).not.toBeNull();
  expect(c1.lat).toBeCloseTo(18.552);
  expect(c1.lng).toBeCloseTo(73.945);

  const c2 = parseCoordinates('73.856 18.520');
  expect(c2).not.toBeNull();
  expect(c2.lat).toBeCloseTo(18.520);
  expect(c2.lng).toBeCloseTo(73.856);

  expect(parseCoordinates('random text')).toBeNull();
});

it('searches localities by name', () => {
  const locs = [{ name: 'Kharadi', lat: 18.55, lng: 73.94 }, { name: 'Kothrud', lat: 18.50, lng: 73.80 }];
  const res = searchLocalities(locs, 'khar');
  expect(res.length).toBe(1);
  expect(res[0].name).toBe('Kharadi');
});

it('searches localities in GeoJSON feature format', () => {
  const features = [
    { type: 'Feature', properties: { name: 'Viman Nagar' }, geometry: { type: 'Point', coordinates: [73.9140, 18.5670] } },
    { type: 'Feature', properties: { name: 'Kharadi' }, geometry: { type: 'Point', coordinates: [73.9450, 18.5525] } }
  ];
  const res = searchLocalities(features, 'viman');
  expect(res.length).toBe(1);
  expect(res[0].name).toBe('Viman Nagar');
  expect(res[0].lat).toBeCloseTo(18.5670);
  expect(res[0].lng).toBeCloseTo(73.9140);
});

it('searches benchmark parcels by name or survey no', () => {
  const parcels = [
    { name: 'Baner — S.No. 142/3', loc: 'Baner, PMC', zone: 'R2', area: 4200, lat: 18.559, lng: 73.776 },
    { name: 'Kharadi — S.No. 28/1', loc: 'Kharadi, PMC', zone: 'R2', area: 3100, lat: 18.551, lng: 73.941 }
  ];
  const res = searchBenchmarkParcels(parcels, 's.no. 28');
  expect(res.length).toBe(1);
  expect(res[0].name).toContain('Kharadi');
});
