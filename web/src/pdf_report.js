/**
 * Developer-Grade 15-Section Feasibility Report (Print-to-PDF Engine)
 * Renders an exact, reconciled, traceable PDF report matching live Land Intelligence calculations.
 */

function fmtCr(val) {
  return `₹${(val / 1e7).toFixed(2)} Cr`;
}

function fmtSqFt(val) {
  return `${Math.round(val || 0).toLocaleString()} sq ft`;
}

function confTag(prov) {
  if (!prov) return '<span class="tag tag-est">Estimated</span>';
  const label = prov.confidenceLabel || prov.confidence || 'Sourced';
  const color = prov.color || '#2563eb';
  return `<span class="tag" style="color:${color};border-color:${color};background:${prov.bg || 'rgba(37,99,235,0.08)'}">${label}</span>`;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export function buildFeasibilityReportHtml(dossier, { mapSnapshotUrl = null, massingPreviewUrl = null, blueprintSvg = '', hideInnerToolbar = false, branding = null } = {}) {
  const m = dossier.metrics;
  const tp = dossier.tpZoning;
  const doc = dossier.docsSurvey;
  const geo = dossier.geotech;
  const mkt = dossier.market;
  const leg = dossier.legalPermits;
  const cst = dossier.costFeasibility;
  const dsg = dossier.design;
  const generatedDate = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  const nr = tp.futureRoads?.nearestRoad;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Sytewise Feasibility Report — ${dossier.locality.name} (${doc.surveyGatNo})</title>
  <style>
    :root {
      --plot-blueprint-bg: #f8fafc;
      --plot-blueprint-grid: rgba(15, 23, 42, 0.06);
      --plot-blueprint-text: #0f172a;
      --plot-gold: #b45309;
      --plot-cyan: #0284c7;
      --plot-cyan-bg: rgba(2, 132, 199, 0.12);
      --plot-green: #15803d;
      --plot-green-bg: rgba(22, 163, 74, 0.16);
      --muted: #64748b;
    }
    @page { size: A4; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: #0f172a;
      background: #fff;
      margin: 0;
      padding: 20px;
      font-size: 11px;
      line-height: 1.48;
    }
    .no-print {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #0f172a;
      color: #f8fafc;
      padding: 12px 18px;
      border-radius: 8px;
      margin-bottom: 18px;
    }
    .no-print button {
      background: #f59e0b;
      color: #0f172a;
      border: none;
      padding: 8px 16px;
      border-radius: 6px;
      font-weight: 700;
      cursor: pointer;
      font-size: 12px;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
      .section { page-break-inside: avoid; }
      .page-break { page-break-before: always; }
    }
    .cover-hdr {
      border-bottom: 3px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .cover-hdr h1 { margin: 0 0 4px 0; font-size: 20px; color: #0f172a; }
    .cover-hdr .sub { font-size: 11.5px; color: #475569; }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      margin-bottom: 16px;
    }
    .kpi {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .kpi .lbl { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi .val { font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 2px; }
    .kpi .meta { font-size: 9px; color: #475569; margin-top: 2px; }
    .section {
      margin-bottom: 16px;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 12px;
    }
    .sec-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6px;
      margin-bottom: 8px;
    }
    .sec-hdr h2 {
      margin: 0;
      font-size: 12.5px;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th, td {
      padding: 5px 7px;
      border-bottom: 1px solid #e2e8f0;
      text-align: left;
      font-size: 10.5px;
      vertical-align: top;
    }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .r { text-align: right; }
    .tot-row td { background: #f8fafc; font-weight: 800; border-top: 1.5px solid #0f172a; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .tag {
      display: inline-block;
      font-size: 9px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 10px;
      border: 1px solid #94a3b8;
      text-transform: uppercase;
    }
    .warn-box {
      background: #fffbeb;
      border-left: 3px solid #f59e0b;
      padding: 7px 10px;
      font-size: 10px;
      margin-top: 6px;
      color: #78350f;
    }
    .pending-box {
      background: #fef2f2;
      border-left: 3px solid #dc2626;
      padding: 7px 10px;
      font-size: 10px;
      margin-top: 6px;
      color: #7f1d1d;
    }
    .visual-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px;
      background: #f8fafc;
      text-align: center;
    }
    .visual-box img {
      max-width: 100%;
      max-height: 220px;
      border-radius: 4px;
      object-fit: cover;
    }
    .formula { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9.5px; color: #475569; }
    ul { margin: 4px 0 0 16px; padding: 0; }
    li { margin-bottom: 3px; font-size: 10px; }
  </style>
</head>
<body>
  ${hideInnerToolbar ? '' : `<div class="no-print">
    <div>
      <b>Sytewise Feasibility Report</b> · Ready for Export (${generatedDate})
    </div>
    <button onclick="window.print()">🖨️ Save / Download as PDF</button>
  </div>`}

  <!-- Header -->
  <div class="cover-hdr">
    <div style="display:flex;align-items:center;gap:12px;">
      ${branding?.logoDataUrl ? `<img src="${branding.logoDataUrl}" alt="Firm Logo" style="height:44px;max-width:110px;object-fit:contain;border-radius:4px;" />` : ''}
      <div>
        ${branding?.firmName ? `<div style="font-size:11px;font-weight:800;color:#b45309;text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(branding.firmName)}</div>` : ''}
        <h1>Sytewise Land Feasibility Report</h1>
        <div class="sub">
          <b>${dossier.locality.name}</b> · ${doc.village}, Taluka ${doc.taluka}, ${doc.district || 'Pune'} · ${doc.surveyGatNo}${doc.isSurveyEntered ? ` (${doc.ctsNo})` : ''}
        </div>
      </div>
    </div>
    <div style="text-align:right;">
      <div style="font-weight:700;">Analysis Date: ${generatedDate}</div>
      <div style="font-size:10px;color:#64748b;">Authority: ${tp.planningAuthority}</div>
      ${branding?.preparedBy ? `<div style="font-size:10px;color:#334155;">Prepared by: <b>${escapeHtml(branding.preparedBy)}</b></div>` : ''}
    </div>
  </div>

  <!-- Executive KPI Strip -->
  <div class="kpi-strip">
    <div class="kpi">
      <div class="lbl">Plot Area</div>
      <div class="val">${m.areaSqFt.toLocaleString()} sq ft</div>
      <div class="meta">${m.areaSqM.toLocaleString()} m² · ${m.areaGuntha} Guntha</div>
    </div>
    <div class="kpi">
      <div class="lbl">Constructible Gross BUA</div>
      <div class="val">${fmtSqFt(cst.grossBuaSqFt)}</div>
      <div class="meta">${fmtSqFt(cst.chargeableFsiAreaSqFt)} FSI + ${fmtSqFt(cst.ancillaryAreaSqFt)} Ancillary</div>
    </div>
    <div class="kpi">
      <div class="lbl">Net Saleable Area</div>
      <div class="val">${fmtSqFt(cst.saleableAreaSqFt)}</div>
      <div class="meta">${Math.round(cst.saleableEfficiency * 100)}% of Gross BUA (${cst.propertyUse})</div>
    </div>
    <div class="kpi">
      <div class="lbl">Total Development CapEx</div>
      <div class="val">${fmtCr(cst.totalDevelopmentCapEx)}</div>
      <div class="meta">${cst.dealModel.toUpperCase()} Model · Reconciled</div>
    </div>
    <div class="kpi">
      <div class="lbl">Net Profit & Project ROI</div>
      <div class="val" style="color:${cst.projectedProfit >= 0 ? '#15803d' : '#b91c1c'};">${fmtCr(cst.projectedProfit)}</div>
      <div class="meta">ROI: ${cst.roiPercent}% · Equity RoE: ${cst.equityRoiPercent}%</div>
    </div>
  </div>

  <!-- 1 & 2. Plot Identification & Boundary Geometry -->
  <div class="grid-2">
    <div class="section">
      <div class="sec-hdr">
        <h2>1. Plot Identification & Location</h2>
        ${confTag(doc.titleProvenance)}
      </div>
      <table>
        <tr><td>Micro-market / Locality</td><td><b>${dossier.locality.name}</b></td></tr>
        <tr><td>Village / Taluka / District</td><td>${doc.village} / ${doc.taluka} / Pune</td></tr>
        <tr><td>Survey / Gat No. &amp; ULPIN</td><td>${doc.surveyGatNo}${doc.isSurveyEntered ? ` · ${doc.ctsNo}` : ''}${doc.ulpinBhuAadhaar ? ` · ULPIN: <b>${doc.ulpinBhuAadhaar}</b>` : ''}</td></tr>
        <tr><td>7/12 Tenure / Occupant Class</td><td>${doc.saatBaaraExtract.bhogvatdarClass}</td></tr>
        <tr><td>Centroid Coordinates</td><td>${(m.centroid?.[1] || 18.52).toFixed(5)}°N, ${(m.centroid?.[0] || 73.85).toFixed(5)}°E</td></tr>
        <tr><td>Planning Authority</td><td>${tp.planningAuthority}</td></tr>
      </table>
    </div>
    <div class="section">
      <div class="sec-hdr">
        <h2>2. Plot Area & Boundary Geometry</h2>
        ${confTag(tp.udcprProvenance)}
      </div>
      <table>
        <tr><td>Gross Plot Area (sq ft / m²)</td><td><b>${m.areaSqFt.toLocaleString()} sq ft</b> (${m.areaSqM.toLocaleString()} m²)</td></tr>
        <tr><td>Traditional Units</td><td>${m.areaGuntha} Guntha · ${m.areaAcres} Acres</td></tr>
        <tr><td>Perimeter & Vertices</td><td>${m.perimeterM} m (${m.perimeterFt} ft) · ${m.verticesCount || 4} corners</td></tr>
        <tr><td>10% Mandatory ROS</td><td>${tp.rosRequiredSqFt > 0 ? `${tp.rosRequiredSqFt.toLocaleString()} sq ft (Reserved Open Space)` : 'Exempt (< 2,000 m²)'}</td></tr>
        <tr><td>Max Ground Coverage (45%)</td><td>${tp.maxGroundCoverageSqFt.toLocaleString()} sq ft</td></tr>
      </table>
    </div>
  </div>

  ${tp.cantonmentAndDefence?.isCantonment || tp.cantonmentAndDefence?.requiresDefenceNoc || m.isFallbackRect ? `
    <div class="pending-box" style="margin-bottom:10px;">
      ${tp.cantonmentAndDefence?.isCantonment ? `<div><b>CRITICAL JURISDICTION NOTICE:</b> ${tp.cantonmentAndDefence.triggerRule}</div>` : ''}
      ${!tp.cantonmentAndDefence?.isCantonment && tp.cantonmentAndDefence?.requiresDefenceNoc ? `<div><b>MoD DEFENCE NOC TRIGGERED:</b> ${tp.cantonmentAndDefence.triggerRule}</div>` : ''}
      ${m.isFallbackRect ? `<div><b>INDICATIVE RECTANGLE PLACEHOLDER:</b> Polygon derived from fallback 72m×56m box; re-trace exact corners or import DXF / e-Mojani before investment commitment.</div>` : ''}
    </div>
  ` : ''}

  <!-- 3 & 4. TP Zoning & FSI / BUA Reconciliation -->
  <div class="section">
    <div class="sec-hdr">
      <h2>3 & 4. TP & Zoning Analysis + Permissible FSI & BUA Reconciliation</h2>
      ${confTag(tp.udcprProvenance)}
    </div>
    <div class="grid-2">
      <table>
        <tr><td>Development Plan Zone</td><td><b>${tp.dpZone}</b> (${tp.pmrdaCertificate?.isCertified ? 'Zone Certified' : 'Regional Plan Inferred'})</td></tr>
        <tr><td>Abutting Road Width</td><td><b>${tp.roadWidthM} m</b> (${Math.round(tp.roadWidthM * 3.28)} ft) · <b>${tp.roadWidthConfirmed ? 'Confirmed' : 'OSM Inferred'}</b>${tp.roadWidthSource ? ` <small style="color:#64748b;">(${tp.roadWidthSource})</small>` : ''}</td></tr>
        <tr><td>Governing Clause</td><td>${tp.udcprClause}</td></tr>
        <tr><td>Max Height & Storeys</td><td><b>${tp.maxHeightM} m</b> (${tp.maxFloors} Storeys @ ${tp.propertyUse === 'commercial' ? '3.6m' : '3.0m'}/floor)</td></tr>
        <tr><td>Metro TOD Status</td><td>${tp.isTodZone ? `Inside 500m TOD Corridor (${tp.todBufferMeters}m) — Max FSI ${tp.todMaxFsi.toFixed(2)}` : `Outside 500m TOD Buffer (${tp.todBufferMeters}m)`}</td></tr>
      </table>
      <table>
        <tr><th>Component</th><th class="r">Factor</th><th>Formula</th><th class="r">Area (sq ft)</th></tr>
        <tr><td>Base FSI</td><td class="r">${tp.baseFsi.toFixed(2)}</td><td class="formula">Plot × ${tp.baseFsi.toFixed(2)}</td><td class="r">${tp.baseFsiAreaSqFt.toLocaleString()}</td></tr>
        <tr><td>Premium FSI (50% ASR)</td><td class="r">${tp.premiumFsi.toFixed(2)}</td><td class="formula">Plot × ${tp.premiumFsi.toFixed(2)}</td><td class="r">${tp.premiumFsiAreaSqFt.toLocaleString()}</td></tr>
        <tr><td>TDR Permissible</td><td class="r">${tp.tdrFsi.toFixed(2)}</td><td class="formula">Plot × ${tp.tdrFsi.toFixed(2)}</td><td class="r">${tp.tdrFsiAreaSqFt.toLocaleString()}</td></tr>
        ${tp.todBonusFsi > 0 ? `<tr><td>TOD Incentive Bonus</td><td class="r">${tp.todBonusFsi.toFixed(2)}</td><td class="formula">Clause 11.2</td><td class="r">${tp.todBonusAreaSqFt.toLocaleString()}</td></tr>` : ''}
        <tr class="tot-row"><td>Chargeable FSI Subtotal</td><td class="r">${tp.totalAchievableFsi.toFixed(2)}</td><td class="formula">Sum of FSI</td><td class="r">${tp.chargeableFsiAreaSqFt.toLocaleString()}</td></tr>
        <tr><td>+ Non-FSI Ancillary (Reg 6.8)</td><td class="r">+${tp.ancillaryFsiPercent}%</td><td class="formula">FSI × 0.${tp.ancillaryFsiPercent}</td><td class="r">+${tp.ancillaryAreaSqFt.toLocaleString()}</td></tr>
        <tr class="tot-row"><td>Total Constructible Gross BUA</td><td class="r">${tp.potentialGrossFsi.toFixed(2)}</td><td class="formula">FSI + Ancillary</td><td class="r">${tp.grossPermissibleBuaSqFt.toLocaleString()}</td></tr>
        <tr><td>Net Saleable Area (${Math.round(tp.saleableEfficiency * 100)}%)</td><td class="r">—</td><td class="formula">Excludes cores/ducts</td><td class="r"><b>${tp.saleableAreaSqFt.toLocaleString()}</b></td></tr>
      </table>
    </div>
  </div>

  <!-- 5 & 6. Setbacks, Future Roads & Visuals -->
  <div class="section">
    <div class="sec-hdr">
      <h2>5 & 6. Setbacks, Future Road Constraints & 3D / Blueprint Visualization</h2>
      ${confTag(tp.provenance)}
    </div>
    <div class="grid-2">
      <div>
        <table>
          <tr><td>Mandatory Setbacks</td><td>Front: <b>${tp.frontSetbackM} m</b> · Sides: <b>${tp.sideRearSetbackM} m</b> · Rear: <b>${tp.sideRearSetbackM} m</b></td></tr>
          <tr><td>Fire Tender Access</td><td>6.0 m clear turning corridor (&gt;15m height)</td></tr>
          <tr><td>Flood Blue Line Check</td><td>${tp.planningGis?.afflictedFloodLine ? `${tp.planningGis.afflictedFloodLine.name} (${tp.planningGis.afflictedFloodLine.distanceMeters}m)` : 'Outside immediate 80m flood buffer'}</td></tr>
          <tr><td>Nearest Planned DP Road</td><td>${nr ? `${nr.name} (${nr.sanctionedWidthM}m ROW, ${nr.distanceMeters}m away)` : 'None within 800m'}</td></tr>
          <tr><td>Required Future Road Buffer</td><td>${nr ? `${nr.buildingLineSetbackM}m Building Line + ${nr.controlLineSetbackM}m Control Line` : 'Standard setbacks'}</td></tr>
          <tr><td>3D Model Precision</td><td>${dsg.modelPrecisionLabel} (${cst.activeFloors} Storeys active)</td></tr>
        </table>
      </div>
      <div class="visual-box" style="display:flex;flex-direction:column;gap:8px;justify-content:center;">
        ${mapSnapshotUrl
          ? `<div><img src="${mapSnapshotUrl}" alt="3D Plot Massing Snapshot" /><div style="font-size:9px;color:#64748b;margin-top:3px;">Live Satellite Map & 3D BIM Massing Projection</div></div>`
          : (massingPreviewUrl
              ? `<div><img src="${massingPreviewUrl}" alt="3D Isometric Building Massing" /><div style="font-size:9px;color:#64748b;margin-top:3px;">3D Isometric Architectural Massing Projection (${cst.activeFloors} Storeys)</div></div>`
              : '')}
        ${blueprintSvg ? `<div>${blueprintSvg}<div style="font-size:9px;color:#64748b;margin-top:2px;">UDCPR 2020 Setbacks & Buildable Envelope Blueprint</div></div>` : ''}
      </div>
    </div>
  </div>

  <div class="page-break"></div>

  <!-- 7 & 8. Geotech & Market Intelligence -->
  <div class="grid-2">
    <div class="section">
      <div class="sec-hdr">
        <h2>7. Geotech & Terrain Assessment</h2>
        ${confTag(geo.provenance)}
      </div>
      <table>
        <tr><td>Subsoil Strata Baseline</td><td>${geo.strata}</td></tr>
        <tr><td>Safe Bearing Capacity (Est.)</td><td><b>${geo.sbc}</b></td></tr>
        <tr><td>Groundwater &amp; CGWB Swing</td><td>${geo.waterTableDepth}</td></tr>
        <tr><td>Seismic Zone (IS 1893)</td><td>${geo.seismicZone}</td></tr>
        <tr><td>Flood Risk Assessment</td><td>${geo.floodRiskAssessment}</td></tr>
        <tr><td>Site Elevation, Slope &amp; Cut/Fill</td><td>${geo.slopeGradient}</td></tr>
        ${geo.rwhMetrics ? `<tr><td>Rainfall &amp; UDCPR RWH Tank</td><td>${geo.rwhMetrics.annualRainfallMm} mm/yr (Peak ${geo.rwhMetrics.maxDailyRainMm} mm/d) · <b>${geo.rwhMetrics.rwhTankCapacityLiters.toLocaleString()} L RWH</b> (${geo.rwhMetrics.stormRunoffLps} L/s storm)</td></tr>` : ''}
      </table>
      <div class="pending-box">
        <b>Pending Site Investigation:</b> ${geo.missingInfo}
      </div>
    </div>
    <div class="section">
      <div class="sec-hdr">
        <h2>8. Market Intelligence (ASR vs Estimates)</h2>
        ${confTag(mkt.marketRateProvenance)}
      </div>
      <table>
        <tr><td>Official IGR Open Land ASR ${confTag(mkt.provenance)}</td><td class="r"><b>₹${mkt.readyReckonerRateSqM.toLocaleString()}/m²</b> (₹${mkt.readyReckonerRateSqFt.toLocaleString()}/ft²) <small style="color:#64748b;">(FY 2026–27 · Refresh 1 Apr)</small></td></tr>
        <tr><td>Official ASR Land Valuation</td><td class="r"><b>${fmtCr(mkt.asrLandValuation)}</b></td></tr>
        <tr><td>Est. Market Bare Land Rate</td><td class="r">₹${mkt.marketLandRatePsf.toLocaleString()}/ft² (${fmtCr(mkt.estimatedLandValuation)})</td></tr>
        <tr><td>Residential Sale / Rent Est.</td><td class="r">₹${mkt.nearbyAvgFlatRatePsf.toLocaleString()}/ft² · ${mkt.rentalYield} yield</td></tr>
        <tr><td>Commercial Sale / Rent Est.</td><td class="r">₹${mkt.nearbyCommercialRatePsf.toLocaleString()}/ft² · ${mkt.commercialRentalYield} yield</td></tr>
        <tr><td>Nearest School / Hospital</td><td class="r">${mkt.amenities?.school?.nearest ? `${mkt.amenities.school.nearest.name} (${mkt.amenities.school.nearest.distanceKm} km)` : '—'} · ${mkt.liveOsm ? 'Live OSM' : 'Baseline'}</td></tr>
      </table>
      <div class="warn-box">
        Market rates, rental yields, and absorption periods are micro-market estimates — not guaranteed sale prices.
      </div>
    </div>
  </div>

  <!-- 9. Legal & Statutory Checklist -->
  <div class="section">
    <div class="sec-hdr">
      <h2>9. Legal & Permit Checklist (Mandatory vs Conditional)</h2>
      ${confTag(leg.checklistProvenance)}
    </div>
    <div class="grid-2">
      <table>
        <tr><th>Mandatory Approvals</th><th>Status</th></tr>
        ${(leg.mandatoryApprovals || []).map(a => `<tr><td>${a.name}</td><td><b>${a.status}</b></td></tr>`).join('')}
      </table>
      <table>
        <tr><th>Conditional Clearances</th><th>Applicability</th></tr>
        ${(leg.conditionalApprovals || []).map(a => `<tr><td>${a.name}</td><td><b>${a.status}</b></td></tr>`).join('')}
      </table>
    </div>
    <div class="pending-box">
      <b>Pending Title & Survey Documents:</b> ${(doc.missingDocuments || []).join(' · ')}
    </div>
  </div>

  <!-- 10, 11 & 12. Reconciled Cost BOQ, Revenue & Financial Feasibility -->
  <div class="section">
    <div class="sec-hdr">
      <h2>10, 11 & 12. Reconciled Cost & BOQ, Revenue, Profitability & ROI</h2>
      ${confTag(cst.provenance)}
    </div>
    <div class="grid-2">
      <div>
        <table>
          <tr><th>CapEx Pillar</th><th>Calculation Formula</th><th class="r">Amount</th></tr>
          <tr><td>1. Land Acquisition</td><td class="formula">${cst.formulas.land}</td><td class="r">${fmtCr(cst.landAcquisitionCapEx)}</td></tr>
          <tr><td>2. Stamp Duty & Reg.</td><td class="formula">${cst.formulas.stampDuty}</td><td class="r">${fmtCr(cst.stampDutyCapEx)}</td></tr>
          <tr><td>3. Direct Construction Core</td><td class="formula">${cst.formulas.construction}</td><td class="r"><b>${fmtCr(cst.directConstructionCost)}</b></td></tr>
          <tr><td style="padding-left:16px;">↳ RCC Structural Core (45%)</td><td class="formula">₹${cst.rccCivilCoreRate}/ft²</td><td class="r">${fmtCr(cst.rccCivilCore)}</td></tr>
          <tr><td style="padding-left:16px;">↳ MEP Systems (15%)</td><td class="formula">₹${cst.mepRate}/ft²</td><td class="r">${fmtCr(cst.mep)}</td></tr>
          <tr><td style="padding-left:16px;">↳ Finishes & Façade (22%)</td><td class="formula">₹${cst.finishesFacadeRate}/ft²</td><td class="r">${fmtCr(cst.finishesFacade)}</td></tr>
          <tr><td style="padding-left:16px;">↳ External Dev & Prelims (18%)</td><td class="formula">₹${cst.externalDevRate}/ft²</td><td class="r">${fmtCr(cst.externalDevPrelims)}</td></tr>
          <tr><td>4. Statutory TDR & Premiums</td><td class="formula">${cst.formulas.statutory}</td><td class="r">${fmtCr(cst.statutoryPMCPremiums)}</td></tr>
          <tr><td>5. Architect Fees & Contingency</td><td class="formula">${cst.formulas.softContingency}</td><td class="r">${fmtCr(cst.contingenciesArchitecture)}</td></tr>
          <tr class="tot-row"><td colspan="2">TOTAL DEVELOPMENT CAPEX (Exact Sum of 1–5)</td><td class="r">${fmtCr(cst.totalDevelopmentCapEx)}</td></tr>
        </table>
      </div>
      <div>
        <table>
          <tr><th>Revenue & Returns Metric</th><th>Formula / Basis</th><th class="r">Value</th></tr>
          <tr><td>Gross Constructed BUA</td><td class="formula">${cst.activeFloors} Storeys · FSI Util: ${cst.fsiUtilizationPct}%</td><td class="r">${fmtSqFt(cst.grossBuaSqFt)}</td></tr>
          <tr><td>Developer Saleable Area</td><td class="formula">${Math.round(cst.saleableEfficiency * 100)}% Efficiency (${cst.dealModel})</td><td class="r"><b>${fmtSqFt(cst.developerSaleableSqFt)}</b></td></tr>
          <tr><td>Weighted Avg. Selling Rate</td><td class="formula">${cst.propertyUse} typology</td><td class="r">₹${cst.saleRatePsf.toLocaleString()}/ft²</td></tr>
          <tr class="tot-row"><td>Projected Developer Revenue</td><td class="formula">${cst.formulas.revenue}</td><td class="r">${fmtCr(cst.projectedRevenue)}</td></tr>
          <tr><td>Gross Operating Profit</td><td class="formula">Revenue − (Land + Hard + Statutory)</td><td class="r">${fmtCr(cst.grossProfit)}</td></tr>
          <tr class="tot-row"><td>Net Project Profit</td><td class="formula">Revenue − Total CapEx</td><td class="r" style="color:${cst.projectedProfit >= 0 ? '#15803d' : '#b91c1c'};">${fmtCr(cst.projectedProfit)}</td></tr>
          <tr><td>Net Profit Margin</td><td class="formula">Net Profit ÷ Revenue</td><td class="r"><b>${cst.profitMarginPercent}%</b></td></tr>
          <tr><td>Project ROI (Unlevered)</td><td class="formula">Net Profit ÷ Total CapEx</td><td class="r"><b>${cst.roiPercent}%</b></td></tr>
          <tr><td>Est. Return on Equity (45% Eq.)</td><td class="formula">Net Profit ÷ ${fmtCr(cst.equityContribution)} Equity</td><td class="r"><b>${cst.equityRoiPercent}%</b> (3-Yr IRR: ${cst.irr3YrPercent}%)</td></tr>
          ${cst.cashflow ? `<tr><td>Quarterly S-Curve Peak Outlay</td><td class="formula">Break-Even: ${cst.cashflow.breakEvenQuarter} · Annual IRR</td><td class="r"><b>${fmtCr(cst.cashflow.peakCapitalNeeded)}</b> (${cst.cashflow.cashflowIrrPercent}% IRR)</td></tr>` : ''}
        </table>
        ${dsg.unitMixSummary ? `<div style="margin-top:6px;font-size:10px;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;padding:6px 8px;border-radius:5px;">
          <b>Recommended Program & UDCPR Parking:</b> ${dsg.unitMixSummary.counts.units1Bhk} × 1 BHK · ${dsg.unitMixSummary.counts.units2Bhk} × 2 BHK · ${dsg.unitMixSummary.counts.units3Bhk} × 3 BHK · ${dsg.unitMixSummary.counts.unitsComm} Comm/Retail (${dsg.unitMixSummary.counts.totalUnits} units) · <b>${dsg.unitMixSummary.parking.requiredCarBays} ECS Car Bays</b> (${dsg.unitMixSummary.parking.suggestedPodiumLevels} Podium/Basement Lvls).
        </div>` : ''}

        <div style="margin-top:8px;font-weight:700;font-size:10px;">3×3 Sensitivity Matrix (Net Profit in ₹ Cr · Cost ±10% vs Price ±10%)</div>
        <table>
          <tr><th>Cost \ Price</th><th class="r">-10% (₹${cst.riskMatrix[0].cols[0].salePsf.toLocaleString()})</th><th class="r">Base (₹${cst.saleRatePsf.toLocaleString()})</th><th class="r">+10% (₹${cst.riskMatrix[0].cols[2].salePsf.toLocaleString()})</th></tr>
          ${cst.riskMatrix.map(r => `
            <tr>
              <td><b>${r.costDelta === 0 ? 'Base' : (r.costDelta > 0 ? '+10%' : '-10%')}</b> (₹${r.costPsf}/ft²)</td>
              ${r.cols.map(c => `<td class="r" style="color:${c.profitCr >= 0 ? '#15803d' : '#b91c1c'};font-weight:700;">₹${c.profitCr} Cr (${c.roiPercent}% ROI)</td>`).join('')}
            </tr>
          `).join('')}
        </table>
      </div>
    </div>
  </div>

  <!-- 13, 14 & 15. Methodology, Sources Verification & Limitations -->
  <div class="section">
    <div class="sec-hdr">
      <h2>13, 14 & 15. Calculation Methodology, Data Verification Status & Limitations</h2>
    </div>
    <table>
      <tr><th>Module / Parameter</th><th>Data Source & Reference</th><th>Verification Status</th><th>Updated</th></tr>
      <tr><td>FSI, Setbacks & Height Caps</td><td>UDCPR 2020 (Table 6A, Reg 3.4, Reg 6.8, Cl. 11.2)</td><td>${confTag(tp.udcprProvenance)}</td><td>Dec 2026</td></tr>
      <tr><td>Land Ready Reckoner & Stamp Duty</td><td>IGR Maharashtra ASR FY 2026-27 · Stamp Act Sec 32A</td><td>${confTag(mkt.provenance)}</td><td>FY 2026-27</td></tr>
      <tr><td>AAI Aviation Height Limits</td><td>AAI NOCAS II CCZM Pune Aerodrome Grid</td><td>${confTag(leg.provenance)}</td><td>Nov 2026</td></tr>
      <tr><td>Planning GIS & Future DP Roads</td><td>PMRDA / PMC DP 2007–2041 Reservation Layers</td><td>${confTag(tp.provenance)}</td><td>Nov 2026</td></tr>
      <tr><td>Market Rates, BOQ & Financial Model</td><td>Micro-market Benchmark + Procore Pune Cost Schedule</td><td>${confTag(cst.provenance)}</td><td>Dec 2026</td></tr>
      <tr><td>Geotechnical Borehole & SPT</td><td>${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? geo.siteInvestigationStatus : `Regional GSI/CGWB Baseline (${geo.siteInvestigationStatus})`}</td><td>${confTag(geo.siteInvestigationProvenance)}</td><td>${geo.siteInvestigationProvenance?.asOfDate || 'Pending'}</td></tr>
      <tr><td>Ownership 7/12, TILR & 30-Yr Title</td><td>${doc.titleProvenance?.confidence === 'VERIFIED' ? `${doc.surveyGatNo} (Verification Vault Confirmed)` : `${doc.surveyGatNo} — Verify Originals on Mahabhumi`}</td><td>${confTag(doc.titleProvenance)}</td><td>${doc.titleProvenance?.asOfDate || 'Pending'}</td></tr>
    </table>
    <div style="margin-top:8px;font-size:10px;color:#334155;">
      <b>Key Assumptions & Limitations:</b>
      <ul>
        <li><b>BUA vs Saleable Area:</b> Permissible Gross BUA includes non-FSI ancillary spaces (up to ${tp.ancillaryFsiPercent}% per UDCPR Reg 6.8). Revenue is strictly computed on Net Saleable Area (${Math.round(cst.saleableEfficiency * 100)}% of Gross BUA), excluding lifts, fire staircases, and service shafts.</li>
        <li><b>Pending Site Verification:</b> Geotechnical bearing capacity, ground elevation survey, tree inventory, original signed 7/12 extract, and advocate 30-year title search are marked <b>Pending</b> and must be completed prior to land commitment.</li>
        <li><b>3D BIM Disclaimer:</b> On-map 3D BIM models represent conceptual architectural massing and feasibility BOQ quantities (${cst.boqConcreteM3.toLocaleString()} m³ RCC concrete, ${cst.boqSteelMt.toLocaleString()} MT steel) and do not substitute GFC structural drawings.</li>
      </ul>
    </div>
  </div>
</body>
</html>`;
}

function triggerHtmlDownload(html, filename) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens an in-app Feasibility Report preview modal first so the user can inspect
 * all 15 sections before choosing to print/save as PDF or download HTML.
 */
export function openFeasibilityPdfReport(dossier, opts = {}) {
  const brandingState = { ...(opts.branding || {}) };
  let previewHtml = buildFeasibilityReportHtml(dossier, { ...opts, hideInnerToolbar: true, branding: brandingState });
  let standaloneHtml = buildFeasibilityReportHtml(dossier, { ...opts, hideInnerToolbar: false, branding: brandingState });
  const safeName = (dossier.locality?.name || 'Pune').replace(/\s+/g, '_');
  const fileName = `Sytewise_Feasibility_Report_${safeName}.html`;

  if (typeof document === 'undefined') return false;

  // Remove any stale preview modal before mounting a fresh one
  document.getElementById('feasibility-report-preview-modal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'feasibility-report-preview-modal';
  modal.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:100000',
    'background:rgba(2, 6, 23, 0.82)',
    'backdrop-filter:blur(8px)',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'padding:18px 20px',
    'box-sizing:border-box',
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif',
  ].join(';');

  modal.innerHTML = `
    <div style="width:min(1040px, 100%); display:flex; flex-direction:column; gap:8px; background:#0f172a; color:#f8fafc; border:1px solid rgba(255,255,255,0.16); border-bottom:none; border-radius:12px 12px 0 0; padding:12px 18px; box-shadow:0 12px 30px rgba(0,0,0,0.45);">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
        <div style="display:flex; flex-direction:column; gap:2px; min-width:0;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:14px; font-weight:700; color:#f8fafc;">📄 Sytewise Report Preview</span>
            <span style="font-size:10px; font-weight:700; padding:2px 8px; border-radius:999px; background:rgba(16,185,129,0.16); color:#34d399; border:1px solid rgba(16,185,129,0.4);">15 Sections · A4 Ready</span>
          </div>
          <div style="font-size:11.5px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${dossier.locality?.name || 'Pune'} · ${dossier.docsSurvey?.surveyGatNo || ''} · Review calculations & apply firm branding before exporting
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
          <button id="btn-preview-print-pdf" style="background:#f59e0b; color:#0f172a; border:none; padding:8px 14px; border-radius:7px; font-weight:700; font-size:12px; cursor:pointer; display:flex; align-items:center; gap:5px;">🖨️ Print / Save PDF</button>
          <button id="btn-preview-download-html" style="background:rgba(16,185,129,0.16); color:#34d399; border:1px solid rgba(16,185,129,0.45); padding:8px 12px; border-radius:7px; font-weight:600; font-size:12px; cursor:pointer;">⬇️ Download HTML</button>
          <button id="btn-preview-open-tab" style="background:rgba(255,255,255,0.08); color:#e2e8f0; border:1px solid rgba(255,255,255,0.2); padding:8px 12px; border-radius:7px; font-weight:600; font-size:12px; cursor:pointer;">↗️ New Tab</button>
          <button id="btn-preview-close" title="Close preview (Esc)" style="background:rgba(239,68,68,0.14); color:#fca5a5; border:1px solid rgba(239,68,68,0.4); padding:8px 11px; border-radius:7px; font-weight:700; font-size:12px; cursor:pointer;">✕ Close</button>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding-top:8px; border-top:1px solid rgba(255,255,255,0.1); font-size:11px;">
        <span style="color:#94a3b8;font-weight:600;">🏢 Custom Branding:</span>
        <input id="inp-brand-firm" type="text" placeholder="Developer / Firm Name (e.g. Crestline Realty)" value="${escapeHtml(brandingState.firmName || '')}" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);color:#f8fafc;border-radius:6px;padding:4px 8px;font-size:11px;min-width:190px;" />
        <input id="inp-brand-prep" type="text" placeholder="Prepared By / RERA / Architect" value="${escapeHtml(brandingState.preparedBy || '')}" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);color:#f8fafc;border-radius:6px;padding:4px 8px;font-size:11px;min-width:170px;" />
        <label style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);color:#e2e8f0;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;">
          🖼️ Logo <input id="inp-brand-logo" type="file" accept="image/*" style="display:none;" />
        </label>
        <button id="btn-apply-brand" style="background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);color:#38bdf8;border-radius:6px;padding:4px 10px;font-weight:700;font-size:11px;cursor:pointer;">Apply to Cover</button>
      </div>
    </div>
    <div style="width:min(1040px, 100%); flex:1; background:#cbd5e1; border:1px solid rgba(255,255,255,0.16); border-top:1px solid rgba(255,255,255,0.1); border-radius:0 0 12px 12px; padding:16px; overflow:hidden; display:flex; justify-content:center; box-shadow:0 24px 60px rgba(0,0,0,0.6);">
      <iframe id="feasibility-preview-iframe" title="Feasibility Report Preview" style="width:100%; height:100%; background:#ffffff; border:none; border-radius:6px; box-shadow:0 6px 24px rgba(15,23,42,0.22);"></iframe>
    </div>
  `;

  document.body.appendChild(modal);

  const iframe = modal.querySelector('#feasibility-preview-iframe');
  const refreshReport = () => {
    previewHtml = buildFeasibilityReportHtml(dossier, { ...opts, hideInnerToolbar: true, branding: brandingState });
    standaloneHtml = buildFeasibilityReportHtml(dossier, { ...opts, hideInnerToolbar: false, branding: brandingState });
    if (iframe) iframe.srcdoc = previewHtml;
  };
  refreshReport();

  modal.querySelector('#inp-brand-logo')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => {
      brandingState.logoDataUrl = ev.target?.result || null;
      refreshReport();
    };
    r.readAsDataURL(f);
  });
  modal.querySelector('#btn-apply-brand')?.addEventListener('click', () => {
    brandingState.firmName = modal.querySelector('#inp-brand-firm')?.value?.trim() || '';
    brandingState.preparedBy = modal.querySelector('#inp-brand-prep')?.value?.trim() || '';
    refreshReport();
  });

  const closeModal = () => {
    document.removeEventListener('keydown', onKeyDown);
    modal.remove();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', onKeyDown);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  modal.querySelector('#btn-preview-close')?.addEventListener('click', closeModal);

  modal.querySelector('#btn-preview-print-pdf')?.addEventListener('click', () => {
    try {
      iframe?.contentWindow?.focus();
      iframe?.contentWindow?.print();
    } catch {
      const win = window.open('', '_blank', 'noopener,noreferrer,width=1024,height=820');
      if (win) {
        win.document.open();
        win.document.write(standaloneHtml);
        win.document.close();
        win.focus();
        win.print();
      }
    }
  });

  modal.querySelector('#btn-preview-download-html')?.addEventListener('click', () => {
    triggerHtmlDownload(standaloneHtml, fileName);
  });

  modal.querySelector('#btn-preview-open-tab')?.addEventListener('click', () => {
    const win = window.open('', '_blank', 'noopener,noreferrer,width=1024,height=820');
    if (win) {
      win.document.open();
      win.document.write(standaloneHtml);
      win.document.close();
    }
  });

  return true;
}
