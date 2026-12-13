import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { calcPolygonArea, calcPerimeter, calcDistance } from './plot_measure.js';
import { Bim3DMapLayer } from './map_3d_model.js';
import {
  generateLandIntelligenceDossier,
  PUNE_LOCALITY_DATA,
  calculateUDCPR,
  calculateFeasibility,
  calculateQuarterlyCashflow,
  compareDevelopmentScenarios,
  calculateUnitMixAndParking,
  evaluateFutureRoadCorridors,
  simulatePmrdaZoneCertificate,
  parseNominatimPoisToItems,
  classifyHighwayWidthM,
  filterOngoingConstructionProjects,
  isValidPuneSuburbPin,
  evaluateCantonmentAndDefence,
  computeRainfallAndRwhMetrics,
  OFFICIAL_PORTAL_LINKS
} from './plot_intelligence.js';
import { buildFeasibilityReportHtml } from './pdf_report.js';

describe('Plot Measurement & Land Intelligence', () => {
  it('calculates distance correctly in meters', () => {
    // 1 deg lat is ~111,320m
    const d = calcDistance([73.85, 18.52], [73.85, 18.53]);
    expect(Math.round(d)).toBeCloseTo(1113, -2);
  });

  it('calculates polygon area and perimeter accurately', () => {
    // 100m x 100m square in Pune (~18.52 lat)
    const lat = 18.52;
    const lng = 73.85;
    const dLat = 100 / 111320.0;
    const dLng = 100 / (111320.0 * Math.cos((lat * Math.PI) / 180));

    const square = [
      [lng, lat],
      [lng + dLng, lat],
      [lng + dLng, lat + dLat],
      [lng, lat + dLat],
    ];

    const area = calcPolygonArea(square);
    const peri = calcPerimeter(square);

    // 100m * 100m = 10,000 m²
    expect(Math.round(area)).toBeCloseTo(10000, -2);
    expect(Math.round(peri)).toBeCloseTo(400, -1);
  });

  it('applies Pune UDCPR 2020 rules based on road width', () => {
    const rules9m = calculateUDCPR({ plotAreaSqM: 1000, roadWidthM: 9 });
    expect(rules9m.maxBuildingHeight).toBe(15);
    expect(rules9m.totalFsi).toBe(1.9);

    const rules24m = calculateUDCPR({ plotAreaSqM: 1000, roadWidthM: 24 });
    expect(rules24m.maxBuildingHeight).toBe(50);
    expect(rules24m.totalFsi).toBe(2.75);
  });

  it('generates a full 7-module land intelligence dossier', () => {
    const square = [
      [73.78, 18.56],
      [73.79, 18.56],
      [73.79, 18.57],
      [73.78, 18.57],
    ];

    const dossier = generateLandIntelligenceDossier({
      points: square,
      areaSqFt: 50000,
      areaM2: 4645,
      areaGuntha: 45.9,
      areaAcres: 1.15,
      perimeterM: 300,
      perimeterFt: 984,
      centroid: [73.785, 18.565]
    }, {
      localityName: 'Baner',
      roadWidthM: 18,
      quality: 'premium'
    });

    // Check 4 pillars and 7 modules
    expect(dossier.locality.name).toBe('Baner');
    expect(dossier.tpZoning).toBeDefined();
    expect(dossier.tpZoning.dpZone).toBe('Residential R-2 (High Density Mixed)');
    expect(dossier.tpZoning.roadWidthM).toBe(18);

    expect(dossier.docsSurvey).toBeDefined();
    expect(dossier.docsSurvey.taluka).toBe('Haveli');
    expect(dossier.docsSurvey.village).toBe('Baner');

    expect(dossier.geotech).toBeDefined();
    expect(dossier.geotech.strata).toContain('Basalt');

    expect(dossier.market).toBeDefined();
    expect(dossier.market.readyReckonerRateSqFt).toBeGreaterThan(0);
    expect(dossier.costFeasibility.projectedRevenue).toBeGreaterThan(0);

    expect(dossier.legalPermits).toBeDefined();
    expect(dossier.legalPermits.approvalAuthority).toContain('PMC');

    expect(dossier.costFeasibility).toBeDefined();
    expect(dossier.costFeasibility.totalProjectCost).toBeGreaterThan(0);
    expect(dossier.costFeasibility.profitMarginPercent).toBeGreaterThan(0);

    expect(dossier.design).toBeDefined();
    expect(dossier.design.allowableFootprintSqFt).toBeGreaterThan(0);
  });

  it('computes Deal Structuring Models, Procore BOQ schedule and 3x3 Risk Matrix', () => {
    const square = [
      [73.94, 18.55],
      [73.95, 18.55],
      [73.95, 18.56],
      [73.94, 18.56],
    ];

    // 1. Outright Cash Deal
    const outrightDossier = generateLandIntelligenceDossier({
      points: square,
      areaSqFt: 40000,
      areaM2: 3716,
      perimeterM: 250,
      centroid: [73.945, 18.555]
    }, {
      localityName: 'Kharadi',
      dealModel: 'outright',
      buildingType: 'midrise',
      specTier: 'mid',
      salePricePsfOverride: 15000,
      constructionCostPsfOverride: 2200,
      tdrLoadedFsi: 0.0
    });

    const cst = outrightDossier.costFeasibility;
    expect(cst.dealModel).toBe('outright');
    expect(cst.constructionCostPsf).toBe(2200);
    expect(cst.saleRatePsf).toBe(15000);
    expect(cst.projectedProfit).toBeGreaterThan(0);
    expect(cst.profitMarginPercent).toBeGreaterThan(0);
    expect(cst.roiPercent).toBeGreaterThan(0);
    expect(cst.irr3YrPercent).toBeGreaterThan(0);

    // Procore Schedule components
    expect(cst.rccCivilCoreRate).toBe(Math.round(2200 * 0.45)); // 45% = 990
    expect(cst.mepRate).toBe(Math.round(2200 * 0.15)); // 15% = 330
    expect(cst.finishesFacadeRate).toBe(Math.round(2200 * 0.22)); // 22% = 484
    expect(cst.stampDuty).toBeGreaterThan(0); // 7.0% IGR Pune stamp duty
    expect(cst.totalDevelopmentCapEx).toBeGreaterThan(0);

    // 3x3 Risk Matrix
    expect(cst.riskMatrix).toHaveLength(3);
    expect(cst.riskMatrix[0].cols).toHaveLength(3);
    expect(cst.riskMatrix[1].cols[1].profitCr).toBeGreaterThan(0);

    // 2. JDA Revenue Share Deal (68% Dev / 32% Landowner)
    const jdaRevDossier = generateLandIntelligenceDossier({
      points: square,
      areaSqFt: 40000,
      areaM2: 3716,
      centroid: [73.945, 18.555]
    }, {
      localityName: 'Kharadi',
      dealModel: 'jda_rev',
      buildingType: 'highrise',
      specTier: 'premium',
    });
    expect(jdaRevDossier.costFeasibility.dealModel).toBe('jda_rev');
    expect(jdaRevDossier.costFeasibility.projectedProfit).toBeGreaterThan(0);

    // 3. JDA Area Share Deal (65% Dev / 35% Landowner)
    const jdaAreaDossier = generateLandIntelligenceDossier({
      points: square,
      areaSqFt: 40000,
      areaM2: 3716,
      centroid: [73.945, 18.555]
    }, {
      localityName: 'Kharadi',
      dealModel: 'jda_area',
    });
    expect(jdaAreaDossier.costFeasibility.dealModel).toBe('jda_area');
    expect(jdaAreaDossier.costFeasibility.projectedProfit).toBeGreaterThan(0);
  });

  it('analyzes nearby schools, colleges, hospitals and catchment amenity gaps', () => {
    // Kharadi location
    const kharadiSquare = [
      [73.940, 18.551],
      [73.942, 18.551],
      [73.942, 18.553],
      [73.940, 18.553]
    ];

    const dossier = generateLandIntelligenceDossier({
      points: kharadiSquare,
      areaSqFt: 32292,
      areaM2: 3000,
      centroid: [73.941, 18.551]
    }, {
      localityName: 'Kharadi',
      roadWidthM: 24
    });

    const mkt = dossier.market;
    expect(mkt).toBeDefined();

    // 1. Plot band & development suitability
    expect(mkt.plotBand.name).toBe('Mid (2,500–5,000 m²)');
    expect(mkt.suitableDevelopment).toContain('Mid-rise residential G+7');
    expect(mkt.suitableDevelopment).toContain('Single-tower apartments');
    expect(mkt.suitableDevelopment).toContain('Co-living / student housing');

    // 2. Metrics tiles
    expect(mkt.footfallIndex).toBeDefined();
    expect(mkt.footfallIndex.score).toBeGreaterThan(0);
    expect(mkt.populationDensity).toBeGreaterThan(0);
    expect(mkt.nearestMetroDistKm).toBeGreaterThan(0);

    // 3. Amenity Coverage across categories
    const am = mkt.amenities;
    expect(am.school.label).toBe('Schools');
    expect(am.school.nearest.name).toContain('Gurukul School');
    expect(am.school.within5km).toBeGreaterThanOrEqual(1);

    expect(am.college.label).toBe('Colleges');
    expect(am.college.nearest.name).toContain('Symbiosis');

    expect(am.hospital.label).toBe('Hospitals');
    expect(am.hospital.nearest.name).toContain('Columbia Asia');

    expect(am.office.label).toBe('Offices / IT');
    expect(am.office.nearest.name).toContain('EON IT Park');

    expect(am.mall.label).toBe('Retail / mall');
    expect(am.mall.nearest.name).toContain('Phoenix Marketcity');

    expect(am.park.label).toBe('Parks');
    expect(am.park.gap).toBe(true); // Park gap flagged because Empress Garden > 2km

    // 4. Market Opportunities
    expect(mkt.opportunities.length).toBeGreaterThan(0);
    const parkOpportunity = mkt.opportunities.find(o => o[0].includes('recreational open space'));
    expect(parkOpportunity).toBeDefined();
  });

  it('implements Live Data Integration Plan Phase 1: Planning GIS, TOD Zones, ASR & Airport CCZM', () => {
    // 1. PMRDA TP Scheme Intersection (Mahalunge-Maan TPS-1)
    const mahalungePlot = generateLandIntelligenceDossier({
      points: [[73.748, 18.594], [73.752, 18.594], [73.752, 18.598], [73.748, 18.598]],
      areaSqFt: 43056,
      areaM2: 4000,
      centroid: [73.750, 18.595] // inside TPS-1
    }, {
      localityName: 'Mahalunge',
      roadWidthM: 24
    });

    expect(mahalungePlot.tpZoning.planningGis.insideTpScheme).toBe(true);
    expect(mahalungePlot.tpZoning.planningGis.matchedTpScheme.name).toContain('Mahalunge');
    expect(mahalungePlot.tpZoning.baseFsi).toBe(1.25); // Scheme incentive base FSI
    expect(mahalungePlot.tpZoning.provenance.confidence).toBe('INFERRED'); // Until certified

    // 2. Metro TOD (Transit Oriented Development) Zone Evaluation (500m buffer)
    const ramwadiMetroPlot = generateLandIntelligenceDossier({
      points: [[73.911, 18.551], [73.913, 18.551], [73.913, 18.553], [73.911, 18.553]],
      areaSqFt: 30000,
      areaM2: 2787,
      centroid: [73.912, 18.551] // ~200m from Aqua Line Ramwadi terminal
    }, {
      localityName: 'Kalyani Nagar / Ramwadi',
      roadWidthM: 24
    });

    expect(ramwadiMetroPlot.tpZoning.isTodZone).toBe(true);
    expect(ramwadiMetroPlot.tpZoning.todMaxFsi).toBe(4.00); // 4.0 FSI under UDCPR Clause 11.2
    expect(ramwadiMetroPlot.tpZoning.totalAchievableFsi).toBe(4.00);

    // 3. Official IGR ASR Schedule & 7.0% Stamp Duty
    const banerAsrPlot = generateLandIntelligenceDossier({
      points: [[73.775, 18.558], [73.777, 18.558], [73.777, 18.560], [73.775, 18.560]],
      areaSqFt: 35000,
      areaM2: 3251,
      centroid: [73.776, 18.559]
    }, {
      localityName: 'Baner',
      roadWidthM: 18
    });

    const asr = banerAsrPlot.market.asrValuation;
    expect(asr.asrLandRateSqm).toBe(95000); // Official IGR Baner rate
    expect(asr.stampDutyPct).toBe(7.0); // 5% Basic + 1% LBT + 1% Metro Cess
    expect(asr.premiumFsiRateSqm).toBe(Math.round(95000 * 0.5)); // 50% ASR rate
    expect(banerAsrPlot.costFeasibility.stampDutyBreakdown).toContain('7.0%');

    // 4. AAI CCZM Airport Elevation Limits
    const dhanoriAirportPlot = generateLandIntelligenceDossier({
      points: [[73.915, 18.585], [73.917, 18.585], [73.917, 18.587], [73.915, 18.587]],
      areaSqFt: 30000,
      areaM2: 2787,
      centroid: [73.916, 18.586] // < 2km from Lohegaon Airport ARP (18.582, 73.919)
    }, {
      localityName: 'Dhanori',
      roadWidthM: 18
    });

    const aai = dhanoriAirportPlot.legalPermits.aaiAirport;
    expect(aai.distLohegaonKm).toBeLessThan(2.0);
    expect(aai.permissibleAmslM).toBe(637); // Strict inner horizontal ceiling
    expect(aai.isStrictRestricted).toBe(true);

    // 5. Honest Unverified Mahabhumi Status (no fabricated Gat/Ferfar entries until Vault upload)
    const doc = banerAsrPlot.docsSurvey;
    expect(doc.mahabhumiRecord.isDigitallySigned).toBe(false);
    expect(doc.mahabhumiRecord.verificationCode).toBe('NOT-FETCHED-UPLOAD-712');
    expect(doc.provenance.confidence).toBe('PENDING');
    expect(doc.ferfarEntries).toHaveLength(0);
    expect(doc.surveyGatNo).toContain('Unverified');
  });

  it('evaluates future road corridors and UDCPR building line setbacks', () => {
    // Baner coordinates near Baner Road 36m DP Widening Corridor
    const banerRoadAnalysis = evaluateFutureRoadCorridors(73.776, 18.559, 4200);
    expect(banerRoadAnalysis.nearestRoad).toBeDefined();
    expect(banerRoadAnalysis.nearestRoad.sanctionedWidthM).toBeGreaterThanOrEqual(24);
    expect(banerRoadAnalysis.nearestRoad.buildingLineSetbackM).toBeGreaterThanOrEqual(4.5);
    expect(banerRoadAnalysis.nearestRoad.controlLineSetbackM).toBeGreaterThanOrEqual(6.0);
    expect(banerRoadAnalysis.nearestRoad.advice).toBeDefined();

    // Verify it is populated in the full Land Intelligence dossier
    const dossier = generateLandIntelligenceDossier({
      points: [[73.775, 18.558], [73.777, 18.558], [73.777, 18.560], [73.775, 18.560]],
      areaSqFt: 45000,
      areaM2: 4180,
      centroid: [73.776, 18.559]
    }, {
      localityName: 'Baner',
      roadWidthM: 18
    });

    expect(dossier.tpZoning.futureRoads).toBeDefined();
    expect(dossier.tpZoning.futureRoads.nearestRoad).toBeDefined();
    expect(dossier.tpZoning.futureRoads.nearestRoad.distanceMeters).toBeGreaterThanOrEqual(0);
    expect(dossier.tpZoning.futureRoads.nearestRoad.buildingLineSetbackM).toBeGreaterThan(0);
    expect(dossier.tpZoning.futureRoads.nearestRoad.sourcePlan).toContain('Plan');
  });

  it('computes valid non-NaN MapLibre v5 projection matrix and switches Residential/Commercial styles on Bim3DMapLayer', () => {
    const layer = new Bim3DMapLayer({
      centroid: [73.776, 18.559],
      targetHeight: 36,
      plotBounds: { widthM: 80, heightM: 60 },
      rotationRad: Math.PI / 6,
      propertyUse: 'residential'
    });

    const box = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(90, 18, 72), new THREE.MeshLambertMaterial({ color: 0xeae4d9 }));
    mesh.userData.ifcClass = 'IfcWall';
    mesh.userData.defaultMat = mesh.material;
    box.add(mesh);

    layer.camera = new THREE.Camera();
    layer.scene = new THREE.Scene();
    layer.buildingGroup = box;
    layer.modelBBox = new THREE.Box3().setFromObject(box);
    layer.modelSize = new THREE.Vector3(90, 18, 72);
    layer.meshes = [mesh];
    layer.renderer = {
      localClippingEnabled: false,
      resetState: () => {},
      render: () => {}
    };
    layer.map = { triggerRepaint: () => {} };

    layer.computeScale(layer.modelSize);
    expect(layer.scaleXZ).toBeGreaterThan(0);
    expect(layer.scaleY).toBeCloseTo(2.0, 2); // 36m / 18m = 2.0

    // Simulate MapLibre v5 CustomRenderMethodInput object
    const identityMat4 = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    layer.render(null, { defaultProjectionData: { mainMatrix: identityMat4 } });
    expect(layer.camera.projectionMatrix.elements.every((n) => Number.isFinite(n))).toBe(true);

    // Switch Residential -> Commercial and verify material color updates
    layer.setPropertyUse('commercial');
    expect(layer.propertyUse).toBe('commercial');
    expect(mesh.material.color.getHex()).toBe(0x2b3a4d);

    layer.setPropertyUse('residential');
    expect(mesh.material.color.getHex()).toBe(0xeae4d9);
  });

  it('reconciles Chargeable FSI + 60% Ancillary = Gross BUA exactly (including 61,418 sq ft case)', () => {
    const plotSqFt = 61418;
    const plotSqM = plotSqFt / 10.7639;
    const udcpr = calculateUDCPR({
      plotAreaSqM: plotSqM,
      roadWidthM: 18,
      propertyUse: 'residential',
      aaiMaxHeightM: 120
    });

    // Base 1.10 + Premium 0.50 + TDR 0.90 = 2.50 Chargeable FSI
    expect(udcpr.baseFsi).toBeCloseTo(1.1, 2);
    expect(udcpr.premiumFsi).toBeCloseTo(0.5, 2);
    expect(udcpr.maxTdr).toBeCloseTo(0.9, 2);
    expect(udcpr.totalFsi).toBeCloseTo(2.5, 2);

    // 61,418 * 2.50 = 153,545 Chargeable FSI area; + 60% Ancillary = 245,672 Gross BUA
    expect(udcpr.chargeableFsiAreaSqFt).toBe(
      udcpr.baseFsiAreaSqFt + udcpr.premiumFsiAreaSqFt + udcpr.tdrFsiAreaSqFt + udcpr.todBonusAreaSqFt
    );
    expect(udcpr.chargeableFsiAreaSqFt).toBeCloseTo(61418 * 2.5, -1);
    expect(udcpr.ancillaryFsiRatio).toBeCloseTo(0.6, 2);
    expect(udcpr.ancillaryAreaSqFt).toBe(Math.round(udcpr.chargeableFsiAreaSqFt * 0.6));
    expect(udcpr.grossBuaSqFt).toBe(udcpr.chargeableFsiAreaSqFt + udcpr.ancillaryAreaSqFt);
    expect(udcpr.formulas.chargeableFsiFormula).toContain('2.50 FSI');
    expect(udcpr.formulas.grossBuaFormula).toContain('Ancillary');

    // Commercial grants 80% Ancillary
    const commUdcpr = calculateUDCPR({ plotAreaSqM: plotSqM, roadWidthM: 18, propertyUse: 'commercial' });
    expect(commUdcpr.ancillaryFsiRatio).toBeCloseTo(0.8, 2);
    expect(commUdcpr.ancillaryAreaSqFt).toBe(Math.round(commUdcpr.chargeableFsiAreaSqFt * 0.8));
    expect(commUdcpr.grossBuaSqFt).toBe(commUdcpr.chargeableFsiAreaSqFt + commUdcpr.ancillaryAreaSqFt);
  });

  it('reconciles 4-part BOQ to Construction Core and 5-pillar CapEx to exact rupee across deal models', () => {
    const plotSqFt = 61418;
    const udcpr = calculateUDCPR({ plotAreaSqM: plotSqFt / 10.7639, roadWidthM: 18 });
    const baner = PUNE_LOCALITY_DATA['baner'];

    for (const dealModel of ['outright', 'jda_rev', 'jda_area']) {
      const f = calculateFeasibility({
        plotAreaSqFt: plotSqFt,
        udcpr,
        localityData: baner,
        dealModel,
        propertyUse: 'residential'
      });

      const boqSum =
        f.rccCivilCore +
        f.mep +
        f.finishesFacade +
        f.externalDevPrelims;
      expect(boqSum).toBe(f.directConstructionCost);

      const capexSum =
        f.landAcquisitionCapEx +
        f.stampDutyCapEx +
        f.directConstructionCost +
        f.statutoryPMCPremiums +
        f.contingenciesArchitecture;
      expect(capexSum).toBe(f.totalDevelopmentCapEx);

      expect(f.totalProjectCost).toBe(f.totalDevelopmentCapEx);
      expect(f.projectedProfit).toBe(f.projectedRevenue - f.totalDevelopmentCapEx);
      expect(f.saleableAreaSqFt).toBeLessThan(f.grossBuaSqFt);
      expect(f.riskMatrix).toHaveLength(3);
      expect(f.riskMatrix[0].cols).toHaveLength(3);
    }
  });

  it('separates Commercial vs Residential revenue rates and scales cleanly on floorsOverride', () => {
    const plotSqFt = 50000;
    const udcpr = calculateUDCPR({ plotAreaSqM: plotSqFt / 10.7639, roadWidthM: 24 });
    const baner = PUNE_LOCALITY_DATA['baner'];

    const res8 = calculateFeasibility({
      plotAreaSqFt: plotSqFt,
      udcpr,
      localityData: baner,
      propertyUse: 'residential',
      floorsOverride: 8
    });
    const res16 = calculateFeasibility({
      plotAreaSqFt: plotSqFt,
      udcpr,
      localityData: baner,
      propertyUse: 'residential',
      floorsOverride: 16
    });
    const comm12 = calculateFeasibility({
      plotAreaSqFt: plotSqFt,
      udcpr,
      localityData: baner,
      propertyUse: 'commercial',
      floorsOverride: 12
    });

    expect(res16.grossBuaSqFt).toBeGreaterThan(res8.grossBuaSqFt);
    expect(res16.boqConcreteM3).toBeGreaterThan(res8.boqConcreteM3);
    expect(res16.directConstructionCost).toBeGreaterThan(res8.directConstructionCost);
    expect(res16.projectedRevenue).toBeGreaterThan(res8.projectedRevenue);

    expect(comm12.commRevenueGross).toBe(comm12.projectedRevenue);
    expect(comm12.resRevenueGross).toBe(0);
    expect(comm12.saleRatePsf).toBeGreaterThan(res8.saleRatePsf);
  });

  it('marks unverified title/borehole fields as PENDING and builds 15-section Feasibility PDF HTML', () => {
    const plotData = {
      areaSqM: 5706,
      areaSqFt: 61418,
      perimeterM: 310,
      centroid: [73.776, 18.559],
      points: [[73.775, 18.558], [73.777, 18.558], [73.777, 18.560], [73.775, 18.560]]
    };
    const dossier = generateLandIntelligenceDossier(plotData, {
      localityName: 'Baner',
      roadWidthM: 18,
      quality: 'standard'
    });

    expect(dossier.docsSurvey.titleProvenance.confidence).toBe('PENDING');
    expect(dossier.docsSurvey.missingDocuments.length).toBeGreaterThan(0);
    expect(dossier.geotech.siteInvestigationProvenance.confidence).toBe('PENDING');
    expect(dossier.geotech.missingInfo).toContain('boreholes');

    const html = buildFeasibilityReportHtml(dossier, {
      mapSnapshotUrl: 'data:image/png;base64,iVBORw0KGgo=',
      blueprintSvg: '<svg viewBox="0 0 100 100"><rect width="100" height="100"/></svg>'
    });
    expect(html).toContain('1. Plot Identification & Location');
    expect(html).toContain('2. Plot Area & Boundary Geometry');
    expect(html).toContain('3 & 4. TP & Zoning Analysis');
    expect(html).toContain('10, 11 & 12. Reconciled Cost & BOQ');
    expect(html).toContain('13, 14 & 15. Calculation Methodology');
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
  });

  it('reconciles 36-month cashflow S-curve, 3-scenario comparator, unit mix & parking, vault verification and winter vs summer 3D shadows', () => {
    const plotData = {
      areaSqM: 5000,
      areaSqFt: 53820,
      perimeterM: 290,
      centroid: [73.776, 18.559],
      points: [[73.775, 18.558], [73.777, 18.558], [73.777, 18.560], [73.775, 18.560]]
    };

    const mockSocieties = [
      { name: 'Rohan Seher', locality: 'Baner', lat: 18.561, lng: 73.779, psf: 11200 },
      { name: 'Kalpataru Jade', locality: 'Baner', lat: 18.556, lng: 73.774, psf: 12100 },
    ];

    const udcpr = calculateUDCPR({ plotAreaSqM: 5000, roadWidthM: 24 });
    const baner = PUNE_LOCALITY_DATA['baner'];
    const feas = calculateFeasibility({ plotAreaSqFt: 53820, udcpr, localityData: baner });
    const cf = calculateQuarterlyCashflow(feas, udcpr);

    expect(cf.quarters).toHaveLength(12);
    expect(cf.totalOutflow).toBe(feas.totalDevelopmentCapEx);
    expect(cf.totalInflow).toBe(feas.projectedRevenue);
    expect(cf.finalCumulativeProfit).toBe(feas.projectedProfit);
    expect(cf.peakCapitalNeeded).toBeGreaterThan(0);

    const scenarios = compareDevelopmentScenarios({
      plotAreaSqFt: 53820,
      plotAreaSqM: 5000,
      udcpr,
      roadWidthM: 24,
      localityData: baner
    });
    expect(scenarios).toHaveLength(3);
    expect(scenarios.some(s => s.isBestRoi)).toBe(true);
    expect(scenarios.some(s => s.isLowestEquity)).toBe(true);

    const um = calculateUnitMixAndParking({
      saleableAreaSqFt: feas.saleableAreaSqFt,
      grossBuaSqFt: feas.grossBuaSqFt,
      propertyUse: 'residential',
      maxGroundCoverageSqFt: udcpr.maxGroundCoverageSqFt,
      unitMix: { bhk1Pct: 10, bhk2Pct: 50, bhk3Pct: 30, commPct: 10 },
      nearbySocieties: mockSocieties,
      coordLat: 18.559,
      coordLng: 73.776
    });
    expect(um.counts.totalUnits).toBeGreaterThan(20);
    expect(um.parking.requiredCarBays).toBeGreaterThan(20);
    expect(um.nearbyComps).toHaveLength(2);
    expect(um.medianCompPsf).toBe(12100);

    // Verification Vault transitions PENDING -> VERIFIED & applies custom firm branding
    const verifiedDossier = generateLandIntelligenceDossier(plotData, {
      localityName: 'Baner',
      roadWidthM: 24,
      nearbySocieties: mockSocieties,
      verificationVault: {
        verifiedGatNo: 'Gat No. 142/3B',
        verifiedAreaSqM: 5120,
        saatBaaraFileName: 'baner_712.pdf',
        tilrFileName: 'tilr_mojani.pdf',
        titleCertFileName: 'advocate_title.pdf',
        titleAdvocateName: 'Deshmukh Legal LLP',
        tenancyCleared: true,
        verifiedSbcKnM2: 285,
        verifiedWaterTableM: '6.8m',
        geoLabFileName: 'nabl_borehole_log.pdf',
      }
    });
    expect(verifiedDossier.docsSurvey.verifiedDocsCount).toBe(4);
    expect(verifiedDossier.docsSurvey.titleProvenance.confidence).toBe('VERIFIED');
    expect(verifiedDossier.docsSurvey.provenance.confidence).toBe('VERIFIED');
    expect(verifiedDossier.docsSurvey.mahabhumiRecord.isDigitallySigned).toBe(true);
    expect(verifiedDossier.docsSurvey.surveyGatNo).toBe('Gat No. 142/3B');
    expect(verifiedDossier.docsSurvey.ferfarEntries.length).toBeGreaterThan(0);
    expect(verifiedDossier.geotech.siteInvestigationProvenance.confidence).toBe('VERIFIED');
    expect(verifiedDossier.geotech.sbc).toContain('285 kN/m²');

    const brandedHtml = buildFeasibilityReportHtml(verifiedDossier, {
      mapSnapshotUrl: null,
      massingPreviewUrl: 'data:image/png;base64,isoFallback123',
      blueprintSvg: '<svg viewBox="0 0 100 100"><rect width="100" height="100"/></svg>',
      branding: { firmName: 'Crestline Land Advisory', preparedBy: 'A. Jagtap' }
    });
    expect(brandedHtml).toContain('Crestline Land Advisory');
    expect(brandedHtml).toContain('A. Jagtap');
    expect(brandedHtml).toContain('Annual IRR');
    expect(brandedHtml).toContain('data:image/png;base64,isoFallback123');
    expect(brandedHtml).toContain('3D Isometric Architectural Massing Projection');

    // Verify Bim3DMapLayer winter vs summer solstice shadow shift
    const layer = new Bim3DMapLayer({ centroid: [73.776, 18.559] });
    layer.scene = new THREE.Scene();
    layer.buildingGroup = new THREE.Group();
    layer.modelSize = new THREE.Vector3(60, 20, 40);
    layer.scaleXZ = 1;
    layer.scaleY = 1;
    layer.setSunTime(15, 'winter');
    const winterPts = Array.from(layer.shadowMesh.geometry.attributes.position.array);
    layer.setSunTime(15, 'summer');
    const summerPts = Array.from(layer.shadowMesh.geometry.attributes.position.array);
    expect(winterPts).not.toEqual(summerPts);

    // Verify per-layer BIM checkbox visibility API
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 1), new THREE.MeshLambertMaterial());
    wallMesh.userData = { ifcClass: 'IfcWall', defaultMat: wallMesh.material };
    const colMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1), new THREE.MeshLambertMaterial());
    colMesh.userData = { ifcClass: 'IfcColumn', defaultMat: colMesh.material };
    layer.modelBBox = new THREE.Box3();
    layer.meshes = [wallMesh, colMesh];

    layer.setLayerVisibility('IfcWall', false);
    expect(wallMesh.visible).toBe(false);
    expect(colMesh.visible).toBe(true);

    layer.setAllLayersVisible(true);
    expect(wallMesh.visible).toBe(true);
    expect(colMesh.visible).toBe(true);
  });

  it('resolves Hadapsar Survey 211 valuation cleanly (no land/flat rate inversion, live OSM schools/road/elevation integration)', () => {
    const hadapsarPlot = {
      points: [[73.950, 18.486], [73.952, 18.486], [73.952, 18.488], [73.950, 18.488]],
      areaSqFt: 57847,
      areaM2: 5374,
      perimeterM: 295,
      centroid: [73.951, 18.487]
    };

    const dossier = generateLandIntelligenceDossier(hadapsarPlot, {
      localityName: '', // intentionally empty: should resolve geographically via Hadapsar ASR sub-zone
      liveOsm: {
        success: true,
        count: 2,
        time: '23:05:00',
        items: [
          { k: 'school', n: 'The Lexicon School Hadapsar', lat: 18.4878, lng: 73.9512 },
          { k: 'school', n: 'VIBGYOR High Fursungi', lat: 18.4845, lng: 73.9535 }
        ]
      },
      liveOsmRoads: {
        success: true,
        primaryRoad: {
          name: 'Pune - Saswad Road',
          highwayClass: 'primary',
          inferredWidthM: 24,
          udcprBracketM: 24
        }
      },
      liveElevation: {
        success: true,
        elevationM: 582,
        slopePct: 1.4,
        source: 'Copernicus DEM'
      },
      verificationVault: {
        verifiedGatNo: 'Survey No. 211'
      }
    });

    // Sub-zone resolution & no Greater Pune Metro fallback
    expect(dossier.locality.name).not.toBe('Greater Pune Metro');
    expect(dossier.market.asrValuation.village).toContain('Hadapsar');

    // Bare land cost strictly below flat sale realization (fixes rate inversion bug)
    expect(dossier.costFeasibility.landRate).toBeLessThan(6000);
    expect(dossier.market.nearbyAvgFlatRatePsf).toBeGreaterThanOrEqual(7500);
    expect(dossier.costFeasibility.landRate).toBeLessThan(dossier.costFeasibility.saleRatePsf);

    // Live OSM school, live road bracket, live DEM elevation, and Vault Survey No. 211
    expect(dossier.docsSurvey.surveyGatNo).toBe('Survey No. 211');
    expect(dossier.market.amenities.school.nearest.name).toContain('Lexicon');
    expect(dossier.market.amenities.school.nearest.distanceKm).toBeLessThanOrEqual(0.5);
    expect(dossier.market.amenities.school.gap).toBe(false);
    expect(dossier.tpZoning.roadWidthM).toBe(24);
    expect(dossier.tpZoning.roadWidthSource).toContain('Pune - Saswad Road');
    expect(dossier.geotech.groundElevationM).toBe(582);
    expect(dossier.geotech.slopeGradient).toContain('1.4%');
  });

  it('rejects unuploaded zone certifications, extracts pune.json psf_now comps with cluster filtering, and preserves AAI ground elevation', () => {
    // 1. Fake boolean override cannot fabricate a certified Zone Certificate
    const unverifiedZone = simulatePmrdaZoneCertificate({ planningAuthority: 'PMC' }, true);
    expect(unverifiedZone.isCertified).toBe(false);
    expect(unverifiedZone.verificationCode).toBeNull();
    expect(unverifiedZone.provenance.confidence).toBe('INFERRED');

    // Uploaded Zone Certificate file in Vault genuinely marks Verified
    const uploadedZone = simulatePmrdaZoneCertificate({
      planningAuthority: 'PMC',
      zoneCertFileName: 'pmc_zone_cert_211.pdf'
    });
    expect(uploadedZone.isCertified).toBe(true);
    expect(uploadedZone.verificationCode).toBe('pmc_zone_cert_211.pdf');
    expect(uploadedZone.provenance.confidence).toBe('VERIFIED');

    // 2. Real pune.json format uses psf_now & filters mis-geocoded wrong-cluster outliers
    const rawPuneSocieties = [
      { name: 'Kumar Park Infinia', locality: 'Fursungi', lat: 18.484, lng: 73.953, psf_now: 8522, rera_id: 'P52100000084' },
      { name: 'F5 Green County', locality: 'Fursungi', lat: 18.485, lng: 73.956, psf_now: 8595, rera_id: 'P52100004407' },
      { name: 'Sigma Centuria Phase II', locality: 'Hadapsar', lat: 18.491, lng: 73.949, psf_now: 4259, rera_id: 'PR1260002502599' },
      { name: 'Bad Geocode Baner Society', locality: 'Baner', lat: 18.487, lng: 73.951, psf_now: 14900, rera_id: null }
    ];

    const um = calculateUnitMixAndParking({
      saleableAreaSqFt: 120000,
      grossBuaSqFt: 150000,
      nearbySocieties: rawPuneSocieties,
      coordLat: 18.487,
      coordLng: 73.951
    });
    expect(um.nearbyComps).toHaveLength(3);
    expect(um.nearbyComps.some(c => c.name.includes('Baner'))).toBe(false);
    expect(um.medianCompPsf).toBe(8522);

    // 3. Full dossier exposes nearbyComps on Market + live groundElevationM on legalPermits.aaiAirport
    const dossier = generateLandIntelligenceDossier({
      points: [[73.950, 18.486], [73.952, 18.486], [73.952, 18.488], [73.950, 18.488]],
      areaSqFt: 57847,
      areaM2: 5374,
      centroid: [73.951, 18.487]
    }, {
      nearbySocieties: rawPuneSocieties,
      liveElevation: { success: true, elevationM: 597, slopePct: 1.2, source: 'Copernicus DEM' },
      reverseGeo: { success: true, suburb: 'Hadapsar', taluka: 'Haveli', road: 'Pune Saswad Road', highwayType: 'secondary' },
      verificationVault: { zoneCertFileName: 'pmc_zone_cert_211.pdf' }
    });

    expect(dossier.tpZoning.pmrdaCertificate.isCertified).toBe(true);
    expect(dossier.tpZoning.roadWidthSource).toContain('Pune Saswad Road');
    expect(dossier.market.nearbyComps).toHaveLength(3);
    expect(dossier.market.medianCompPsf).toBe(8522);
    expect(dossier.legalPermits.aaiAirport.groundElevationM).toBe(597);
    expect(dossier.docsSurvey.village).toBe('Hadapsar');
  });

  it('parses Nominatim POI items, maps highway classes to UDCPR road brackets, and updates CapEx/ROI on landRatePerSqFtOverride', () => {
    const schoolItems = parseNominatimPoisToItems(18.487, 73.951, 'school', [
      { osm_id: 101, name: 'Little Flowers English Medium School CBSE', lat: '18.494', lon: '73.944', display_name: 'Little Flowers, Pune' }
    ]);
    expect(schoolItems).toHaveLength(1);
    expect(schoolItems[0].category).toBe('school');
    expect(schoolItems[0].dKm).toBeGreaterThan(0.5);
    expect(schoolItems[0].dKm).toBeLessThan(2.0);

    expect(classifyHighwayWidthM('primary')).toBe(24);
    expect(classifyHighwayWidthM('secondary')).toBe(18);
    expect(classifyHighwayWidthM('residential')).toBe(9);

    const plotData = {
      points: [[73.950, 18.486], [73.952, 18.486], [73.952, 18.488], [73.950, 18.488]],
      areaSqFt: 57847,
      areaM2: 5374,
      centroid: [73.951, 18.487]
    };
    const lowLand = generateLandIntelligenceDossier(plotData, { landRatePerSqFtOverride: 3000 });
    const highLand = generateLandIntelligenceDossier(plotData, { landRatePerSqFtOverride: 7000 });
    expect(lowLand.costFeasibility.landRate).toBe(3000);
    expect(highLand.costFeasibility.landRate).toBe(7000);
    expect(highLand.costFeasibility.totalDevelopmentCapEx).toBeGreaterThan(lowLand.costFeasibility.totalDevelopmentCapEx);
    expect(highLand.costFeasibility.roiPercent).toBeLessThan(lowLand.costFeasibility.roiPercent);
  });

  it('filters ongoing construction projects strictly to real MahaRERA-registered active sites with valid suburb coordinates', () => {
    const mockSocieties = [
      { id: 'uc1', name: 'Malpani Unicus', locality: 'Fursungi', status: 'Under Construction', kind: 'apartment', possession: '2028', rera_id: 'PM1260002500799', acres: 4, towers: 3, units: 280, config_text: '2, 3 BHK', price_min: 7500000, price_max: 11200000, brochure_url: 'https://example.com/b.pdf', url: 'https://example.com/p', lat: 18.4795, lng: 73.9550, psf_now: 7900 },
      { id: 'uc2', name: 'Geras Island of Joy', locality: 'Wagholi', status: 'Ongoing', possession: '2028', rera_id: 'P52100052259', lat: 18.5432, lng: 73.9735 },
      { id: 'rtm', name: 'Completed Society', locality: 'Baner', status: 'Ready To Move', possession: '2022', rera_id: 'P52100000100', lat: 18.559, lng: 73.776 },
      { id: 'norera', name: 'Unregistered Plot Site', locality: 'Hadapsar', status: 'Under Construction', possession: '2027', rera_id: null, lat: 18.490, lng: 73.940 },
      { id: 'badgeo', name: 'Kings County', locality: 'Wakad', status: 'Under Construction', possession: '2027', rera_id: 'P52100055635', lat: 18.4855, lng: 73.9571 }, // Wakad mis-geocoded in Hadapsar
      { id: 'stale', name: 'Old 2022 Possession', locality: 'Baner', status: 'Under Construction', possession: '2022', rera_id: 'P52100000999', lat: 18.560, lng: 73.778 }
    ];

    expect(isValidPuneSuburbPin(mockSocieties[0])).toBe(true);
    expect(isValidPuneSuburbPin(mockSocieties[4])).toBe(false);

    const active = filterOngoingConstructionProjects(mockSocieties);
    expect(active).toHaveLength(2);
    expect(active.map(x => x.id)).toEqual(['uc1', 'uc2']);
    expect(active[0].reraId).toBe('PM1260002500799');
    expect(active[0].acres).toBe(4);
    expect(active[0].towers).toBe(3);
    expect(active[0].units).toBe(280);
    expect(active[0].configText).toBe('2, 3 BHK');
    expect(active[0].priceMin).toBe(7500000);
    expect(active[0].brochureUrl).toBe('https://example.com/b.pdf');
  });

  it('detects Pune Cantonments (Non-UDCPR), triggers MoD 500m >4F Defence NOC, validates ULPIN/restricted tenure, and sizes RWH tanks', () => {
    // 1. Pune Cantonment / Camp polygon exclusion
    const canttRes = evaluateCantonmentAndDefence(73.885, 18.512, 10);
    expect(canttRes.isCantonment).toBe(true);
    expect(canttRes.udcprApplicable).toBe(false);
    expect(canttRes.boardName).toContain('Pune Cantonment Board');

    // 2. Non-cantonment HEMRL Pashan 500m Defence Buffer (>4 storeys triggers Station Commander NOC)
    const defHigh = evaluateCantonmentAndDefence(73.7935, 18.535, 8);
    expect(defHigh.isCantonment).toBe(false);
    expect(defHigh.in500mZone).toBe(true);
    expect(defHigh.requiresDefenceNoc).toBe(true);

    const defLow = evaluateCantonmentAndDefence(73.7935, 18.535, 4);
    expect(defLow.requiresDefenceNoc).toBe(false);

    // 3. Vault ULPIN + Restricted Tenure Class II/Inam handling + Indicative Fallback & RWH metrics in Dossier
    const dossier = generateLandIntelligenceDossier({
      areaSqM: 4000,
      areaSqFt: 43056,
      centroid: [73.885, 18.512],
      isFallbackRect: true
    }, {
      verificationVault: {
        verifiedGatNo: 'CTS 102',
        ulpinBhuAadhaar: '27251234567890',
        tenureClass: 'inam_devasthan',
        saatBaaraFileName: '712.pdf',
      }
    });

    expect(dossier.tpZoning.udcprApplicable).toBe(false);
    expect(dossier.tpZoning.planningAuthority).toContain('Cantonment');
    expect(dossier.tpZoning.roadWidthConfirmed).toBe(false);
    expect(dossier.metrics.isFallbackRect).toBe(true);
    expect(dossier.docsSurvey.ulpinValid).toBe(true);
    expect(dossier.docsSurvey.isRestrictedTenure).toBe(true);
    expect(dossier.docsSurvey.vaultStatus.hasTenancy).toBe(false);
    expect(dossier.geotech.rwhMetrics.rwhTankCapacityLiters).toBeGreaterThanOrEqual(15000);
    expect(OFFICIAL_PORTAL_LINKS.digitalSatbara).toContain('digitalsatbara');
    expect(OFFICIAL_PORTAL_LINKS.pmrdaGis).toContain('gis.pmrda.gov.in');

    // 4. Direct RWH & stormwater math
    const rwh = computeRainfallAndRwhMetrics({ annualRainfallMm: 800, maxDailyRainMm: 100, roofAreaSqM: 1000, plotAreaSqM: 3000 });
    expect(rwh.rwhTankCapacityLiters).toBe(68000);
    expect(rwh.stormRunoffLps).toBeGreaterThan(20);
  });
});
