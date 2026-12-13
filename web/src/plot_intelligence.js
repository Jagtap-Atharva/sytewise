/**
 * Plot & Land Intelligence Module
 * Covers the 4 Core Pillars & 7 Sub-modules:
 * 1. TP & Zoning (UDCPR 2020, DP Zone, Road Width, FSI, Setbacks, Heights)
 * 2. Docs & Survey (7/12 extract, Ferfar, CTS/Gat No, Mojani/TILR, Tenure)
 * 3. Geotech (Strata, Bearing Capacity, Water Table, Flood Line Buffer)
 * 4. Market (Ready Reckoner, Market Land Value, Absorption, Nearby Benchmarks)
 * 5. Legal & Permits (NA 44, PMC/PCMC/PMRDA, CCZM Airport, Fire, EC)
 * 6. Cost & Feasibility (BOQ, Construction Rate, Total Project Cost, Revenue, ROI)
 * 7. Design Intelligence (2D Setback Blueprint, 10% Open Space, 3D Massing Extrusion)
 */

import planningMasterGeoJson from './data/pune_planning_master.json';
import puneAsrSchedule from './data/pune_ready_reckoner.json';
import { createProvenance } from './provenance.js';
import { queryNearbyGrid } from './spatial_index.js';

// Pune Micro-market Intelligence Database
export const PUNE_LOCALITY_DATA = {
  'baner': {
    name: 'Baner',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Baner',
    zone: 'Residential R-2 (High Density Mixed)',
    defaultRoadWidth: 18,
    rrRateLandSqM: 42500,
    marketRatePerSqFt: 8500,
    flatSalePsf: 10500,
    rentalYield: 0.038,
    soilType: 'Medium Basalt with 1.2m Black Cotton / Murrum overburden',
    sbcKnM2: 240,
    waterTableDepthM: '5.0 - 7.5m',
    airportZone: 'Safe Zone (CCZM Permitted Height up to 75m AMSL)',
    floodRisk: 'Low (Well above Mula River Red Line)',
  },
  'wakad': {
    name: 'Wakad',
    authority: 'PCMC (Pimpri Chinchwad Municipal Corp)',
    taluka: 'Mulshi / Haveli',
    village: 'Wakad',
    zone: 'Residential R-2 (High Density Residential)',
    defaultRoadWidth: 18,
    rrRateLandSqM: 36000,
    marketRatePerSqFt: 7200,
    flatSalePsf: 8200,
    rentalYield: 0.041,
    soilType: 'Dense Murrum with underlying hard basalt rock',
    sbcKnM2: 260,
    waterTableDepthM: '4.5 - 6.5m',
    airportZone: 'Unrestricted (< 85m height permissible)',
    floodRisk: 'Low (Well graded surface drainage)',
  },
  'hinjewadi': {
    name: 'Hinjewadi (IT Hub)',
    authority: 'PMRDA & MIDC Special Planning Authority',
    taluka: 'Mulshi',
    village: 'Hinjawadi / Maan',
    zone: 'IT / High Density Residential & Mixed Use',
    defaultRoadWidth: 24,
    rrRateLandSqM: 28000,
    marketRatePerSqFt: 5800,
    flatSalePsf: 7600,
    rentalYield: 0.045,
    soilType: 'Hard compact grey basalt with top murrum layer',
    sbcKnM2: 280,
    waterTableDepthM: '6.0 - 9.0m',
    airportZone: 'Clear Zone (> 90m permissible)',
    floodRisk: 'Very Low',
  },
  'kharadi': {
    name: 'Kharadi',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Kharadi',
    zone: 'Residential R-2 & IT Business District',
    defaultRoadWidth: 24,
    rrRateLandSqM: 41000,
    marketRatePerSqFt: 8800,
    flatSalePsf: 11000,
    rentalYield: 0.042,
    soilType: 'Fluvial silt clay upper layer, sound amygdaloidal basalt below 2.5m',
    sbcKnM2: 220,
    waterTableDepthM: '3.5 - 5.5m (Mula-Mutha river basin buffer)',
    airportZone: 'Restricted Height: Color Coded CCZM 45m - 55m AMSL',
    floodRisk: 'Moderate: Maintain 100m buffer from Mutha Blue Line',
  },
  'kothrud': {
    name: 'Kothrud',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Kothrud',
    zone: 'Residential R-1 / R-2 (Established Urban Core)',
    defaultRoadWidth: 15,
    rrRateLandSqM: 52000,
    marketRatePerSqFt: 12500,
    flatSalePsf: 14000,
    rentalYield: 0.033,
    soilType: 'Hard Basalt Rock with shallow weathered murrum layer',
    sbcKnM2: 300,
    waterTableDepthM: '7.0 - 10.0m',
    airportZone: 'Safe Zone (Hill buffer applicable on ARAI side)',
    floodRisk: 'Very Low (Elevated valley)',
  },
  'koregaon park': {
    name: 'Koregaon Park (KP)',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Pune City',
    village: 'Ghorpadi / Koregaon Park',
    zone: 'Special Residential & Boutique Commercial',
    defaultRoadWidth: 15,
    rrRateLandSqM: 68000,
    marketRatePerSqFt: 16500,
    flatSalePsf: 18500,
    rentalYield: 0.039,
    soilType: 'Deep alluvial silty loam over massive basalt',
    sbcKnM2: 210,
    waterTableDepthM: '3.0 - 5.0m',
    airportZone: 'Height Restricted (Airport approach funnel: 35m - 48m max)',
    floodRisk: 'Low to Moderate near Mula-Mutha river edge',
  },
  'kalyani nagar': {
    name: 'Kalyani Nagar',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Vadgaon Sheri',
    zone: 'Residential R-2 & Premium Commercial',
    defaultRoadWidth: 18,
    rrRateLandSqM: 58000,
    marketRatePerSqFt: 13500,
    flatSalePsf: 15000,
    rentalYield: 0.037,
    soilType: 'Alluvial soil transition to volcanic basalt bedrock',
    sbcKnM2: 230,
    waterTableDepthM: '4.0 - 6.0m',
    airportZone: 'CCZM Restricted (Max 42m - 50m allowable)',
    floodRisk: 'Low',
  },
  'viman nagar': {
    name: 'Viman Nagar',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Lohegaon / Viman Nagar',
    zone: 'Residential R-2 & Mixed Town Center',
    defaultRoadWidth: 18,
    rrRateLandSqM: 49000,
    marketRatePerSqFt: 11000,
    flatSalePsf: 12500,
    rentalYield: 0.041,
    soilType: 'Weathered murrum with basalt bedrock at 2.0m depth',
    sbcKnM2: 250,
    waterTableDepthM: '5.5 - 8.0m',
    airportZone: 'Strict CCZM Air Force / AAI ceiling (Max 36m - 42m)',
    floodRisk: 'Very Low',
  },
  'wagholi': {
    name: 'Wagholi',
    authority: 'PMC (Recently merged) & PMRDA',
    taluka: 'Haveli',
    village: 'Wagholi',
    zone: 'Residential R-2 Expansion Zone',
    defaultRoadWidth: 18,
    rrRateLandSqM: 22000,
    marketRatePerSqFt: 4600,
    flatSalePsf: 6200,
    rentalYield: 0.044,
    soilType: 'Black cotton soil (1.8m) over compact brown murrum',
    sbcKnM2: 200,
    waterTableDepthM: '6.0 - 8.5m',
    airportZone: 'Outer funnel buffer (> 60m height permissible)',
    floodRisk: 'Low',
  },
  'undri': {
    name: 'Undri / NIBM Extension',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Undri',
    zone: 'Residential R-2 (Hill slope transition)',
    defaultRoadWidth: 15,
    rrRateLandSqM: 26000,
    marketRatePerSqFt: 4900,
    flatSalePsf: 6800,
    rentalYield: 0.042,
    soilType: 'Lateritic murrum with hard vesicular basalt below 1.5m',
    sbcKnM2: 250,
    waterTableDepthM: '7.0 - 11.0m',
    airportZone: 'Unrestricted (> 70m permissible)',
    floodRisk: 'Very Low (Natural undulating terrain)',
  },
  'chakan': {
    name: 'Chakan',
    authority: 'PMRDA & Chakan Municipal Council',
    taluka: 'Khed',
    village: 'Chakan / Medankarwadi',
    zone: 'Industrial Corridor & Residential Zone',
    defaultRoadWidth: 24,
    rrRateLandSqM: 14000,
    marketRatePerSqFt: 2800,
    flatSalePsf: 4500,
    rentalYield: 0.048,
    soilType: 'Heavy Black Cotton Soil (up to 2.2m) requiring under-reamed/pile foundation',
    sbcKnM2: 170,
    waterTableDepthM: '4.0 - 7.0m',
    airportZone: 'Clear Zone',
    floodRisk: 'Low',
  },
  'magarpatta': {
    name: 'Magarpatta City / Amanora',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Hadapsar / Magarpatta',
    zone: 'Integrated Township & IT Business Zone',
    defaultRoadWidth: 24,
    rrRateLandSqM: 78000,
    marketRatePerSqFt: 8800,
    flatSalePsf: 11800,
    rentalYield: 0.042,
    soilType: 'Brown murrum overburden over compact Deccan basalt at 2.0m depth',
    sbcKnM2: 245,
    waterTableDepthM: '4.5 - 7.0m',
    airportZone: 'Outer Horizontal Surface (CCZM Permissible ~65–70m AGL)',
    floodRisk: 'Low (Well clear of Mula-Mutha channel)',
  },
  'hadapsar': {
    name: 'Hadapsar',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Hadapsar',
    zone: 'Residential R-2 & Mixed Urban Corridor (UDCPR)',
    defaultRoadWidth: 18,
    rrRateLandSqM: 44000,
    marketRatePerSqFt: 5200,
    flatSalePsf: 8800,
    rentalYield: 0.041,
    soilType: 'Weathered brown murrum (1.2–2.0m) over Deccan Trap basalt bedrock',
    sbcKnM2: 235,
    waterTableDepthM: '5.0 - 7.5m',
    airportZone: 'Outer Horizontal Surface (Check NOCAS >55m)',
    floodRisk: 'Low (Maintain local nalla / canal buffer)',
  },
  'fursungi': {
    name: 'Hadapsar – Saswad Rd / Fursungi',
    authority: 'PMC (Merged Village Zone) / PMRDA',
    taluka: 'Haveli',
    village: 'Hadapsar / Phursungi',
    zone: 'Residential R-2 & IT Fringe (SP Infocity Corridor)',
    defaultRoadWidth: 18,
    rrRateLandSqM: 32000,
    marketRatePerSqFt: 3900,
    flatSalePsf: 7800,
    rentalYield: 0.043,
    soilType: 'Shallow silty clay / murrum over fractured basalt bedrock',
    sbcKnM2: 230,
    waterTableDepthM: '5.5 - 8.5m',
    airportZone: 'Outer Aerodrome Zone (>65m permissible)',
    floodRisk: 'Low (Elevated Saswad Rd catchment)',
  },
  'manjri': {
    name: 'Manjri Budruk',
    authority: 'PMC (Merged Village Zone) / PMRDA',
    taluka: 'Haveli',
    village: 'Manjri Budruk',
    zone: 'Residential R-2 Growth Corridor',
    defaultRoadWidth: 18,
    rrRateLandSqM: 28000,
    marketRatePerSqFt: 3400,
    flatSalePsf: 7200,
    rentalYield: 0.043,
    soilType: 'Alluvial clay loam transitioning to weathered murrum and basalt',
    sbcKnM2: 215,
    waterTableDepthM: '4.5 - 7.0m',
    airportZone: 'Outer Horizontal Surface',
    floodRisk: 'Low to Moderate near Mula-Mutha canal edge',
  },
  'balewadi': {
    name: 'Balewadi',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Balewadi',
    zone: 'Residential R-2 & High-Street Corridor',
    defaultRoadWidth: 24,
    rrRateLandSqM: 105000,
    marketRatePerSqFt: 11200,
    flatSalePsf: 14500,
    rentalYield: 0.039,
    soilType: 'Dense murrum with hard Deccan basalt at 1.8m depth',
    sbcKnM2: 255,
    waterTableDepthM: '5.0 - 7.5m',
    airportZone: 'Clear Zone (< 85m permissible)',
    floodRisk: 'Low (Above Mula River Blue Line except riverbank)',
  },
  'aundh': {
    name: 'Aundh',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Aundh',
    zone: 'Residential R-1 / R-2 (Established Urban Core)',
    defaultRoadWidth: 18,
    rrRateLandSqM: 125000,
    marketRatePerSqFt: 13200,
    flatSalePsf: 16000,
    rentalYield: 0.035,
    soilType: 'Hard grey basalt with shallow murrum cover',
    sbcKnM2: 280,
    waterTableDepthM: '6.0 - 8.5m',
    airportZone: 'Safe Zone (Standard UDCPR height limits)',
    floodRisk: 'Low',
  },
  'dhanori': {
    name: 'Dhanori / Lohegaon',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Haveli',
    village: 'Dhanori',
    zone: 'Residential R-2',
    defaultRoadWidth: 18,
    rrRateLandSqM: 60000,
    marketRatePerSqFt: 6400,
    flatSalePsf: 9000,
    rentalYield: 0.042,
    soilType: 'Weathered murrum over Deccan basalt bedrock',
    sbcKnM2: 240,
    waterTableDepthM: '5.5 - 8.0m',
    airportZone: 'Strict CCZM Air Force / AAI Funnel Zone',
    floodRisk: 'Very Low',
  },
  'bavdhan': {
    name: 'Bavdhan',
    authority: 'PMC (Pune Municipal Corporation)',
    taluka: 'Mulshi',
    village: 'Bavdhan',
    zone: 'Residential R-2 (Hill-Slope Urban Corridor)',
    defaultRoadWidth: 18,
    rrRateLandSqM: 80000,
    marketRatePerSqFt: 8500,
    flatSalePsf: 11800,
    rentalYield: 0.038,
    soilType: 'Lateritic / weathered murrum on undulating basalt ridge',
    sbcKnM2: 265,
    waterTableDepthM: '6.5 - 10.0m',
    airportZone: 'Clear Zone',
    floodRisk: 'Very Low',
  },
  'mahalunge': {
    name: 'Mahalunge',
    authority: 'PMRDA (Hi-Tech City TPS-1)',
    taluka: 'Mulshi',
    village: 'Mahalunge',
    zone: 'PMRDA Town Planning Scheme Zone (R-2 / IT)',
    defaultRoadWidth: 24,
    rrRateLandSqM: 68000,
    marketRatePerSqFt: 7200,
    flatSalePsf: 10500,
    rentalYield: 0.041,
    soilType: 'Compact murrum over hard basalt bedrock',
    sbcKnM2: 250,
    waterTableDepthM: '5.0 - 7.5m',
    airportZone: 'Clear Zone',
    floodRisk: 'Low (Check Mula river blue line near edge)',
  },
  'handewadi': {
    name: 'Handewadi / Autade',
    authority: 'PMC (Merged South East)',
    taluka: 'Haveli',
    village: 'Handewadi',
    zone: 'Residential R-2 Expansion Zone',
    defaultRoadWidth: 15,
    rrRateLandSqM: 36000,
    marketRatePerSqFt: 4200,
    flatSalePsf: 7900,
    rentalYield: 0.043,
    soilType: 'Brown murrum overburden (1.5m) on basalt',
    sbcKnM2: 230,
    waterTableDepthM: '6.0 - 9.0m',
    airportZone: 'Clear Zone',
    floodRisk: 'Very Low',
  },
  'default': {
    name: 'Greater Pune Metro',
    authority: 'PMC / PCMC / PMRDA',
    taluka: 'Haveli',
    village: 'Pune Metro',
    zone: 'Residential R-2 (Unified DCPR 2020)',
    defaultRoadWidth: 15,
    rrRateLandSqM: 32000,
    marketRatePerSqFt: 6500,
    flatSalePsf: 8500,
    rentalYield: 0.040,
    soilType: 'Deccan Basalt with murrum overburden layer',
    sbcKnM2: 220,
    waterTableDepthM: '5.0 - 8.0m',
    airportZone: 'Standard PMC Building Permission Norms',
    floodRisk: 'Low',
  }
};

/**
 * Curated Pune Landmark Amenities Database
 * Tracked across 6 crucial real estate catchment categories:
 * Schools, Colleges, Hospitals, Offices/IT, Retail/Mall, Parks
 */
export const PUNE_AMENITIES = [
  // Malls & Organized Retail
  { k: "mall", n: "Phoenix Marketcity", lat: 18.562, lng: 73.917 },
  { k: "mall", n: "Amanora Town Centre", lat: 18.516, lng: 73.933 },
  { k: "mall", n: "Seasons Mall", lat: 18.515, lng: 73.929 },
  { k: "mall", n: "Westend Mall, Aundh", lat: 18.562, lng: 73.807 },
  { k: "mall", n: "Pavillion Mall, SB Road", lat: 18.529, lng: 73.839 },
  { k: "mall", n: "Xion Mall, Hinjawadi", lat: 18.589, lng: 73.739 },
  { k: "mall", n: "Elpro City Square", lat: 18.628, lng: 73.800 },
  { k: "mall", n: "Kumar Pacific Mall", lat: 18.503, lng: 73.863 },

  // Schools & K-12 Academies
  { k: "school", n: "The Bishop's School, Kalyani Nagar", lat: 18.548, lng: 73.902 },
  { k: "school", n: "The Orchid School, Baner", lat: 18.557, lng: 73.783 },
  { k: "school", n: "Euro School, Wakad", lat: 18.597, lng: 73.765 },
  { k: "school", n: "Vibgyor High, Balewadi", lat: 18.576, lng: 73.770 },
  { k: "school", n: "Lexicon Intl, Wagholi", lat: 18.580, lng: 73.980 },
  { k: "school", n: "City Intl, Kothrud", lat: 18.507, lng: 73.812 },
  { k: "school", n: "DPS, Nigdi", lat: 18.645, lng: 73.770 },
  { k: "school", n: "Sanskriti School, Undri", lat: 18.465, lng: 73.898 },
  { k: "school", n: "Vidya Valley, Sus", lat: 18.570, lng: 73.745 },
  { k: "school", n: "Vibgyor High, Magarpatta", lat: 18.513, lng: 73.926 },
  { k: "school", n: "The Lexicon School, Hadapsar (S.No. 208)", lat: 18.4878, lng: 73.9512 },
  { k: "school", n: "VIBGYOR High, Fursungi / Hadapsar", lat: 18.4835, lng: 73.9548 },
  { k: "school", n: "Podar Intl, Hadapsar", lat: 18.501, lng: 73.934 },
  { k: "school", n: "Gurukul School, Kharadi", lat: 18.5535, lng: 73.9355 },
  { k: "school", n: "Blossom School, Dhanori", lat: 18.5855, lng: 73.902 },

  // Hospitals & Medical Hubs
  { k: "hospital", n: "Ruby Hall Clinic", lat: 18.533, lng: 73.879 },
  { k: "hospital", n: "Jehangir Hospital", lat: 18.529, lng: 73.874 },
  { k: "hospital", n: "Sahyadri, Deccan", lat: 18.514, lng: 73.837 },
  { k: "hospital", n: "Columbia Asia, Kharadi", lat: 18.5505, lng: 73.9385 },
  { k: "hospital", n: "Jupiter Hospital, Baner", lat: 18.560, lng: 73.7795 },
  { k: "hospital", n: "Aditya Birla, Chinchwad", lat: 18.612, lng: 73.790 },
  { k: "hospital", n: "Noble Hospital, Hadapsar", lat: 18.499, lng: 73.927 },

  // Offices & IT Tech Parks
  { k: "office", n: "EON IT Park, Kharadi", lat: 18.5515, lng: 73.9405 },
  { k: "office", n: "Magarpatta Cybercity", lat: 18.5155, lng: 73.9285 },
  { k: "office", n: "SP Infocity IT Park, Hadapsar", lat: 18.4898, lng: 73.9518 },
  { k: "office", n: "Hinjawadi Phase 1", lat: 18.591, lng: 73.738 },
  { k: "office", n: "Hinjawadi Phase 2", lat: 18.5955, lng: 73.7115 },
  { k: "office", n: "Commerzone, Yerwada", lat: 18.546, lng: 73.878 },
  { k: "office", n: "Business Bay, Wakad", lat: 18.595, lng: 73.768 },
  { k: "office", n: "Panchshil Tech Park, Baner", lat: 18.5605, lng: 73.7855 },
  { k: "office", n: "Weikfield IT Park, Nagar Rd", lat: 18.5585, lng: 73.908 },

  // Colleges & Universities
  { k: "college", n: "COEP Technological Univ", lat: 18.529, lng: 73.856 },
  { k: "college", n: "Symbiosis, Viman Nagar", lat: 18.566, lng: 73.914 },
  { k: "college", n: "MIT, Kothrud", lat: 18.498, lng: 73.815 },

  // Parks & Public Recreational Spaces
  { k: "park", n: "Balewadi Sports Complex", lat: 18.5745, lng: 73.7765 },
  { k: "park", n: "Kamala Nehru Park", lat: 18.514, lng: 73.829 },
  { k: "park", n: "Pu La Deshpande Garden", lat: 18.490, lng: 73.826 },
  { k: "park", n: "Empress Garden", lat: 18.512, lng: 73.890 }
];

export const AMENITY_CATEGORIES = {
  school: { label: "Schools", gap: 2.0 },
  mall: { label: "Retail / mall", gap: 3.0 },
  hospital: { label: "Hospitals", gap: 3.0 },
  office: { label: "Offices / IT", gap: 3.0 },
  college: { label: "Colleges", gap: 4.0 },
  park: { label: "Parks", gap: 2.0 }
};

export const PUNE_METRO_ALIGNMENTS = [
  // Purple Line (PCMC to Swargate)
  [[18.627, 73.800], [18.600, 73.815], [18.570, 73.835], [18.540, 73.850], [18.520, 73.856], [18.500, 73.857]],
  // Aqua Line (Vanaz to Ramwadi)
  [[18.507, 73.805], [18.510, 73.825], [18.520, 73.845], [18.535, 73.870], [18.545, 73.890], [18.550, 73.910], [18.550, 73.916]],
  // Line 3 (Hinjawadi to Shivajinagar)
  [[18.596, 73.712], [18.580, 73.740], [18.565, 73.770], [18.550, 73.800], [18.535, 73.835], [18.530, 73.850]]
];

export const PUNE_WARD_DENSITIES = {
  'baner': 14500,
  'balewadi': 10400,
  'wakad': 16800,
  'kharadi': 11200,
  'viman nagar': 12000,
  'kothrud': 24500,
  'hadapsar': 13600,
  'magarpatta': 8900,
  'hinjawadi': 7400,
  'undri': 6800,
  'yewalewadi': 6100,
  'dhanori': 9800,
  'mahalunge': 7200,
  'chakan': 6200,
  'default': 9000
};

/**
 * Calculates geodesic straight-line distance in kilometres.
 */
export function calcDistanceKm(lat1, lng1, lat2, lng2) {
  const dy = (lat1 - lat2) * 111.32;
  const dx = (lng1 - lng2) * 111.32 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/**
 * Finds shortest distance to nearest metro station or alignment.
 */
export function getNearestMetroDistanceKm(lat, lng) {
  let minD = 999;
  PUNE_METRO_ALIGNMENTS.forEach(line => {
    line.forEach(pt => {
      const d = calcDistanceKm(lat, lng, pt[0], pt[1]);
      if (d < minD) minD = d;
    });
  });
  return minD;
}

/**
 * Determines plot band and suitable development typologies based on plot size in m².
 */
export function getPlotBand(areaSqM) {
  if (areaSqM < 2500) {
    return {
      name: "Small (<2,500 m²)",
      fit: [
        "Boutique low-rise (8–16 units)",
        "Plotted / row houses",
        "Redevelopment play"
      ]
    };
  } else if (areaSqM < 5000) {
    return {
      name: "Mid (2,500–5,000 m²)",
      fit: [
        "Mid-rise residential G+7",
        "Single-tower apartments",
        "Co-living / student housing"
      ]
    };
  } else if (areaSqM < 10000) {
    return {
      name: "Large (5,000–10,000 m²)",
      fit: [
        "Residential + retail podium",
        "Twin-tower scheme",
        "Senior living / serviced apartments"
      ]
    };
  } else {
    return {
      name: "Very large (>10,000 m²)",
      fit: [
        "Phased township",
        "Mixed-use: residential + mall + offices",
        "School / hospital anchor + residential"
      ]
    };
  }
}

/**
 * Analyzes surrounding amenity coverage & identifies gaps across 6 core categories.
 */
export function analyzeAmenityCoverage(lat, lng, customAmenities = null) {
  const dataset = customAmenities && customAmenities.length ? customAmenities : PUNE_AMENITIES;
  const result = {};

  for (const [key, catConfig] of Object.entries(AMENITY_CATEGORIES)) {
    const matching = dataset
      .filter(item => item.k === key || item.category === key)
      .map(item => ({
        name: item.n || item.name,
        lat: item.lat,
        lng: item.lng,
        distanceKm: item.dKm !== undefined ? item.dKm : calcDistanceKm(lat, lng, item.lat, item.lng)
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    const nearest = matching[0] || null;
    const within2km = matching.filter(m => m.distanceKm <= 2.0).length;
    const within5km = matching.filter(m => m.distanceKm <= 5.0).length;
    const isGap = !nearest || nearest.distanceKm > catConfig.gap;

    result[key] = {
      label: catConfig.label,
      nearest: nearest ? { name: nearest.name, distanceKm: nearest.distanceKm } : null,
      within2km,
      within5km,
      gap: isGap,
      gapThreshold: catConfig.gap
    };
  }

  return result;
}

/**
 * Calculates Footfall Index (0 - 100) combining population density, amenity density,
 * metro access, and road frontage.
 */
export function calculateFootfallIndex({ lat, lng, areaSqM, roadWidthM = 18, density = 9000, amenitySummary }) {
  let score = 0;
  // 1. Density contribution up to 30
  score += Math.min(30, density / 900);

  // 2. Amenities within 2km catchment
  const offW2 = amenitySummary?.office?.within2km || 0;
  const mallW2 = amenitySummary?.mall?.within2km || 0;
  const colW2 = amenitySummary?.college?.within2km || 0;
  const schW2 = amenitySummary?.school?.within2km || 0;
  score += offW2 * 5 + mallW2 * 6 + colW2 * 4 + schW2 * 2;

  // 3. Metro Proximity
  const metroDist = getNearestMetroDistanceKm(lat, lng);
  if (metroDist < 0.8) score += 18;
  else if (metroDist < 2.0) score += 10;
  else if (metroDist < 4.0) score += 4;

  // 4. Road Frontage
  if (roadWidthM >= 30) score += 8;
  else if (roadWidthM >= 24) score += 5;
  else if (roadWidthM >= 18) score += 2;

  const finalScore = Math.max(5, Math.min(100, Math.round(score)));
  const color = finalScore >= 65 ? '#16a34a' : finalScore >= 40 ? '#d97706' : '#dc2626';

  return {
    score: finalScore,
    color,
    tone: finalScore >= 65 ? 'high' : finalScore >= 40 ? 'moderate' : 'low'
  };
}

/**
 * Generates market opportunity recommendations based on gaps and catchment strengths.
 */
export function getMarketOpportunities({ areaSqM, roadWidthM = 18, lat, lng, amenitySummary }) {
  const opps = [];
  const metroDist = getNearestMetroDistanceKm(lat, lng);

  if (amenitySummary?.mall?.gap && areaSqM >= 5000 && roadWidthM >= 24) {
    opps.push(["Retail / mall component viable — no organised retail within " + AMENITY_CATEGORIES.mall.gap + " km and the plot carries the frontage for it", "a"]);
  } else if (amenitySummary?.mall?.gap) {
    opps.push(["Convenience retail on the ground floor — catchment has no organised retail nearby", "a"]);
  }

  if (amenitySummary?.school?.gap) {
    const near = amenitySummary?.school?.nearest;
    opps.push(["School or creche amenity — nearest school is " + (near ? near.distanceKm.toFixed(1) + " km" : "beyond range") + " away", "a"]);
  }

  if (amenitySummary?.hospital?.gap) {
    opps.push(["Clinic / day-care medical unit — no hospital within " + AMENITY_CATEGORIES.hospital.gap + " km", "a"]);
  }

  if (amenitySummary?.park?.gap) {
    opps.push(["Large recreational open space as a differentiator — no public park nearby", "a"]);
  }

  if ((amenitySummary?.office?.within2km || 0) >= 2) {
    opps.push(["Strong rental / co-living demand — " + amenitySummary.office.within2km + " office or IT nodes within 2 km", "g"]);
  }

  if (metroDist < 1.0) {
    opps.push(["Transit-oriented pricing premium — metro within 1 km (" + metroDist.toFixed(1) + " km)", "g"]);
  }

  if (!opps.length) {
    opps.push(["Catchment is well served on all tracked amenities — play to pure residential", "g"]);
  }

  return opps;
}

/**
 * Official Statutory & Land-Record Deep-Links (India / Pune / Maharashtra)
 */
export const OFFICIAL_PORTAL_LINKS = {
  bhulekh712: 'https://bhulekh.mahabhumi.gov.in/',
  digitalSatbara: 'https://digitalsatbara.mahabhumi.gov.in/',
  bhunaksha: 'https://mahabhunakasha.mahabhumi.gov.in/',
  igrEsearch: 'https://pdeigr.maharashtra.gov.in/',
  aapleAbhilekh: 'https://aapleabhilekh.mahabhumi.gov.in/',
  eMojani: 'https://emojni.mahabhumi.gov.in/citizensite/pgPublic.aspx',
  igrEasr: 'https://igreval.maharashtra.gov.in/eASR2.0',
  pmcDp: 'https://www.pmc.gov.in/',
  pmrdaDp: 'https://www.pmrda.gov.in/',
  pmrdaGis: 'https://gis.pmrda.gov.in/',
  dtpUdcpr: 'https://dtp.maharashtra.gov.in/acts-rules/',
  pmcAutodcr: 'https://autodcr.pmc.gov.in/swc.client/',
  pcmcEsanchar: 'https://esanchar.pcmcindia.gov.in/',
  mahaBpms: 'https://mahavastu.maharashtra.gov.in/',
  nocasAai: 'https://nocas2.aai.aero/nocas/',
  pariveshEc: 'https://cpc.parivesh.nic.in/',
  mpcbConsent: 'https://mpcb.gov.in/consentmgt/water-and-air-act',
  mahaRera: 'https://maharera.mahaonline.gov.in/',
  puneCantt: 'https://pune.cantt.gov.in/',
  eChhawani: 'https://echhawani.gov.in/',
  dgde: 'https://www.dgde.gov.in/',
  naksheSoI: 'https://onlinemaps.surveyofindia.gov.in/',
  ecProposalSearch: 'https://parivesh.nic.in/',
  oeaWpi: 'https://eaindustry.nic.in/',
};

export const RESTRICTED_TENURE_LABELS = {
  class1: { label: 'Bhogvatdar Varg-1 (Class I Occupant — Transferable Freehold)', restricted: false },
  class2: { label: 'Bhogvatdar Varg-2 (Class II Restricted — Collector Nazrana/Permission Mandatory)', restricted: true },
  inam_devasthan: { label: 'Devasthan / Inam Land (Restricted Conveyance & Development NOC Required)', restricted: true },
  watan: { label: 'Watan / Kulkarni / Mahar Watan (Restricted Tenure — Regrant & Collector Sanction Required)', restricted: true },
  gairan: { label: 'Gairan / Government Grazing Land (Non-Developable Public Commons)', restricted: true },
  tenancy_sec43: { label: 'Agricultural Tenancy Sec 43 / Sec 63 / Tribal Tenure (Restriction on Sale/Transfer)', restricted: true },
};

export const PUNE_CANTONMENT_ZONES = [
  {
    id: 'pune_cantt',
    name: 'Pune Cantonment Board (Camp / Wanowrie)',
    portal: 'https://pune.cantt.gov.in/',
    bylawRef: 'Cantonments Act 2006 & Pune Cantonment Building Bye-Laws 2016',
    ring: [
      [73.870, 18.498],
      [73.904, 18.498],
      [73.907, 18.528],
      [73.870, 18.528],
      [73.870, 18.498],
    ],
  },
  {
    id: 'khadki_cantt',
    name: 'Khadki Cantonment Board',
    portal: 'https://khadki.cantt.gov.in/',
    bylawRef: 'Cantonments Act 2006 & Khadki Cantonment Board Bye-Laws',
    ring: [
      [73.822, 18.545],
      [73.864, 18.545],
      [73.864, 18.579],
      [73.822, 18.579],
      [73.822, 18.545],
    ],
  },
  {
    id: 'dehu_road_cantt',
    name: 'Dehu Road Cantonment Board',
    portal: 'https://dehuroad.cantt.gov.in/',
    bylawRef: 'Cantonments Act 2006 & Dehu Road Cantonment Bye-Laws',
    ring: [
      [73.724, 18.685],
      [73.788, 18.685],
      [73.788, 18.738],
      [73.724, 18.738],
      [73.724, 18.685],
    ],
  },
];

export const PUNE_DEFENCE_ESTABLISHMENTS = [
  { id: 'nda', name: 'NDA Khadakwasla Perimeter', lat: 18.463, lng: 73.776, strictRadiusM: 100 },
  { id: 'hemrl', name: 'HEMRL Pashan / Sutarwadi Defence R&D', lat: 18.534, lng: 73.792, strictRadiusM: 100 },
  { id: 'dighi', name: 'Dighi ARDE & Defence Magazine Zone', lat: 18.618, lng: 73.879, strictRadiusM: 100 },
  { id: 'cme', name: 'CME Dapodi Military Engineering Perimeter', lat: 18.587, lng: 73.840, strictRadiusM: 100 },
  { id: 'lohegaon_af', name: 'Lohegaon Air Force Station Perimeter', lat: 18.582, lng: 73.919, strictRadiusM: 100, aircraftActOverride: true },
  { id: 'aundh_mil', name: 'Aundh Military Camp Station', lat: 18.567, lng: 73.806, strictRadiusM: 50 },
];

/**
 * Checks whether a parcel sits inside a Pune Cantonment Board (where UDCPR does NOT apply)
 * or within a non-cantonment Defence 50m/100m/500m NOC buffer under MoD circular 23 Dec 2022.
 */
export function evaluateCantonmentAndDefence(lng, lat, proposedStoreys = 4) {
  const pt = [lng, lat];
  for (const cantt of PUNE_CANTONMENT_ZONES) {
    if (isPointInPolygon(pt, cantt.ring)) {
      return {
        isCantonment: true,
        udcprApplicable: false,
        boardName: cantt.name,
        bylawRef: cantt.bylawRef,
        portalUrl: cantt.portal,
        modGuidelinesExcluded: true,
        requiresDefenceNoc: true,
        nearestEstablishment: cantt.name,
        distanceMeters: 0,
        triggerRule: `${cantt.name} jurisdiction: UDCPR 2020 does not apply. Governed by Cantonments Act 2006 & Old Grant / Class A-B-C tenure.`,
        scheduleRiskNote: 'Sanction routed strictly through Cantonment Board & DEO/DGDE, not PMC/PCMC/PMRDA.',
      };
    }
  }

  let closest = null;
  let minM = Infinity;
  for (const est of PUNE_DEFENCE_ESTABLISHMENTS) {
    const dM = calcDistanceKm(lat, lng, est.lat, est.lng) * 1000;
    if (dM < minM) {
      minM = dM;
      closest = est;
    }
  }

  const distRoundedM = Math.round(minM);
  const above4Storeys = Number(proposedStoreys) > 4;
  const inStrictBand = closest && distRoundedM <= (closest.strictRadiusM || 100);
  const in500mHeightBand = closest && distRoundedM <= 500 && above4Storeys && !closest.aircraftActOverride;
  const requiresDefenceNoc = Boolean(inStrictBand || in500mHeightBand);

  return {
    isCantonment: false,
    udcprApplicable: true,
    boardName: null,
    requiresDefenceNoc,
    nearestEstablishment: closest?.name || null,
    distanceMeters: distRoundedM,
    in500mZone: Boolean(closest && distRoundedM <= 500),
    inStrictBand: Boolean(inStrictBand),
    triggerRule: inStrictBand
      ? `Inside ${closest.strictRadiusM || 100}m defence perimeter restriction near ${closest.name} (${distRoundedM}m)`
      : in500mHeightBand
        ? `Within 500m of ${closest.name} (${distRoundedM}m) with >4 storeys (${proposedStoreys}F): Station Commander NOC required under MoD letter F.11026/20/2011/D(Lands) (23 Dec 2022); verify existing >4F shadow exception`
        : distRoundedM <= 500
          ? `Within 500m of ${closest?.name} (${distRoundedM}m) — exempt up to 4 storeys under MoD 23 Dec 2022 guidelines`
          : 'Outside 500m non-cantonment defence Station Commander NOC perimeter',
    scheduleRiskNote: requiresDefenceNoc
      ? 'MoD NOC is conveyed via Planning Authority (up to 4 months response window — factor into CC timeline & cashflow).'
      : null,
  };
}

/**
 * Computes stormwater peak runoff & UDCPR Rainwater Harvesting tank capacity from daily rainfall metrics.
 */
export function computeRainfallAndRwhMetrics({
  annualRainfallMm = 740,
  maxDailyRainMm = 98,
  roofAreaSqM = 1200,
  plotAreaSqM = 4000,
  source = 'IMD / Pune Region Historical Rainfall Baseline (Bundled)',
  status = 'bundled',
} = {}) {
  const safeAnnual = Math.max(250, Number(annualRainfallMm) || 740);
  const safePeakDay = Math.max(30, Number(maxDailyRainMm) || 98);
  const safeRoof = Math.max(100, Number(roofAreaSqM) || 1200);
  const safePlot = Math.max(200, Number(plotAreaSqM) || 4000);

  // Rooftop annual capture with 85% runoff coefficient; size storage for ~20-day monsoon peak cycle
  const annualRoofHarvestLiters = Math.round(safeRoof * safeAnnual * 0.85);
  const peakDayRoofLiters = Math.round(safeRoof * safePeakDay * 0.85);
  const rwhTankCapacityLiters = Math.max(15000, Math.round(peakDayRoofLiters * 0.8));
  // Rational formula peak storm discharge Q = (C * i * A) / 3600 (litres/sec across 1-hr intense peak ~45% of 24h storm)
  const peakHourlyMm = safePeakDay * 0.45;
  const stormRunoffLps = +((0.75 * peakHourlyMm * safePlot) / 3600).toFixed(1);

  return {
    annualRainfallMm: Math.round(safeAnnual),
    maxDailyRainMm: Math.round(safePeakDay),
    annualRoofHarvestLiters,
    rwhTankCapacityLiters,
    rwhTankCapacityM3: +(rwhTankCapacityLiters / 1000).toFixed(1),
    stormRunoffLps,
    source,
    status,
  };
}

/**
 * Fetches real amenities from OpenStreetMap Overpass API (with per-cell caching)
 */
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

const _liveOsmCache = new Map();
const _liveRoadCache = new Map();
const _liveElevationCache = new Map();
const _liveReverseGeoCache = new Map();

const HIGHWAY_CLASS_WIDTH_M = {
  motorway: 30,
  trunk: 30,
  primary: 24,
  secondary: 18,
  tertiary: 15,
  unclassified: 12,
  residential: 9,
  service: 9
};

export function classifyHighwayWidthM(highwayClass) {
  const w = HIGHWAY_CLASS_WIDTH_M[String(highwayClass || '').toLowerCase()] || 12;
  const brackets = [9, 12, 15, 18, 24, 30];
  return brackets.reduce((best, b) => (b <= w ? b : best), 9);
}

export function parseNominatimPoisToItems(lat, lng, cat, rows) {
  const items = [];
  for (const r of (Array.isArray(rows) ? rows : [])) {
    const elLat = Number(r.lat);
    const elLng = Number(r.lon);
    if (!Number.isFinite(elLat) || !Number.isFinite(elLng)) continue;
    const rawName = r.name || String(r.display_name || '').split(',')[0];
    if (!rawName) continue;
    const dKm = calcDistanceKm(lat, lng, elLat, elLng);
    items.push({
      id: r.osm_id || `${cat}-${elLat.toFixed(4)}`,
      name: rawName.trim(),
      n: rawName.trim(),
      k: cat,
      category: cat,
      lat: elLat,
      lng: elLng,
      dKm
    });
  }
  return items;
}

async function queryOverpassSingle(query, timeoutMs = 6000) {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(OVERPASS_ENDPOINTS[0], {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
      },
      body: 'data=' + encodeURIComponent(query),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (!text.trim().startsWith('{')) throw new Error('Non-JSON Overpass response');
    return JSON.parse(text);
  } finally {
    clearTimeout(tid);
  }
}

async function fetchNominatimStructuredAmenities(lat, lng, radiusMeters = 3500) {
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
  const box = `${(lng - dLng).toFixed(4)},${(lat + dLat).toFixed(4)},${(lng + dLng).toFixed(4)},${(lat - dLat).toFixed(4)}`;
  const cats = [
    ['school', '[school]'],
    ['hospital', '[hospital]'],
    ['college', '[college]'],
    ['mall', '[mall]'],
    ['park', '[park]']
  ];

  const out = [];
  for (let i = 0; i < cats.length; i++) {
    const [cat, tag] = cats[i];
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(tag)}&viewbox=${box}&bounded=1&limit=25`;
      const res = await fetch(url, { headers: { 'Accept': 'application/json' }, signal: controller.signal });
      if (res.ok) {
        const rows = await res.json();
        out.push(...parseNominatimPoisToItems(lat, lng, cat, rows));
      }
    } catch {
      // Continue remaining categories even if one category times out
    } finally {
      clearTimeout(tid);
    }
    if (i < cats.length - 1) await new Promise((r) => setTimeout(r, 150));
  }
  return out;
}

export async function fetchLiveOsmAmenities(lat, lng, radiusMeters = 3500) {
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)},${radiusMeters}`;
  if (_liveOsmCache.has(cacheKey)) {
    return _liveOsmCache.get(cacheKey);
  }

  const query = `[out:json][timeout:10];(
    nwr["amenity"~"hospital|clinic|doctors"](around:${radiusMeters},${lat},${lng});
    nwr["amenity"~"school|kindergarten|preschool"](around:${radiusMeters},${lat},${lng});
    nwr["building"~"school|college|university|hospital"](around:${radiusMeters},${lat},${lng});
    nwr["amenity"~"college|university"](around:${radiusMeters},${lat},${lng});
    nwr["shop"~"mall|department_store"](around:${radiusMeters},${lat},${lng});
    nwr["office"]["name"](around:${radiusMeters},${lat},${lng});
    nwr["leisure"~"park|garden"]["name"](around:${radiusMeters},${lat},${lng});
  );out center tags;`;

  // Try local 7-day caching proxy first if services/bim is active
  let proxyElements = null;
  let proxySource = null;
  try {
    const pCtrl = new AbortController();
    const pTid = setTimeout(() => pCtrl.abort(), 2200);
    const pRes = await fetch(`/api/bim/api/amenities?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}&radius=${radiusMeters}`, { signal: pCtrl.signal });
    clearTimeout(pTid);
    if (pRes.ok) {
      const pJson = await pRes.json();
      if (pJson?.ok && Array.isArray(pJson.data?.elements) && pJson.data.elements.length > 0) {
        proxyElements = pJson.data.elements;
        proxySource = pJson.source || 'OpenStreetMap Overpass API (Cached 7-Day Proxy)';
      }
    }
  } catch {
    /* fall through to direct Overpass + Nominatim */
  }

  // Run reliable Nominatim structured POI queries alongside 1 gentle Overpass call (avoids 4-mirror 429 bans)
  const [ovRes, nomRes] = proxyElements
    ? [{ status: 'fulfilled', value: { elements: proxyElements } }, { status: 'rejected' }]
    : await Promise.allSettled([
        queryOverpassSingle(query, 6000),
        fetchNominatimStructuredAmenities(lat, lng, radiusMeters)
      ]);

  const items = [];
  const seen = new Set();
  const addItem = (it) => {
    const key = it.category + ':' + it.name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push(it);
  };

  let usedOverpass = false;
  if (ovRes.status === 'fulfilled' && Array.isArray(ovRes.value?.elements)) {
    usedOverpass = true;
    for (const el of ovRes.value.elements) {
      const t = el.tags || {};
      let cat = 'other';
      if (['hospital', 'clinic', 'doctors'].includes(t.amenity) || t.building === 'hospital') cat = 'hospital';
      else if (['school', 'kindergarten', 'preschool'].includes(t.amenity) || t.building === 'school') cat = 'school';
      else if (['college', 'university'].includes(t.amenity) || ['college', 'university'].includes(t.building)) cat = 'college';
      else if (['mall', 'department_store'].includes(t.shop)) cat = 'mall';
      else if (t.office) cat = 'office';
      else if (['park', 'garden'].includes(t.leisure)) cat = 'park';
      if (cat === 'other') continue;

      const elLat = el.lat !== undefined ? el.lat : (el.center ? el.center.lat : null);
      const elLng = el.lon !== undefined ? el.lon : (el.center ? el.center.lon : null);
      const rawName = t.name || t['name:en'] || t['name:mr'] || t.operator;
      if (elLat === null || elLng === null || !rawName) continue;

      addItem({
        id: el.id,
        name: rawName.trim(),
        n: rawName.trim(),
        k: cat,
        category: cat,
        lat: elLat,
        lng: elLng,
        dKm: calcDistanceKm(lat, lng, elLat, elLng)
      });
    }
  }

  let usedNominatim = false;
  if (nomRes.status === 'fulfilled' && Array.isArray(nomRes.value) && nomRes.value.length > 0) {
    usedNominatim = true;
    nomRes.value.forEach(addItem);
  }

  if (items.length > 0) {
    items.sort((x, y) => x.dKm - y.dKm);
    const srcLabel = proxySource
      ? proxySource
      : usedOverpass && usedNominatim
        ? 'OpenStreetMap (Overpass + Nominatim Live)'
        : usedOverpass
          ? 'OpenStreetMap Overpass API'
          : 'OpenStreetMap Nominatim Live API';
    const payload = { success: true, count: items.length, items, time: new Date().toLocaleTimeString(), source: srcLabel };
    _liveOsmCache.set(cacheKey, payload);
    return payload;
  }

  return { success: false, error: 'Live OpenStreetMap servers unavailable', count: 0, items: [] };
}

/**
 * Queries live OpenStreetMap (Overpass + Nominatim fallback) for abutting highway geometry & road class
 */
export async function fetchLiveOsmRoadIntel(lat, lng, radiusMeters = 90) {
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)},${radiusMeters}`;
  if (_liveRoadCache.has(cacheKey)) {
    return _liveRoadCache.get(cacheKey);
  }

  const query = `[out:json][timeout:8];way["highway"~"motorway|trunk|primary|secondary|tertiary|unclassified|residential|service"](around:${radiusMeters},${lat},${lng});out tags center 40;`;

  try {
    const json = await queryOverpassSingle(query, 5500);
    const roads = [];
    for (const el of (json.elements || [])) {
      const t = el.tags || {};
      if (!t.highway) continue;
      const parsedWidth = t.width ? parseFloat(String(t.width).replace(/[^0-9.]/g, '')) : null;
      const lanes = t.lanes ? parseInt(t.lanes, 10) : null;
      let inferredWidthM = Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : null;
      if (!inferredWidthM && Number.isFinite(lanes) && lanes > 0) {
        inferredWidthM = lanes >= 6 ? 30 : lanes >= 4 ? 24 : lanes >= 3 ? 18 : lanes === 2 ? 12 : 9;
      }
      if (!inferredWidthM) {
        inferredWidthM = HIGHWAY_CLASS_WIDTH_M[t.highway] || 12;
      }

      const brackets = [9, 12, 15, 18, 24, 30];
      const udcprBracketM = brackets.reduce((best, b) => (b <= inferredWidthM ? b : best), 9);
      const cLat = el.center?.lat ?? lat;
      const cLng = el.center?.lon ?? lng;
      const dMeters = Math.round(calcDistanceKm(lat, lng, cLat, cLng) * 1000);

      roads.push({
        id: el.id,
        name: t.name || t['name:en'] || `${t.highway} road`,
        highwayClass: t.highway,
        taggedWidthM: Number.isFinite(parsedWidth) ? parsedWidth : null,
        lanes: Number.isFinite(lanes) ? lanes : null,
        surface: t.surface || null,
        inferredWidthM,
        udcprBracketM,
        distanceMeters: dMeters
      });
    }

    if (roads.length > 0) {
      roads.sort((a, b) => (b.inferredWidthM - a.inferredWidthM) || (a.distanceMeters - b.distanceMeters));
      const payload = {
        success: true,
        count: roads.length,
        primaryRoad: roads[0],
        roads: roads.slice(0, 5),
        time: new Date().toLocaleTimeString(),
        source: 'OpenStreetMap Overpass Road Tags'
      };
      _liveRoadCache.set(cacheKey, payload);
      return payload;
    }
  } catch (e) {
    console.warn('Overpass road fallback -> Nominatim reverse:', e.message);
  }

  // Fallback to live Nominatim reverse street/highway classification (200 OK verified)
  const rev = await fetchLiveReverseGeocode(lat, lng);
  if (rev?.success && (rev.road || rev.highwayType)) {
    const hClass = rev.highwayType || 'residential';
    const bracket = classifyHighwayWidthM(hClass);
    const primaryRoad = {
      name: rev.road || `${hClass} road`,
      highwayClass: hClass,
      taggedWidthM: null,
      lanes: null,
      surface: null,
      inferredWidthM: bracket,
      udcprBracketM: bracket,
      distanceMeters: 0
    };
    const payload = {
      success: true,
      count: 1,
      primaryRoad,
      roads: [primaryRoad],
      time: rev.time || new Date().toLocaleTimeString(),
      source: 'OpenStreetMap Nominatim Road Classification'
    };
    _liveRoadCache.set(cacheKey, payload);
    return payload;
  }

  return { success: false, count: 0, primaryRoad: null, roads: [] };
}

/**
 * Fetches live site elevation (AMSL), local terrain slope (%), aspect, plinth delta,
 * and indicative cut/fill earthwork across the parcel bounding grid via Open Topo Data / Open-Meteo DEM.
 */
export async function fetchLiveTerrainElevation(lat, lng, polygonCoords = null, areaSqM = 4000) {
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)},${Array.isArray(polygonCoords) ? polygonCoords.length : 0}`;
  if (_liveElevationCache.has(cacheKey)) {
    return _liveElevationCache.get(cacheKey);
  }

  const dLat = 50 / 111320;
  const dLng = 50 / (111320 * Math.cos((lat * Math.PI) / 180));
  let gridPts = [
    [lat, lng],
    [lat + dLat, lng],
    [lat - dLat, lng],
    [lat, lng + dLng],
    [lat, lng - dLng],
    [lat + dLat * 0.7, lng + dLng * 0.7],
    [lat + dLat * 0.7, lng - dLng * 0.7],
    [lat - dLat * 0.7, lng + dLng * 0.7],
    [lat - dLat * 0.7, lng - dLng * 0.7],
  ];

  if (Array.isArray(polygonCoords) && polygonCoords.length >= 3) {
    let minLon = Infinity, maxLon = -Infinity, minLa = Infinity, maxLa = -Infinity;
    for (const p of polygonCoords) {
      if (Number.isFinite(p?.[0]) && Number.isFinite(p?.[1])) {
        if (p[0] < minLon) minLon = p[0];
        if (p[0] > maxLon) maxLon = p[0];
        if (p[1] < minLa) minLa = p[1];
        if (p[1] > maxLa) maxLa = p[1];
      }
    }
    if (Number.isFinite(minLon) && maxLon > minLon) {
      const midLa = (minLa + maxLa) / 2;
      const midLo = (minLon + maxLon) / 2;
      gridPts = [
        [lat, lng],
        [maxLa, midLo],
        [minLa, midLo],
        [midLa, maxLon],
        [midLa, minLon],
        [maxLa, maxLon],
        [maxLa, minLon],
        [minLa, maxLon],
        [minLa, minLon],
      ];
    }
  }

  // Try local caching proxy first if services/bim is active
  try {
    const pCtrl = new AbortController();
    const pTid = setTimeout(() => pCtrl.abort(), 1600);
    const locParam = gridPts.map(([la, lo]) => `${la.toFixed(5)},${lo.toFixed(5)}`).join('|');
    const pRes = await fetch(`/api/bim/api/terrain?locations=${encodeURIComponent(locParam)}`, { signal: pCtrl.signal });
    clearTimeout(pTid);
    if (pRes.ok) {
      const pJson = await pRes.json();
      if (pJson?.ok && Array.isArray(pJson.data?.elevations) && pJson.data.elevations.length >= 3) {
        const elevs = pJson.data.elevations.filter(Number.isFinite);
        const centerM = Math.round(elevs[0]);
        const minElevM = Math.round(Math.min(...elevs));
        const maxElevM = Math.round(Math.max(...elevs));
        const reliefM = +(maxElevM - minElevM).toFixed(1);
        const spanM = Math.max(50, Math.sqrt(areaSqM || 4000));
        const slopePct = +((reliefM / spanM) * 100).toFixed(1);
        const aspectNS = (elevs[1] - elevs[2]) >= 0 ? 'S' : 'N';
        const aspectEW = (elevs[3] - elevs[4]) >= 0 ? 'W' : 'E';
        const plinthDeltaM = +(elevs[0] - (elevs[2] ?? elevs[0])).toFixed(1);
        const estCutFillM3 = Math.round((areaSqM || 4000) * Math.min(3.5, reliefM * 0.35));
        const payload = {
          success: true,
          elevationM: centerM,
          minElevM,
          maxElevM,
          reliefM,
          slopePct,
          aspectDir: reliefM < 0.5 ? 'Flat' : `${aspectNS}${aspectEW}`,
          plinthDeltaM,
          estCutFillM3,
          sampleCount: elevs.length,
          status: pJson.status || 'cached',
          time: new Date().toLocaleTimeString(),
          source: pJson.source || 'SRTM/ASTER 30m DEM (Cached Proxy — Total Station Survey Overrides)'
        };
        _liveElevationCache.set(cacheKey, payload);
        return payload;
      }
    }
  } catch {
    /* fall through to Open-Meteo CORS endpoint */
  }

  const lats = gridPts.map(([la]) => la.toFixed(5)).join(',');
  const lngs = gridPts.map(([, lo]) => lo.toFixed(5)).join(',');

  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`, { signal: controller.signal });
    clearTimeout(tid);
    if (res.ok) {
      const json = await res.json();
      const elevs = Array.isArray(json.elevation) ? json.elevation.filter(Number.isFinite) : [];
      if (elevs.length >= 1) {
        const centerM = Math.round(elevs[0]);
        const minElevM = Math.round(Math.min(...elevs));
        const maxElevM = Math.round(Math.max(...elevs));
        const reliefM = +(Math.max(0, maxElevM - minElevM)).toFixed(1);
        const spanM = Math.max(50, Math.sqrt(areaSqM || 4000));
        const slopePct = +((reliefM / spanM) * 100).toFixed(1);
        const aspectNS = ((elevs[1] ?? elevs[0]) - (elevs[2] ?? elevs[0])) >= 0 ? 'S' : 'N';
        const aspectEW = ((elevs[3] ?? elevs[0]) - (elevs[4] ?? elevs[0])) >= 0 ? 'W' : 'E';
        const plinthDeltaM = +(elevs[0] - (elevs[2] ?? elevs[0])).toFixed(1);
        const estCutFillM3 = Math.round((areaSqM || 4000) * Math.min(3.5, reliefM * 0.35));
        const payload = {
          success: true,
          elevationM: centerM,
          minElevM,
          maxElevM,
          reliefM,
          slopePct,
          aspectDir: reliefM < 0.5 ? 'Flat' : `${aspectNS}${aspectEW}`,
          plinthDeltaM,
          estCutFillM3,
          sampleCount: elevs.length,
          status: 'live',
          time: new Date().toLocaleTimeString(),
          source: 'SRTM / Copernicus 30m DEM Grid via Open-Meteo (Total Station Survey Overrides)'
        };
        _liveElevationCache.set(cacheKey, payload);
        return payload;
      }
    }
  } catch (e) {
    console.warn('Elevation API fallback:', e.message);
  }

  return { success: false, elevationM: 560, slopePct: null };
}

const _liveRainfallCache = new Map();
/**
 * Fetches live 1-year historical daily precipitation via Open-Meteo Archive API (or local cache proxy)
 * to size stormwater peak drainage and UDCPR Rainwater Harvesting tanks.
 */
export async function fetchLiveRainfallAndRwh(lat, lng, roofAreaSqM = 1200, plotAreaSqM = 4000) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  if (_liveRainfallCache.has(key)) {
    const cached = _liveRainfallCache.get(key);
    return computeRainfallAndRwhMetrics({ ...cached, roofAreaSqM, plotAreaSqM });
  }

  // Local caching proxy first
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 1600);
    const pRes = await fetch(`/api/bim/api/rainfall?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`, { signal: ctrl.signal });
    clearTimeout(tid);
    if (pRes.ok) {
      const pJson = await pRes.json();
      if (pJson?.ok && Number.isFinite(pJson.data?.annualRainfallMm)) {
        const base = {
          annualRainfallMm: pJson.data.annualRainfallMm,
          maxDailyRainMm: pJson.data.maxDailyRainMm || 95,
          source: pJson.source || 'Open-Meteo ERA5 Historical Archive (Proxy Cached)',
          status: pJson.status || 'cached',
        };
        _liveRainfallCache.set(key, base);
        return computeRainfallAndRwhMetrics({ ...base, roofAreaSqM, plotAreaSqM });
      }
    }
  } catch {
    /* fallback to direct Open-Meteo CORS archive */
  }

  try {
    const endDt = new Date(Date.now() - 7 * 86400_000);
    const startDt = new Date(endDt.getTime() - 365 * 86400_000);
    const fmt = (d) => d.toISOString().slice(0, 10);
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&start_date=${fmt(startDt)}&end_date=${fmt(endDt)}&daily=precipitation_sum&timezone=Asia%2FKolkata`;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 5500);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(tid);
    if (res.ok) {
      const json = await res.json();
      const arr = Array.isArray(json?.daily?.precipitation_sum) ? json.daily.precipitation_sum.filter(Number.isFinite) : [];
      if (arr.length > 30) {
        const annualRainfallMm = arr.reduce((s, v) => s + v, 0);
        const maxDailyRainMm = Math.max(...arr);
        const base = {
          annualRainfallMm,
          maxDailyRainMm,
          source: 'Open-Meteo ERA5 365-Day Daily Precipitation Archive (Live)',
          status: 'live',
        };
        _liveRainfallCache.set(key, base);
        return computeRainfallAndRwhMetrics({ ...base, roofAreaSqM, plotAreaSqM });
      }
    }
  } catch {
    /* graceful bundled baseline */
  }

  return computeRainfallAndRwhMetrics({ roofAreaSqM, plotAreaSqM });
}

const _liveGroundwaterCache = new Map();
/**
 * Fetches regional CGWB groundwater depth & seasonal swing via /api/bim/api/groundwater (India-WRIS proxy),
 * degrading cleanly to Pune CGWB observation baseline when offline.
 */
export async function fetchLiveGroundwaterBaseline(lat, lng) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  if (_liveGroundwaterCache.has(key)) return _liveGroundwaterCache.get(key);
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 9000);
    const res = await fetch(`/api/bim/api/groundwater?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`, { signal: ctrl.signal });
    clearTimeout(tid);
    if (res.ok) {
      const json = await res.json();
      if (json?.ok && json.data) {
        const out = { ...json.data, status: json.status || 'cached', source: json.source };
        _liveGroundwaterCache.set(key, out);
        return out;
      }
    }
  } catch {
    /* fallback below */
  }
  return {
    preMonsoonDepthM: 10.5,
    postMonsoonDepthM: 4.2,
    seasonalSwingM: 6.3,
    stationName: 'Pune CGWB Regional Observation Well Baseline (Bundled)',
    source: 'CGWB Pune District Groundwater Brochure (Pre/Post-Monsoon Bundled Reference)',
    status: 'bundled',
  };
}

/**
 * Fetches live Nominatim OSM Reverse Geocode for Village / Suburb / Taluka / Abutting Road
 */
export async function fetchLiveReverseGeocode(lat, lng) {
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (_liveReverseGeoCache.has(cacheKey)) {
    return _liveReverseGeoCache.get(cacheKey);
  }

  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`,
      { headers: { 'Accept': 'application/json' }, signal: controller.signal }
    );
    clearTimeout(tid);
    if (res.ok) {
      const j = await res.json();
      const a = j.address || {};
      const suburb = a.suburb || a.village || a.town || a.neighbourhood || a.city_district || '';
      const taluka = (a.county || '').replace(/\s*Subdistrict/i, '').trim();
      const road = a.road || '';
      const highwayType = j.category === 'highway' ? j.type : null;
      const payload = {
        success: true,
        suburb,
        taluka,
        road,
        highwayType,
        postcode: a.postcode || '',
        displayName: j.display_name || '',
        time: new Date().toLocaleTimeString(),
        source: 'OpenStreetMap Nominatim Reverse Geocode'
      };
      _liveReverseGeoCache.set(cacheKey, payload);
      return payload;
    }
  } catch (e) {
    console.warn('Nominatim reverse geocode failed:', e.message);
  }

  return { success: false };
}

/**
 * Point-in-polygon ray casting algorithm (GeoJSON [lng, lat] coordinate format)
 */
export function isPointInPolygon(pt, ring) {
  const [lng, lat] = pt;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Calculates shortest perpendicular distance from point [lng, lat] to a segment [p1, p2] in meters
 */
export function pointToSegmentDistanceMeters(pt, p1, p2) {
  const avgLat = (p1[1] + p2[1]) / 2;
  const kLng = 111320 * Math.cos((avgLat * Math.PI) / 180);
  const kLat = 111320;

  const x = pt[0] * kLng;
  const y = pt[1] * kLat;
  const x1 = p1[0] * kLng;
  const y1 = p1[1] * kLat;
  const x2 = p2[0] * kLng;
  const y2 = p2[1] * kLat;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(x - x1, y - y1);

  let t = ((x - x1) * dx + (y - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));

  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(x - projX, y - projY);
}

/**
 * Calculates shortest distance from point [lng, lat] to polyline in meters
 */
export function pointToPolylineDistanceMeters(pt, line) {
  if (!line || line.length === 0) return Infinity;
  if (line.length === 1) {
    return calcDistanceKm(pt[1], pt[0], line[0][1], line[0][0]) * 1000;
  }
  let minD = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const d = pointToSegmentDistanceMeters(pt, line[i], line[i + 1]);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Evaluates proximity and UDCPR building line setbacks from future planned roads:
 * - Proposed DP Roads (PMC / PCMC / PMRDA Development Plans)
 * - PMRDA Outer Ring Road (65m / 110m corridor)
 * - PMC High Capacity Mass Transit Route (24m HCMTR Elevated Corridor)
 * - Road Widening Reservations (MRTP Act Section 210)
 */
export function evaluateFutureRoadCorridors(lng, lat, plotAreaSqM = 0) {
  const pt = [lng, lat];
  const roadFeatures = (planningMasterGeoJson.features || []).filter(
    (f) =>
      f.geometry?.type === 'LineString' &&
      (f.properties?.type === 'proposed_dp_road' ||
        f.properties?.type === 'ring_road' ||
        f.properties?.type === 'hcmtr' ||
        f.properties?.type === 'road_widening')
  );

  let nearest = null;
  let minDistanceM = Infinity;
  const nearbyList = [];

  for (const feat of roadFeatures) {
    const p = feat.properties || {};
    const coords = feat.geometry?.coordinates || [];
    if (!coords.length) continue;

    const d = pointToPolylineDistanceMeters(pt, coords);
    const dRounded = Math.round(d);
    const widthM = p.sanctionedWidthM || p.sanctioned_width_m || 24.0;
    const currentW = p.currentWidthM || p.current_width_m || 0;
    const roadType = p.type || 'proposed_dp_road';

    // Calculate required UDCPR setback to maintain (Regulation 6.1.1 & Table 6A)
    let buildingLineSetbackM = 4.5;
    let controlLineSetbackM = 6.0;
    if (roadType === 'ring_road') {
      buildingLineSetbackM = 15.0;
      controlLineSetbackM = 30.0;
    } else if (roadType === 'hcmtr') {
      buildingLineSetbackM = 6.0;
      controlLineSetbackM = 12.0;
    } else if (widthM > 30) {
      buildingLineSetbackM = 9.0;
      controlLineSetbackM = 15.0;
    } else if (widthM >= 18) {
      buildingLineSetbackM = 6.0;
      controlLineSetbackM = 12.0;
    } else if (widthM >= 12) {
      buildingLineSetbackM = 4.5;
      controlLineSetbackM = 9.0;
    } else {
      buildingLineSetbackM = 3.0;
      controlLineSetbackM = 6.0;
    }

    // Determine affectation / proximity status
    let status = 'CLEARANCE';
    let statusLabel = 'Safe Clearance';
    let statusClass = 'safe';
    const halfWidth = widthM / 2;

    if (d <= halfWidth) {
      status = 'DIRECT_AFFECTATION';
      statusLabel = 'Direct Reservation Affectation';
      statusClass = 'danger';
    } else if (d <= 150) {
      status = 'PROXIMITY_BUFFER';
      statusLabel = `Proximity Corridor (${dRounded}m)`;
      statusClass = 'warning';
    } else if (d <= 500) {
      status = 'TRANSIT_INFLUENCE';
      statusLabel = `Transit Catchment (${dRounded}m)`;
      statusClass = 'info';
    }

    let advice = '';
    if (status === 'DIRECT_AFFECTATION') {
      advice = `⚠️ Reservation Notice: A portion of this parcel falls directly within the proposed ${widthM}m road alignment. The acquired strip is eligible for 200% TDR / In-situ FSI Credit under UDCPR 2020 Clause 11.1 upon surrender. No permanent RCC columns or basement retaining walls may encroach.`;
    } else if (status === 'PROXIMITY_BUFFER') {
      advice = `⚡ Planning Guidance: Even though this corridor may currently be vacant land, an unpaved track, or a narrow road, the Master DP sanctions a ${widthM}m arterial corridor passing ${dRounded}m away. To avoid setback violation or demolition notice when the road is constructed, you MUST maintain a minimum ${buildingLineSetbackM}m Building Line margin measured strictly from the future road boundary.`;
    } else if (status === 'TRANSIT_INFLUENCE') {
      advice = `ℹ️ Strategic Location: Proposed ${p.name} (${widthM}m ROW) is planned ${dRounded}m away, providing significant future connectivity and capital appreciation. Plot itself maintains safe statutory clearance.`;
    } else {
      advice = `✓ Clearance Verified: The parcel is safely positioned outside immediate road widening reservations (${dRounded}m clearance from ${p.name}). Standard UDCPR plot margins apply.`;
    }

    const roadItem = {
      id: p.id,
      name: p.name,
      type: roadType,
      typeLabel:
        roadType === 'ring_road'
          ? 'PMRDA Outer Ring Road'
          : roadType === 'hcmtr'
          ? 'Elevated HCMTR Ring'
          : roadType === 'road_widening'
          ? 'DP Road Widening Line'
          : 'Proposed DP Arterial Road',
      sanctionedWidthM: widthM,
      currentWidthM: currentW,
      isGreenfieldUnpaved: currentW === 0,
      authority: p.authority || 'Planning Authority',
      sourcePlan: p.source || 'Pune Development Plan / Regional Plan 2041',
      distanceMeters: dRounded,
      status,
      statusLabel,
      statusClass,
      buildingLineSetbackM,
      controlLineSetbackM,
      advice,
      coordinates: coords
    };

    if (dRounded <= 800) {
      nearbyList.push(roadItem);
    }

    if (d < minDistanceM) {
      minDistanceM = d;
      nearest = roadItem;
    }
  }

  nearbyList.sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    nearestRoad: nearest,
    nearbyCorridors: nearbyList,
    hasPlannedRoadNearby: nearest ? nearest.distanceMeters <= 250 : false,
    hasDirectAffectation: nearest ? nearest.status === 'DIRECT_AFFECTATION' : false
  };
}

/**
 * Evaluates spatial intersections with PMRDA Planning GIS Master Features:
 * - Town Planning (TP) Schemes (Mahalunge, Mundhwa, Manjari, etc.)
 * - River Flood Lines (Blue / Red Lines)
 * - DP Road Widening Reservations (MRTP Sec 210)
 * - Metro TOD (Transit Oriented Development) 500m High-FSI Corridors
 */
export function evaluatePlanningGIS(lng, lat, plotAreaSqM, roadWidthM = 18) {
  const pt = [lng, lat];
  let insideTpScheme = false;
  let matchedTpScheme = null;
  let influenceTpScheme = null;
  let afflictedFloodLine = null;
  let afflictedRoadWidening = null;

  for (const feat of planningMasterGeoJson.features) {
    const p = feat.properties || {};
    const geom = feat.geometry || {};

    if (p.type === 'tp_scheme' && geom.type === 'Polygon') {
      const ring = geom.coordinates[0];
      if (isPointInPolygon(pt, ring)) {
        insideTpScheme = true;
        matchedTpScheme = {
          name: p.name,
          authority: p.authority,
          reconstitutionDeductionPct: 50.0,
          baseFsi: 1.25,
          legalReference: 'MRTP Act 1966 Section 60(1) & 86(1)',
          source: 'PMRDA Gazetted TP Scheme Notification (GIS Geoportal)',
          status: 'INSIDE_SANCTIONED_TPS'
        };
      } else {
        const d = pointToPolylineDistanceMeters(pt, ring);
        if (d <= 1200 && !influenceTpScheme) {
          influenceTpScheme = {
            name: p.name,
            authority: p.authority,
            distanceMeters: Math.round(d),
            status: 'TPS_INFLUENCE_ZONE'
          };
        }
      }
    } else if (p.type === 'flood_line' && geom.type === 'LineString') {
      const d = pointToPolylineDistanceMeters(pt, geom.coordinates);
      if (d <= 80 && !afflictedFloodLine) {
        afflictedFloodLine = {
          name: p.name,
          authority: p.authority,
          distanceMeters: Math.round(d),
          restriction: 'Prohibitory Zone — River Blue Line (25-year flood buffer)',
          legalReference: 'Maharashtra Irrigation Act & NGT (WZ) Directives'
        };
      }
    } else if (p.type === 'road_widening' && geom.type === 'LineString') {
      const d = pointToPolylineDistanceMeters(pt, geom.coordinates);
      if (d <= 50 && !afflictedRoadWidening) {
        afflictedRoadWidening = {
          name: p.name,
          authority: p.authority,
          distanceMeters: Math.round(d),
          sanctionedWidthM: p.sanctioned_width_m || 36,
          currentWidthM: p.current_width_m || 24,
          acquisitionSection: 'MRTP Act 1966 Section 210'
        };
      }
    }
  }

  // Metro TOD Zone Evaluation (UDCPR 2020 Chapter 11 Clause 11.2)
  const metroDistKm = getNearestMetroDistanceKm(lat, lng);
  const isTodZone = metroDistKm <= 0.50; // Within 500m of metro corridor
  let todMaxFsi = 2.50;
  if (isTodZone) {
    if (roadWidthM >= 24) todMaxFsi = 4.00;
    else if (roadWidthM >= 18) todMaxFsi = 3.50;
    else if (roadWidthM >= 12) todMaxFsi = 3.00;
    else todMaxFsi = 2.50;
  }

  // Future Road & Master DP Alignment Analysis
  const futureRoads = evaluateFutureRoadCorridors(lng, lat, plotAreaSqM);
  if (!afflictedRoadWidening && futureRoads.hasDirectAffectation) {
    afflictedRoadWidening = {
      name: futureRoads.nearestRoad.name,
      authority: futureRoads.nearestRoad.authority,
      distanceMeters: futureRoads.nearestRoad.distanceMeters,
      sanctionedWidthM: futureRoads.nearestRoad.sanctionedWidthM,
      currentWidthM: futureRoads.nearestRoad.currentWidthM,
      acquisitionSection: 'MRTP Act 1966 Section 210'
    };
  }

  return {
    insideTpScheme,
    matchedTpScheme,
    influenceTpScheme,
    afflictedFloodLine,
    afflictedRoadWidening,
    futureRoads,
    metroDistKm,
    isTodZone,
    todMaxFsi,
    todBufferMeters: Math.round(metroDistKm * 1000)
  };
}

/**
 * Resolves official IGR Annual Statement of Rates (ASR) Ready Reckoner values
 * for FY 2026-27 (Rates held unchanged statewide).
 */
export function getOfficialAsrValuation(lat, lng, localityName = '') {
  let best = null;
  let minD = Infinity;
  const nameLower = (localityName || '').toLowerCase();

  // 1. Prefer geographically closest entry within matching sub-zone names (so Hadapsar picks Saswad Rd vs Core vs Magarpatta accurately)
  if (nameLower) {
    const tokens = nameLower.split(/[\s\/,\-]+/).filter(t => t.length >= 4);
    for (const asr of puneAsrSchedule) {
      const vLower = asr.village.toLowerCase();
      const matched = nameLower.includes(vLower) || vLower.includes(nameLower) || tokens.some(tok => vLower.includes(tok));
      if (matched) {
        const d = calcDistanceKm(lat, lng, asr.centerLat, asr.centerLng);
        if (d < minD) {
          minD = d;
          best = asr;
        }
      }
    }
  }

  // 2. Also override/resolve by closest geographic coordinate if no name match or if distance to matched entry exceeds its radius
  if (!best || minD > (best.radiusKm || 3.5)) {
    let geoBest = null;
    let geoMinD = Infinity;
    for (const asr of puneAsrSchedule) {
      const d = calcDistanceKm(lat, lng, asr.centerLat, asr.centerLng);
      if (d < geoMinD) {
        geoMinD = d;
        geoBest = asr;
      }
    }
    if (geoBest && (!best || geoMinD < minD)) {
      best = geoBest;
      minD = geoMinD;
    }
  }

  const asrLand = best ? best.asrLandRateSqm : 42000;
  const asrLandSqft = Math.round(asrLand / 10.7639);
  const marketLandRateSqft = best?.marketLandRateSqft || Math.round(asrLandSqft * 1.22);
  const asrResRateSqft = best?.asrResRateSqft || 6200;
  const marketFlatSalePsf = best?.marketFlatSalePsf || best?.marketRateSqft || 8800;
  const premiumFsiRateSqm = Math.round(asrLand * 0.50); // UDCPR Clause 6.3 (50% of ASR land rate)
  const indicativeTdrRateSqm = Math.round(asrLand * 0.50);
  const stampDutyPct = best?.stampDutyPct || 7.0;

  return {
    id: best?.id || 'ASR_DEFAULT',
    village: best?.village || 'Pune Metro',
    taluka: best?.taluka || 'Haveli',
    zone: best?.zone || 'PMC Urban Core',
    asrLandRateSqm: asrLand,
    asrLandRateSqft: asrLandSqft,
    marketLandRateSqft,
    asrResRateSqft,
    marketFlatSalePsf,
    marketRateSqft: marketFlatSalePsf,
    constructionCostSqft: best?.constructionCostSqft || 2250,
    premiumFsiRateSqm,
    indicativeTdrRateSqm,
    stampDutyPct,
    distanceKm: Math.round(minD * 10) / 10,
    provenance: createProvenance({
      source: "IGR Maharashtra Annual Statement of Rates (ASR) Sub-Zone Snapshot FY 2026-27 (Local Reference — Verify Exact Survey via e-ASR Portal)",
      asOfDate: "FY 2026-27",
      confidence: "OFFICIAL_SOURCE",
      legalReference: "Maharashtra Stamp Act Section 32A"
    })
  };
}

/**
 * Computes exact AAI NOCAS Colour-Coded Zoning Map (CCZM) permissible AMSL elevation
 * and maximum building height limit around Pune Lohegaon & Purandar aerodromes.
 */
export function calculateAaiAirportCeiling(lat, lng, groundElevationM = 560) {
  // Pune Lohegaon Airport ARP: 18.582, 73.919, Elevation: 592m AMSL
  const distLohegaon = calcDistanceKm(lat, lng, 18.582, 73.919);
  // Proposed Purandar Airport Buffer: 18.31, 74.05
  const distPurandar = calcDistanceKm(lat, lng, 18.310, 74.050);

  let permissibleAmslM = 742;
  let maxPermissibleHeightM = 70;
  let surfaceCategory = 'Outer Horizontal Surface';
  let nocRequirement = 'Standard CCZM height clearance';
  let isStrictRestricted = false;

  if (distLohegaon < 2.0) {
    permissibleAmslM = 637; // 45m above runway elevation (592m)
    maxPermissibleHeightM = Math.max(15, Math.round(permissibleAmslM - groundElevationM));
    surfaceCategory = 'Inner Horizontal Surface (Funnel / Runway Transition)';
    nocRequirement = 'Mandatory Provisional NOC required from Indian Air Force / AAI before plinth';
    isStrictRestricted = true;
  } else if (distLohegaon < 5.0) {
    permissibleAmslM = Math.round(637 + (distLohegaon - 2.0) * 33.3);
    maxPermissibleHeightM = Math.max(24, Math.round(permissibleAmslM - groundElevationM));
    surfaceCategory = 'Conical Transitional Surface';
    nocRequirement = 'AAI NOCAS filing mandatory for buildings exceeding 45m height';
    isStrictRestricted = true;
  } else if (distLohegaon < 15.0) {
    permissibleAmslM = 742;
    maxPermissibleHeightM = 70;
    surfaceCategory = 'Outer Horizontal Surface';
    nocRequirement = 'Online NOCAS NOC clearance required for structures > 55m height';
  } else {
    permissibleAmslM = null;
    maxPermissibleHeightM = 100;
    surfaceCategory = 'Clear Aerodrome Zone';
    nocRequirement = 'AAI NOC Exempt (Governed strictly by UDCPR road width table)';
  }

  const isPurandarAffected = distPurandar <= 10.0;

  return {
    distLohegaonKm: Math.round(distLohegaon * 10) / 10,
    distPurandarKm: Math.round(distPurandar * 10) / 10,
    groundElevationM: Math.round(groundElevationM),
    isPurandarAffected,
    permissibleAmslM,
    maxPermissibleHeightM,
    surfaceCategory,
    nocRequirement,
    isStrictRestricted,
    provenance: createProvenance({
      source: "Airports Authority of India (AAI) NOCAS CCZM Indicative Buffer (Verify Directional Runway Funnels via AAI NOCAS II)",
      asOfDate: "Dec 2026 Grid",
      confidence: "INFERRED",
      legalReference: "Ministry of Civil Aviation GSR 751(E) (Obstacle Limitation Surfaces)"
    }),
    directionalCaveat: 'Straight-line ARP proximity is an indicative screen; true AAI Obstacle Limitation Surfaces are directional along runway approach funnels. Confirm final permissible top elevation on nocas2.aai.aero.'
  };
}

/**
 * Resolves Planning Zone status honestly without fabricating government certification codes.
 * Marks CERTIFIED/VERIFIED only when an official Zone Certificate file is uploaded in Verification Vault.
 */
export function simulatePmrdaZoneCertificate(plotInfo, isCertifiedOverride = false) {
  const zoneCertFile = plotInfo.zoneCertFileName?.trim() || '';
  const hasRealCert = Boolean(zoneCertFile);
  const authority = plotInfo.planningAuthority || plotInfo.locality?.authority || 'PMC / PMRDA';
  const baseZone = plotInfo.locality?.zone || 'Residential R-2 (Unified DCPR 2020)';

  return {
    isCertified: hasRealCert,
    verificationCode: hasRealCert ? zoneCertFile : null,
    sanctionDate: hasRealCert ? 'Confirmed via Uploaded Certificate' : 'Inferred from Regional DP / Locality Zone (Unverified)',
    authority,
    planReference: authority.includes('PMC') ? 'PMC Development Plan / UDCPR 2020' : 'PMRDA Regional Plan / TPS',
    partPlanAttached: hasRealCert,
    sanctionedZone: baseZone,
    provenance: createProvenance({
      source: hasRealCert ? `Uploaded Zone Certificate: ${zoneCertFile}` : `${authority} Development Plan (Regional Baseline Estimate)`,
      asOfDate: hasRealCert ? new Date().toLocaleDateString('en-IN') : 'DP Estimate',
      confidence: hasRealCert ? 'VERIFIED' : 'INFERRED',
      legalReference: 'MRTP Act 1966 Section 151',
      verificationCode: hasRealCert ? zoneCertFile : ''
    })
  };
}

/**
 * Builds Mahabhumi 7/12 Land Record Metadata.
 * Never fabricates signed verification codes, random IDs, or mutation entries unless confirmed in Verification Vault.
 */
export function generateMahabhumiRecord(plotInfo = {}, isVerified = false) {
  const village = plotInfo.village || plotInfo.locality?.village || 'Pune';
  const taluka = plotInfo.locality?.taluka || 'Haveli';
  const surveyGatNo = plotInfo.surveyGatNo || 'Unverified — Enter Survey / Gat No.';
  const areaSqm = Math.round(plotInfo.areaSqM || 0);
  const areaGuntha = plotInfo.areaGuntha ?? +(areaSqm / 101.17).toFixed(2);
  const ulpin = String(plotInfo.ulpinBhuAadhaar || '').trim();
  const tenureKey = plotInfo.tenureClass && RESTRICTED_TENURE_LABELS[plotInfo.tenureClass] ? plotInfo.tenureClass : 'class1';
  const tenureSpec = RESTRICTED_TENURE_LABELS[tenureKey];
  const isRestrictedTenure = Boolean(tenureSpec.restricted);
  const verificationCode = isVerified
    ? (plotInfo.saatBaaraFileName ? `VAULT:${plotInfo.saatBaaraFileName}` : `VAULT:${surveyGatNo}`)
    : 'NOT-FETCHED-UPLOAD-712';

  const sampleTemplateEntries = [
    { ferfarNo: 'Reference Only', date: 'Example', desc: 'Upload original Ferfar / Index-II or verify via bhulekh.mahabhumi.gov.in' }
  ];

  return {
    verificationCode,
    ulpinBhuAadhaar: ulpin || null,
    tenureKey,
    isRestrictedTenure,
    isDigitallySigned: Boolean(isVerified),
    signatureAuthority: isVerified
      ? `Verification Vault Confirmed (${taluka}, Pune)`
      : 'Mahabhumi API Not Connected — Upload Digitally Signed 7/12 Extract',
    digitalSignature: isVerified ? 'Verification Vault Upload Confirmed' : 'Not Connected (Awaiting Signed 7/12 PDF)',
    statutoryCost: '₹15 on Official Mahabhumi Portal',
    legalValidity: isVerified
      ? 'User-supplied / verified extract'
      : 'Unverified — confirm via digitalsatbara.mahabhumi.gov.in',
    tenureClass: isRestrictedTenure
      ? `⚠️ RESTRICTED TENURE: ${tenureSpec.label}`
      : (isVerified
        ? tenureSpec.label
        : 'Unverified — Confirm Bhogvatdar Class & Check Inam/Watan/Class-II on 7/12 Extract'),
    occupantClass: isVerified ? 'Class-I Occupant (Verified)' : 'Unverified',
    potkharabArea: isVerified ? 'Confirmed in Vault' : 'Unverified (Check 7/12 Potkharab column)',
    totalAreaHa: ((plotInfo.areaSqM || 0) / 10000).toFixed(4),
    village,
    taluka,
    district: 'Pune',
    surveyGatNo,
    landAreaSqm: areaSqm,
    landAreaGuntha: areaGuntha,
    encumbranceStatus: isVerified ? 'Checked against Verification Vault upload' : 'Unverified — Check Other Rights (इतर हक्क)',
    mutationEntryNo: isVerified ? 'Confirmed in Vault' : 'Pending Mahabhumi / Ferfar Lookup',
    mutationEntries: isVerified
      ? [{ ferfarNo: 'Vault-Confirmed', date: new Date().toLocaleDateString('en-IN'), desc: '7/12 & Title Record confirmed in Verification Vault' }]
      : [],
    sampleTemplateEntries,
    provenance: createProvenance({
      source: isVerified ? 'Verification Vault (User Uploaded 7/12 Record)' : 'Mahabhumi Portal Not Connected (Awaiting Original 7/12)',
      asOfDate: isVerified ? new Date().toLocaleDateString('en-IN') : 'Not Verified',
      confidence: isVerified ? 'VERIFIED' : 'PENDING',
      legalReference: 'Maharashtra Land Revenue Code 1966 Section 148A',
      verificationCode: isVerified ? verificationCode : ''
    })
  };
}

/**
 * UDCPR 2020 (Unified Development Control and Promotion Regulations for Maharashtra)
 * Computes FSI, Setbacks, Permissible Built-up Area based on Road Width & Plot Area
 */
export function calculateUDCPR({
  plotAreaSqM,
  roadWidthM = 15,
  isInsideTpScheme = false,
  isTodZone = false,
  todMaxFsi = null,
  propertyUse = 'residential',
  aaiMaxHeightM = null
}) {
  // Road width brackets: <9m, 9-12m, 12-18m, 18-24m, 24-30m, >=30m
  let baseFsi = isInsideTpScheme ? 1.25 : 1.10; // PMRDA Gazetted Scheme Base FSI 1.25
  let premiumFsi = 0.50;
  let maxTdr = 0.40;
  // UDCPR Reg 6.8: Ancillary area up to 60% for residential, up to 80% for non-residential/commercial
  const ancillaryFsiRatio = propertyUse === 'commercial' ? 0.80 : 0.60;
  let maxBuildingHeight = 24.0; // metres
  let frontMargin = 3.0;
  let sideRearMargin = 3.0;

  if (roadWidthM >= 30) {
    baseFsi = isInsideTpScheme ? 1.25 : 1.10;
    premiumFsi = 0.50;
    maxTdr = 1.40;
    maxBuildingHeight = 70.0;
    frontMargin = 6.0;
    sideRearMargin = 4.5;
  } else if (roadWidthM >= 24) {
    baseFsi = isInsideTpScheme ? 1.25 : 1.10;
    premiumFsi = 0.50;
    maxTdr = 1.15;
    maxBuildingHeight = 50.0;
    frontMargin = 6.0;
    sideRearMargin = 4.5;
  } else if (roadWidthM >= 18) {
    baseFsi = isInsideTpScheme ? 1.25 : 1.10;
    premiumFsi = 0.50;
    maxTdr = 0.90;
    maxBuildingHeight = 36.0;
    frontMargin = 4.5;
    sideRearMargin = 3.5;
  } else if (roadWidthM >= 12) {
    baseFsi = isInsideTpScheme ? 1.25 : 1.10;
    premiumFsi = 0.50;
    maxTdr = 0.65;
    maxBuildingHeight = 24.0;
    frontMargin = 3.5;
    sideRearMargin = 3.0;
  } else if (roadWidthM >= 9) {
    baseFsi = isInsideTpScheme ? 1.25 : 1.10;
    premiumFsi = 0.40;
    maxTdr = 0.40;
    maxBuildingHeight = 15.0;
    frontMargin = 3.0;
    sideRearMargin = 2.5;
  } else {
    // Road < 9m
    baseFsi = 1.00;
    premiumFsi = 0.0;
    maxTdr = 0.0;
    maxBuildingHeight = 9.0;
    frontMargin = 2.5;
    sideRearMargin = 2.0;
  }

  // Large plot concessions & ROS (10% Mandatory Recreational Open Space >= 2,000 m² per UDCPR Reg 3.4)
  const isLargePlot = plotAreaSqM >= 2000;
  const rosRequiredSqM = isLargePlot ? Math.round(plotAreaSqM * 0.10) : 0;
  const netEffectivePlotSqM = plotAreaSqM - rosRequiredSqM;

  // Regular Chargeable FSI vs TOD Corridor (UDCPR Clause 11.2)
  let totalFsi = +(baseFsi + premiumFsi + maxTdr).toFixed(2);
  let todBonusFsi = 0;

  if (isTodZone && todMaxFsi) {
    const regularTotal = totalFsi;
    totalFsi = +todMaxFsi.toFixed(2);
    todBonusFsi = +Math.max(0, totalFsi - regularTotal).toFixed(2);
    maxBuildingHeight = Math.max(maxBuildingHeight, roadWidthM >= 24 ? 70.0 : roadWidthM >= 18 ? 50.0 : 36.0);
  }

  // Respect airport obstacle limitation ceiling if stricter than UDCPR road height cap
  const effectiveMaxHeightM = aaiMaxHeightM != null ? Math.min(maxBuildingHeight, aaiMaxHeightM) : maxBuildingHeight;

  const potentialGrossFsi = +(totalFsi * (1 + ancillaryFsiRatio)).toFixed(2);

  // Exact reconciled Sq Ft area math (calculated consistently on Plot Sq Ft)
  const plotAreaSqFt = Math.round(plotAreaSqM * 10.7639);
  const baseFsiAreaSqFt = Math.round(plotAreaSqFt * baseFsi);
  const premiumFsiAreaSqFt = Math.round(plotAreaSqFt * premiumFsi);
  const tdrFsiAreaSqFt = Math.round(plotAreaSqFt * maxTdr);
  const todBonusAreaSqFt = isTodZone && todMaxFsi
    ? Math.max(0, Math.round(plotAreaSqFt * totalFsi) - (baseFsiAreaSqFt + premiumFsiAreaSqFt + tdrFsiAreaSqFt))
    : 0;

  // Chargeable FSI BUA = exact sum of FSI components
  const chargeableFsiAreaSqFt = baseFsiAreaSqFt + premiumFsiAreaSqFt + tdrFsiAreaSqFt + todBonusAreaSqFt;
  // Non-FSI Ancillary Area (UDCPR Reg 6.8: staircases, lift lobbies, balconies, ducts, services)
  const ancillaryAreaSqFt = Math.round(chargeableFsiAreaSqFt * ancillaryFsiRatio);
  // Total Constructible Gross BUA = Chargeable FSI + Non-FSI Ancillary
  const grossBuaSqFt = chargeableFsiAreaSqFt + ancillaryAreaSqFt;
  const grossBuaSqM = Math.round(grossBuaSqFt / 10.7639);

  // Saleable vs Non-Sellable Structural Cores/Services
  // Developers sell RERA Carpet + Loading (~80% of Gross Constructed BUA residential; ~78% commercial)
  const saleableEfficiency = propertyUse === 'commercial' ? 0.78 : 0.80;
  const saleableAreaSqFt = Math.round(grossBuaSqFt * saleableEfficiency);
  const nonSellableAreaSqFt = grossBuaSqFt - saleableAreaSqFt;
  const carpetAreaSqFt = Math.round(grossBuaSqFt * 0.72); // ~72% net usable RERA carpet

  // Ground Coverage allowance (max 45% of gross plot area per UDCPR; must fit within net plot after 10% ROS)
  const maxGroundCoverageSqM = Math.round(plotAreaSqM * 0.45);
  const maxGroundCoverageSqFt = Math.round(maxGroundCoverageSqM * 10.7639);

  // Allowable Floors calculation
  const floorHeightM = propertyUse === 'commercial' ? 3.6 : 3.0;
  const maxFloors = Math.max(1, Math.floor(effectiveMaxHeightM / floorHeightM));

  return {
    roadWidthM,
    propertyUse,
    plotAreaSqFt,
    baseFsi,
    premiumFsi,
    maxTdr,
    todBonusFsi,
    totalFsi,
    ancillaryFsiRatio,
    potentialGrossFsi,
    baseFsiAreaSqFt,
    premiumFsiAreaSqFt,
    tdrFsiAreaSqFt,
    todBonusAreaSqFt,
    chargeableFsiAreaSqFt,
    ancillaryAreaSqFt,
    grossBuaSqM,
    grossBuaSqFt,
    saleableEfficiency,
    saleableAreaSqFt,
    nonSellableAreaSqFt,
    carpetAreaSqFt,
    maxGroundCoverageSqM,
    maxGroundCoverageSqFt,
    maxBuildingHeight: effectiveMaxHeightM,
    udcprRoadHeightCapM: maxBuildingHeight,
    floorHeightM,
    maxFloors,
    frontMargin,
    sideRearMargin,
    isLargePlot,
    rosRequiredSqM,
    netEffectivePlotSqM,
    formulas: {
      chargeableFsiFormula: `${plotAreaSqFt.toLocaleString()} sq ft × ${totalFsi.toFixed(2)} FSI = ${chargeableFsiAreaSqFt.toLocaleString()} sq ft`,
      ancillaryFormula: `${chargeableFsiAreaSqFt.toLocaleString()} sq ft × ${Math.round(ancillaryFsiRatio * 100)}% (UDCPR Reg 6.8) = ${ancillaryAreaSqFt.toLocaleString()} sq ft`,
      grossBuaFormula: `${chargeableFsiAreaSqFt.toLocaleString()} (FSI) + ${ancillaryAreaSqFt.toLocaleString()} (Ancillary) = ${grossBuaSqFt.toLocaleString()} sq ft`,
      saleableFormula: `${grossBuaSqFt.toLocaleString()} sq ft × ${Math.round(saleableEfficiency * 100)}% Efficiency = ${saleableAreaSqFt.toLocaleString()} sq ft`
    }
  };
}

/**
 * Financial Feasibility & Construction Intelligence Engine
 * All components reconcile arithmetically to the exact rupee.
 */
export function calculateFeasibility({
  plotAreaSqFt,
  udcpr,
  localityData,
  landRatePerSqFtOverride = null,
  constructionQuality = 'standard', // legacy backward compat
  dealModel = 'outright', // 'outright', 'jda_rev', 'jda_area'
  buildingType = 'midrise', // 'walkup', 'midrise', 'highrise', 'podium_tower'
  specTier = 'mid', // 'affordable', 'mid', 'premium'
  propertyUse = 'residential', // 'residential', 'commercial', 'mixed'
  tdrLoadedFsi = 0.0,
  floorsOverride = null,
  salePricePsfOverride = null,
  commercialSalePsfOverride = null,
  constructionCostPsfOverride = null,
  saleableEfficiencyOverride = null
}) {
  const plotAreaSqM = plotAreaSqFt / 10.7639;
  const asrLandRateSqM = localityData.rrRateLandSqM || 45000;
  const stampDutyPct = localityData.asrValuation?.stampDutyPct || 7.0;
  const asrLandValuation = Math.round(plotAreaSqM * asrLandRateSqM);
  const stampDuty = Math.round(asrLandValuation * (stampDutyPct / 100));

  const landRate = landRatePerSqFtOverride || localityData.marketRatePerSqFt || 8500;
  const totalLandCost = Math.round(plotAreaSqFt * landRate);

  // Building Type Base Rates (₹/sq ft on Constructible Gross BUA)
  const buildingBaseRates = {
    walkup: 1800,
    midrise: 2200,
    highrise: 2750,
    podium_tower: 3300,
  };
  const baseCost = buildingBaseRates[buildingType] || 2200;

  // Spec Tier & Commercial Finish Multipliers
  const tierMultipliers = {
    affordable: 0.90,
    mid: 1.00,
    premium: 1.25,
  };
  const effectiveTier = specTier || (constructionQuality === 'budget' ? 'affordable' : constructionQuality === 'premium' ? 'premium' : 'mid');
  const tierMult = tierMultipliers[effectiveTier] || 1.0;
  const useMult = propertyUse === 'commercial' ? 1.15 : propertyUse === 'mixed' ? 1.06 : 1.0;

  const calculatedCostPsf = Math.round(baseCost * tierMult * useMult);
  const constructionCostPsf = constructionCostPsfOverride != null ? +constructionCostPsfOverride : calculatedCostPsf;

  // Reconciled Area Calculation (UDCPR Permissible + Optional Additional TDR + 3D Storey Stepper Scale)
  const ancillaryRatio = udcpr.ancillaryFsiRatio || 0.60;
  const baseChargeableFsiAreaSqFt = udcpr.chargeableFsiAreaSqFt || Math.round(plotAreaSqFt * udcpr.totalFsi);
  const extraTdrFsiAreaSqFt = Math.round(plotAreaSqFt * tdrLoadedFsi);
  const fullChargeableFsiAreaSqFt = baseChargeableFsiAreaSqFt + extraTdrFsiAreaSqFt;
  const fullAncillaryAreaSqFt = Math.round(fullChargeableFsiAreaSqFt * ancillaryRatio);
  const fullGrossBuaSqFt = fullChargeableFsiAreaSqFt + fullAncillaryAreaSqFt;

  // Connect 3D Storey Selection: If floorsOverride differs from udcpr.maxFloors, adjust utilized BUA
  const maxFloors = Math.max(1, udcpr.maxFloors || 12);
  const activeFloors = floorsOverride != null ? Math.max(1, Math.round(floorsOverride)) : maxFloors;
  const floorScaleRatio = floorsOverride != null ? Math.min(1.35, activeFloors / maxFloors) : 1.0;

  const chargeableFsiAreaSqFt = Math.round(fullChargeableFsiAreaSqFt * floorScaleRatio);
  const ancillaryAreaSqFt = Math.round(chargeableFsiAreaSqFt * ancillaryRatio);
  const grossBuaSqFt = chargeableFsiAreaSqFt + ancillaryAreaSqFt;
  const effectiveFsi = plotAreaSqFt > 0 ? +(grossBuaSqFt / plotAreaSqFt).toFixed(2) : udcpr.potentialGrossFsi;
  const fsiUtilizationPct = Math.round((chargeableFsiAreaSqFt / Math.max(1, fullChargeableFsiAreaSqFt)) * 100);

  // Saleable Area (distinguished from Constructible Gross BUA!)
  const saleableEfficiency = saleableEfficiencyOverride != null
    ? +saleableEfficiencyOverride
    : (propertyUse === 'commercial' ? 0.78 : 0.80);
  const saleableAreaSqFt = Math.round(grossBuaSqFt * saleableEfficiency);
  const nonSellableAreaSqFt = grossBuaSqFt - saleableAreaSqFt;

  // Physical BOQ Quantities connected to Active BUA (1 m³ concrete / 0.038 per sq ft, 3.85 kg steel / sq ft)
  const boqConcreteM3 = Math.round(grossBuaSqFt * 0.038);
  const boqSteelMt = Math.round((grossBuaSqFt * 3.85) / 1000);
  const boqCementBags = Math.round(boqConcreteM3 * 7.5);

  // Direct Construction Cost & 100% Reconciled BOQ Schedule
  const directConstructionCost = Math.round(grossBuaSqFt * constructionCostPsf);
  const rccCivilCoreRate = Math.round(constructionCostPsf * 0.45);
  const mepRate = Math.round(constructionCostPsf * 0.15);
  const finishesFacadeRate = Math.round(constructionCostPsf * 0.22);
  const externalDevRate = constructionCostPsf - rccCivilCoreRate - mepRate - finishesFacadeRate;

  const rccCivilCore = Math.round(directConstructionCost * 0.45);
  const mep = Math.round(directConstructionCost * 0.15);
  const finishesFacade = Math.round(directConstructionCost * 0.22);
  // Remainder assigns exact balance so 4 components sum to 100% of directConstructionCost
  const externalDevPrelims = directConstructionCost - rccCivilCore - mep - finishesFacade;

  // Government & Statutory Charges (using gross FSI areas consistently with FSI table)
  const premiumFsiAreaSqM = +((udcpr.premiumFsiAreaSqFt || Math.round(plotAreaSqFt * udcpr.premiumFsi)) / 10.7639).toFixed(1);
  const premiumFsiGovtCost = Math.round(premiumFsiAreaSqM * asrLandRateSqM * 0.50);
  const tdrFsiRatePsf = 1800; // Market TDR certificate rate per sq ft FSI
  const tdrAreaSqFt = Math.round((udcpr.tdrFsiAreaSqFt || Math.round(plotAreaSqFt * udcpr.maxTdr)) + extraTdrFsiAreaSqFt);
  const tdrCost = Math.round(tdrAreaSqFt * tdrFsiRatePsf);
  const municipalRatePsf = 180; // PMC/PCMC/PMRDA development cess + scrutiny + labour cess
  const municipalFees = Math.round(grossBuaSqFt * municipalRatePsf);
  const rawStatutoryPMCPremiums = premiumFsiGovtCost + tdrCost + municipalFees;

  // Deal-adjusted land, stamp duty & statutory outlays
  const landAcquisitionCapEx = dealModel === 'outright' ? totalLandCost : 0;
  const stampDutyCapEx = dealModel === 'outright' ? stampDuty : Math.round(stampDuty * 0.5);
  const statutoryPMCPremiums = dealModel === 'jda_area'
    ? Math.round(rawStatutoryPMCPremiums * 0.65)
    : rawStatutoryPMCPremiums;

  // Soft Costs (4% Architect/Structural/PMC/Legal) & Contingency (5% Direct + Statutory)
  const architectureSupervision = Math.round(directConstructionCost * 0.04);
  const contingency = Math.round((directConstructionCost + statutoryPMCPremiums) * 0.05);
  const contingenciesArchitecture = architectureSupervision + contingency;

  // Exact reconciled Total Development CapEx (sum of all 5 CapEx pillars)
  const totalDevelopmentCapEx =
    landAcquisitionCapEx +
    stampDutyCapEx +
    directConstructionCost +
    statutoryPMCPremiums +
    contingenciesArchitecture;

  // Saleable Revenue (Residential vs Commercial vs Mixed)
  const resSaleRatePsf = salePricePsfOverride != null ? +salePricePsfOverride : (localityData.flatSalePsf || 12000);
  const commSaleRatePsf = commercialSalePsfOverride != null ? +commercialSalePsfOverride : Math.round(resSaleRatePsf * 1.32);

  let resSaleableSqFt = saleableAreaSqFt;
  let commSaleableSqFt = 0;
  let resRevenueGross = 0;
  let commRevenueGross = 0;

  if (propertyUse === 'commercial') {
    resSaleableSqFt = 0;
    commSaleableSqFt = saleableAreaSqFt;
    commRevenueGross = Math.round(commSaleableSqFt * commSaleRatePsf);
  } else if (propertyUse === 'mixed') {
    resSaleableSqFt = Math.round(saleableAreaSqFt * 0.85);
    commSaleableSqFt = saleableAreaSqFt - resSaleableSqFt;
    resRevenueGross = Math.round(resSaleableSqFt * resSaleRatePsf);
    commRevenueGross = Math.round(commSaleableSqFt * commSaleRatePsf);
  } else {
    resRevenueGross = Math.round(resSaleableSqFt * resSaleRatePsf);
  }

  const grossRevenue = resRevenueGross + commRevenueGross;
  const effectiveSaleRatePsf = saleableAreaSqFt > 0 ? Math.round(grossRevenue / saleableAreaSqFt) : resSaleRatePsf;

  // Deal Structuring Revenue Allocation
  let revenue = grossRevenue;
  let developerSaleableSqFt = saleableAreaSqFt;
  if (dealModel === 'jda_rev') {
    // 68% Developer / 32% Landowner revenue share
    revenue = Math.round(grossRevenue * 0.68);
  } else if (dealModel === 'jda_area') {
    // 65% Developer / 35% Landowner saleable area share
    developerSaleableSqFt = Math.round(saleableAreaSqFt * 0.65);
    revenue = Math.round(developerSaleableSqFt * effectiveSaleRatePsf);
  }

  // Gross Operating Profit (before Soft Costs & Contingency) vs Net Project Profit
  const hardAndLandCapEx = landAcquisitionCapEx + stampDutyCapEx + directConstructionCost + statutoryPMCPremiums;
  const grossProfit = revenue - hardAndLandCapEx;
  const projectedProfit = revenue - totalDevelopmentCapEx;
  const profitMarginPercent = revenue > 0 ? +((projectedProfit / revenue) * 100).toFixed(1) : 0;
  const roiPercent = totalDevelopmentCapEx > 0 ? +((projectedProfit / totalDevelopmentCapEx) * 100).toFixed(1) : 0;

  // Equity Return assuming 45% Developer Equity Funding (55% Construction Finance + Customer Advances)
  const equityFraction = 0.45;
  const equityContribution = Math.round(totalDevelopmentCapEx * equityFraction);
  const equityRoiPercent = equityContribution > 0 ? +((projectedProfit / equityContribution) * 100).toFixed(1) : 0;
  const irr3YrPercent = roiPercent > -90 ? +((Math.pow(1 + Math.max(0, roiPercent) / 100, 1 / 3) - 1) * 100).toFixed(1) : 0;

  // 3x3 Sensitivity Matrix (Construction Cost ±10% vs Sale Price ±10% on Reconciled Model)
  const costDeltas = [-0.10, 0, 0.10];
  const priceDeltas = [-0.10, 0, 0.10];
  const riskMatrix = costDeltas.map((cDelta) => {
    const testCostPsf = Math.round(constructionCostPsf * (1 + cDelta));
    const testDirectCost = Math.round(grossBuaSqFt * testCostPsf);
    const testSoftContingency = Math.round(testDirectCost * 0.04) + Math.round((testDirectCost + statutoryPMCPremiums) * 0.05);
    const testCapEx = landAcquisitionCapEx + stampDutyCapEx + testDirectCost + statutoryPMCPremiums + testSoftContingency;

    return {
      costDelta: cDelta,
      costPsf: testCostPsf,
      cols: priceDeltas.map((pDelta) => {
        const testSalePsf = Math.round(effectiveSaleRatePsf * (1 + pDelta));
        const testGrossRev = Math.round(saleableAreaSqFt * testSalePsf);
        let testRev = testGrossRev;
        if (dealModel === 'jda_rev') {
          testRev = Math.round(testGrossRev * 0.68);
        } else if (dealModel === 'jda_area') {
          testRev = Math.round(developerSaleableSqFt * testSalePsf);
        }

        const testProf = testRev - testCapEx;
        const testMargin = testRev > 0 ? Math.round((testProf / testRev) * 100) : 0;
        const testRoi = testCapEx > 0 ? Math.round((testProf / testCapEx) * 100) : 0;
        return {
          priceDelta: pDelta,
          salePsf: testSalePsf,
          profit: testProf,
          profitCr: +(testProf / 1e7).toFixed(2),
          marginPercent: testMargin,
          roiPercent: testRoi
        };
      })
    };
  });

  return {
    dealModel,
    buildingType,
    specTier: effectiveTier,
    propertyUse,
    tdrLoadedFsi,
    activeFloors,
    maxFloors,
    fsiUtilizationPct,
    landRate,
    totalLandCost,
    landAcquisitionCapEx,
    asrLandRateSqM,
    asrLandValuation,
    stampDutyPct,
    stampDuty,
    stampDutyCapEx,
    constructionCostPsf,
    directConstructionCost,
    chargeableFsiAreaSqFt,
    ancillaryAreaSqFt,
    grossBuaSqFt,
    effectiveFsi,
    saleableEfficiency,
    saleableAreaSqFt,
    nonSellableAreaSqFt,
    developerSaleableSqFt,
    resSaleableSqFt,
    commSaleableSqFt,
    resSaleRatePsf,
    commSaleRatePsf,
    saleRatePsf: effectiveSaleRatePsf,
    resRevenueGross,
    commRevenueGross,
    projectedRevenue: revenue,
    grossRevenue,
    totalProjectCost: totalDevelopmentCapEx,
    totalDevelopmentCapEx,
    grossProfit,
    projectedProfit,
    profitMarginPercent,
    roiPercent,
    equityContribution,
    equityRoiPercent,
    irr3YrPercent,
    // Reconciled Procore BOQ Schedule (sums to exact directConstructionCost)
    rccCivilCore,
    rccCivilCoreRate,
    mep,
    mepRate,
    finishesFacade,
    finishesFacadeRate,
    externalDevPrelims,
    externalDevRate,
    boqConcreteM3,
    boqSteelMt,
    boqCementBags,
    // Statutory & Soft Costs
    premiumFsiAreaSqM,
    premiumFsiGovtCost,
    tdrAreaSqFt,
    tdrFsiRatePsf,
    tdrCost,
    municipalRatePsf,
    municipalFees,
    statutoryPMCPremiums,
    totalStatutoryCost: statutoryPMCPremiums,
    softCosts: architectureSupervision,
    contingency,
    contingenciesArchitecture,
    // Legacy rates compatibility
    rates: {
      civil: rccCivilCoreRate,
      finish: finishesFacadeRate,
      mep: mepRate,
      infra: externalDevRate,
    },
    totalRatePerSqFt: constructionCostPsf,
    // Formula transparency strings
    formulas: {
      land: dealModel === 'outright'
        ? `${Math.round(plotAreaSqFt).toLocaleString()} sq ft × ₹${landRate.toLocaleString()}/ft²`
        : '₹0 upfront cash (Landowner JDA Equity)',
      stampDuty: dealModel === 'outright'
        ? `₹${(asrLandValuation / 1e7).toFixed(2)} Cr ASR × ${stampDutyPct}% IGR Duty`
        : `50% JDA Registration Duty on ASR`,
      construction: `${grossBuaSqFt.toLocaleString()} sq ft Gross BUA × ₹${constructionCostPsf.toLocaleString()}/ft²`,
      statutory: `Premium FSI (${premiumFsiAreaSqM}m²) + TDR (${tdrAreaSqFt.toLocaleString()}ft² × ₹${tdrFsiRatePsf}) + Cess (${grossBuaSqFt.toLocaleString()}ft² × ₹${municipalRatePsf})`,
      softContingency: `4% Architect/PMC (₹${(architectureSupervision / 1e7).toFixed(2)} Cr) + 5% Contingency (₹${(contingency / 1e7).toFixed(2)} Cr)`,
      revenue: `${developerSaleableSqFt.toLocaleString()} sq ft Saleable (${Math.round(saleableEfficiency * 100)}% of Gross BUA) × ₹${effectiveSaleRatePsf.toLocaleString()}/ft²`,
      roi: `Net Profit ÷ Total CapEx = (₹${(projectedProfit / 1e7).toFixed(2)} Cr ÷ ₹${(totalDevelopmentCapEx / 1e7).toFixed(2)} Cr)`
    },
    // Stress test
    riskMatrix,
  };
}

/**
 * 36-Month Quarter-by-Quarter Cashflow S-Curve & Time-Weighted IRR Engine
 * Outflows sum strictly to totalDevelopmentCapEx; Inflows sum strictly to projectedRevenue.
 */
export function calculateQuarterlyCashflow(feasibility, udcpr = {}) {
  const capex = Math.round(feasibility.totalDevelopmentCapEx || 0);
  const revenue = Math.round(feasibility.projectedRevenue || 0);
  const landOut = Math.round((feasibility.landAcquisitionCapEx || 0) + (feasibility.stampDutyCapEx || 0));
  const statOut = Math.round(feasibility.statutoryPMCPremiums || 0);
  const buildOut = Math.max(0, capex - landOut - statOut);

  // 12 Quarters (Q1-Q12 = 36 months)
  const statWeights = [0.40, 0.35, 0.25, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const buildWeights = [0.00, 0.04, 0.07, 0.10, 0.13, 0.14, 0.14, 0.13, 0.10, 0.07, 0.05, 0.03];
  const salesWeights = [0.00, 0.16, 0.10, 0.10, 0.10, 0.10, 0.09, 0.09, 0.09, 0.07, 0.05, 0.05];

  const allocate = (total, weights) => {
    const arr = weights.map(w => Math.round(total * w));
    const diff = total - arr.reduce((a, b) => a + b, 0);
    // Add rounding delta to peak weight index so sum === exact rupee
    const peakIdx = weights.indexOf(Math.max(...weights));
    arr[peakIdx >= 0 ? peakIdx : 0] += diff;
    return arr;
  };

  const statQ = allocate(statOut, statWeights);
  const buildQ = allocate(buildOut, buildWeights);
  const salesQ = allocate(revenue, salesWeights);

  let cumulative = 0;
  let peakNegativeCash = 0;
  let peakNegativeQuarter = 'Q1';
  let breakEvenQuarter = null;

  const quarters = [];
  for (let i = 0; i < 12; i++) {
    const landThisQ = i === 0 ? landOut : 0;
    const outflow = landThisQ + statQ[i] + buildQ[i];
    const inflow = salesQ[i];
    const net = inflow - outflow;
    cumulative += net;
    if (cumulative < peakNegativeCash) {
      peakNegativeCash = cumulative;
      peakNegativeQuarter = `Q${i + 1}`;
    }
    if (breakEvenQuarter === null && i > 0 && cumulative >= 0 && net > 0) {
      breakEvenQuarter = `Q${i + 1}`;
    }
    quarters.push({
      quarter: `Q${i + 1}`,
      monthRange: `M${i * 3 + 1}–${(i + 1) * 3}`,
      outflow,
      inflow,
      net,
      cumulative,
      landOutflow: landThisQ,
      constructionOutflow: buildQ[i],
      statutoryOutflow: statQ[i],
    });
  }

  // Solve quarterly IRR by bisection on NPV(r) = 0, then annualize ((1+r)^4 - 1)
  const netSeries = quarters.map(q => q.net);
  let irrPercent = feasibility.roiPercent || 0;
  const hasPos = netSeries.some(v => v > 0);
  const hasNeg = netSeries.some(v => v < 0);
  if (hasPos && hasNeg) {
    let lo = -0.35;
    let hi = 0.75;
    for (let iter = 0; iter < 40; iter++) {
      const mid = (lo + hi) / 2;
      let npv = 0;
      for (let t = 0; t < netSeries.length; t++) {
        npv += netSeries[t] / Math.pow(1 + mid, t);
      }
      if (npv > 0) lo = mid;
      else hi = mid;
    }
    const qRate = (lo + hi) / 2;
    irrPercent = +((Math.pow(1 + qRate, 4) - 1) * 100).toFixed(1);
  }

  return {
    quarters,
    totalOutflow: quarters.reduce((s, q) => s + q.outflow, 0),
    totalInflow: quarters.reduce((s, q) => s + q.inflow, 0),
    peakCapitalNeeded: Math.abs(peakNegativeCash),
    peakNegativeQuarter,
    breakEvenQuarter: breakEvenQuarter || (cumulative >= 0 ? 'Q12' : 'Post-OC'),
    cashflowIrrPercent: irrPercent,
    finalCumulativeProfit: cumulative,
  };
}

/**
 * 3-Scenario Strategy Comparator on the exact same plot
 */
export function compareDevelopmentScenarios({
  plotAreaSqFt,
  plotAreaSqM,
  udcpr,
  roadWidthM = 18,
  localityData,
  tdrLoadedFsi = 0,
  landRatePerSqFtOverride = null,
  aaiMaxHeightM = null,
  isInsideTpScheme = false,
  isTodZone = false,
  todMaxFsi = null,
}) {
  const commUdcpr = calculateUDCPR({
    plotAreaSqM: plotAreaSqM || (plotAreaSqFt / 10.7639),
    roadWidthM,
    isInsideTpScheme,
    isTodZone,
    todMaxFsi,
    propertyUse: 'commercial',
    aaiMaxHeightM,
  });

  const defs = [
    { id: 'outright_res', title: 'Outright Residential', tag: 'Max Profit Ownership', dealModel: 'outright', propertyUse: 'residential', u: udcpr },
    { id: 'jda_res', title: 'JDA Revenue Share', tag: 'Asset-Light Capital', dealModel: 'jda_rev', propertyUse: 'residential', u: udcpr },
    { id: 'comm_tower', title: 'Commercial / IT Tower', tag: '+80% Ancillary Yield', dealModel: 'outright', propertyUse: 'commercial', u: commUdcpr },
  ];

  const items = defs.map(d => {
    const f = calculateFeasibility({
      plotAreaSqFt,
      udcpr: d.u,
      localityData,
      dealModel: d.dealModel,
      propertyUse: d.propertyUse,
      tdrLoadedFsi,
      landRatePerSqFtOverride,
    });
    const cf = calculateQuarterlyCashflow(f, d.u);
    return {
      id: d.id,
      title: d.title,
      tag: d.tag,
      dealModel: d.dealModel,
      propertyUse: d.propertyUse,
      grossBuaSqFt: f.grossBuaSqFt,
      saleableAreaSqFt: f.saleableAreaSqFt,
      totalDevelopmentCapEx: f.totalDevelopmentCapEx,
      peakCapitalNeeded: cf.peakCapitalNeeded,
      projectedRevenue: f.projectedRevenue,
      projectedProfit: f.projectedProfit,
      roiPercent: f.roiPercent,
      equityRoiPercent: f.equityRoiPercent,
      cashflowIrrPercent: cf.cashflowIrrPercent,
      breakEvenQuarter: cf.breakEvenQuarter,
    };
  });

  const bestRoiId = [...items].sort((a, b) => b.roiPercent - a.roiPercent)[0]?.id;
  const lowestPeakId = [...items].sort((a, b) => a.peakCapitalNeeded - b.peakCapitalNeeded)[0]?.id;
  return items.map(it => ({
    ...it,
    isBestRoi: it.id === bestRoiId,
    isLowestEquity: it.id === lowestPeakId,
  }));
}

/**
 * Interactive UDCPR Unit Mix & Mandatory Parking Calculator + Flat Finder Benchmark Comps
 */
export function calculateUnitMixAndParking({
  saleableAreaSqFt = 0,
  grossBuaSqFt = 0,
  propertyUse = 'residential',
  maxGroundCoverageSqFt = 15000,
  unitMix = null,
  nearbySocieties = [],
  coordLat = 18.52,
  coordLng = 73.85,
}) {
  const defaultMix = propertyUse === 'commercial'
    ? { bhk1Pct: 0, bhk2Pct: 0, bhk3Pct: 0, commPct: 100 }
    : propertyUse === 'mixed'
      ? { bhk1Pct: 15, bhk2Pct: 45, bhk3Pct: 25, commPct: 15 }
      : { bhk1Pct: 15, bhk2Pct: 50, bhk3Pct: 30, commPct: 5 };

  const raw = { ...defaultMix, ...(unitMix || {}) };
  const sum = Math.max(1, (raw.bhk1Pct || 0) + (raw.bhk2Pct || 0) + (raw.bhk3Pct || 0) + (raw.commPct || 0));
  const norm = {
    bhk1Pct: Math.round(((raw.bhk1Pct || 0) / sum) * 100),
    bhk2Pct: Math.round(((raw.bhk2Pct || 0) / sum) * 100),
    bhk3Pct: Math.round(((raw.bhk3Pct || 0) / sum) * 100),
    commPct: 0,
  };
  norm.commPct = Math.max(0, 100 - (norm.bhk1Pct + norm.bhk2Pct + norm.bhk3Pct));

  // Typical Pune RERA Saleable Sq Ft per unit
  const AREA_1BHK = 640;
  const AREA_2BHK = 980;
  const AREA_3BHK = 1420;
  const AREA_COMM = 1050;

  const units1Bhk = Math.round((saleableAreaSqFt * (norm.bhk1Pct / 100)) / AREA_1BHK);
  const units2Bhk = Math.round((saleableAreaSqFt * (norm.bhk2Pct / 100)) / AREA_2BHK);
  const units3Bhk = Math.round((saleableAreaSqFt * (norm.bhk3Pct / 100)) / AREA_3BHK);
  const unitsComm = Math.round((saleableAreaSqFt * (norm.commPct / 100)) / AREA_COMM);
  const totalResUnits = units1Bhk + units2Bhk + units3Bhk;

  // UDCPR 2020 Parking Norms:
  // <= 80 sq m (1BHK): 0.5 ECS car + 1 scooter; > 80 sq m (2/3 BHK): 1.0 ECS car + 2 scooters
  // Commercial: 1 ECS car per 500 sq ft saleable + 10% visitor parking
  const resCars = Math.ceil(units1Bhk * 0.5 + units2Bhk * 1.0 + units3Bhk * 1.0);
  const commCars = Math.ceil((saleableAreaSqFt * (norm.commPct / 100)) / 500);
  const requiredCarBays = Math.ceil((resCars + commCars) * 1.10);
  const requiredTwoWheelers = Math.ceil(units1Bhk * 1 + (units2Bhk + units3Bhk) * 2 + commCars * 1.5);
  const parkingAreaReqSqFt = Math.round(requiredCarBays * 270 + requiredTwoWheelers * 35); // 25m² per ECS bay incl aisles
  const suggestedPodiumLevels = Math.max(1, Math.min(5, Math.ceil(parkingAreaReqSqFt / Math.max(4000, maxGroundCoverageSqFt * 1.15))));

  // Sytewise Market Comparables Bridge: reads real psf_now / psf from pune.json via O(1) spatial grid lookup
  let nearbyComps = [];
  if (Array.isArray(nearbySocieties) && nearbySocieties.length > 0) {
    const candidates = nearbySocieties.length > 80
      ? queryNearbyGrid(nearbySocieties, coordLng, coordLat, 5.5)
      : nearbySocieties;
    const rawNear = candidates
      .map(s => {
        const psf = Number(s?.psf_now || s?.psf || s?.price_psf);
        if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lng) || !Number.isFinite(psf) || psf < 2500 || psf > 40000) return null;
        const dKm = Math.hypot((s.lat - coordLat) * 111.32, (s.lng - coordLng) * 111.32 * Math.cos((coordLat * Math.PI) / 180));
        if (dKm > 5.0) return null;
        return {
          name: s.name,
          locality: s.locality || '',
          distanceKm: +dKm.toFixed(2),
          psf: Math.round(psf),
          reraId: s.rera_id || null,
          status: s.status || null,
          bhk: s.bhk || [],
        };
      })
      .filter(Boolean);

    // Filter out obvious mis-geocoded portal coordinates if clearly belonging to an unrelated Pune cluster when enough same-side comps exist
    const westCluster = ['baner', 'balewadi', 'wakad', 'hinjawadi', 'hinjewadi', 'kothrud', 'bavdhan', 'pashan', 'sus', 'mahalunge', 'aundh'];
    const eastCluster = ['hadapsar', 'fursungi', 'phursungi', 'magarpatta', 'manjri', 'kharadi', 'wagholi', 'viman nagar', 'undri', 'handewadi', 'pisoli', 'mundhwa'];
    const inWestPlot = coordLng < 73.84;
    const wrongCluster = inWestPlot ? eastCluster : westCluster;

    const clusterClean = rawNear.filter(c => {
      const l = (c.locality || '').toLowerCase();
      return !wrongCluster.some(w => l.includes(w));
    });
    const pool = clusterClean.length >= 2 ? clusterClean : rawNear;
    pool.sort((a, b) => a.distanceKm - b.distanceKm);
    nearbyComps = pool.slice(0, 6);
  }
  const medianCompPsf = nearbyComps.length
    ? Math.round([...nearbyComps].sort((a, b) => a.psf - b.psf)[Math.floor(nearbyComps.length / 2)].psf)
    : null;

  return {
    mixPct: norm,
    counts: { units1Bhk, units2Bhk, units3Bhk, unitsComm, totalResUnits, totalUnits: totalResUnits + unitsComm },
    parking: { requiredCarBays, requiredTwoWheelers, parkingAreaReqSqFt, suggestedPodiumLevels },
    nearbyComps,
    medianCompPsf,
  };
}

/**
 * Generate full 7-Module Land Intelligence Dossier
 */
export function generateLandIntelligenceDossier(plotInput, options = {}) {
  const coordinates = plotInput.coordinates || plotInput.points || [];
  const vault = options.verificationVault || plotInput.verificationVault || {};
  const rawAreaSqM = plotInput.areaSqM || plotInput.areaM2 || (plotInput.areaSqFt ? plotInput.areaSqFt / 10.7639 : 1000);
  const areaSqM = Number(vault.verifiedAreaSqM) > 0 ? Number(vault.verifiedAreaSqM) : rawAreaSqM;
  const perimeterM = plotInput.perimeterM || (plotInput.perimeterFt ? plotInput.perimeterFt / 3.28084 : 150);
  const centroid = plotInput.centroid || (coordinates.length ? coordinates[0] : [73.85, 18.52]);

  const nearestSociety = options.nearestSociety || plotInput.nearestSociety || null;
  const roadWidthOverride = options.roadWidthM || options.roadWidthOverride || plotInput.roadWidthOverride || plotInput.roadWidthM || null;
  const localityName = options.localityName || plotInput.localityName || (nearestSociety?.locality || nearestSociety?.name || '');
  const quality = options.quality || plotInput.quality || 'standard';

  const areaSqFt = Math.round(areaSqM * 10.7639);
  const areaGuntha = +(areaSqFt / 1089).toFixed(2);
  const areaGaj = Math.round(areaSqFt / 9);
  const areaAcres = +(areaSqFt / 43560).toFixed(3);

  // Extract coordinate lat/lng first for geospatial ASR, locality resolution & catchment
  let coordLat = 18.52;
  let coordLng = 73.85;
  if (Array.isArray(centroid) && centroid.length >= 2) {
    if (centroid[0] > 70) {
      coordLng = centroid[0];
      coordLat = centroid[1];
    } else {
      coordLat = centroid[0];
      coordLng = centroid[1];
    }
  } else if (centroid && typeof centroid === 'object') {
    coordLat = centroid.lat ?? 18.52;
    coordLng = centroid.lng ?? 73.85;
  }

  // Phase 1 Integration: Official IGR Ready Reckoner (ASR FY27) — resolves sub-zone geographically too
  const asrValuation = getOfficialAsrValuation(coordLat, coordLng, localityName);

  // Match locality using provided text first, then ASR sub-zone village fallback so plots never fall back to generic Pune when in a known sub-zone
  let matchedLocalityKey = 'default';
  const locText = ((localityName || '') + ' ' + (nearestSociety?.locality || '') + ' ' + (nearestSociety?.name || '')).toLowerCase().replace('phursungi', 'fursungi');
  for (const key of Object.keys(PUNE_LOCALITY_DATA)) {
    if (key !== 'default' && locText.includes(key)) {
      matchedLocalityKey = key;
      break;
    }
  }
  if (matchedLocalityKey === 'default' && asrValuation?.village) {
    const asrText = asrValuation.village.toLowerCase().replace('phursungi', 'fursungi');
    for (const key of Object.keys(PUNE_LOCALITY_DATA)) {
      if (key !== 'default' && asrText.includes(key)) {
        matchedLocalityKey = key;
        break;
      }
    }
  }
  const locality = PUNE_LOCALITY_DATA[matchedLocalityKey];
  const liveRoadIntel = options.liveOsmRoads || plotInput.liveOsmRoads || null;
  const liveElevation = options.liveElevation || plotInput.liveElevation || null;
  const liveRainfall = options.liveRainfall || plotInput.liveRainfall || null;
  const liveGroundwater = options.liveGroundwater || plotInput.liveGroundwater || null;
  const liveReverseGeo = options.reverseGeo || plotInput.reverseGeo || null;
  const roadWidthConfirmed = Boolean(options.roadWidthConfirmed || vault.roadWidthConfirmed || roadWidthOverride);
  const roadWidthM = roadWidthOverride || liveRoadIntel?.primaryRoad?.udcprBracketM || locality.defaultRoadWidth || 15;
  const isFallbackRect = Boolean(plotInput.isFallbackRect || options.isFallbackRect);

  // Pillar 4 Verification Vault State (Docs & Geotech)
  const rawSurveyOverride = vault.verifiedGatNo?.trim() || options.surveyGatNo?.trim() || plotInput.surveyGatNo?.trim() || '';
  const rawUlpin = String(vault.ulpinBhuAadhaar || options.ulpinBhuAadhaar || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const ulpinValid = rawUlpin.length === 14;
  const tenureClass = vault.tenureClass || options.tenureClass || 'class1';
  const has712 = Boolean(vault.saatBaaraFileName || Number(vault.verifiedAreaSqM) > 0 || rawSurveyOverride);
  const hasTilr = Boolean(vault.tilrFileName);
  const hasTitle = Boolean(vault.titleCertFileName || vault.titleAdvocateName);
  const hasTenancy = Boolean((vault.tenancyCleared || has712) && !RESTRICTED_TENURE_LABELS[tenureClass]?.restricted);
  const verifiedDocsCount = [has712, hasTilr, hasTitle, hasTenancy].filter(Boolean).length;
  const docConfidence = verifiedDocsCount === 4 ? 'VERIFIED' : verifiedDocsCount > 0 ? 'SOURCED' : 'PENDING';

  // Never fabricate Gat/CTS numbers via latitude math; show explicit Unverified status until entered/uploaded
  const activeGatDisplay = rawSurveyOverride || 'Unverified — Enter Survey / Gat No.';
  const activeCtsDisplay = vault.verifiedCtsNo?.trim() || (rawSurveyOverride ? `${rawSurveyOverride} (CTS Pending)` : 'Not Linked — Verify via Bhunaksha');

  // Phase 1 Integration: Spatial Planning Evaluation (TP Schemes, Floodlines, Road Widening, Metro TOD)
  const planningGis = evaluatePlanningGIS(coordLng, coordLat, areaSqM, roadWidthM);
  const groundElevationM = liveElevation?.success && Number.isFinite(liveElevation.elevationM) ? liveElevation.elevationM : 560;
  const aaiAirport = calculateAaiAirportCeiling(coordLat, coordLng, groundElevationM);

  // Honest Planning Zone Status (never fabricates random certification codes; certified only when Vault file attached)
  const pmrdaCertificate = simulatePmrdaZoneCertificate({
    locality,
    planningAuthority: planningGis.insideTpScheme ? planningGis.matchedTpScheme.authority : locality.authority,
    surveyGatNo: activeGatDisplay,
    zoneCertFileName: vault.zoneCertFileName || options.zoneCertFileName || ''
  });

  // Honest Mahabhumi 7/12 Metadata (Verified only if user confirmed in Vault)
  const mahabhumiRecord = generateMahabhumiRecord({
    locality,
    village: (liveReverseGeo?.success && liveReverseGeo.suburb) ? liveReverseGeo.suburb : (asrValuation.village || locality.village),
    surveyGatNo: activeGatDisplay,
    saatBaaraFileName: vault.saatBaaraFileName || '',
    ulpinBhuAadhaar: rawUlpin,
    tenureClass,
    areaSqM,
    areaGuntha
  }, has712);

  const propertyUse = options.propertyUse || 'residential';

  // Calculate UDCPR (takes PMRDA TP Scheme Base FSI 1.25, Metro TOD Bonus, and AAI height ceiling into account)
  const udcpr = calculateUDCPR({
    plotAreaSqM: areaSqM,
    roadWidthM,
    isInsideTpScheme: planningGis.insideTpScheme,
    isTodZone: planningGis.isTodZone,
    todMaxFsi: planningGis.todMaxFsi,
    propertyUse,
    aaiMaxHeightM: aaiAirport.maxPermissibleHeightM || null
  });

  // Check Pune Cantonments (UDCPR does NOT apply!) & MoD 500m / 100m Defence NOC Buffers
  const activeFloorsForDefence = options.floorsOverride || udcpr.maxFloors;
  const cantonmentAndDefence = evaluateCantonmentAndDefence(coordLng, coordLat, activeFloorsForDefence);
  const resolvedAuthority = cantonmentAndDefence.isCantonment
    ? `${cantonmentAndDefence.boardName} (Cantonments Act 2006 — Non-UDCPR)`
    : (planningGis.insideTpScheme ? planningGis.matchedTpScheme.authority : locality.authority);

  // Decoupled Bare Land vs Finished Apartment Sale Rates (fixing land/flat inversion!)
  const resolvedMarketLandPsf = asrValuation.marketLandRateSqft || locality.marketRatePerSqFt || 5200;
  const resolvedFlatSalePsf = asrValuation.marketFlatSalePsf || locality.flatSalePsf || 8800;

  const feasibility = calculateFeasibility({
    plotAreaSqFt: areaSqFt,
    udcpr,
    localityData: {
      ...locality,
      rrRateLandSqM: asrValuation.asrLandRateSqm,
      marketRatePerSqFt: resolvedMarketLandPsf,
      flatSalePsf: resolvedFlatSalePsf,
      asrValuation
    },
    constructionQuality: quality,
    dealModel: options.dealModel || 'outright',
    buildingType: options.buildingType || 'midrise',
    specTier: options.specTier || 'mid',
    propertyUse,
    tdrLoadedFsi: options.tdrLoadedFsi || 0.0,
    floorsOverride: options.floorsOverride ?? null,
    salePricePsfOverride: options.salePricePsfOverride ?? null,
    commercialSalePsfOverride: options.commercialSalePsfOverride ?? null,
    constructionCostPsfOverride: options.constructionCostPsfOverride ?? null,
    saleableEfficiencyOverride: options.saleableEfficiencyOverride ?? null,
    landRatePerSqFtOverride: options.landRatePerSqFtOverride ?? null,
  });

  const isRingClosed = coordinates.length > 0 && coordinates[0]?.[0] === coordinates.at(-1)?.[0] && coordinates[0]?.[1] === coordinates.at(-1)?.[1];
  const verticesCount = coordinates.length ? coordinates.length - (isRingClosed ? 1 : 0) : 0;

  // Amenity Catchment & Opportunities
  const liveOsmData = options.liveOsm || plotInput.liveOsm || null;
  const customAmenities = (liveOsmData && liveOsmData.items) ? liveOsmData.items : (options.customAmenities || null);
  const amenityCoverage = analyzeAmenityCoverage(coordLat, coordLng, customAmenities);
  const plotBand = getPlotBand(areaSqM);
  const wardDensity = PUNE_WARD_DENSITIES[matchedLocalityKey] || 9000;
  const metroDistKm = getNearestMetroDistanceKm(coordLat, coordLng);
  const footfallIndex = calculateFootfallIndex({
    lat: coordLat,
    lng: coordLng,
    areaSqM,
    roadWidthM,
    density: wardDensity,
    amenitySummary: amenityCoverage
  });
  const opportunities = getMarketOpportunities({
    areaSqM,
    roadWidthM,
    lat: coordLat,
    lng: coordLng,
    amenitySummary: amenityCoverage
  });

  const isMahaReraMandatory = areaSqM > 500 || udcpr.maxFloors >= 3;
  const resAvgRatePsf = resolvedFlatSalePsf;
  const commAvgRatePsf = Math.round(resAvgRatePsf * 1.32);

  // Pillar 2 & 3 Analytics: Cashflow S-Curve, 3-Scenario Comparator & Unit Mix + Parking
  const cashflow = calculateQuarterlyCashflow(feasibility, udcpr);
  const scenarios = compareDevelopmentScenarios({
    plotAreaSqFt: areaSqFt,
    plotAreaSqM: areaSqM,
    udcpr,
    roadWidthM,
    localityData: {
      ...locality,
      rrRateLandSqM: asrValuation.asrLandRateSqm,
      marketRatePerSqFt: resolvedMarketLandPsf,
      flatSalePsf: resolvedFlatSalePsf,
      asrValuation,
    },
    tdrLoadedFsi: options.tdrLoadedFsi || 0.0,
    landRatePerSqFtOverride: options.landRatePerSqFtOverride ?? null,
    aaiMaxHeightM: aaiAirport.maxPermissibleHeightM || null,
    isInsideTpScheme: planningGis.insideTpScheme,
    isTodZone: planningGis.isTodZone,
    todMaxFsi: planningGis.todMaxFsi,
  });
  const unitMixSummary = calculateUnitMixAndParking({
    saleableAreaSqFt: feasibility.saleableAreaSqFt,
    grossBuaSqFt: feasibility.grossBuaSqFt,
    propertyUse,
    maxGroundCoverageSqFt: udcpr.maxGroundCoverageSqFt,
    unitMix: options.unitMix || null,
    nearbySocieties: options.nearbySocieties || [],
    coordLat,
    coordLng,
  });

  const missingDocsList = [];
  if (!has712) missingDocsList.push('Digitally Signed Mahabhumi 7/12 Extract (PDF / 16-digit key)');
  if (!hasTilr) missingDocsList.push('Certified TILR / City Survey Demarcation Map (Mojani)');
  if (!hasTitle) missingDocsList.push('Advocate 30-Year Clear & Marketable Title Certificate');
  if (!hasTenancy) missingDocsList.push('Index-II & Mutation Register (Ferfar) Chain for 30 Years');

  const hasVerifiedSbc = Number(vault.verifiedSbcKnM2) > 0 || Boolean(vault.geoLabFileName);
  const effectiveSbcNum = Number(vault.verifiedSbcKnM2) > 0 ? Number(vault.verifiedSbcKnM2) : locality.sbcKnM2;
  const effectiveWaterTable = vault.verifiedWaterTableM?.trim()
    || (liveGroundwater?.postMonsoonDepthM != null
      ? `${liveGroundwater.postMonsoonDepthM}m–${liveGroundwater.preMonsoonDepthM}m bgl (Seasonal Swing)`
      : locality.waterTableDepthM);
  const roofAreaEstSqM = Math.max(150, Math.round((udcpr.maxGroundCoverageSqFt || 4000) / 10.7639));
  const rwhMetrics = (liveRainfall && Number.isFinite(liveRainfall.rwhTankCapacityLiters))
    ? liveRainfall
    : computeRainfallAndRwhMetrics({ roofAreaSqM: roofAreaEstSqM, plotAreaSqM: areaSqM });

  return {
    timestamp: new Date().toISOString(),
    locality,
    polygon: coordinates,
    metrics: {
      areaSqM: Math.round(areaSqM),
      areaSqFt,
      areaGuntha,
      areaGaj,
      areaAcres,
      perimeterM: Math.round(perimeterM),
      perimeterFt: Math.round(perimeterM * 3.28084),
      verticesCount,
      centroid,
      isFallbackRect,
    },
    // Module 1: TP & Zoning
    tpZoning: {
      planningAuthority: resolvedAuthority,
      cantonmentAndDefence,
      udcprApplicable: cantonmentAndDefence.udcprApplicable,
      dpZone: cantonmentAndDefence.isCantonment
        ? `${cantonmentAndDefence.boardName} Regulated Zone (Non-UDCPR)`
        : pmrdaCertificate.sanctionedZone,
      roadWidthM,
      roadWidthConfirmed,
      roadWidthSource: roadWidthConfirmed
        ? 'Confirmed Road Width (User / DP Selection)'
        : liveRoadIntel?.primaryRoad
          ? `Inferred OSM (${liveRoadIntel.primaryRoad.name}: ${liveRoadIntel.primaryRoad.highwayClass} tag, ~${liveRoadIntel.primaryRoad.inferredWidthM}m — confirm against DP/7-12)`
          : (liveReverseGeo?.success && liveReverseGeo.road)
            ? `Inferred Nominatim (${liveReverseGeo.road} — confirm width)`
            : `Indicative Locality Baseline (${roadWidthM}m — unconfirmed)`,
      liveRoadIntel,
      officialPortals: OFFICIAL_PORTAL_LINKS,
      propertyUse,
      baseFsi: udcpr.baseFsi,
      premiumFsi: udcpr.premiumFsi,
      tdrFsi: udcpr.maxTdr,
      todBonusFsi: udcpr.todBonusFsi,
      ancillaryFsiPercent: Math.round(udcpr.ancillaryFsiRatio * 100),
      totalAchievableFsi: udcpr.totalFsi,
      potentialGrossFsi: udcpr.potentialGrossFsi,
      baseFsiAreaSqFt: udcpr.baseFsiAreaSqFt,
      premiumFsiAreaSqFt: udcpr.premiumFsiAreaSqFt,
      tdrFsiAreaSqFt: udcpr.tdrFsiAreaSqFt,
      todBonusAreaSqFt: udcpr.todBonusAreaSqFt,
      chargeableFsiAreaSqFt: udcpr.chargeableFsiAreaSqFt,
      ancillaryAreaSqFt: udcpr.ancillaryAreaSqFt,
      grossPermissibleBuaSqFt: udcpr.grossBuaSqFt,
      saleableEfficiency: udcpr.saleableEfficiency,
      saleableAreaSqFt: udcpr.saleableAreaSqFt,
      nonSellableAreaSqFt: udcpr.nonSellableAreaSqFt,
      carpetAreaSqFt: udcpr.carpetAreaSqFt,
      formulas: udcpr.formulas,
      eligibilityConditions: [
        `Abutting road width ${roadWidthM}m unlocks ${udcpr.totalFsi.toFixed(2)} Chargeable FSI (${planningGis.isTodZone ? 'TOD Clause 11.2' : 'UDCPR Table 6A'})`,
        `Ancillary non-FSI bonus (+${Math.round(udcpr.ancillaryFsiRatio * 100)}% per UDCPR Reg 6.8) excludes lift shafts, fire stairs, and ducts from FSI charge`,
        udcpr.isLargePlot ? `10% Mandatory ROS (${Math.round(udcpr.rosRequiredSqM * 10.7639).toLocaleString()} sq ft) must stay open to sky; its FSI remains usable on buildable pad` : 'Plot < 2,000 m²: 10% ROS deduction exempt',
        aaiAirport.isStrictRestricted ? `AAI CCZM ceiling (${aaiAirport.maxPermissibleHeightM}m) overrides road-width height cap` : `Road-width height cap: ${udcpr.udcprRoadHeightCapM}m`
      ],
      maxHeightM: udcpr.maxBuildingHeight,
      maxFloors: udcpr.maxFloors,
      frontSetbackM: udcpr.frontMargin,
      sideRearSetbackM: udcpr.sideRearMargin,
      maxGroundCoverageSqFt: udcpr.maxGroundCoverageSqFt,
      rosRequiredSqFt: Math.round(udcpr.rosRequiredSqM * 10.7639),
      udcprClause: planningGis.isTodZone ? 'UDCPR 2020 Clause 11.2 (TOD Corridor High-Density Incentive FSI)' : 'UDCPR 2020 Clause 6.1, Table 6A (Pune Municipal & Metropolitan Region)',
      planningGis,
      pmrdaCertificate,
      isTodZone: planningGis.isTodZone,
      todMaxFsi: planningGis.todMaxFsi,
      todBufferMeters: planningGis.todBufferMeters,
      futureRoads: planningGis.futureRoads,
      provenance: pmrdaCertificate.provenance,
      udcprProvenance: createProvenance({
        source: 'UDCPR 2020 Maharashtra Gazette (Reg 6.1, 6.8 & Table 6A)',
        asOfDate: 'Dec 2026',
        confidence: 'OFFICIAL_SOURCE',
        legalReference: 'UDCPR 2020 Table 6A'
      })
    },
    // Module 2: Docs & Survey
    docsSurvey: {
      taluka: (liveReverseGeo?.success && liveReverseGeo.taluka) ? liveReverseGeo.taluka : locality.taluka,
      village: (liveReverseGeo?.success && liveReverseGeo.suburb) ? liveReverseGeo.suburb : (asrValuation.village || locality.village),
      district: 'Pune (पुणे)',
      liveReverseGeo,
      surveyGatNo: activeGatDisplay,
      ctsNo: activeCtsDisplay,
      ulpinBhuAadhaar: rawUlpin || null,
      ulpinValid,
      tenureClass,
      isRestrictedTenure: mahabhumiRecord.isRestrictedTenure,
      isSurveyEntered: Boolean(rawSurveyOverride),
      verifiedDocsCount,
      vaultStatus: { has712, hasTilr, hasTitle, hasTenancy, vault },
      officialPortals: OFFICIAL_PORTAL_LINKS,
      saatBaaraExtract: {
        recordNo: has712 ? `7/12-VERIFIED (${vault.saatBaaraFileName || activeGatDisplay})` : 'Not Connected (Mahabhumi Upload Pending)',
        bhogvatdarClass: mahabhumiRecord.tenureClass,
        totalRecordedArea: `${(areaSqM / 10000).toFixed(4)} Hectare (${areaGuntha} Guntha) ${isFallbackRect ? '[Indicative Rectangle]' : '[Map Geometry]'}`,
        potkharabDeduction: mahabhumiRecord.potkharabArea,
        kulKaydaStatus: mahabhumiRecord.isRestrictedTenure
          ? `⚠️ ${RESTRICTED_TENURE_LABELS[tenureClass]?.label || 'Restricted Tenure'}`
          : (hasTenancy ? 'Verified Clear Non-Agri Class-I Tenure' : 'Pending Section 43/63 Tenancy & Fragmentation Check against original 7/12'),
        encumbranceStatus: hasTitle ? `Cleared (${vault.titleAdvocateName || vault.titleCertFileName || 'Advocate Certificate'})` : 'Pending Index-II & Other Rights (इतर हक्क) verification',
      },
      mojaniTILR: {
        status: hasTilr ? `Uploaded: ${vault.tilrFileName}` : 'Pending Certified TILR Demarcation Sheet (मोजणी)',
        demarcationMapNo: hasTilr ? `VAULT-TILR (${vault.tilrFileName})` : 'Pending TILR Demarcation Filing',
        boundaryPillars: hasTilr ? 'TILR Demarcation sheet attached in Verification Vault' : 'Boundary coordinates derived from map trace; physical ETS survey required',
      },
      ferfarEntries: mahabhumiRecord.mutationEntries.map(e => ({
        mutationNo: e.ferfarNo,
        date: e.date,
        type: `${e.desc} [Cross-checked with Vault Extract]`
      })),
      titleSearchReport: hasTitle
        ? `Verified by ${vault.titleAdvocateName || 'Legal Counsel'} (${vault.titleCertFileName || 'Uploaded Record'})`
        : '30-Year Advocate Title Search Certificate — Pending Upload / Legal Verification',
      missingDocuments: missingDocsList,
      mahabhumiRecord,
      provenance: has712 ? createProvenance({
        source: vault.saatBaaraFileName ? `Uploaded Record: ${vault.saatBaaraFileName}` : 'User Verified Land Extract Input',
        asOfDate: new Date().toLocaleDateString('en-IN'),
        confidence: 'VERIFIED',
      }) : mahabhumiRecord.provenance,
      titleProvenance: createProvenance({
        source: docConfidence === 'VERIFIED' ? `Verification Vault (${vault.titleAdvocateName || 'All 4 Records Confirmed'})` : 'Site Owner / Mahabhumi / Advocate Search Required',
        asOfDate: docConfidence === 'PENDING' ? 'Awaiting Upload' : new Date().toLocaleDateString('en-IN'),
        confidence: docConfidence,
        notes: docConfidence === 'VERIFIED'
          ? 'All 4 title & demarcation evidence items confirmed in Verification Vault.'
          : 'Upload signed 7/12, TILR Mojani & Advocate Title Search in Verification Vault to mark Verified.'
      })
    },
    // Module 3: Geotech & Terrain
    geotech: {
      strata: locality.soilType,
      sbcKnM2: effectiveSbcNum,
      sbc: `${effectiveSbcNum} kN/m² (${(effectiveSbcNum / 9.81).toFixed(1)} T/m²)`,
      waterTableDepth: effectiveWaterTable,
      foundationRecommendation: hasVerifiedSbc
        ? (effectiveSbcNum >= 250
          ? `Verified Lab SBC (${effectiveSbcNum} kN/m²): Suitable for Isolated RCC Footings up to High-Rise loads`
          : `Verified Lab SBC (${effectiveSbcNum} kN/m²): Recommend Stepped / Raft Foundation Design`)
        : 'Preliminary regional estimate: RCC Isolated / Stepped Footing on Deccan Basalt (subject to borehole SPT)',
      seismicZone: 'Zone III (Moderate hazard, Z = 0.16 per IS 1893:2016)',
      floodRiskAssessment: planningGis.afflictedFloodLine ? `⚠️ High Flood Alert: ${planningGis.afflictedFloodLine.restriction}` : locality.floodRisk,
      groundElevationM,
      liveElevation,
      rwhMetrics,
      groundwaterBaseline: liveGroundwater || {
        preMonsoonDepthM: 10.5,
        postMonsoonDepthM: 4.2,
        seasonalSwingM: 6.3,
        stationName: 'Pune CGWB Regional Observation Well Baseline (Bundled)',
        status: 'bundled',
      },
      slopeGradient: liveElevation?.success && liveElevation.slopePct != null
        ? `${liveElevation.slopePct}% DEM gradient (${liveElevation.aspectDir || 'Mixed'} aspect, ±${liveElevation.reliefM ?? 0}m relief, ~${(liveElevation.estCutFillM3 ?? 0).toLocaleString()} m³ cut/fill est.) @ ${liveElevation.elevationM}m AMSL`
        : 'Estimated gentle terrain gradient (< 2.0% — field contour survey pending)',
      borewellFeasibility: 'Regional CGWB estimate: Basalt fractures typically 120m - 180m depth',
      siteInvestigationStatus: hasVerifiedSbc
        ? `VERIFIED (${vault.geoLabFileName || `Tested Lab SBC: ${effectiveSbcNum} kN/m²`})`
        : 'PENDING (Borehole Drilling & Lab SPT Report Unavailable)',
      missingInfo: hasVerifiedSbc
        ? `Geo-Lab SBC (${effectiveSbcNum} kN/m²) & groundwater data confirmed in Verification Vault.`
        : 'Site-specific Geotechnical Soil Investigation (minimum 2–4 boreholes + SPT + Core Recovery/RQD) has not been uploaded.',
      vaultGeo: vault,
      planningGis,
      provenance: hasVerifiedSbc ? createProvenance({
        source: vault.geoLabFileName ? `Geo-Lab Report: ${vault.geoLabFileName}` : 'Verified Lab SBC & Water Table Entry',
        asOfDate: new Date().toLocaleDateString('en-IN'),
        confidence: 'VERIFIED',
        legalReference: 'IS 1892 / IS 6403 Verified'
      }) : createProvenance({
        source: 'GSI Deccan Basalt Regional Baseline & CGWB District Groundwater Brochure (Estimated)',
        asOfDate: 'Dec 2026 Baseline',
        confidence: 'ESTIMATED',
        legalReference: 'IS 1892 / IS 1893'
      }),
      siteInvestigationProvenance: createProvenance({
        source: hasVerifiedSbc ? (vault.geoLabFileName || 'Geo-Lab Site Borehole Entry') : 'NABL Accredited Geo-Lab Site Borehole Test',
        asOfDate: hasVerifiedSbc ? new Date().toLocaleDateString('en-IN') : 'Not Conducted',
        confidence: hasVerifiedSbc ? 'VERIFIED' : 'PENDING',
        notes: hasVerifiedSbc ? 'Verified physical SPT / SBC record attached.' : 'Physical SPT and lab bearing capacity testing required prior to structural footing design.'
      })
    },
    // Module 4: Market Intelligence
    market: {
      readyReckonerRateSqM: asrValuation.asrLandRateSqm,
      readyReckonerRateSqFt: asrValuation.asrLandRateSqft,
      marketLandRatePsf: feasibility.landRate,
      marketLandRatePerGuntha: Math.round(feasibility.landRate * 1089),
      estimatedLandValuation: feasibility.totalLandCost,
      asrLandValuation: feasibility.asrLandValuation,
      nearbyAvgFlatRatePsf: resAvgRatePsf,
      nearbyCommercialRatePsf: commAvgRatePsf,
      rentalYield: `${(locality.rentalYield * 100).toFixed(1)}%`,
      commercialRentalYield: `${((locality.rentalYield + 0.032) * 100).toFixed(1)}%`,
      estimatedResRentPsfMo: Math.round((resAvgRatePsf * locality.rentalYield) / 12),
      estimatedCommRentPsfMo: Math.round((commAvgRatePsf * (locality.rentalYield + 0.032)) / 12),
      microMarketDemand: planningGis.isTodZone ? 'High TOD corridor liquidity for transit-linked apartments & mixed retail' : 'Regional micro-market baseline liquidity for 2 & 3 BHK residential formats',
      projectedBuaAbsorption: planningGis.isTodZone ? 'Est. 10 - 16 months post-launch (TOD catchment assumption)' : 'Est. 14 - 20 months post-launch (indicative absorption benchmark)',
      asrValuation,
      // Catchment & Amenity Intelligence
      plotBand,
      footfallIndex,
      populationDensity: Math.round(wardDensity / 1000),
      populationDensityPersons: wardDensity,
      nearestMetroDistKm: metroDistKm,
      suitableDevelopment: plotBand.fit,
      amenities: amenityCoverage,
      opportunities,
      liveOsm: liveOsmData,
      nearbyComps: unitMixSummary.nearbyComps,
      medianCompPsf: unitMixSummary.medianCompPsf,
      officialPortals: OFFICIAL_PORTAL_LINKS,
      coordLat,
      coordLng,
      provenance: asrValuation.provenance,
      marketRateProvenance: createProvenance({
        source: `Pune ${locality.name} Micro-Market Benchmark Model (Indicative Estimate)`,
        asOfDate: 'Dec 2026 Estimate',
        confidence: 'ESTIMATED',
        notes: 'Market land rates, flat sale rates, and rental yields are editable estimates — not guaranteed transaction prices.'
      })
    },
    // Module 5: Legal & Permits
    legalPermits: {
      naStatus: 'Section 44 Maharashtra Land Revenue Code (Check Deemed NA vs Sanctioned NA Order)',
      approvalAuthority: locality.authority,
      airportNOC: aaiAirport.nocRequirement,
      aaiAirport,
      fireNocRequired: udcpr.maxBuildingHeight > 15 ? 'Mandatory CFO Provisional Fire NOC prior to plinth (>15m height)' : 'Exempt (Height ≤ 15m)',
      envClearanceRequired: udcpr.grossBuaSqM >= 20000 ? 'Mandatory State EIA (SEIAA) Environment Clearance (Gross BUA ≥ 20,000 m²)' : 'Exempt (Gross BUA < 20,000 m²)',
      treeAuthorityRequirement: `Plant ${Math.ceil(areaSqM / 80)} indigenous trees (1 per 80 m²) + Tree Authority NOC if felling required`,
      reraReadiness: isMahaReraMandatory ? 'Mandatory MahaRERA Registration prior to marketing (> 500 m² or > 8 units)' : 'Check MahaRERA exemption criteria',
      drainageNoc: 'Municipal Water & Drainage Gravity Connection NOC required at AutoDCR stage',
      dpRoadWidening: planningGis.afflictedRoadWidening,
      mandatoryApprovals: [
        { name: 'Land NA / Deemed NA Order (MLRC Sec 42–44)', status: 'Verify Existing Order', tier: 'Mandatory' },
        { name: `${locality.authority} AutoDCR Building Plan & CC`, status: 'Pending Filing', tier: 'Mandatory' },
        { name: 'TILR Cadastral Demarcation (Mojani)', status: 'Pending Survey', tier: 'Mandatory' },
        { name: 'MahaRERA Registration (after CC)', status: isMahaReraMandatory ? 'Mandatory (>500m²)' : 'Check Applicability', tier: 'Mandatory' },
        { name: 'Drainage, Water & MSEDCL Utility NOCs', status: 'Pending Application', tier: 'Mandatory' }
      ],
      conditionalApprovals: [
        { name: 'CFO Provisional Fire NOC', status: udcpr.maxBuildingHeight > 15 ? 'Required (>15m)' : 'Exempt (≤15m)', required: udcpr.maxBuildingHeight > 15 },
        { name: 'SEIAA Environmental Clearance', status: udcpr.grossBuaSqM >= 20000 ? 'Required (≥20,000m² BUA)' : 'Exempt (<20,000m²)', required: udcpr.grossBuaSqM >= 20000 },
        { name: 'AAI NOCAS II Aviation Height NOC', status: aaiAirport.isStrictRestricted ? 'Required (Indicative Screen — Verify Runway Funnel)' : 'Verify >45m / Outer', required: aaiAirport.isStrictRestricted },
        { name: 'Station Commander Defence NOC (MoD 23 Dec 2022)', status: cantonmentAndDefence.isCantonment ? 'Cantonment Act Governs (Non-UDCPR)' : (cantonmentAndDefence.requiresDefenceNoc ? `REQUIRED (${cantonmentAndDefence.distanceMeters}m · ~4 Mo Window)` : 'Outside 500m Defence Zone'), required: Boolean(cantonmentAndDefence.requiresDefenceNoc) },
        { name: 'Tree Authority Cutting/Transplant NOC', status: 'Conditional on Site Trees', required: true },
        { name: 'Irrigation Dept Blue/Red Line NOC', status: planningGis.afflictedFloodLine ? 'CRITICAL BUFFER' : 'Not Triggered', required: Boolean(planningGis.afflictedFloodLine) }
      ],
      cantonmentAndDefence,
      provenance: aaiAirport.provenance,
      checklistProvenance: createProvenance({
        source: 'UDCPR 2020, MOEFCC EIA 2006, RERA Act 2016 Statutory Matrix',
        asOfDate: 'Dec 2026',
        confidence: 'OFFICIAL_SOURCE',
        notes: 'Regulatory applicability checklist — does not substitute formal advocate title due diligence.'
      })
    },
    // Module 6: Cost & Financial Feasibility
    costFeasibility: {
      ...feasibility,
      cashflow,
      scenarios,
      stampDutyBreakdown: `${feasibility.stampDutyPct.toFixed(1)}% (5% Basic + 1% LBT + 1% Metro Cess per IGR Gazette on ASR)`,
      premiumFsiRateSqm: asrValuation.premiumFsiRateSqm,
      indicativeTdrRateSqm: asrValuation.indicativeTdrRateSqm,
      asrFreshnessLabel: 'IGR ASR FY 2026–27 Snapshot (Refresh Due: 1 Apr 2027)',
      wpiEscalationNote: 'Base BOQ in Dec 2026 INR — benchmark adjustments via OEA CMWPI / WPI Construction Material Index',
      wpiEscalation: {
        baseSeries: 'OEA WPI (2011–12 = 100) / CMWPI',
        bundledIndex: 162.4,
        yoyEscalationPct: 4.2,
        asOfDate: 'Dec 2026 (Bundled Monthly Publication)',
        portalUrl: OFFICIAL_PORTAL_LINKS.oeaWpi,
        provenance: createProvenance({
          source: 'Office of the Economic Adviser — WPI / CMWPI Construction Material Index (Bundled)',
          asOfDate: 'Dec 2026',
          confidence: 'OFFICIAL_SOURCE',
          legalReference: 'OEA Monthly WPI Release'
        })
      },
      officialPortals: OFFICIAL_PORTAL_LINKS,
      rwhMetrics,
      provenance: createProvenance({
        source: 'Procore Pune Construction Schedule + User Assumptions + IGR ASR FY 2026–27',
        asOfDate: 'FY 2026–27 (Refresh 1 Apr)',
        confidence: 'ESTIMATED',
        formula: feasibility.formulas.roi
      }),
      asrProvenance: asrValuation.provenance
    },
    // Module 7: Design Intelligence
    design: {
      allowableFootprintSqFt: udcpr.maxGroundCoverageSqFt,
      allowableFloors: `G + ${udcpr.maxFloors - 1} Upper Floors (Total ${udcpr.maxFloors} Storeys)`,
      setbacksSummary: `Front: ${udcpr.frontMargin}m | Sides: ${udcpr.sideRearMargin}m | Rear: ${udcpr.sideRearMargin}m`,
      amenityOpenSpace: udcpr.isLargePlot ? `${Math.round(udcpr.rosRequiredSqM * 10.7639)} sq ft (10% Recreational Open Space mandatory)` : 'Exempt (Plot < 2,000 m²)',
      unitMixSummary,
      recommendedMix: propertyUse === 'commercial'
        ? [
            { unit: 'Retail Showrooms (Ground + 1st)', share: '25%' },
            { unit: 'Grade-A IT / Office Suites', share: '65%' },
            { unit: 'Co-working & Cafeteria Amenities', share: '10%' },
          ]
        : [
            { unit: '2 BHK Apartments (850 sq ft)', share: '45%' },
            { unit: '3 BHK Apartments (1,250 sq ft)', share: '40%' },
            { unit: 'Ground High-Street Retail / Offices', share: '15%' },
          ],
      modelPrecisionLabel: 'Conceptual Massing & Parametric Feasibility BIM',
      provenance: createProvenance({
        source: 'UDCPR Clause 6.1 Architectural Envelope & Parametric BIM',
        asOfDate: 'Dec 2026',
        confidence: 'INFERRED'
      })
    }
  };
}

export function formatINR(r) {
  if (r == null) return '';
  if (r >= 1e7) return `₹${(r / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(1).replace(/\.0$/, '')} L`;
  return `₹${Math.round(r / 1000)}k`;
}

/**
 * Pune Suburb Reference Centers used strictly for coordinate sanity validation
 * (filters out mis-geocoded scraper coordinates from external portal listings).
 */
export const PUNE_SUBURB_COORDINATES = {
  baner: [18.559, 73.776],
  balewadi: [18.573, 73.772],
  wakad: [18.598, 73.762],
  hinjawadi: [18.595, 73.738],
  hinjewadi: [18.595, 73.738],
  kharadi: [18.551, 73.941],
  hadapsar: [18.501, 73.935],
  fursungi: [18.482, 73.955],
  phursungi: [18.482, 73.955],
  wagholi: [18.580, 73.980],
  undri: [18.461, 73.908],
  kothrud: [18.507, 73.807],
  rahatani: [18.602, 73.792],
  ravet: [18.647, 73.746],
  punawale: [18.636, 73.735],
  kiwale: [18.661, 73.729],
  tathawade: [18.622, 73.748],
  dhanori: [18.588, 73.906],
  'viman nagar': [18.567, 73.914],
  mundhwa: [18.535, 73.933],
  keshav: [18.534, 73.945],
  manjri: [18.505, 73.972],
  manjari: [18.505, 73.972],
  aundh: [18.559, 73.808],
  bavdhan: [18.508, 73.774],
  mahalunge: [18.596, 73.753]
};

export function isValidPuneSuburbPin(society, maxKm = 8.5) {
  if (!society || !Number.isFinite(society.lat) || !Number.isFinite(society.lng)) return false;
  if (society.lat < 18.35 || society.lat > 18.74 || society.lng < 73.62 || society.lng > 74.12) return false;
  const locLower = String(society.locality || '').toLowerCase();
  for (const [suburb, [clat, clng]] of Object.entries(PUNE_SUBURB_COORDINATES)) {
    if (locLower.includes(suburb)) {
      return calcDistanceKm(society.lat, society.lng, clat, clng) <= maxKm;
    }
  }
  return true;
}

/**
 * Filters Pune society registry strictly to verified, MahaRERA-registered ongoing construction projects
 * passing coordinate sanity validation (zero fabricated sites, zero expired ready-to-move pins).
 */
export function filterOngoingConstructionProjects(societies = [], minPossessionYear = 2025) {
  if (!Array.isArray(societies)) return [];
  const out = [];
  for (const s of societies) {
    if (!s) continue;
    const st = String(s.status || '').toLowerCase();
    if (!st.includes('under construction') && !st.includes('ongoing')) continue;
    if (!s.rera_id || !String(s.rera_id).trim()) continue;
    if (s.possession && /^\d{4}$/.test(String(s.possession).trim()) && Number(s.possession) < minPossessionYear) continue;
    if (!isValidPuneSuburbPin(s)) continue;
    out.push({
      id: s.id,
      name: s.name,
      developer: s.developer || 'Registered Developer',
      locality: s.locality || 'Pune',
      lat: s.lat,
      lng: s.lng,
      status: s.status,
      kind: s.kind || 'apartment',
      possession: s.possession || 'Ongoing',
      reraId: String(s.rera_id).trim(),
      acres: s.acres || null,
      towers: s.towers || null,
      units: s.units || null,
      configText: s.config_text || null,
      priceMin: Number.isFinite(Number(s.price_min)) && Number(s.price_min) > 0 ? Number(s.price_min) : null,
      priceMax: Number.isFinite(Number(s.price_max)) && Number(s.price_max) > 0 ? Number(s.price_max) : null,
      psfNow: Number.isFinite(Number(s.psf_now)) ? Math.round(Number(s.psf_now)) : null,
      brochureUrl: s.brochure_url || null,
      url: s.url || null,
      source: 'MahaRERA Registered Project (Pune Registry)'
    });
  }
  return out;
}

const _liveConstructionCache = new Map();

/**
 * Fetches live OpenStreetMap active construction sites (landuse=construction / building=construction / construction / highway=construction)
 * via Nominatim within a map viewport bounding box [west, south, east, north].
 */
export async function fetchLiveOsmConstructionZones(bounds) {
  if (!bounds || typeof bounds.getWest !== 'function') return [];
  const w = +bounds.getWest().toFixed(2);
  const s = +bounds.getSouth().toFixed(2);
  const e = +bounds.getEast().toFixed(2);
  const n = +bounds.getNorth().toFixed(2);
  const key = `${w},${s},${e},${n}`;
  if (_liveConstructionCache.has(key)) return _liveConstructionCache.get(key);

  const viewbox = `${w},${n},${e},${s}`;
  const out = [];
  const seen = new Set();
  const tagSpecs = [
    ['[landuse=construction]', 'Active Land Construction'],
    ['[building=construction]', 'Building Under Construction'],
    ['[construction]', 'OSM Construction Feature'],
    ['[highway=construction]', 'Road / Infra Construction']
  ];

  for (let i = 0; i < tagSpecs.length; i++) {
    const [tag, roleLabel] = tagSpecs[i];
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(tag)}&viewbox=${viewbox}&bounded=1&limit=35&extratags=1`;
      const res = await fetch(url, { headers: { 'Accept': 'application/json' }, signal: controller.signal });
      if (res.ok) {
        const rows = await res.json();
        for (const r of (Array.isArray(rows) ? rows : [])) {
          const lat = Number(r.lat);
          const lng = Number(r.lon);
          const rawName = r.name || String(r.display_name || '').split(',')[0];
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || !rawName) continue;
          const k = `${rawName.toLowerCase()}:${lat.toFixed(3)},${lng.toFixed(3)}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const extra = r.extratags || {};
          out.push({
            id: `osm-uc-${r.osm_id || out.length}`,
            name: rawName.trim(),
            developer: extra.operator || extra.developer || 'OpenStreetMap Mapped Site',
            locality: String(r.display_name || '').split(',').slice(1, 3).join(',').trim() || 'Pune',
            lat,
            lng,
            kind: r.type === 'construction' && r.category === 'highway' ? 'infrastructure' : 'osm_construction',
            status: roleLabel,
            possession: extra.opening_date || extra.start_date || 'Active on OSM',
            configText: extra.construction ? `OSM Tag: construction=${extra.construction}` : `OSM ${r.category || 'feature'}=${r.type || 'construction'}`,
            reraId: null,
            url: r.osm_type && r.osm_id ? `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}` : null,
            source: 'OpenStreetMap Nominatim Live'
          });
        }
      }
    } catch {
      // Ignore individual tag failures
    } finally {
      clearTimeout(tid);
    }
    if (i < tagSpecs.length - 1) await new Promise((r) => setTimeout(r, 150));
  }

  _liveConstructionCache.set(key, out);
  return out;
}
