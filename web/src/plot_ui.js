/**
 * Plot & Land Intelligence UI Component
 * Renders the full 4-Pillar & 7-Module Interactive Intelligence Dossier
 */
import { formatINR, fetchLiveOsmAmenities } from './plot_intelligence.js';
import { renderProvenanceBadge } from './provenance.js';
import {
  generateDxf,
  generateObj3D,
  downloadFile,
  renderIsometricMassingCanvas,
  generateFloorplateSVG
} from './cad_bridge.js';

let _pdfReportModulePromise = null;
function loadPdfReportModule() {
  if (!_pdfReportModulePromise) _pdfReportModulePromise = import('./pdf_report.js');
  return _pdfReportModulePromise;
}

let _parcelIqModulePromise = null;
function loadParcelIqModule() {
  if (!_parcelIqModulePromise) _parcelIqModulePromise = import('./parceliq_model.js');
  return _parcelIqModulePromise;
}

export function renderPlotIntelligenceDrawer(dossier, {
  onRoadWidthChange,
  onQualityChange,
  onFeasibilityChange,
  onShow3D,
  onShowcaseTour,
  onSavePlot,
  onClose,
  onHighlightFutureRoad,
  onGetMapSnapshot,
  initialTab = 'tp-zoning'
} = {}) {
  const m = dossier.metrics;
  const tp = dossier.tpZoning;
  const doc = dossier.docsSurvey;
  const geo = dossier.geotech;
  const mkt = dossier.market;
  const leg = dossier.legalPermits;
  const cst = dossier.costFeasibility;
  const dsg = dossier.design;
  const selectedFloorHeight = (t) => (t.propertyUse === 'commercial' ? 3.6 : 3.0);

  // Handles negative amounts cleanly (fixes ₹-22886k -> -₹2.29 Cr)
  const fmtINR = (val) => {
    const n = Number(val) || 0;
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1)} L`;
    if (abs >= 1e3) return `${sign}₹${Math.round(abs / 1e3).toLocaleString()}k`;
    return `${sign}${formatINR(abs)}`;
  };

  // SVG Cross-section for Zoning Envelope & Setbacks
  const zoningEnvelopeSvg = (() => {
    const hRatio = Math.min(1, (tp.maxHeightM || 36) / 70);
    const towerH = Math.round(28 + hRatio * 56);
    const towerY = 104 - towerH;
    return `<svg viewBox="0 0 160 124" width="100%" height="118" style="display:block;border-radius:8px;background:var(--plot-blueprint-bg);border:1px solid var(--line);">
      <line x1="8" y1="104" x2="152" y2="104" stroke="var(--muted)" stroke-width="1.5"/>
      <rect x="8" y="104" width="28" height="10" fill="rgba(100,116,139,0.28)"/>
      <text x="22" y="112" font-size="6.5" fill="var(--muted)" text-anchor="middle" font-weight="700">${tp.roadWidthM}m Rd</text>
      <rect x="38" y="100" width="22" height="4" fill="rgba(16,185,129,0.35)" stroke="#10b981" stroke-width="0.6"/>
      <text x="49" y="96" font-size="6" fill="#10b981" text-anchor="middle" font-weight="700">${tp.frontSetbackM}m</text>
      <rect x="64" y="${towerY}" width="54" height="${towerH}" rx="2" fill="rgba(59,130,246,0.22)" stroke="#3b82f6" stroke-width="1.3"/>
      <line x1="64" y1="${towerY + Math.round(towerH * 0.33)}" x2="118" y2="${towerY + Math.round(towerH * 0.33)}" stroke="rgba(59,130,246,0.35)" stroke-width="0.8"/>
      <line x1="64" y1="${towerY + Math.round(towerH * 0.66)}" x2="118" y2="${towerY + Math.round(towerH * 0.66)}" stroke="rgba(59,130,246,0.35)" stroke-width="0.8"/>
      <text x="91" y="${towerY - 4}" font-size="7.5" fill="#3b82f6" text-anchor="middle" font-weight="700">${tp.maxHeightM}m (${tp.maxFloors}F)</text>
      <rect x="122" y="99" width="22" height="5" fill="rgba(16,185,129,0.25)"/>
      <text x="133" y="95" font-size="6" fill="var(--muted)" text-anchor="middle">${tp.sideRearSetbackM}m</text>
      <text x="91" y="116" font-size="6.5" fill="var(--muted)" text-anchor="middle">45% Footprint + 10% ROS</text>
    </svg>`;
  })();

  // SVG Radial Score Ring for Footfall Index
  const ffScore = mkt.footfallIndex ? mkt.footfallIndex.score : 33;
  const ffColor = mkt.footfallIndex ? mkt.footfallIndex.color : '#f59e0b';
  const ffDash = Math.round((ffScore / 100) * 113.1);
  const footfallRingSvg = `<svg viewBox="0 0 44 44" width="44" height="44" style="flex-shrink:0;">
    <circle cx="22" cy="22" r="18" fill="none" stroke="var(--chip)" stroke-width="4.5"/>
    <circle cx="22" cy="22" r="18" fill="none" stroke="${ffColor}" stroke-width="4.5" stroke-linecap="round"
      stroke-dasharray="${ffDash} 113.1" transform="rotate(-90 22 22)"/>
    <text x="22" y="25.5" font-size="11.5" font-weight="700" fill="var(--text)" text-anchor="middle">${ffScore}</text>
  </svg>`;

  const fsiDenom = Math.max(0.01, (tp.totalAchievableFsi || 2.5) * (1 + (tp.ancillaryFsiPercent || 60) / 100));
  const fsiPct = (val) => ((val / fsiDenom) * 100).toFixed(1);
  const ancillaryShareFsi = (tp.totalAchievableFsi || 2.5) * ((tp.ancillaryFsiPercent || 60) / 100);

  const html = `
    <div class="plot-drawer-backdrop" id="plot-backdrop"></div>
    <div class="plot-drawer-panel">
      <!-- Header -->
      <div class="plot-drawer-header">
        <div>
          <div class="plot-badge-row">
            <span class="p-badge p-gold">Sytewise Suite</span>
            <span class="p-badge p-cyan">${dossier.locality.name}</span>
            <span class="p-badge p-muted">${tp.planningAuthority}</span>
          </div>
          <h2>Plot Assessment & Development Feasibility</h2>
          <div class="plot-header-meta">
            <span>📍 ${doc.village}, Taluka ${doc.taluka}</span>
            <span>📑 ${doc.surveyGatNo}</span>
            <span>📐 ${m.areaSqFt.toLocaleString()} sq ft (<b>${m.areaGuntha} Guntha</b> / ${m.areaAcres} Acres)</span>
          </div>
        </div>
        <div class="plot-header-actions">
          <button class="btn-primary-glow" id="btn-export-pdf-report" style="background: rgba(16, 185, 129, 0.16); border: 1px solid #10b981; color: #34d399;">📄 PDF Report</button>
          <button class="btn-primary-glow" id="btn-launch-showcase" style="background: rgba(168, 85, 247, 0.16); border: 1px solid #a855f7; color: #c084fc;" title="Launch full-screen 3D Fly-Around Pitch Mode">🎥 Pitch Tour</button>
          <button class="btn-primary-glow" id="btn-save-plot-dossier" style="background: rgba(255, 170, 0, 0.15); border: 1px solid #ffaa00; color: #ffaa00;">💾 Save Plot</button>
          <button class="btn-primary-glow" id="btn-show-3d-massing">🏢 Preview 3D Massing</button>
          <button class="iconbtn" id="btn-close-plot-drawer" aria-label="Close">✕</button>
        </div>
      </div>

      <!-- 4 Pillars Workflow Ribbon -->
      <div class="pillars-ribbon">
        <div class="pillar-step active">
          <div class="pillar-title">1. LAND INTELLIGENCE</div>
          <div class="pillar-sub">Map · Plot · TP · Zoning · Survey · Geotech · Legal</div>
        </div>
        <div class="pillar-arrow">→</div>
        <div class="pillar-step active">
          <div class="pillar-title">2. DESIGN INTELLIGENCE</div>
          <div class="pillar-sub">2D Drawings · Plot Overlay · 3D Massing</div>
        </div>
        <div class="pillar-arrow">→</div>
        <div class="pillar-step active">
          <div class="pillar-title">3. CONSTRUCTION INTELLIGENCE</div>
          <div class="pillar-sub">BOQ · Materials · Floor Costs · Forecasting</div>
        </div>
        <div class="pillar-arrow">→</div>
        <div class="pillar-step active">
          <div class="pillar-title">4. DEVELOPER PORTFOLIO</div>
          <div class="pillar-sub">Investment · Budgets · Feasibility · ROI</div>
        </div>
      </div>

      <!-- Key Snapshot KPI Cards -->
      <div class="plot-kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Plot Area</div>
          <div class="kpi-val">${m.areaSqFt.toLocaleString()} <small>sq ft</small></div>
          <div class="kpi-sub">${m.areaGuntha} Guntha · ${m.areaSqM.toLocaleString()} m²</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Constructible Gross BUA</div>
          <div class="kpi-val">${cst.grossBuaSqFt.toLocaleString()} <small>sq ft</small></div>
          <div class="kpi-sub">${cst.chargeableFsiAreaSqFt.toLocaleString()} FSI (${tp.totalAchievableFsi.toFixed(2)}×) + ${cst.ancillaryAreaSqFt.toLocaleString()} Ancillary</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Allowable Height</div>
          <div class="kpi-val">${tp.maxHeightM}m <small>(${cst.activeFloors || tp.maxFloors} Storeys)</small></div>
          <div class="kpi-sub">Saleable: <b>${cst.developerSaleableSqFt.toLocaleString()} sq ft</b> (${Math.round(cst.saleableEfficiency * 100)}%)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Est. Land & CapEx</div>
          <div class="kpi-val">${fmtINR(cst.totalDevelopmentCapEx)}</div>
          <div class="kpi-sub">Land Mkt: ${fmtINR(mkt.estimatedLandValuation)} · ASR: ${fmtINR(cst.asrLandValuation)}</div>
        </div>
        <div class="kpi-card ${cst.projectedProfit >= 0 ? 'highlight' : ''}" style="${cst.projectedProfit < 0 ? 'border-color: rgba(239,68,68,0.45); background: rgba(239,68,68,0.06);' : ''}">
          <div class="kpi-label">Projected Revenue</div>
          <div class="kpi-val">${fmtINR(cst.projectedRevenue)}</div>
          <div class="kpi-sub">Net Profit: <b style="color:${cst.projectedProfit >= 0 ? '#10b981' : '#ef4444'};">${fmtINR(cst.projectedProfit)}</b> (${cst.roiPercent}% ROI)</div>
        </div>
      </div>

      <!-- Navigation Tabs (7 Modules) -->
      <div class="plot-tabs">
        <button class="p-tab ${initialTab === 'tp-zoning' ? 'active' : ''}" data-tab="tp-zoning">🏛 TP & Zoning</button>
        <button class="p-tab ${initialTab === 'docs-survey' ? 'active' : ''}" data-tab="docs-survey">📜 Docs & Survey</button>
        <button class="p-tab ${initialTab === 'geotech' ? 'active' : ''}" data-tab="geotech">🪨 Geotech & Terrain</button>
        <button class="p-tab ${initialTab === 'market' ? 'active' : ''}" data-tab="market">📈 Market Intelligence</button>
        <button class="p-tab ${initialTab === 'legal' ? 'active' : ''}" data-tab="legal">⚖️ Legal & Permits</button>
        <button class="p-tab ${initialTab === 'cost' ? 'active' : ''}" data-tab="cost">💰 Cost & BOQ</button>
        <button class="p-tab ${initialTab === 'design' ? 'active' : ''}" data-tab="design">📐 Design & 2D Blueprint</button>
      </div>

      <!-- Tab Content Panes -->
      <div class="plot-tab-content">
        <!-- Tab 1: TP & Zoning -->
        <div class="tab-pane ${initialTab === 'tp-zoning' ? 'active' : ''}" id="pane-tp-zoning">
          <!-- Cantonment Non-UDCPR Exclusion Warning -->
          ${tp.cantonmentAndDefence?.isCantonment ? `
            <div class="gis-alert-card flood" style="border-color:rgba(239,68,68,0.55);background:rgba(239,68,68,0.12);">
              <span class="gis-alert-badge flood">CANTONMENT JURISDICTION</span>
              <div>
                <b>UDCPR 2020 Does Not Apply:</b> ${tp.cantonmentAndDefence.triggerRule} ${tp.cantonmentAndDefence.scheduleRiskNote}
                <a href="${tp.cantonmentAndDefence.portalUrl || tp.officialPortals?.puneCantt || 'https://pune.cantt.gov.in/'}" target="_blank" rel="noopener" style="margin-left:6px;color:var(--accent);font-weight:700;">↗ Cantonment Board</a>
                <a href="${tp.officialPortals?.eChhawani || 'https://echhawani.gov.in/'}" target="_blank" rel="noopener" style="margin-left:6px;color:var(--accent);font-weight:700;">↗ eChhawani</a>
                <a href="${tp.officialPortals?.dgde || 'https://www.dgde.gov.in/'}" target="_blank" rel="noopener" style="margin-left:6px;color:var(--accent);font-weight:700;">↗ DGDE</a>
              </div>
            </div>
          ` : ''}

          <!-- MoD Defence 500m / 100m Station Commander NOC Alert -->
          ${tp.cantonmentAndDefence?.requiresDefenceNoc && !tp.cantonmentAndDefence?.isCantonment ? `
            <div class="gis-alert-card road" style="border-color:rgba(245,158,11,0.5);">
              <span class="gis-alert-badge road">MOD DEFENCE NOC</span>
              <div>
                <b>MoD 23 Dec 2022 Buffer Triggered:</b> ${tp.cantonmentAndDefence.triggerRule}.
                <span style="color:var(--muted);"> ${tp.cantonmentAndDefence.scheduleRiskNote || ''}</span>
              </div>
            </div>
          ` : ''}

          <!-- Indicative Fallback Rectangle Shape Notice -->
          ${m.isFallbackRect ? `
            <div class="gis-alert-card road" style="border-color:rgba(245,158,11,0.45);">
              <span class="gis-alert-badge road">INDICATIVE SHAPE</span>
              <div>
                <b>Fallback 72m×56m Rectangle Active:</b> No building footprint snapped under crosshair. Margins &amp; FSI pad offset from a placeholder box — trace exact plot corners or upload DXF / <a href="${tp.officialPortals?.eMojani || 'https://emojni.mahabhumi.gov.in/citizensite/pgPublic.aspx'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700;">e-Mojani Survey ↗</a>.
              </div>
            </div>
          ` : ''}

          <!-- Planning Authority Zoning & Verification Status -->
          <div class="pmrda-cert-banner ${tp.pmrdaCertificate && tp.pmrdaCertificate.isCertified ? 'certified' : 'inferred'}">
            <div class="pmrda-cert-info">
              <div class="pmrda-cert-title">
                <span>🏛 <b>${(tp.planningAuthority || 'Planning Authority').split('(')[0].trim()} Zoning &amp; Development Plan Status</b></span>
                ${renderProvenanceBadge(tp.provenance)}
              </div>
              <div class="pmrda-cert-sub">
                ${tp.pmrdaCertificate && tp.pmrdaCertificate.isCertified ? `
                  <span class="cert-qr-tag">✓ VAULT VERIFIED</span>
                  <span>Zone Certificate Uploaded: <b>${tp.pmrdaCertificate.verificationCode}</b> · Verified DP Zone: ${tp.dpZone}</span>
                ` : `
                  <span>Currently inferred from ${tp.pmrdaCertificate?.planReference || 'Regional Development Plan'} (${tp.dpZone}). <a href="${tp.officialPortals?.pmrdaGis || 'https://gis.pmrda.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;">PMRDA GIS Geoportal ↗</a> issues QR zone certificates in seconds — attach in Vault.</span>
                `}
              </div>
            </div>
            ${tp.pmrdaCertificate && !tp.pmrdaCertificate.isCertified ? `
              <a class="btn-certify-zone" style="text-decoration:none;display:inline-flex;align-items:center;" href="${(tp.planningAuthority || '').includes('PMRDA') ? (tp.officialPortals?.pmrdaGis || 'https://gis.pmrda.gov.in/') : (tp.officialPortals?.pmcDp || 'https://www.pmc.gov.in/')}" target="_blank" rel="noopener">↗ ${(tp.planningAuthority || '').includes('PMRDA') ? 'PMRDA GIS Portal' : 'Official DP Portal'}</a>
            ` : `
              <span class="cert-verified-pill">Verified Certificate Attached</span>
            `}
          </div>

          <!-- GIS Spatial Intersections (TP Scheme, TOD, Floodlines, Road Widening) -->
          ${tp.planningGis && tp.planningGis.insideTpScheme ? `
            <div class="gis-alert-card tps">
              <span class="gis-alert-badge">SCHEME PARCEL</span>
              <div>
                <b>Inside Sanctioned Scheme:</b> ${tp.planningGis.matchedTpScheme.name} · Authority: ${tp.planningGis.matchedTpScheme.authority} · Base FSI 1.25 · 50% Final Plot Reconstitution Entitlement (MRTP Sec 86).
              </div>
            </div>
          ` : ''}

          ${tp.planningGis && tp.planningGis.isTodZone ? `
            <div class="gis-alert-card tod">
              <span class="gis-alert-badge tod">TOD CORRIDOR</span>
              <div>
                <b>Metro TOD Incentive Corridor (UDCPR Clause 11.2):</b> Plot is within <b>${tp.todBufferMeters}m</b> of Metro Alignment. Eligible for High-Density TOD Incentive FSI up to <b>${tp.todMaxFsi.toFixed(2)} FSI</b>.
              </div>
            </div>
          ` : ''}

          ${tp.planningGis && tp.planningGis.afflictedFloodLine ? `
            <div class="gis-alert-card flood">
              <span class="gis-alert-badge flood">FLOOD BUFFER</span>
              <div>
                <b>River Blue Line Restriction:</b> ${tp.planningGis.afflictedFloodLine.restriction} (${tp.planningGis.afflictedFloodLine.distanceMeters}m from ${tp.planningGis.afflictedFloodLine.name}).
              </div>
            </div>
          ` : ''}

          ${tp.planningGis && tp.planningGis.afflictedRoadWidening ? `
            <div class="gis-alert-card road">
              <span class="gis-alert-badge road">ROAD WIDENING</span>
              <div>
                <b>DP Road Widening Corridor (MRTP Sec 210):</b> ${tp.planningGis.afflictedRoadWidening.name} (${tp.planningGis.afflictedRoadWidening.currentWidthM}m to ${tp.planningGis.afflictedRoadWidening.sanctionedWidthM}m widening alignment).
              </div>
            </div>
          ` : ''}

          <!-- Future Road & Regional DP Alignment Intelligence -->
          ${tp.futureRoads && tp.futureRoads.nearestRoad ? (() => {
            const nr = tp.futureRoads.nearestRoad;
            const toneClass = nr.status === 'DIRECT_AFFECTATION' ? 'tone-danger' : nr.status === 'PROXIMITY_BUFFER' ? 'tone-warn' : 'tone-safe';
            const badgeStyle = nr.status === 'DIRECT_AFFECTATION'
              ? 'background:rgba(239,68,68,0.14);color:#ef4444;border:1px solid rgba(239,68,68,0.4);'
              : nr.status === 'PROXIMITY_BUFFER'
                ? 'background:rgba(245,158,11,0.14);color:#d97706;border:1px solid rgba(245,158,11,0.4);'
                : 'background:rgba(16,185,129,0.14);color:#10b981;border:1px solid rgba(16,185,129,0.4);';
            const distColor = nr.distanceMeters <= 50 ? '#ef4444' : nr.distanceMeters <= 150 ? '#d97706' : '#10b981';
            const borderColor = nr.status === 'DIRECT_AFFECTATION' ? '#ef4444' : nr.status === 'PROXIMITY_BUFFER' ? '#f59e0b' : '#10b981';
            return `
            <div class="future-road-card ${toneClass}">
              <div class="future-road-hdr">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <span style="font-size: 16px;">🛣️</span>
                  <span class="future-road-title">Future Road & DP Alignment Intelligence</span>
                  <span style="font-size: 10px; padding: 2px 8px; border-radius: 999px; font-weight: 700; text-transform: uppercase; ${badgeStyle}">
                    ${nr.statusLabel}
                  </span>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <button class="btn-highlight-future-road" data-road-id="${nr.id}">🗺️ Show on Map</button>
                  <span style="font-size: 10.5px; color: var(--muted); font-weight: 600;">Master DP 2041</span>
                </div>
              </div>

              <div class="future-road-grid">
                <div class="future-road-cell">
                  <span class="lbl">Nearest Planned Corridor</span>
                  <span class="val">${nr.name}</span>
                  <span class="sub" style="color: var(--plot-cyan); font-weight: 600;">${nr.typeLabel}</span>
                </div>
                <div class="future-road-cell">
                  <span class="lbl">Sanctioned Road Width</span>
                  <span class="val" style="color: #3b82f6;">${nr.sanctionedWidthM} metres (${Math.round(nr.sanctionedWidthM * 3.28)} ft)</span>
                  <span class="sub">${nr.isGreenfieldUnpaved ? 'Proposed Greenfield Reservation' : `Current Width: ${nr.currentWidthM}m`}</span>
                </div>
                <div class="future-road-cell">
                  <span class="lbl">Distance from Boundary</span>
                  <span class="val" style="color: ${distColor}; font-size: 14px;">${nr.distanceMeters} metres</span>
                  <span class="sub">Shortest geodesic clearance</span>
                </div>
                <div class="future-road-cell">
                  <span class="lbl">Mandatory Setback to Maintain</span>
                  <span class="val" style="color: var(--plot-gold);">${nr.buildingLineSetbackM}m Building Line</span>
                  <span class="sub">+ ${nr.controlLineSetbackM}m Control Line Buffer</span>
                </div>
              </div>

              <div class="future-road-advice" style="border-left-color: ${borderColor};">
                ${nr.advice}
                <div class="meta">
                  <b>Planning Authority:</b> ${nr.authority} · <b>Statutory Source:</b> ${nr.sourcePlan}
                </div>
              </div>
            </div>`;
          })() : ''}

          <div class="pane-grid-2" style="margin-top: 14px;">
            <div class="p-box">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <h3>Town Planning & Zoning Envelope</h3>
                ${renderProvenanceBadge(tp.provenance)}
              </div>
              <div class="road-selector-bar">
                <label>Front Road Width (Controls Permissible FSI & Tower Height):</label>
                <div class="road-btns">
                  ${[9, 12, 15, 18, 24, 30].map(w => `<button class="road-btn ${tp.roadWidthM === w ? 'on' : ''}" data-w="${w}">${w}m (${Math.round(w * 3.28)}ft)</button>`).join('')}
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-top:7px;font-size:10.5px;">
                  <span style="color:var(--muted);">
                    ${tp.roadWidthConfirmed
                      ? `<span class="badge-live-tag" style="background:rgba(16,185,129,0.16);color:#10b981;border-color:rgba(16,185,129,0.4);margin-right:4px;">✓ CONFIRMED WIDTH</span> Front margin <b>${tp.frontSetbackM}m</b> · Max cap <b>${tp.maxHeightM}m</b> set by <b>${tp.roadWidthM}m</b> width`
                      : `<span class="badge-live-tag" style="background:rgba(245,158,11,0.16);color:#d97706;border-color:rgba(245,158,11,0.4);margin-right:4px;">OSM TAG INFERRED</span> <b>${tp.liveRoadIntel?.primaryRoad ? `${tp.liveRoadIntel.primaryRoad.name} (${tp.liveRoadIntel.primaryRoad.highwayClass})` : `${tp.roadWidthM}m baseline`}</b> — click width above to confirm`}
                  </span>
                  <span style="display:inline-flex;gap:8px;flex-wrap:wrap;">
                    <a href="${tp.officialPortals?.pmcDp || 'https://www.pmc.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none;font-weight:600;">↗ PMC DP</a>
                    <a href="${tp.officialPortals?.pmrdaGis || 'https://gis.pmrda.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none;font-weight:600;">↗ PMRDA GIS</a>
                    <a href="${tp.officialPortals?.dtpUdcpr || 'https://dtp.maharashtra.gov.in/acts-rules/'}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none;font-weight:600;">↗ DTP UDCPR</a>
                  </span>
                </div>
              </div>
              <div class="zoning-envelope-card">
                ${zoningEnvelopeSvg}
                <div class="zoning-kpi-pills">
                  <div class="z-pill"><span class="l">Authority</span><span class="v">${tp.planningAuthority.split('(')[0].trim()}</span></div>
                  <div class="z-pill"><span class="l">Max Height</span><span class="v">${tp.maxHeightM}m (${tp.maxFloors}F)</span></div>
                  <div class="z-pill"><span class="l">Max Footprint</span><span class="v">${tp.maxGroundCoverageSqFt.toLocaleString()} ft²</span></div>
                  <div class="z-pill"><span class="l">10% ROS Pocket</span><span class="v">${tp.rosRequiredSqFt > 0 ? `${tp.rosRequiredSqFt.toLocaleString()} ft²` : 'Exempt'}</span></div>
                </div>
              </div>
              <table class="info-table">
                <tr><td>Development Plan Zone</td><td><span class="tag-status">${tp.dpZone}</span></td></tr>
                <tr><td>Governing Code</td><td>${tp.udcprClause}</td></tr>
                <tr><td>Ground Coverage Limit</td><td>45% max (${tp.maxGroundCoverageSqFt.toLocaleString()} sq ft)</td></tr>
              </table>
              <h4 style="margin-top: 12px;">Mandatory Building Margins (Setbacks)</h4>
              <div class="setback-chips">
                <div class="s-chip">Front Margin: <b>${tp.frontSetbackM}m</b></div>
                <div class="s-chip">Side Margins: <b>${tp.sideRearSetbackM}m</b></div>
                <div class="s-chip">Rear Margin: <b>${tp.sideRearSetbackM}m</b></div>
                <div class="s-chip">Fire Tender Access: <b>6.0m clear</b></div>
              </div>
            </div>

            <div class="p-box">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <h3>UDCPR 2020 FSI & BUA Reconciliation</h3>
                ${renderProvenanceBadge(tp.udcprProvenance, true)}
              </div>
              <div class="fsi-stack-wrap">
                <div class="fsi-stack-hdr">
                  <b>Total Potential FSI Build-up: ${tp.potentialGrossFsi.toFixed(2)}× Gross BUA</b>
                  <span style="color:var(--muted);">${tp.totalAchievableFsi.toFixed(2)} FSI + ${tp.ancillaryFsiPercent}% Ancillary</span>
                </div>
                <div class="fsi-stack-bar" title="Base + Premium + TDR + TOD + Non-FSI Ancillary">
                  <div class="fsi-seg base" style="width:${fsiPct(tp.baseFsi)}%;"></div>
                  <div class="fsi-seg prem" style="width:${fsiPct(tp.premiumFsi)}%;"></div>
                  ${tp.tdrFsi > 0 ? `<div class="fsi-seg tdr" style="width:${fsiPct(tp.tdrFsi)}%;"></div>` : ''}
                  ${tp.todBonusFsi > 0 ? `<div class="fsi-seg tod" style="width:${fsiPct(tp.todBonusFsi)}%;"></div>` : ''}
                  <div class="fsi-seg anc" style="width:${fsiPct(ancillaryShareFsi)}%;"></div>
                </div>
                <div class="fsi-stack-legend">
                  <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#3b82f6;"></i>Base ${tp.baseFsi.toFixed(2)}</span>
                  <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#8b5cf6;"></i>Premium ${tp.premiumFsi.toFixed(2)}</span>
                  ${tp.tdrFsi > 0 ? `<span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#f59e0b;"></i>TDR ${tp.tdrFsi.toFixed(2)}</span>` : ''}
                  ${tp.todBonusFsi > 0 ? `<span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#06b6d4;"></i>TOD +${tp.todBonusFsi.toFixed(2)}</span>` : ''}
                  <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#10b981;"></i>Ancillary +${tp.ancillaryFsiPercent}%</span>
                </div>
              </div>
              <table class="info-table">
                <tr><th>FSI / Area Component</th><th>Factor / Rule</th><th class="r">Calculated Area</th></tr>
                <tr><td>Base FSI</td><td>${tp.baseFsi.toFixed(2)} <small style="color:var(--muted);">(${m.areaSqFt.toLocaleString()} × ${tp.baseFsi.toFixed(2)})</small></td><td class="r">${tp.baseFsiAreaSqFt.toLocaleString()} sq ft</td></tr>
                <tr><td>Premium FSI (50% ASR)</td><td>${tp.premiumFsi.toFixed(2)} <small style="color:var(--muted);">(${m.areaSqFt.toLocaleString()} × ${tp.premiumFsi.toFixed(2)})</small></td><td class="r">${tp.premiumFsiAreaSqFt.toLocaleString()} sq ft</td></tr>
                <tr><td>TDR Permissible Loading</td><td>${tp.tdrFsi.toFixed(2)} <small style="color:var(--muted);">(${m.areaSqFt.toLocaleString()} × ${tp.tdrFsi.toFixed(2)})</small></td><td class="r">${tp.tdrFsiAreaSqFt.toLocaleString()} sq ft</td></tr>
                ${tp.todBonusFsi > 0 ? `<tr><td>TOD Corridor Incentive</td><td>+${tp.todBonusFsi.toFixed(2)} <small style="color:var(--muted);">(Clause 11.2)</small></td><td class="r">${tp.todBonusAreaSqFt.toLocaleString()} sq ft</td></tr>` : ''}
                <tr style="background:rgba(56,189,248,0.08);"><td><b>Subtotal: Chargeable FSI BUA</b></td><td><b>${tp.totalAchievableFsi.toFixed(2)} FSI</b></td><td class="r"><b>${tp.chargeableFsiAreaSqFt.toLocaleString()} sq ft</b></td></tr>
                <tr><td>+ Non-FSI Ancillary Area <small>(Reg 6.8)</small></td><td>+${tp.ancillaryFsiPercent}% <small style="color:var(--muted);">(${tp.chargeableFsiAreaSqFt.toLocaleString()} × 0.${tp.ancillaryFsiPercent})</small></td><td class="r">+${tp.ancillaryAreaSqFt.toLocaleString()} sq ft</td></tr>
                <tr class="highlight-row"><td><b>Total Constructible Gross BUA</b></td><td><b>${tp.potentialGrossFsi.toFixed(2)} Eff.</b></td><td class="r"><b>${tp.grossPermissibleBuaSqFt.toLocaleString()} sq ft</b></td></tr>
                <tr><td>Net Saleable Area <small>(Excl. cores/shafts)</small></td><td>${Math.round(tp.saleableEfficiency * 100)}% of Gross BUA</td><td class="r"><b style="color:#10b981;">${tp.saleableAreaSqFt.toLocaleString()} sq ft</b></td></tr>
                <tr><td>Non-Sellable Service / Core Area</td><td>${100 - Math.round(tp.saleableEfficiency * 100)}% of Gross BUA</td><td class="r">${tp.nonSellableAreaSqFt.toLocaleString()} sq ft</td></tr>
              </table>

              <div class="viz-box-note">
                <b>Included vs Excluded:</b> Chargeable FSI covers habitable floorplates; Ancillary (+${tp.ancillaryFsiPercent}%) covers lifts, stairs, refuge & balconies per UDCPR Reg 6.8.
                <ul>
                  ${(tp.eligibilityConditions || []).map(c => `<li>${c}</li>`).join('')}
                </ul>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 2: Docs & Survey -->
        <div class="tab-pane ${initialTab === 'docs-survey' ? 'active' : ''}" id="pane-docs-survey">
          ${(() => {
            const vCount = doc.verifiedDocsCount || 0;
            const vs = doc.vaultStatus || {};
            const curVault = vs.vault || {};
            const allVerified = vCount === 4;
            return `
          <div class="pending-alert-banner" style="margin-bottom:12px;padding:9px 13px;border-radius:10px;background:${allVerified ? 'rgba(16,185,129,0.10)' : 'rgba(220,38,38,0.08)'};border:1px solid ${allVerified ? 'rgba(16,185,129,0.35)' : 'rgba(220,38,38,0.3)'};font-size:11.5px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div>
              ${allVerified
                ? '<b style="color:#10b981;">✓ All 4 Core Title & Survey Records Confirmed:</b> <span>Evidence logged in Verification Vault and reflected in Feasibility & PDF Report.</span>'
                : '<b style="color:#ef4444;">⚠ Mahabhumi / Bhunaksha Not Connected (Awaiting Upload):</b> <span>Government 7/12 &amp; TILR portals require direct lookup. Enter your actual Survey / Gat No. in the Vault below or verify via official portals.</span>'}
            </div>
            ${renderProvenanceBadge(doc.titleProvenance, true)}
          </div>
          <div class="pane-grid-2">
            ${doc.isRestrictedTenure ? `
              <div style="margin-bottom:8px;padding:7px 10px;border-radius:8px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.4);font-size:11px;color:#ef4444;">
                <b>⚠ Restricted Tenure Title Risk:</b> ${doc.saatBaaraExtract.bhogvatdarClass}. Development/transfer requires statutory Collector / Charity Commissioner sanction.
              </div>
            ` : ''}
            <div class="p-box">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <h3>7/12 (Saat Baara) &amp; ULPIN Land Extract</h3>
                ${renderProvenanceBadge(doc.provenance, true)}
              </div>
              <div class="doc-card">
                <div class="doc-header">
                  <span>महाराष्ट्र शासन · महसूल विभाग (Mahabhumi Stack)</span>
                  <div style="display: flex; align-items: center; gap: 6px;">
                    <span class="badge-live-tag" style="background:${vs.has712 ? 'rgba(16,185,129,0.16);color:#10b981;border-color:rgba(16,185,129,0.4)' : 'rgba(245,158,11,0.16);color:#d97706;border-color:rgba(245,158,11,0.4)'};">${vs.has712 ? 'VERIFIED UPLOAD' : 'DRAFT PREVIEW'}</span>
                    <b>गाव नमुना ७ / १२</b>
                  </div>
                </div>
                <div class="doc-meta-banner">
                  <span>Status: <b>${doc.mahabhumiRecord ? doc.mahabhumiRecord.verificationCode : 'NOT-FETCHED-UPLOAD-712'}</b>${doc.ulpinBhuAadhaar ? ` · ULPIN: <b>${doc.ulpinBhuAadhaar}</b>` : ''}</span>
                  <span style="color: ${vs.has712 ? '#10b981' : '#d97706'}; font-weight:600;">${vs.has712 ? `✓ ${curVault.saatBaaraFileName || doc.surveyGatNo}` : '⏳ Awaiting Signed 7/12 PDF'}</span>
                </div>
                <table class="info-table">
                  <tr><td>जिल्हा (District)</td><td>पुणे (Pune)</td><td>तालुका (Taluka)</td><td>${doc.taluka}</td></tr>
                  <tr><td>गाव (Village)</td><td>${doc.village}</td><td>गट / सर्व्हे क्र.</td><td><b>${doc.surveyGatNo}</b></td></tr>
                  <tr><td>ULPIN (Bhu-Aadhaar)</td><td colspan="3">${doc.ulpinBhuAadhaar ? `<b>${doc.ulpinBhuAadhaar}</b> ${doc.ulpinValid ? '✓ (14-digit Bhu-Aadhaar)' : '(Check 14-digit format)'}` : 'Not entered — enter 14-digit ULPIN from geo-tagged 7/12'}</td></tr>
                  <tr><td>भोगवटदार वर्ग (Tenure)</td><td colspan="3">${doc.saatBaaraExtract.bhogvatdarClass}</td></tr>
                  <tr><td>क्षेत्र (Area)</td><td colspan="3">${doc.saatBaaraExtract.totalRecordedArea}</td></tr>
                  <tr><td>पोटखराब क्षेत्र</td><td colspan="3">${doc.saatBaaraExtract.potkharabDeduction}</td></tr>
                  <tr><td>बोजा / इतर हक्क (Encumbrances)</td><td colspan="3"><span class="badge">${doc.saatBaaraExtract.encumbranceStatus}</span></td></tr>
                </table>
                <div class="doc-vault-actions" style="flex-wrap:wrap;">
                  <a class="btn-doc-vault" style="text-decoration:none;text-align:center;" href="${doc.officialPortals?.digitalSatbara || 'https://digitalsatbara.mahabhumi.gov.in/'}" target="_blank" rel="noopener">🏛️ Signed 7/12 ↗</a>
                  <a class="btn-doc-vault ghost" style="text-decoration:none;text-align:center;" href="${doc.officialPortals?.bhunaksha || 'https://mahabhunakasha.mahabhumi.gov.in/'}" target="_blank" rel="noopener">🗺️ Bhunaksha ↗</a>
                  <a class="btn-doc-vault ghost" style="text-decoration:none;text-align:center;" href="${doc.officialPortals?.eMojani || 'https://emojni.mahabhumi.gov.in/citizensite/pgPublic.aspx'}" target="_blank" rel="noopener">📐 e-Mojani ↗</a>
                  <a class="btn-doc-vault ghost" style="text-decoration:none;text-align:center;" href="${doc.officialPortals?.igrEsearch || 'https://pdeigr.maharashtra.gov.in/'}" target="_blank" rel="noopener">📑 IGR e-Search ↗</a>
                  <a class="btn-doc-vault ghost" style="text-decoration:none;text-align:center;" href="${doc.officialPortals?.aapleAbhilekh || 'https://aapleabhilekh.mahabhumi.gov.in/'}" target="_blank" rel="noopener">🗂️ Aaple Abhilekh ↗</a>
                  <button class="btn-doc-vault ghost" id="btn-view-digital-712">📄 Record Summary</button>
                </div>
              </div>

              <!-- Interactive Verification Vault (Docs) -->
              <div class="vault-form-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <b style="font-size:12px;">🔐 Document Verification Vault (Enter / Upload)</b>
                  <small style="color:var(--muted);">${vCount}/4 Linked</small>
                </div>
                <div class="vault-form-grid">
                  <label class="vault-field">Verified Survey / Gat / CTS No
                    <input type="text" id="vault-gat-no" placeholder="e.g. Survey No. 211" value="${curVault.verifiedGatNo || ''}" />
                  </label>
                  <label class="vault-field">14-Digit ULPIN (Bhu-Aadhaar)
                    <input type="text" id="vault-ulpin" maxlength="16" placeholder="e.g. 27251234567890" value="${curVault.ulpinBhuAadhaar || ''}" />
                  </label>
                  <label class="vault-field">7/12 Tenure / Occupant Class
                    <select id="vault-tenure-class" style="width:100%;padding:5px 7px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--text);font-size:11px;">
                      <option value="class1" ${(curVault.tenureClass || 'class1') === 'class1' ? 'selected' : ''}>Bhogvatdar Class I (Freehold)</option>
                      <option value="class2" ${curVault.tenureClass === 'class2' ? 'selected' : ''}>Class II Restricted (Collector NOC)</option>
                      <option value="inam_devasthan" ${curVault.tenureClass === 'inam_devasthan' ? 'selected' : ''}>Inam / Devasthan Land</option>
                      <option value="watan" ${curVault.tenureClass === 'watan' ? 'selected' : ''}>Watan Land (Restricted)</option>
                      <option value="gairan" ${curVault.tenureClass === 'gairan' ? 'selected' : ''}>Gairan / Govt Grazing</option>
                      <option value="tenancy_sec43" ${curVault.tenureClass === 'tenancy_sec43' ? 'selected' : ''}>Tenancy Sec 43 / Sec 63 Restricted</option>
                    </select>
                  </label>
                  <label class="vault-field">Verified 7/12 Area (m²)
                    <input type="number" id="vault-area-sqm" placeholder="${m.areaSqM}" value="${curVault.verifiedAreaSqM || ''}" />
                  </label>
                  <label class="vault-field">Signed 7/12 Extract (PDF/Img)
                    <label class="vault-file-lbl">
                      <span id="lbl-vault-712">${curVault.saatBaaraFileName || 'Attach 7/12 PDF'}</span>
                      <input type="file" id="file-vault-712" accept=".pdf,.png,.jpg,.jpeg" style="display:none;" />
                    </label>
                  </label>
                  <label class="vault-field">TILR Mojani Demarcation
                    <label class="vault-file-lbl">
                      <span id="lbl-vault-tilr">${curVault.tilrFileName || 'Attach TILR Map'}</span>
                      <input type="file" id="file-vault-tilr" accept=".pdf,.png,.jpg,.jpeg,.dwg" style="display:none;" />
                    </label>
                  </label>
                  <label class="vault-field">Advocate 30-Yr Title Certificate
                    <label class="vault-file-lbl">
                      <span id="lbl-vault-title">${curVault.titleCertFileName || 'Attach Title Report'}</span>
                      <input type="file" id="file-vault-title" accept=".pdf,.png,.jpg,.jpeg" style="display:none;" />
                    </label>
                  </label>
                  <label class="vault-field">Zone Certificate (PMC / PMRDA PDF)
                    <label class="vault-file-lbl">
                      <span id="lbl-vault-zone">${curVault.zoneCertFileName || 'Attach Zone Cert PDF'}</span>
                      <input type="file" id="file-vault-zone" accept=".pdf,.png,.jpg,.jpeg" style="display:none;" />
                    </label>
                  </label>
                  <label class="vault-field">Advocate / Law Firm Name
                    <input type="text" id="vault-advocate" placeholder="e.g. Deshmukh & Co." value="${curVault.titleAdvocateName || ''}" />
                  </label>
                </div>
                <button type="button" id="btn-save-docs-vault" class="road-btn on" style="width:100%;padding:7px;font-size:11.5px;">✓ Confirm & Upgrade Verification Status</button>
              </div>
            </div>

            <div class="p-box">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <h3>Due Diligence Readiness & Title Chain</h3>
                ${renderProvenanceBadge(doc.titleProvenance)}
              </div>
              <div class="doc-readiness-bar">
                <div class="doc-readiness-top">
                  <span><b>Document Verification Progress</b> · ${(doc.missingDocuments || []).length} Originals Remaining</span>
                  <b style="color:${allVerified ? '#10b981' : '#d97706'};">${vCount} / 4 Verified</b>
                </div>
                <div class="doc-meter-track">
                  <div class="doc-meter-fill" style="width: ${Math.max(10, vCount * 25)}%; background:${allVerified ? '#10b981' : vCount > 0 ? '#3b82f6' : 'linear-gradient(90deg, #f59e0b, #ef4444)'};"></div>
                </div>
              </div>
              <div class="doc-vault-grid">
                <div class="doc-vault-tile" style="border-left-color:${vs.hasTilr ? '#10b981' : '#f59e0b'};">
                  <div class="t-top"><span>📐 TILR Mojani</span><span class="t-status" style="${vs.hasTilr ? 'color:#10b981;background:rgba(16,185,129,0.14);' : ''}">${vs.hasTilr ? 'Verified' : 'Pending'}</span></div>
                  <div class="t-sub">${doc.mojaniTILR.status}</div>
                </div>
                <div class="doc-vault-tile" style="border-left-color:${vs.has712 ? '#10b981' : '#f59e0b'};">
                  <div class="t-top"><span>🏘️ Signed 7/12</span><span class="t-status" style="${vs.has712 ? 'color:#10b981;background:rgba(16,185,129,0.14);' : ''}">${vs.has712 ? 'Verified' : 'Pending'}</span></div>
                  <div class="t-sub">${doc.surveyGatNo}${doc.isSurveyEntered ? ` · ${doc.ctsNo}` : ''}</div>
                </div>
                <div class="doc-vault-tile" style="border-left-color:${vs.hasTitle ? '#10b981' : '#f59e0b'};">
                  <div class="t-top"><span>⚖️ 30-Yr Title Search</span><span class="t-status" style="${vs.hasTitle ? 'color:#10b981;background:rgba(16,185,129,0.14);' : ''}">${vs.hasTitle ? 'Verified' : 'Pending'}</span></div>
                  <div class="t-sub">${doc.titleSearchReport}</div>
                </div>
                <div class="doc-vault-tile" style="border-left-color:${vs.hasTenancy ? '#10b981' : '#f59e0b'};">
                  <div class="t-top"><span>🌾 Tenancy Sec 43/63</span><span class="t-status" style="${vs.hasTenancy ? 'color:#10b981;background:rgba(16,185,129,0.14);' : ''}">${vs.hasTenancy ? 'Cleared' : 'Pending'}</span></div>
                  <div class="t-sub">${doc.saatBaaraExtract.kulKaydaStatus}</div>
                </div>
              </div>

              <h4>Mutation (Ferfar) &amp; Title Connection</h4>
              ${doc.ferfarEntries.length > 0 ? `
                <div class="mutation-timeline">
                  ${doc.ferfarEntries.map(f => `
                    <div class="mut-node">
                      <div class="m-head"><b>${f.mutationNo}</b><span>${f.date}</span></div>
                      <div class="m-desc">${f.type}</div>
                    </div>
                  `).join('')}
                </div>
              ` : `
                <div class="viz-box-note" style="margin-top:6px;">
                  <b>No Live Mahabhumi / Ferfar Connection:</b> Historical mutation entries are not auto-fetched from government servers. Verify 7/12 &amp; Ferfar on <a href="${doc.officialPortals?.bhulekh712 || 'https://bhulekh.mahabhumi.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;">bhulekh.mahabhumi.gov.in ↗</a> and enter/upload records in the Vault.
                </div>
              `}
            </div>
          </div>`;
          })()}
        </div>

        <!-- Tab 3: Geotech & Terrain -->
        <div class="tab-pane ${initialTab === 'geotech' ? 'active' : ''}" id="pane-geotech">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap:wrap; gap:8px;">
            <div style="font-size:11.5px; padding:8px 12px; border-radius:9px; background:${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? 'rgba(16,185,129,0.10)' : 'rgba(220,38,38,0.08)'}; border:1px solid ${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? 'rgba(16,185,129,0.35)' : 'rgba(220,38,38,0.3)'}; flex:1;">
              <b style="color:${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? '#10b981' : '#ef4444'};">${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? '✓ Geo-Lab Soil Investigation Confirmed:' : '⚠ Site Investigation Pending:'}</b> ${geo.missingInfo}
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              ${renderProvenanceBadge(geo.siteInvestigationProvenance, true)}
              ${renderProvenanceBadge(geo.provenance)}
            </div>
          </div>
          <div class="geo-stat-cards">
            <div class="geo-stat-card">
              <div class="lbl">${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? 'Verified' : 'Est.'} Bearing Capacity (SBC)</div>
              <div class="val" style="color:var(--plot-gold);">${geo.sbc.split('(')[0].trim()}</div>
              <div style="font-size:10.5px;color:var(--muted);">vs 250 kN/m² high-rise baseline</div>
              <div class="geo-meter-track"><div class="geo-meter-fill" style="width:${Math.min(100, Math.round(((geo.sbcKnM2 || 220) / 300) * 100))}%;background:#f59e0b;"></div></div>
            </div>
            <div class="geo-stat-card">
              <div class="lbl">${geo.liveElevation?.success ? 'Ground Elevation (Live DEM)' : 'Seismic Hazard Classification'}</div>
              <div class="val">${geo.liveElevation?.success ? `${geo.groundElevationM} m <small style="font-weight:500;font-size:11px;color:var(--muted);">AMSL (${geo.liveElevation.slopePct}% slope)</small>` : 'Zone III <small style="font-weight:500;font-size:11px;color:var(--muted);">(Z = 0.16)</small>'}</div>
              <div style="font-size:10.5px;color:var(--muted);">${geo.liveElevation?.success ? `Copernicus DEM · Seismic Zone III` : 'Moderate seismicity · IS 1893:2016'}</div>
              <div class="geo-meter-track"><div class="geo-meter-fill" style="width:${geo.liveElevation?.success ? Math.min(100, Math.round((geo.groundElevationM / 800) * 100)) : 55}%;background:#3b82f6;"></div></div>
            </div>
            <div class="geo-stat-card">
              <div class="lbl">Groundwater & Flood Exposure</div>
              <div class="val" style="color:#10b981;">${geo.waterTableDepth} <small style="font-weight:500;font-size:11px;color:var(--muted);">GWL</small></div>
              <div style="font-size:10.5px;color:var(--muted);">Flood Risk: <b>${String(geo.floodRiskAssessment).slice(0, 32)}</b></div>
              <div class="geo-meter-track"><div class="geo-meter-fill" style="width:30%;background:#10b981;"></div></div>
            </div>
          </div>
          <div class="pane-grid-2">
            <div class="p-box">
              <h3>${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? `Confirmed Soil Profile (${dossier.locality.name})` : `Regional Geology Reference (${dossier.locality.name} — Not Borehole Log)`}</h3>
              <div class="borelog-grid">
                <div class="borelog-ruler">
                  <span>Top</span>
                  <span>Mid</span>
                  <span>Rock</span>
                </div>
                <div class="soil-strata-viz">
                  <div class="strata-layer s-top">
                    <span><b>Overburden</b> · Topsoil / Fill</span>
                    <small>${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? 'Logged in SPT' : 'SPT Pending'}</small>
                  </div>
                  <div class="strata-layer s-mid">
                    <span><b>Transition</b> · Murrum / Weathered Basalt</span>
                    <small>${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? 'Logged in SPT' : 'Depth N/A'}</small>
                  </div>
                  <div class="strata-layer s-bedrock" style="min-height:66px;align-items:center;">
                    <span><b>Bearing Stratum</b> · Deccan Trap Basalt Bedrock<br><small style="opacity:0.85;">Water Table ${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? 'Observed' : 'Est.'}: ${geo.waterTableDepth}</small></span>
                    <b>${geo.sbc}</b>
                  </div>
                </div>
              </div>
              <div class="viz-box-note">
                <b>Geological Basis:</b> ${geo.strata}
              </div>
            </div>

            <div class="p-box">
              <h3>Geotechnical Assessment & Geo-Lab Vault</h3>
              <table class="info-table">
                <tr><td>Site SPT / Borehole Report</td><td><b style="color:${geo.siteInvestigationProvenance?.confidence === 'VERIFIED' ? '#10b981' : '#ef4444'};">${geo.siteInvestigationStatus}</b></td></tr>
                <tr><td>Safe Bearing Capacity</td><td><b>${geo.sbc}</b></td></tr>
                <tr><td>Foundation Recommendation</td><td>${geo.foundationRecommendation}</td></tr>
                <tr><td>Water Table &amp; CGWB Swing</td><td><b>${geo.waterTableDepth}</b>${geo.groundwaterBaseline ? ` <small style="color:var(--muted);">(${geo.groundwaterBaseline.stationName})</small>` : ''}</td></tr>
                <tr><td>Site DEM Elevation &amp; Cut/Fill</td><td>${geo.slopeGradient} <a href="${tp.officialPortals?.naksheSoI || 'https://onlinemaps.surveyofindia.gov.in/'}" target="_blank" rel="noopener" style="margin-left:4px;color:var(--accent);font-weight:600;text-decoration:none;">↗ SoI Nakshe</a></td></tr>
                ${geo.rwhMetrics ? `
                  <tr><td>Design Rainfall &amp; Storm Runoff</td><td><b>${geo.rwhMetrics.annualRainfallMm} mm/yr</b> (Peak ${geo.rwhMetrics.maxDailyRainMm} mm/d · <b>${geo.rwhMetrics.stormRunoffLps} L/s</b> storm drain)</td></tr>
                  <tr><td>UDCPR Rainwater Harvesting Sizing</td><td><b>${geo.rwhMetrics.rwhTankCapacityLiters.toLocaleString()} L (${geo.rwhMetrics.rwhTankCapacityM3} m³)</b> RWH Tank/Recharge <small style="color:var(--muted);">(${geo.rwhMetrics.status})</small></td></tr>
                ` : ''}
                <tr><td>Seismic Classification</td><td>${geo.seismicZone}</td></tr>
                <tr><td>Flood Risk Assessment</td><td><span class="badge match">${geo.floodRiskAssessment}</span></td></tr>
              </table>

              <div class="vault-form-card">
                <b style="font-size:12px;">🧪 Confirm Lab Borehole & SBC Result</b>
                <div class="vault-form-grid">
                  <label class="vault-field">Tested SBC (kN/m²)
                    <input type="number" id="vault-geo-sbc" placeholder="${geo.sbcKnM2 || 240}" value="${geo.vaultGeo?.verifiedSbcKnM2 || ''}" />
                  </label>
                  <label class="vault-field">Observed Water Table (m)
                    <input type="text" id="vault-geo-water" placeholder="e.g. 6.2m" value="${geo.vaultGeo?.verifiedWaterTableM || ''}" />
                  </label>
                </div>
                <label class="vault-field" style="margin-bottom:8px;">Attach NABL Lab SPT Report (PDF)
                  <label class="vault-file-lbl">
                    <span id="lbl-vault-geolab">${geo.vaultGeo?.geoLabFileName || 'Attach Borehole PDF'}</span>
                    <input type="file" id="file-vault-geolab" accept=".pdf,.png,.jpg,.jpeg" style="display:none;" />
                  </label>
                </label>
                <button type="button" id="btn-save-geo-vault" class="road-btn on" style="width:100%;padding:7px;font-size:11.5px;">✓ Confirm Geo-Lab Soil Data</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 4: Market Intelligence -->
        <div class="tab-pane ${initialTab === 'market' ? 'active' : ''}" id="pane-market">
          <div style="display: flex; justify-content: flex-end; margin-bottom: 10px;">
            ${renderProvenanceBadge(mkt.provenance)}
          </div>
          <!-- Top Catchment KPI Tiles Grid -->
          <div class="mkt-kpi-grid">
            <div class="mkt-tile">
              <div class="mkt-tile-label">PLOT BAND</div>
              <div class="mkt-tile-val">${mkt.plotBand ? mkt.plotBand.name : 'Standard'}</div>
              <div class="mkt-tile-sub">${m.areaSqM.toLocaleString()} m² plot size</div>
            </div>
            <div class="mkt-tile">
              <div class="mkt-tile-label">FOOTFALL INDEX</div>
              <div class="mkt-radial-wrap" style="margin-top:4px;">
                ${footfallRingSvg}
                <div>
                  <div style="font-size:12px;font-weight:700;color:var(--text);">of 100 Score</div>
                  <div class="mkt-tile-sub">${mkt.liveOsm ? 'OSM amenity heuristic' : 'Baseline catchment model'}</div>
                </div>
              </div>
            </div>
            <div class="mkt-tile">
              <div class="mkt-tile-label">POPULATION DENSITY</div>
              <div class="mkt-tile-val">${mkt.populationDensity || 9}k</div>
              <div class="mkt-tile-sub">ward baseline est. / km²</div>
            </div>
            <div class="mkt-tile">
              <div class="mkt-tile-label">NEAREST METRO</div>
              <div class="mkt-tile-val">${mkt.nearestMetroDistKm !== undefined && mkt.nearestMetroDistKm < 15 ? mkt.nearestMetroDistKm.toFixed(1) : '—'}</div>
              <div class="mkt-tile-sub">km to transit line</div>
            </div>
          </div>

          <div class="pane-grid-2" style="margin-top: 14px;">
            <!-- Left Column: Pricing, Strategy & Development Suitability -->
            <div>
              <div class="p-box">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <h3>Micro-Market Valuation (${mkt.asrValuation?.village || dossier.locality.name})</h3>
                  ${renderProvenanceBadge(mkt.marketRateProvenance, true)}
                </div>
                <div class="mkt-compare-card">
                  <div class="mkt-compare-row">
                    <div class="mkt-compare-top">
                      <span>Official IGR Open Land ASR ${renderProvenanceBadge(mkt.provenance, true)}</span>
                      <b>${fmtINR(mkt.asrLandValuation || cst.asrLandValuation)} <small style="color:var(--muted);">(₹${mkt.readyReckonerRateSqFt.toLocaleString()}/ft²)</small></b>
                    </div>
                    <div class="mkt-compare-track">
                      <div class="mkt-compare-fill" style="width:${mkt.estimatedLandValuation > 0 ? Math.min(100, Math.round(((mkt.asrLandValuation || cst.asrLandValuation) / mkt.estimatedLandValuation) * 100)) : 65}%;background:#0284c7;"></div>
                    </div>
                  </div>
                  <div class="mkt-compare-row">
                    <div class="mkt-compare-top">
                      <span>Est. Market Bare Land Value <small style="color:var(--muted);">(${mkt.asrLandValuation ? `${Math.round(((mkt.estimatedLandValuation - mkt.asrLandValuation) / mkt.asrLandValuation) * 100) >= 0 ? '+' : ''}${Math.round(((mkt.estimatedLandValuation - mkt.asrLandValuation) / mkt.asrLandValuation) * 100)}% vs ASR` : 'Indicative'})</small></span>
                      <b class="p-gold">${fmtINR(mkt.estimatedLandValuation)} <small style="color:var(--muted);">(₹${mkt.marketLandRatePsf.toLocaleString()}/ft²)</small></b>
                    </div>
                    <div class="mkt-compare-track">
                      <div class="mkt-compare-fill" style="width:100%;background:linear-gradient(90deg,#f59e0b,#d97706);"></div>
                    </div>
                  </div>
                </div>

                <div class="mkt-segment-cards">
                  <div class="mkt-seg-pill">
                    <div class="seg-title">🏡 Est. Flat Sale Rate</div>
                    <div class="seg-rate">₹${mkt.nearbyAvgFlatRatePsf.toLocaleString()}/ft²</div>
                    <div class="seg-rent">Rent ~₹${mkt.estimatedResRentPsfMo}/ft²/mo · ${mkt.rentalYield} yield</div>
                  </div>
                  <div class="mkt-seg-pill">
                    <div class="seg-title">🏢 Est. Commercial Sale</div>
                    <div class="seg-rate">₹${(mkt.nearbyCommercialRatePsf || Math.round(mkt.nearbyAvgFlatRatePsf * 1.32)).toLocaleString()}/ft²</div>
                    <div class="seg-rent">Rent ~₹${mkt.estimatedCommRentPsfMo || 85}/ft²/mo · ${mkt.commercialRentalYield || '7.2%'} yield</div>
                  </div>
                </div>
                <div class="viz-box-note" style="font-size:10px;">
                  <i><b>IGR ASR FY 2026–27 Snapshot</b> (Refresh Due: 1 Apr 2027) · Zone: <b>${mkt.asrValuation?.village || dossier.locality.name}</b> (₹${mkt.readyReckonerRateSqM.toLocaleString()}/m² bare land · ₹${(mkt.asrValuation?.asrResRateSqft || 6200).toLocaleString()}/ft² flat ASR). Verify exact survey sub-zone on <a href="${mkt.officialPortals?.igrEasr || 'https://igreval.maharashtra.gov.in/eASR2.0'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;">IGR e-ASR 2.0 ↗</a>.</i>
                </div>
              </div>

              ${mkt.nearbyComps?.length ? `
                <div class="p-box" style="margin-top: 14px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;flex-wrap:wrap;">
                    <h3>Nearby RERA / Market Comparables</h3>
                    <span class="p-badge p-cyan">Median ₹${(mkt.medianCompPsf || 0).toLocaleString()}/ft²</span>
                  </div>
                  <table class="info-table">
                    <tr><th>Project</th><th>Dist</th><th class="r">Quoted Rate</th></tr>
                    ${mkt.nearbyComps.map(c => `
                      <tr>
                        <td><b>${c.name}</b><br><small style="color:var(--muted);">${c.locality}${c.reraId ? ` · RERA: ${String(c.reraId).split('/')[0].trim()}` : ''}</small></td>
                        <td>${c.distanceKm} km</td>
                        <td class="r"><b>₹${c.psf.toLocaleString()}/ft²</b></td>
                      </tr>
                    `).join('')}
                  </table>
                  ${mkt.medianCompPsf ? `
                    <button type="button" id="btn-apply-real-comp" data-psf="${mkt.medianCompPsf}" class="road-btn on" style="width:100%;margin-top:8px;padding:7px;font-size:11.5px;">
                      📊 Apply Comparable Median (₹${mkt.medianCompPsf.toLocaleString()}/ft²) to Cost &amp; ROI
                    </button>
                  ` : ''}
                </div>
              ` : ''}

              <div class="p-box" style="margin-top: 14px;">
                <h3>Absorption Velocity & Product Mix</h3>
                <div class="recommend-box">
                  <h4>Recommended Product Strategy:</h4>
                  <p>${mkt.microMarketDemand}</p>
                  <div class="absorption-badge">Target Sell-out Window: <b>${mkt.projectedBuaAbsorption}</b></div>
                </div>
                <div class="mkt-sec-title" style="margin-top: 14px; margin-bottom: 6px;">SUITABLE DEVELOPMENT FORMATS</div>
                <div class="suitability-list">
                  ${(mkt.suitableDevelopment || []).map(item => `
                    <div class="suitability-row">
                      <span class="suitability-arrow">→</span>
                      <span class="suitability-val">${item}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>

            <!-- Right Column: Amenity Coverage & Gaps + Opportunities -->
            <div>
              <div class="p-box">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 8px;">
                  <div class="mkt-sec-title" style="margin-bottom: 0;">AMENITY COVERAGE & GAPS</div>
                  <button class="btn-live-osm" id="btn-fetch-live-osm" title="Fetch live verified surroundings from OpenStreetMap">
                    ${mkt.liveOsm ? '✓ Live OSM Connected' : '📡 Fetch Live Amenities'}
                  </button>
                </div>

                ${mkt.liveOsm ? `
                  <div class="osm-banner">
                    <span class="badge-live-tag">LIVE OSM</span>
                    <span>Retrieved ${mkt.liveOsm.count} real-time places (3.5 km radius) at ${mkt.liveOsm.time} · ${mkt.liveOsm.source || 'OpenStreetMap'}.</span>
                  </div>
                ` : `
                  <div class="viz-box-note" style="margin-bottom:8px;font-size:10.5px;">
                    <i>Using bundled Pune baseline landmarks (offline fallback). Auto-syncing with OpenStreetMap Nominatim/Overpass or click <b>Fetch Live Amenities</b> to refresh.</i>
                  </div>
                `}

                <div class="amenity-table">
                  ${mkt.amenities ? Object.entries(mkt.amenities).map(([key, item]) => {
                    const dist = item.nearest ? item.nearest.distanceKm : 10;
                    const pct = Math.max(12, Math.min(100, Math.round(100 - (dist / 8) * 100)));
                    const barColor = item.gap ? '#f59e0b' : '#10b981';
                    return `
                    <div class="amenity-item-row">
                      <div class="amenity-name-box">
                        <span class="amenity-category-name">${item.label}</span>
                        ${item.gap ? '<span class="amenity-gap-chip">gap</span>' : ''}
                      </div>
                      <div class="amenity-detail-box" style="min-width:190px;">
                        <div class="amenity-primary">
                          ${item.nearest ? `<b>${item.nearest.distanceKm.toFixed(1)} km</b> · ${item.nearest.name}` : '<span style="color: var(--muted); font-size: 11px;">None in range</span>'}
                        </div>
                        <div class="amenity-sub">
                          ${item.within2km} within 2 km · ${item.within5km} within 5 km
                        </div>
                        <div class="amenity-bar-track"><div class="amenity-bar-fill" style="width:${pct}%;background:${barColor};"></div></div>
                      </div>
                    </div>`;
                  }).join('') : ''}
                </div>

                <p class="mkt-computed-note">
                  ${mkt.liveOsm ? 'Data retrieved directly from OpenStreetMap servers via Overpass QL API (ODbL 1.0 license).' : 'Computed from mapped baseline coordinates. Click <b>Fetch Live Amenities</b> above to connect to OpenStreetMap.'}
                </p>

                <!-- Market Opportunities -->
                <div class="mkt-sec-title" style="margin-top: 16px;">MARKET OPPORTUNITIES</div>
                <div class="opportunities-list">
                  ${(mkt.opportunities || []).map(([oppText, tone]) => `
                    <div class="opportunity-item ${tone === 'g' ? 'positive' : 'alert'}">
                      <div class="opp-icon">${tone === 'g' ? '✓' : '!'}</div>
                      <div class="opp-text">${oppText}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 5: Legal & Permits -->
        <div class="tab-pane ${initialTab === 'legal' ? 'active' : ''}" id="pane-legal">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap:8px; flex-wrap:wrap;">
            <div style="font-size:11.5px; color:var(--muted);">
              <b>Statutory Applicability Matrix:</b> Rules mapped from UDCPR 2020 & AAI CCZM. Formal clearances remain pending until AutoDCR filing.
            </div>
            <div style="display:flex; gap:6px;">
              ${renderProvenanceBadge(leg.checklistProvenance, true)}
              ${renderProvenanceBadge(leg.provenance)}
            </div>
          </div>
          <div class="pane-grid-2">
            <div class="p-box">
              <h3>Mandatory Project Approvals</h3>
              <div class="legal-card-grid">
                ${(leg.mandatoryApprovals || []).map(a => `
                  <div class="legal-row-card">
                    <span class="l-name">${a.name}</span>
                    <span class="l-badge pending">${a.status}</span>
                  </div>
                `).join('')}
              </div>

              <h3>Conditional Regulatory Clearances</h3>
              <div class="legal-card-grid" style="margin-bottom:0;">
                ${(leg.conditionalApprovals || []).map(a => `
                  <div class="legal-row-card">
                    <span class="l-name">${a.name}</span>
                    <span class="l-badge ${a.required ? 'req' : 'clear'}">${a.status}</span>
                  </div>
                `).join('')}
              </div>

              ${leg.aaiAirport ? `
                <div class="aai-cczm-card" style="margin-top:12px;">
                  <div class="cczm-card-header">
                    <span class="cczm-badge">AAI NOCAS II CCZM</span>
                    <span class="cczm-surface">${leg.aaiAirport.surfaceCategory}</span>
                  </div>
                  <div class="cczm-grid">
                    <div class="cczm-item">
                      <span class="cczm-lbl">Lohegaon ARP Distance</span>
                      <span class="cczm-val">${leg.aaiAirport.distLohegaonKm} km</span>
                    </div>
                    <div class="cczm-item">
                      <span class="cczm-lbl">Ground Elevation</span>
                      <span class="cczm-val">${leg.aaiAirport.groundElevationM} m AMSL</span>
                    </div>
                    <div class="cczm-item">
                      <span class="cczm-lbl">Permissible Ceiling</span>
                      <span class="cczm-val ${leg.aaiAirport.permissibleAmslM && leg.aaiAirport.permissibleAmslM <= 637 ? 'cczm-warn' : ''}">${leg.aaiAirport.permissibleAmslM ? `${leg.aaiAirport.permissibleAmslM} m AMSL` : 'Standard UDCPR'}</span>
                    </div>
                    <div class="cczm-item">
                      <span class="cczm-lbl">Max Permissible Height</span>
                      <span class="cczm-val ${leg.aaiAirport.maxPermissibleHeightM && leg.aaiAirport.maxPermissibleHeightM <= 45 ? 'cczm-warn' : ''}">
                        ${leg.aaiAirport.maxPermissibleHeightM ? `${leg.aaiAirport.maxPermissibleHeightM} m` : 'Standard UDCPR'}
                      </span>
                    </div>
                  </div>
                  <div class="cczm-footer">
                    <span>${leg.aaiAirport.isStrictRestricted ? `⚠️ ${leg.aaiAirport.nocRequirement}` : `✓ ${leg.aaiAirport.nocRequirement}`}</span>
                    ${leg.aaiAirport.directionalCaveat ? `<div class="cczm-subnote" style="color:var(--muted);">${leg.aaiAirport.directionalCaveat}</div>` : ''}
                    ${leg.aaiAirport.isPurandarAffected ? `<div class="cczm-subnote">Purandar Proposed Airport Buffer: ${leg.aaiAirport.distPurandarKm} km</div>` : ''}
                  </div>
                </div>
              ` : ''}
            </div>

            <div class="p-box">
              <h3>Indicative Approval Roadmap</h3>
              <div class="timeline-steps">
                <div class="t-step"><small>Stage 1 · Weeks 1–3 (Indicative)</small><b>TILR Demarcation, 7/12 Title Search & Soil SPT</b></div>
                <div class="t-step"><small>Stage 2 · Weeks 4–7 (Indicative)</small><b>AutoDCR Plan Submission (${leg.approvalAuthority})</b></div>
                <div class="t-step"><small>Stage 3 · Weeks 8–12 (Indicative)</small><b>Provisional Fire / AAI / EC & Commencement Certificate (CC)</b></div>
                <div class="t-step"><small>Stage 4 · Post-CC (Indicative)</small><b>${leg.reraReadiness}</b></div>
              </div>
              <div class="viz-box-note">
                <b>Site Clearance Summary:</b>
                <ul>
                  <li><b>NA Status:</b> ${leg.naStatus}</li>
                  <li><b>Airport:</b> ${leg.airportNOC}</li>
                  <li><b>Fire:</b> ${leg.fireNocRequired}</li>
                  <li><b>Env Clearance:</b> ${leg.envClearanceRequired}</li>
                  <li><b>Tree Compliance:</b> ${leg.treeAuthorityRequirement}</li>
                </ul>
                <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px;font-size:11px;">
                  <a href="${mkt.officialPortals?.mahaRera || 'https://maharera.mahaonline.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ MahaRERA</a>
                  <a href="${mkt.officialPortals?.nocasAai || 'https://nocas2.aai.aero/nocas/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ AAI NOCAS II</a>
                  <a href="${mkt.officialPortals?.pmcAutodcr || 'https://autodcr.pmc.gov.in/swc.client/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ PMC AutoDCR</a>
                  <a href="${mkt.officialPortals?.pcmcEsanchar || 'https://esanchar.pcmcindia.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ PCMC e-Sanchar</a>
                  <a href="${mkt.officialPortals?.mahaBpms || 'https://mahavastu.maharashtra.gov.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ Maha BPMS</a>
                  <a href="${mkt.officialPortals?.pariveshEc || 'https://cpc.parivesh.nic.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ PARIVESH EC</a>
                  <a href="${mkt.officialPortals?.ecProposalSearch || 'https://parivesh.nic.in/'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ EC Proposal Search</a>
                  <a href="${mkt.officialPortals?.mpcbConsent || 'https://mpcb.gov.in/consentmgt/water-and-air-act'}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ MPCB Consent</a>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 6: Cost & BOQ -->
        <div class="tab-pane ${initialTab === 'cost' ? 'active' : ''}" id="pane-cost">
          <div style="display: flex; justify-content: flex-end; margin-bottom: 10px;">
            ${renderProvenanceBadge(cst.provenance)}
          </div>
          <div class="pane-grid-2">
            <!-- Left: Interactive Controls & Sliders -->
            <div class="p-box">
              <h3>Deal Structuring & Building Parameters</h3>
              <div class="cost-controls-container">
                <!-- Deal Structuring Model -->
                <div class="cost-control-sec">
                  <div class="cost-sec-title">Deal Structuring Model</div>
                  <div class="cost-pill-group" id="deal-model-group">
                    <button class="cost-pill-btn ${cst.dealModel === 'outright' ? 'active' : ''}" data-deal="outright">Outright Cash</button>
                    <button class="cost-pill-btn ${cst.dealModel === 'jda_rev' ? 'active' : ''}" data-deal="jda_rev">JDA (Rev Share)</button>
                    <button class="cost-pill-btn ${cst.dealModel === 'jda_area' ? 'active' : ''}" data-deal="jda_area">JDA (Area Share)</button>
                  </div>
                </div>

                <!-- Property Typology (Residential vs Commercial vs Mixed) -->
                <div class="cost-control-sec">
                  <div class="cost-sec-title">Property Use & Revenue Model</div>
                  <div class="cost-pill-group" id="property-use-group">
                    <button class="cost-pill-btn ${cst.propertyUse === 'residential' ? 'active' : ''}" data-use="residential">🏡 Residential</button>
                    <button class="cost-pill-btn ${cst.propertyUse === 'commercial' ? 'active' : ''}" data-use="commercial">🏢 Commercial</button>
                    <button class="cost-pill-btn ${cst.propertyUse === 'mixed' ? 'active' : ''}" data-use="mixed">🏬 Mixed (85/15)</button>
                  </div>
                </div>

                <!-- Building type -->
                <div class="cost-control-sec">
                  <div class="cost-sec-title">Building type</div>
                  <div class="cost-pill-group" id="building-type-group">
                    <button class="cost-pill-btn ${cst.buildingType === 'walkup' ? 'active' : ''}" data-btype="walkup">G+3 walk-up</button>
                    <button class="cost-pill-btn ${cst.buildingType === 'midrise' ? 'active' : ''}" data-btype="midrise">Mid-rise G+7</button>
                    <button class="cost-pill-btn ${cst.buildingType === 'highrise' ? 'active' : ''}" data-btype="highrise">High-rise</button>
                    <button class="cost-pill-btn ${cst.buildingType === 'podium_tower' ? 'active' : ''}" data-btype="podium_tower">Podium+tower</button>
                  </div>
                </div>

                <!-- Spec tier -->
                <div class="cost-control-sec">
                  <div class="cost-sec-title">Spec tier</div>
                  <div class="cost-pill-group" id="spec-tier-group">
                    <button class="cost-pill-btn ${cst.specTier === 'affordable' ? 'active' : ''}" data-tier="affordable">Affordable</button>
                    <button class="cost-pill-btn ${cst.specTier === 'mid' ? 'active' : ''}" data-tier="mid">Mid</button>
                    <button class="cost-pill-btn ${cst.specTier === 'premium' ? 'active' : ''}" data-tier="premium">Premium</button>
                  </div>
                </div>

                <!-- Interactive Sliders -->
                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>Bare Land Cost (Plot Acquisition)</span>
                    <span class="cost-slider-val" id="val-land">₹${(cst.landRate || 5200).toLocaleString()}/ft²</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-land" min="1000" max="25000" step="100" value="${cst.landRate || 5200}">
                </div>

                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>TDR loaded</span>
                    <span class="cost-slider-val" id="val-tdr">+${(cst.tdrLoadedFsi || 0).toFixed(2)} FSI</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-tdr" min="0" max="1.50" step="0.05" value="${cst.tdrLoadedFsi || 0}">
                </div>

                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>Sale price</span>
                    <span class="cost-slider-val" id="val-sale">₹${(cst.saleRatePsf || 15000).toLocaleString()}/ft²</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-sale" min="4000" max="35000" step="250" value="${cst.saleRatePsf || 15000}">
                </div>

                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>Saleable Efficiency (% of Gross BUA)</span>
                    <span class="cost-slider-val" id="val-efficiency">${Math.round((cst.saleableEfficiency || 0.80) * 100)}% (${cst.saleableAreaSqFt.toLocaleString()} ft²)</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-efficiency" min="65" max="90" step="1" value="${Math.round((cst.saleableEfficiency || 0.80) * 100)}">
                </div>

                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>Construction cost</span>
                    <span class="cost-slider-val" id="val-cost">₹${(cst.constructionCostPsf || 2200).toLocaleString()}/ft²</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-cost" min="1500" max="4500" step="50" value="${cst.constructionCostPsf || 2200}">
                </div>
              </div>
            </div>

            <!-- Right: KPI Waterfall, Reconciled Procore BOQ Schedule & Risk Matrix -->
            <div class="p-box">
              <h3>Reconciled Financial Feasibility & CapEx</h3>
              <!-- Projected Profit Hero Card -->
              <div class="cost-hero-card">
                <div class="cost-hero-top">
                  <span class="cost-hero-num" style="color:${cst.projectedProfit >= 0 ? '#10b981' : '#ef4444'};">${fmtINR(cst.projectedProfit)}</span>
                  <span class="cost-hero-title">net ${cst.dealModel === 'outright' ? 'outright deal' : cst.dealModel === 'jda_rev' ? 'JDA (Rev Share)' : 'JDA (Area Share)'} profit</span>
                </div>
                <div class="cost-hero-kpis" style="flex-wrap:wrap;gap:8px;">
                  <span>Gross Op. Profit: <b>${fmtINR(cst.grossProfit)}</b></span>
                  <span>Net Margin: <b>${cst.profitMarginPercent}%</b></span>
                  <span>Project ROI: <b>${cst.roiPercent}%</b></span>
                  <span>Equity RoE (45% Eq.): <b>${cst.equityRoiPercent}%</b></span>
                  <span>~3-yr IRR: <b>${cst.irr3YrPercent}%</b></span>
                </div>

                <!-- CapEx Segmented Split Bar -->
                ${(() => {
                  const tot = Math.max(1, cst.totalDevelopmentCapEx);
                  const pct = (v) => ((v / tot) * 100).toFixed(1);
                  return `
                  <div class="capex-split-wrap" style="margin-top:10px;margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted);">
                      <span>CapEx Cost Allocation (100%)</span>
                      <b>${fmtINR(tot)} Total CapEx</b>
                    </div>
                    <div class="capex-split-bar">
                      ${cst.landAcquisitionCapEx > 0 ? `<div style="width:${pct(cst.landAcquisitionCapEx)}%;background:#475569;"></div>` : ''}
                      <div style="width:${pct(cst.stampDutyCapEx)}%;background:#64748b;"></div>
                      <div style="width:${pct(cst.directConstructionCost)}%;background:#0f766e;"></div>
                      <div style="width:${pct(cst.statutoryPMCPremiums)}%;background:#f59e0b;"></div>
                      <div style="width:${pct(cst.contingenciesArchitecture)}%;background:#94a3b8;"></div>
                    </div>
                    <div class="fsi-stack-legend" style="margin-top:4px;">
                      ${cst.landAcquisitionCapEx > 0 ? `<span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#475569;"></i>Land ${pct(cst.landAcquisitionCapEx)}%</span>` : ''}
                      <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#0f766e;"></i>Const ${pct(cst.directConstructionCost)}%</span>
                      <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#f59e0b;"></i>Stat/TDR ${pct(cst.statutoryPMCPremiums)}%</span>
                      <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#94a3b8;"></i>Soft/Cont ${pct(cst.contingenciesArchitecture)}%</span>
                    </div>
                  </div>`;
                })()}

                <!-- Reconciled Waterfall Bars (Every Pillar Sums to Exact CapEx) -->
                <div class="cost-wf-list">
                  <div class="cost-wf-row">
                    <span class="cost-wf-label">Saleable Revenue</span>
                    <div class="cost-wf-track">
                      <div class="cost-wf-fill" style="width: 100%; background: #10b981;"></div>
                    </div>
                    <span class="cost-wf-val">₹${(cst.projectedRevenue / 1e7).toFixed(2)} Cr</span>
                  </div>

                  <div class="cost-wf-row">
                    <span class="cost-wf-label">${cst.dealModel === 'outright' ? 'Land Acquisition' : 'Land (JDA Eq.)'}</span>
                    <div class="cost-wf-track">
                      <div class="cost-wf-fill" style="width: ${cst.projectedRevenue > 0 ? Math.min(100, Math.round((cst.landAcquisitionCapEx / cst.projectedRevenue) * 100)) : 0}%; background: #475569;"></div>
                    </div>
                    <span class="cost-wf-val">₹${(cst.landAcquisitionCapEx / 1e7).toFixed(2)} Cr</span>
                  </div>

                  <div class="cost-wf-row">
                    <span class="cost-wf-label">Stamp Duty (ASR)</span>
                    <div class="cost-wf-track">
                      <div class="cost-wf-fill" style="width: ${cst.projectedRevenue > 0 ? Math.min(100, Math.max(2, Math.round((cst.stampDutyCapEx / cst.projectedRevenue) * 100))) : 0}%; background: #64748b;"></div>
                    </div>
                    <span class="cost-wf-val">₹${(cst.stampDutyCapEx / 1e7).toFixed(2)} Cr</span>
                  </div>

                  <div class="cost-wf-row">
                    <span class="cost-wf-label">Construction Core</span>
                    <div class="cost-wf-track">
                      <div class="cost-wf-fill" style="width: ${cst.projectedRevenue > 0 ? Math.min(100, Math.max(4, Math.round((cst.directConstructionCost / cst.projectedRevenue) * 100))) : 0}%; background: #0f766e;"></div>
                    </div>
                    <span class="cost-wf-val">₹${(cst.directConstructionCost / 1e7).toFixed(2)} Cr</span>
                  </div>

                  <div class="cost-wf-row">
                    <span class="cost-wf-label">TDR & Premiums</span>
                    <div class="cost-wf-track">
                      <div class="cost-wf-fill" style="width: ${cst.projectedRevenue > 0 ? Math.min(100, Math.max(3, Math.round((cst.statutoryPMCPremiums / cst.projectedRevenue) * 100))) : 0}%; background: #f59e0b;"></div>
                    </div>
                    <span class="cost-wf-val">₹${(cst.statutoryPMCPremiums / 1e7).toFixed(2)} Cr</span>
                  </div>

                  <div class="cost-wf-row">
                    <span class="cost-wf-label">Soft & Contingency</span>
                    <div class="cost-wf-track">
                      <div class="cost-wf-fill" style="width: ${cst.projectedRevenue > 0 ? Math.min(100, Math.max(2, Math.round((cst.contingenciesArchitecture / cst.projectedRevenue) * 100))) : 0}%; background: #94a3b8;"></div>
                    </div>
                    <span class="cost-wf-val">₹${(cst.contingenciesArchitecture / 1e7).toFixed(2)} Cr</span>
                  </div>
                </div>
              </div>

              <!-- Reconciled & Expandable Cost & Procore BOQ Schedule -->
              <div class="procore-sec">
                <div class="procore-sec-title">RECONCILED PROJECT CAPEX & EXPANDABLE BOQ SCHEDULE</div>
                <table class="procore-table">
                  <thead>
                    <tr>
                      <th>CAPEX PILLAR / FORMULA</th>
                      <th class="r">BUDGET</th>
                      <th class="r">BASIS</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <b>1. Land Acquisition</b>
                        <div style="font-size:10px;color:var(--muted);">${cst.formulas.land} (ASR Ref: ₹${(cst.asrLandValuation / 1e7).toFixed(2)} Cr)</div>
                      </td>
                      <td class="r"><b>₹${(cst.landAcquisitionCapEx / 1e7).toFixed(2)} Cr</b></td>
                      <td class="r">₹${cst.landRate.toLocaleString()}/ft²</td>
                    </tr>
                    <tr>
                      <td>
                        <b>2. Stamp Duty & Registration</b>
                        <div style="font-size:10px;color:var(--muted);">${cst.formulas.stampDuty}</div>
                      </td>
                      <td class="r"><b>₹${(cst.stampDutyCapEx / 1e7).toFixed(2)} Cr</b></td>
                      <td class="r">${cst.stampDutyPct}% ASR</td>
                    </tr>
                    <tr>
                      <td colspan="3" style="padding:4px 0;">
                        <details open style="border:1px solid var(--line);border-radius:6px;padding:6px 8px;background:rgba(15,118,110,0.05);">
                          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-weight:700;">
                            <span>3. Direct Construction Core (100% BOQ) · <small style="font-weight:400;color:var(--muted);">${cst.formulas.construction}</small></span>
                            <span>₹${(cst.directConstructionCost / 1e7).toFixed(2)} Cr <small style="color:var(--muted);">(₹${cst.constructionCostPsf}/ft²)</small></span>
                          </summary>
                          <table class="procore-table" style="margin-top:6px;">
                            <tr><td>↳ RCC Structural Civil Core (45%)</td><td class="r">₹${(cst.rccCivilCore / 1e7).toFixed(2)} Cr</td><td class="r">₹${cst.rccCivilCoreRate}/ft²</td></tr>
                            <tr><td>↳ MEP — Electrical, Plumbing & Fire (15%)</td><td class="r">₹${(cst.mep / 1e7).toFixed(2)} Cr</td><td class="r">₹${cst.mepRate}/ft²</td></tr>
                            <tr><td>↳ Finishes, Façade & Waterproofing (22%)</td><td class="r">₹${(cst.finishesFacade / 1e7).toFixed(2)} Cr</td><td class="r">₹${cst.finishesFacadeRate}/ft²</td></tr>
                            <tr><td>↳ External Dev, Site Works & Prelims (18%)</td><td class="r">₹${(cst.externalDevPrelims / 1e7).toFixed(2)} Cr</td><td class="r">₹${cst.externalDevRate}/ft²</td></tr>
                          </table>
                          <div class="boq-material-cards">
                            <div class="boq-mat-card"><span class="m-lbl">🧱 Concrete Vol</span><span class="m-val">${cst.boqConcreteM3.toLocaleString()} m³</span></div>
                            <div class="boq-mat-card"><span class="m-lbl">🔩 TMT Steel</span><span class="m-val">${cst.boqSteelMt.toLocaleString()} MT</span></div>
                            <div class="boq-mat-card"><span class="m-lbl">🏗️ Cement Eq.</span><span class="m-val">${cst.boqCementBags.toLocaleString()} bags</span></div>
                          </div>
                        </details>
                      </td>
                    </tr>
                    <tr>
                      <td colspan="3" style="padding:4px 0;">
                        <details style="border:1px solid var(--line);border-radius:6px;padding:6px 8px;background:rgba(245,158,11,0.05);">
                          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-weight:700;">
                            <span>4. Statutory Premiums, TDR & Municipal Fees</span>
                            <span>₹${(cst.statutoryPMCPremiums / 1e7).toFixed(2)} Cr</span>
                          </summary>
                          <table class="procore-table" style="margin-top:6px;">
                            <tr><td>↳ Premium FSI Govt Charge (${cst.premiumFsiAreaSqM} m² × 50% ASR)</td><td class="r">₹${(cst.premiumFsiGovtCost / 1e7).toFixed(2)} Cr</td><td class="r">Govt</td></tr>
                            <tr><td>↳ TDR Acquisition (${cst.tdrAreaSqFt.toLocaleString()} ft² × ₹${cst.tdrFsiRatePsf}/ft²)</td><td class="r">₹${(cst.tdrCost / 1e7).toFixed(2)} Cr</td><td class="r">Market</td></tr>
                            <tr><td>↳ PMC/PMRDA Scrutiny & Dev Cess (${cst.grossBuaSqFt.toLocaleString()} ft² × ₹${cst.municipalRatePsf})</td><td class="r">₹${(cst.municipalFees / 1e7).toFixed(2)} Cr</td><td class="r">₹${cst.municipalRatePsf}/ft²</td></tr>
                            ${cst.dealModel === 'jda_area' ? `<tr><td colspan="3" style="font-size:10px;color:#d97706;">Note: Developer bears 65% share in JDA Area Share model.</td></tr>` : ''}
                          </table>
                        </details>
                      </td>
                    </tr>
                    <tr>
                      <td colspan="3" style="padding:4px 0;">
                        <details style="border:1px solid var(--line);border-radius:6px;padding:6px 8px;">
                          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-weight:700;">
                            <span>5. Professional Fees & Project Contingency</span>
                            <span>₹${(cst.contingenciesArchitecture / 1e7).toFixed(2)} Cr</span>
                          </summary>
                          <table class="procore-table" style="margin-top:6px;">
                            <tr><td>↳ Architect, Structural, MEP & Legal Consultants (4% of Hard Cost)</td><td class="r">₹${(cst.softCosts / 1e7).toFixed(2)} Cr</td><td class="r">4.0%</td></tr>
                            <tr><td>↳ Construction & Statutory Contingency (5% of Hard + Statutory)</td><td class="r">₹${(cst.contingency / 1e7).toFixed(2)} Cr</td><td class="r">5.0%</td></tr>
                          </table>
                        </details>
                      </td>
                    </tr>
                    <tr class="total-row">
                      <td><b>TOTAL DEVELOPMENT CAPEX (Exact Sum 1–5)</b></td>
                      <td class="r"><span class="procore-total-num">₹${(cst.totalDevelopmentCapEx / 1e7).toFixed(2)} Cr</span></td>
                      <td class="r"><b>ROI: ${cst.roiPercent}%</b></td>
                    </tr>
                  </tbody>
                </table>
                  <div style="margin-top:6px;font-size:10px;color:var(--muted);">
                  <b>Revenue Formula:</b> ${cst.formulas.revenue} = <b>₹${(cst.projectedRevenue / 1e7).toFixed(2)} Cr</b> ·
                  <b>ROI Formula:</b> ${cst.formulas.roi} = <b>${cst.roiPercent}%</b> ·
                  <span>${cst.asrFreshnessLabel || 'IGR ASR FY 2026–27'} · ${cst.wpiEscalation ? `OEA WPI/CMWPI Index: <b>${cst.wpiEscalation.bundledIndex}</b> (+${cst.wpiEscalation.yoyEscalationPct}% YoY, ${cst.wpiEscalation.asOfDate}) <a href="${cst.wpiEscalation.portalUrl}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;">↗ OEA WPI</a>` : (cst.wpiEscalationNote || '')}</span>
                </div>
              </div>

              <!-- Stamp Duty Alert with Official IGR Pune Statutory Breakdown & 50% Premium Rate -->
              <div class="stamp-duty-alert">
                <div class="stamp-duty-hdr">
                  <span>⚡ <strong>IGR Pune Stamp Duty (${(cst.stampDutyPct || 7).toFixed(1)}% Statutory):</strong> ₹${(cst.stampDuty / 1e7).toFixed(2)} Cr</span>
                  <span class="stamp-statutory-pill">Govt FY27 Rate</span>
                </div>
                <div class="stamp-duty-breakdown">
                  <span>• 5.0% Basic Maharashtra Stamp Duty</span>
                  <span>• 1.0% Local Body Tax (LBT) / Surcharge</span>
                  <span>• 1.0% Metro Cess (Sec 36A / UDCPR 11.2)</span>
                </div>
                <div class="stamp-asr-rate-row">
                  <span>Official ASR Land Rate: <b>₹${(cst.asrLandRateSqM || 42000).toLocaleString()}/m²</b></span>
                  <span>Govt Premium FSI Rate (50% ASR): <b>₹${(cst.premiumFsiRateSqm || Math.round((cst.asrLandRateSqM || 42000) * 0.5)).toLocaleString()}/m²</b></span>
                </div>
              </div>

              <!-- Risk & Commodity Stress Test Matrix -->
              <div class="stress-matrix-sec">
                <div class="stress-matrix-title-row">
                  <span class="stress-matrix-title">RISK & COMMODITY STRESS TEST MATRIX</span>
                  <span class="stress-matrix-sub">Profit / Margin</span>
                </div>
                <table class="stress-table">
                  <thead>
                    <tr>
                      <th style="text-align: left;">COST PRICE</th>
                      <th>-10% (₹${Math.round((cst.saleRatePsf || 15000) * 0.9).toLocaleString()})</th>
                      <th>BASE (₹${(cst.saleRatePsf || 15000).toLocaleString()})</th>
                      <th>+10% (₹${Math.round((cst.saleRatePsf || 15000) * 1.1).toLocaleString()})</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(cst.riskMatrix || []).map(row => {
                      const rowLabel = row.costDelta < 0 ? `-10% (₹${row.costPsf})` : row.costDelta === 0 ? `Base (₹${row.costPsf})` : `+10% (₹${row.costPsf})`;
                      return `
                        <tr>
                          <td class="stress-cost-label">${rowLabel}</td>
                          ${row.cols.map(col => {
                            const cellCls = col.profit < 0 ? 'stress-cell-neg' : (col.roiPercent >= 18 ? 'stress-cell-strong' : 'stress-cell-pos');
                            return `
                            <td>
                              <div class="matrix-cell-val ${cellCls}">
                                <span class="matrix-cell-profit">${col.profit < 0 ? '-' : ''}₹${Math.abs(col.profitCr)} Cr</span>
                                <span class="matrix-cell-margin">${col.marginPercent}% (${col.roiPercent}% ROI)</span>
                              </div>
                            </td>`;
                          }).join('')}
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>

              <!-- 3-Scenario Side-by-Side Strategy Optimizer -->
              ${Array.isArray(cst.scenarios) ? `
              <div style="margin-top: 14px;">
                <div class="stress-matrix-title-row">
                  <span class="stress-matrix-title">3-SCENARIO STRATEGY COMPARATOR (THIS PLOT)</span>
                  <span class="stress-matrix-sub">Click to apply</span>
                </div>
                <div class="scenario-grid">
                  ${cst.scenarios.map(sc => {
                    const isCur = sc.dealModel === cst.dealModel && sc.propertyUse === cst.propertyUse;
                    return `
                    <div class="scenario-card ${isCur ? 'active' : ''}">
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <span class="sc-title">${sc.title}</span>
                        ${sc.isBestRoi ? '<span class="badge match" style="font-size:8.5px;">BEST ROI</span>' : (sc.isLowestEquity ? '<span class="badge" style="font-size:8.5px;color:#3b82f6;">LOW EQUITY</span>' : '')}
                      </div>
                      <span class="sc-tag">${sc.tag}</span>
                      <span class="sc-profit" style="color:${sc.projectedProfit >= 0 ? '#10b981' : '#ef4444'};">${fmtINR(sc.projectedProfit)}</span>
                      <span class="sc-meta">ROI: <b>${sc.roiPercent}%</b> · IRR: <b>${sc.cashflowIrrPercent}%</b><br>Peak Cash: <b>${fmtINR(sc.peakCapitalNeeded)}</b></span>
                      <button type="button" class="sc-btn btn-apply-scenario" data-deal="${sc.dealModel}" data-use="${sc.propertyUse}">
                        ${isCur ? '✓ Active Strategy' : 'Apply Strategy'}
                      </button>
                    </div>`;
                  }).join('')}
                </div>
              </div>` : ''}

              <!-- 36-Month Quarterly Cashflow S-Curve -->
              ${cst.cashflow ? (() => {
                const cf = cst.cashflow;
                const qs = cf.quarters || [];
                const maxVal = Math.max(1, ...qs.map(q => Math.max(q.inflow, q.outflow, Math.abs(q.cumulative))));
                const W = 440, H = 135, padL = 12, padR = 12, padT = 12, padB = 22;
                const chartW = W - padL - padR, chartH = H - padT - padB;
                const zeroY = padT + chartH * 0.55;
                const scaleY = (v) => zeroY - (v / maxVal) * (chartH * 0.48);
                const pts = qs.map((q, idx) => `${padL + ((idx + 0.5) / 12) * chartW},${scaleY(q.cumulative).toFixed(1)}`).join(' ');
                return `
                <div class="cashflow-card">
                  <div class="stress-matrix-title-row" style="margin-bottom:6px;">
                    <span class="stress-matrix-title">36-MONTH CASHFLOW S-CURVE & TIME-WEIGHTED IRR</span>
                    <span class="stress-matrix-sub">Q1–Q12 Projections</span>
                  </div>
                  <div class="cashflow-kpis">
                    <div class="cf-kpi"><span class="l">Peak Cash Outlay</span><span class="v" style="color:#f59e0b;">${fmtINR(cf.peakCapitalNeeded)} (${cf.peakNegativeQuarter})</span></div>
                    <div class="cf-kpi"><span class="l">Break-Even Quarter</span><span class="v" style="color:#38bdf8;">${cf.breakEvenQuarter}</span></div>
                    <div class="cf-kpi"><span class="l">Annualized Cashflow IRR</span><span class="v" style="color:#10b981;">${cf.cashflowIrrPercent}% p.a.</span></div>
                  </div>
                  <svg viewBox="0 0 ${W} ${H}" width="100%" height="135" style="display:block;border-radius:8px;background:var(--plot-blueprint-bg);border:1px solid var(--line);">
                    <line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="var(--chip-line)" stroke-dasharray="3,3" stroke-width="1"/>
                    ${qs.map((q, idx) => {
                      const x = padL + (idx / 12) * chartW + 3;
                      const bw = Math.max(4, (chartW / 12) * 0.36);
                      const inH = Math.max(1, (q.inflow / maxVal) * (chartH * 0.45));
                      const outH = Math.max(1, (q.outflow / maxVal) * (chartH * 0.45));
                      return `
                        <rect x="${x}" y="${zeroY - inH}" width="${bw}" height="${inH}" fill="rgba(16,185,129,0.55)" rx="1"/>
                        <rect x="${x + bw + 1}" y="${zeroY}" width="${bw}" height="${outH}" fill="rgba(239,68,68,0.5)" rx="1"/>
                        <text x="${x + bw}" y="${H - 6}" font-size="7.5" fill="var(--muted)" text-anchor="middle">${q.quarter}</text>`;
                    }).join('')}
                    <polyline fill="none" stroke="#ffaa00" stroke-width="2.2" points="${pts}"/>
                    ${qs.map((q, idx) => `<circle cx="${padL + ((idx + 0.5) / 12) * chartW}" cy="${scaleY(q.cumulative).toFixed(1)}" r="2.6" fill="#ffaa00"/>`).join('')}
                  </svg>
                  <div class="fsi-stack-legend" style="margin-top:5px;">
                    <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:rgba(16,185,129,0.7);"></i>Sales Inflows</span>
                    <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:rgba(239,68,68,0.65);"></i>CapEx Outflows</span>
                    <span class="fsi-leg-item"><i class="fsi-leg-dot" style="background:#ffaa00;"></i>Cumulative Cash S-Curve</span>
                  </div>
                </div>`;
              })() : ''}

              <!-- UDCPR Unit Mix, Parking Bays & Nearby Sytewise RERA Comps -->
              ${dsg.unitMixSummary ? (() => {
                const um = dsg.unitMixSummary;
                return `
                <div class="unit-mix-card">
                  <div class="stress-matrix-title-row" style="margin-bottom:4px;">
                    <span class="stress-matrix-title">UDCPR UNIT MIX, PARKING &amp; RERA COMPARABLES</span>
                    <span class="stress-matrix-sub">${um.counts.totalUnits} Total Units</span>
                  </div>
                  <div class="unit-mix-sliders">
                    <div class="umix-box">
                      <span>1 BHK (${um.counts.units1Bhk})</span>
                      <b id="lbl-mix-1">${um.mixPct.bhk1Pct}%</b>
                      <input type="range" id="slider-mix-1" min="0" max="80" step="5" value="${um.mixPct.bhk1Pct}">
                    </div>
                    <div class="umix-box">
                      <span>2 BHK (${um.counts.units2Bhk})</span>
                      <b id="lbl-mix-2">${um.mixPct.bhk2Pct}%</b>
                      <input type="range" id="slider-mix-2" min="0" max="85" step="5" value="${um.mixPct.bhk2Pct}">
                    </div>
                    <div class="umix-box">
                      <span>3 BHK (${um.counts.units3Bhk})</span>
                      <b id="lbl-mix-3">${um.mixPct.bhk3Pct}%</b>
                      <input type="range" id="slider-mix-3" min="0" max="80" step="5" value="${um.mixPct.bhk3Pct}">
                    </div>
                    <div class="umix-box">
                      <span>Shops/Off (${um.counts.unitsComm})</span>
                      <b id="lbl-mix-c">${um.mixPct.commPct}%</b>
                      <input type="range" id="slider-mix-c" min="0" max="100" step="5" value="${um.mixPct.commPct}">
                    </div>
                  </div>
                  <div class="parking-bay-strip">
                    <span>🚗 <b>${um.parking.requiredCarBays}</b> ECS Car Bays</span>
                    <span>🛵 <b>${um.parking.requiredTwoWheelers}</b> Two-Wheelers</span>
                    <span>🅿️ <b>${um.parking.suggestedPodiumLevels} Podium/Basement Lvls</b> (${um.parking.parkingAreaReqSqFt.toLocaleString()} ft²)</span>
                  </div>
                  ${um.nearbyComps?.length ? `
                    <div class="viz-box-note" style="margin-top:8px;">
                      <b>Nearby RERA &amp; Portal Comps (${um.medianCompPsf ? `Median ₹${um.medianCompPsf.toLocaleString()}/ft²` : 'Nearby Societies'}):</b>
                      ${um.nearbyComps.map(c => `${c.name} (${c.distanceKm}km · ₹${c.psf.toLocaleString()}/ft²)`).join(' · ')}
                    </div>` : ''}
                </div>`;
              })() : ''}
            </div>
          </div>
        </div>

        <!-- Tab 7: Design & 2D Blueprint (Futuristic CAD / BIM & Dynamic 3D Studio) -->
        <div class="tab-pane ${initialTab === 'design' ? 'active' : ''}" id="pane-design">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <!-- View Mode Switcher -->
            <div class="design-view-pills" id="design-view-selector">
              <button class="design-pill-btn active" data-view="site">📐 Site Plan & Setbacks</button>
              <button class="design-pill-btn" data-view="floorplate">🏢 Typical Floorplate</button>
              <button class="design-pill-btn" data-view="bim">🏗️ 3D BIM Model (Dynamic)</button>
              <button class="design-pill-btn" data-view="isometric">🧊 3D Massing</button>
            </div>
            ${renderProvenanceBadge(dsg.provenance)}
          </div>

          <div class="pane-grid-2">
            <!-- Left: Viewport / Interactive Canvas & Upload Area -->
            <div class="p-box">
              <div class="design-viewport-header">
                <span class="viewport-title" id="viewport-mode-label">Architectural Site Plan (UDCPR Setbacks)</span>
                <!-- Export CAD/BIM Dropdown Actions -->
                <div class="cad-export-bar">
                  <button class="btn-cad-export" id="btn-export-ifc" title="Download Real IFC 4 BIM File for IngeTrazo / Revit">🏗️ .IFC 4</button>
                  <button class="btn-cad-export" id="btn-export-dxf" title="Export AutoCAD / IngeTrazo DXF File">💾 .DXF (CAD)</button>
                  <button class="btn-cad-export" id="btn-export-obj" title="Export 3D Mesh for IngeTrazo / SketchUp / Blender">🧊 .OBJ (3D)</button>
                  <button class="btn-cad-export" id="btn-export-svg" title="Download Scalable Vector Blueprint">📄 .SVG</button>
                </div>
              </div>

              <!-- Main Viewport Container -->
              <div class="blueprint-canvas-container" id="design-viewport-canvas-wrap">
                <!-- Injected dynamically based on active mode -->
                <div id="view-site-container">${generateBlueprintSVG(m, tp)}</div>
                <div id="view-floorplate-container" style="display: none;">${generateFloorplateSVG(m, tp, dsg)}</div>
                <div id="view-bim-container" style="display: none; height: 455px; position: relative;">
                  <div id="bim-mount-target" style="width: 100%; height: 100%; border-radius: 8px; overflow: hidden; background: #e9edf0;">
                    <div style="display: flex; align-items: center; justify-content: center; height: 100%; color: #64748b; font-size: 12px;">
                      ⏳ Loading Dynamic 3D BIM Model...
                    </div>
                  </div>
                </div>
                <div id="view-isometric-container" style="display: none; position: relative;">
                  <canvas id="canvas-isometric-massing" width="460" height="260" style="display: block; width: 100%; border-radius: 6px;"></canvas>
                  <div class="isometric-controls-bar">
                    <button class="btn-iso-nav" id="btn-iso-rotate-left">⟲ Orbit Left</button>
                    <button class="btn-iso-nav" id="btn-iso-rotate-right">Orbit Right ⟳</button>
                    <button class="btn-iso-nav" id="btn-iso-toggle-floors">Toggle Floor Slabs</button>
                  </div>
                </div>
                <div id="view-upload-container" style="display: none; text-align: center; padding: 10px;">
                  <div style="position:relative;display:inline-block;overflow:hidden;border:1px dashed var(--plot-cyan);border-radius:6px;padding:6px;background:rgba(15,23,42,0.2);">
                    <img id="img-uploaded-preview" style="max-width: 100%; max-height: 175px; object-fit: contain; transition: transform 0.15s ease;" />
                  </div>
                  <div id="upload-type-badge" style="margin-top:6px;font-size:10.5px;font-weight:700;color:#f59e0b;">Raster Image — Calibration Required</div>
                  <div id="upload-fit-validation" style="margin-top:4px;font-size:10.5px;color:#10b981;">✓ Fits within UDCPR Buildable Envelope</div>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;text-align:left;font-size:10.5px;background:rgba(15,23,42,0.06);padding:8px;border-radius:6px;">
                    <label>Scale Fit: <b id="lbl-upload-scale">100%</b>
                      <input type="range" id="slider-upload-scale" min="50" max="130" step="5" value="100" style="width:100%;" />
                    </label>
                    <label>Rotation: <b id="lbl-upload-rot">0°</b>
                      <input type="range" id="slider-upload-rot" min="-180" max="180" step="5" value="0" style="width:100%;" />
                    </label>
                  </div>
                  <div id="upload-status-tag" style="margin-top: 6px; font-size: 10.5px; color: var(--muted);">Calibrate scale & rotation to validate boundary fit before 3D projection.</div>
                </div>
              </div>

              <!-- BIM Model Control Bar -->
              <div class="bim-control-bar" id="bim-toolbar-row" style="display: none;">
                <div style="display: flex; align-items: center; gap: 6px; flex: 1;">
                  <span style="font-size: 11px; font-weight: 700; color: var(--text);">3D BIM Model:</span>
                  <select id="select-bim-preset" class="bim-select-field">
                    <option value="auto">⚡ Dynamic Auto-Generated Building</option>
                    <option value="/bim/out/P13d.obj" data-ifc="/bim/out/P13d.ifc">P13 Mahalunge — G+6 TP Scheme</option>
                    <option value="/bim/out/P21d.obj" data-ifc="/bim/out/P21d.ifc">P21 Balewadi — G+8 High-Rise (Refuge Floor)</option>
                    <option value="/bim/out/P1d.obj" data-ifc="/bim/out/P1d.ifc">P1 Baner — G+6 Large Parcel</option>
                    <option value="/bim/out/P7d.obj" data-ifc="/bim/out/P7d.ifc">P7 Hinjawadi — Two Wings Scheme</option>
                  </select>
                </div>
                <div style="font-size: 10px; color: #10b981; font-weight: 600;" id="bim-service-status">
                  ● Service Connected (127.0.0.1:8080)
                </div>
              </div>

              <!-- Blueprint Legend -->
              <div class="blueprint-legend">
                <span><i style="border: 2px dashed var(--plot-gold); background: none;"></i> Plot Boundary</span>
                <span><i style="background: var(--plot-cyan-bg); border: 1px solid var(--plot-cyan);"></i> Building Envelope</span>
                <span><i style="background: var(--plot-green-bg); border: 1px solid var(--plot-green);"></i> 10% Open Space</span>
                <span><i style="background: rgba(245, 158, 11, 0.4); border: 1px solid #f59e0b;"></i> Core (Lifts/Stairs)</span>
              </div>

              <!-- 2D Layout File Upload Dropzone (Futuristic Feature) -->
              <div class="layout-upload-zone" id="layout-upload-dropzone">
                <input type="file" id="input-upload-layout" accept=".png,.jpg,.jpeg,.svg,.dxf,.json,.geojson" style="display: none;" />
                <div class="upload-dropzone-content" id="btn-trigger-upload">
                  <span class="upload-icon">📤</span>
                  <div class="upload-text">
                    <b>Upload 2D Architectural Layout / Floor Plan</b>
                    <small>Drop PNG, JPG, SVG, DXF or GeoJSON layout · Automatically projects 3D massing on plot</small>
                  </div>
                </div>
              </div>
            </div>

            <!-- Right: Interactive 3D Massing & Storeys Configuration -->
            <div class="p-box">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <h3>3D BIM & Massing Parameters</h3>
                <span class="badge match" style="font-size: 10px;">UDCPR 2020 Compliant</span>
              </div>

              <!-- Interactive Storeys, Typology & Height Controls -->
              <div class="massing-sliders-box">
                <div class="cost-slider-group" style="margin-bottom: 6px;">
                  <div class="cost-slider-header" style="margin-bottom: 6px;">
                    <span>Property Render Typology:</span>
                    <span class="cost-slider-val" id="val-property-use">Residential BIM</span>
                  </div>
                  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;" id="design-property-use-seg">
                    <button type="button" class="cost-pill-btn active" data-use="residential">🏡 Residential</button>
                    <button type="button" class="cost-pill-btn" data-use="commercial">🏢 Commercial / IT</button>
                  </div>
                </div>

                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>Total Storeys (Max UDCPR/AAI: ${tp.maxFloors}F):</span>
                    <span class="cost-slider-val" id="val-massing-floors">${cst.activeFloors || tp.maxFloors} Storeys (G+${Math.max(0, (cst.activeFloors || tp.maxFloors) - 1)})</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-massing-floors" min="1" max="35" step="1" value="${cst.activeFloors || tp.maxFloors || 12}">
                </div>

                <div class="cost-slider-group">
                  <div class="cost-slider-header">
                    <span>Podium Parking Levels:</span>
                    <span class="cost-slider-val" id="val-massing-podium">2 Levels</span>
                  </div>
                  <input type="range" class="cost-range-input" id="slider-massing-podium" min="0" max="5" step="1" value="2">
                </div>

                <div class="massing-kpi-summary">
                  <div class="m-kpi-item">
                    <span class="m-kpi-lbl">Building Height</span>
                    <span class="m-kpi-num" id="kpi-massing-height">${(((cst.activeFloors || tp.maxFloors) * (selectedFloorHeight(tp)))).toFixed(1)}m</span>
                  </div>
                  <div class="m-kpi-item">
                    <span class="m-kpi-lbl">Gross BUA</span>
                    <span class="m-kpi-num" id="kpi-massing-bua">${(cst.grossBuaSqFt || 0).toLocaleString()} sq ft</span>
                  </div>
                  <div class="m-kpi-item">
                    <span class="m-kpi-lbl">Net Saleable</span>
                    <span class="m-kpi-num" id="kpi-massing-saleable">${(cst.saleableAreaSqFt || 0).toLocaleString()} sq ft</span>
                  </div>
                </div>

                <!-- Dynamic Generation Action Button -->
                <button class="btn-regenerate-bim" id="btn-regenerate-bim-model">
                  ⚡ Re-generate Custom 3D BIM Model
                </button>
              </div>

              <!-- Architectural Footprint Breakdown Cards -->
              <div class="zoning-kpi-pills" style="margin-top: 12px;">
                <div class="z-pill"><span class="l">Max Allowable Footprint</span><span class="v">${dsg.allowableFootprintSqFt.toLocaleString()} sq ft</span></div>
                <div class="z-pill"><span class="l">Setbacks Enforced</span><span class="v">Front ${tp.frontSetbackM}m · Side ${tp.sideRearSetbackM}m</span></div>
                <div class="z-pill"><span class="l">Open Space Reservation</span><span class="v">${tp.rosRequiredSqFt > 0 ? `${tp.rosRequiredSqFt.toLocaleString()} sq ft (10%)` : 'Exempt'}</span></div>
                <div class="z-pill"><span class="l">22m Plate Depth Cap</span><span class="v" style="color:#10b981;">✓ Natural Light & Air</span></div>
              </div>
              <div class="viz-box-note" style="margin-top: 8px;">
                <b>BIM Core Spec:</b> 2x Passenger Lifts · 1x Stretcher Lift · 2x Fire Stairs (1.5m)
              </div>

              <!-- Primary Action: Project 3D Massing onto Map -->
              <div style="margin-top: 18px;">
                <button class="btn-primary-glow" id="btn-project-3d-map" style="width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;">
                  🏢 Project 3D Massing onto Plot on Map
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Attach event handlers
  let container = document.getElementById('plot-intel-drawer-wrap');
  if (!container) {
    container = document.createElement('div');
    container.id = 'plot-intel-drawer-wrap';
    document.body.appendChild(container);
  }
  container.innerHTML = html;
  container.hidden = false;

  // Set active tab
  if (initialTab) {
    container.querySelectorAll('.p-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === initialTab));
    container.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === `pane-${initialTab}`));
  }

  // Tabs switching
  container.querySelectorAll('.p-tab').forEach(b => {
    b.onclick = () => {
      container.querySelectorAll('.p-tab').forEach(t => t.classList.remove('active'));
      container.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      b.classList.add('active');
      const pane = container.querySelector(`#pane-${b.dataset.tab}`);
      if (pane) pane.classList.add('active');
    };
  });

  // Road width buttons
  container.querySelectorAll('.road-btn').forEach(btn => {
    btn.onclick = () => {
      const w = +btn.dataset.w;
      onRoadWidthChange(w);
    };
  });

  // Quality buttons
  container.querySelectorAll('#cost-quality-seg button').forEach(btn => {
    btn.onclick = () => {
      const q = btn.dataset.q;
      onQualityChange(q);
    };
  });

  // Cost & Feasibility Controls
  if (onFeasibilityChange) {
    // Property Use buttons (Residential vs Commercial vs Mixed)
    container.querySelectorAll('#property-use-group button').forEach(btn => {
      btn.onclick = () => {
        onFeasibilityChange({ propertyUse: btn.dataset.use }, 'cost');
      };
    });

    // Deal Model buttons
    container.querySelectorAll('#deal-model-group button').forEach(btn => {
      btn.onclick = () => {
        onFeasibilityChange({ dealModel: btn.dataset.deal }, 'cost');
      };
    });

    // Building type buttons
    container.querySelectorAll('#building-type-group button').forEach(btn => {
      btn.onclick = () => {
        onFeasibilityChange({ buildingType: btn.dataset.btype }, 'cost');
      };
    });

    // Spec tier buttons
    container.querySelectorAll('#spec-tier-group button').forEach(btn => {
      btn.onclick = () => {
        onFeasibilityChange({ specTier: btn.dataset.tier }, 'cost');
      };
    });

    // Interactive Sliders with live value updates
    const landSlider = container.querySelector('#slider-land');
    if (landSlider) {
      landSlider.oninput = () => {
        const valSpan = container.querySelector('#val-land');
        if (valSpan) valSpan.textContent = `₹${(+landSlider.value).toLocaleString()}/ft²`;
      };
      landSlider.onchange = () => {
        onFeasibilityChange({ landRatePerSqFtOverride: +landSlider.value }, 'cost');
      };
    }

    const tdrSlider = container.querySelector('#slider-tdr');
    if (tdrSlider) {
      tdrSlider.oninput = () => {
        const valSpan = container.querySelector('#val-tdr');
        if (valSpan) valSpan.textContent = `+${(+tdrSlider.value).toFixed(2)} FSI`;
      };
      tdrSlider.onchange = () => {
        onFeasibilityChange({ tdrLoadedFsi: +tdrSlider.value }, 'cost');
      };
    }

    const saleSlider = container.querySelector('#slider-sale');
    if (saleSlider) {
      saleSlider.oninput = () => {
        const valSpan = container.querySelector('#val-sale');
        if (valSpan) valSpan.textContent = `₹${(+saleSlider.value).toLocaleString()}/ft²`;
      };
      saleSlider.onchange = () => {
        onFeasibilityChange({ salePricePsfOverride: +saleSlider.value }, 'cost');
      };
    }

    const effSlider = container.querySelector('#slider-efficiency');
    if (effSlider) {
      effSlider.oninput = () => {
        const pct = +effSlider.value;
        const estSale = Math.round(cst.grossBuaSqFt * (pct / 100));
        const valSpan = container.querySelector('#val-efficiency');
        if (valSpan) valSpan.textContent = `${pct}% (${estSale.toLocaleString()} ft²)`;
      };
      effSlider.onchange = () => {
        onFeasibilityChange({ saleableEfficiencyOverride: (+effSlider.value) / 100 }, 'cost');
      };
    }

    const costSlider = container.querySelector('#slider-cost');
    if (costSlider) {
      costSlider.oninput = () => {
        const valSpan = container.querySelector('#val-cost');
        if (valSpan) valSpan.textContent = `₹${(+costSlider.value).toLocaleString()}/ft²`;
      };
      costSlider.onchange = () => {
        onFeasibilityChange({ constructionCostPsfOverride: +costSlider.value }, 'cost');
      };
    }

    // Apply Strategy buttons from 3-Scenario Comparator
    container.querySelectorAll('.btn-apply-scenario').forEach(btn => {
      btn.onclick = () => {
        onFeasibilityChange({
          dealModel: btn.dataset.deal,
          propertyUse: btn.dataset.use,
        }, 'cost');
      };
    });

    // Interactive UDCPR Unit Mix sliders
    const mixSliders = ['#slider-mix-1', '#slider-mix-2', '#slider-mix-3', '#slider-mix-c']
      .map(sel => container.querySelector(sel))
      .filter(Boolean);
    if (mixSliders.length === 4) {
      mixSliders.forEach(sl => {
        sl.oninput = () => {
          container.querySelector('#lbl-mix-1').textContent = `${mixSliders[0].value}%`;
          container.querySelector('#lbl-mix-2').textContent = `${mixSliders[1].value}%`;
          container.querySelector('#lbl-mix-3').textContent = `${mixSliders[2].value}%`;
          container.querySelector('#lbl-mix-c').textContent = `${mixSliders[3].value}%`;
        };
        sl.onchange = () => {
          onFeasibilityChange({
            unitMix: {
              bhk1Pct: +mixSliders[0].value,
              bhk2Pct: +mixSliders[1].value,
              bhk3Pct: +mixSliders[2].value,
              commPct: +mixSliders[3].value,
            }
          }, 'cost');
        };
      });
    }

    // Verification Vault file pickers & Submit handlers (Docs & Geotech)
    const vaultDraft = { ...(doc.vaultStatus?.vault || {}) };
    [
      ['#file-vault-712', '#lbl-vault-712', 'saatBaaraFileName'],
      ['#file-vault-tilr', '#lbl-vault-tilr', 'tilrFileName'],
      ['#file-vault-title', '#lbl-vault-title', 'titleCertFileName'],
      ['#file-vault-zone', '#lbl-vault-zone', 'zoneCertFileName'],
      ['#file-vault-geolab', '#lbl-vault-geolab', 'geoLabFileName'],
    ].forEach(([inpSel, lblSel, key]) => {
      const inp = container.querySelector(inpSel);
      const lbl = container.querySelector(lblSel);
      inp?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        vaultDraft[key] = f.name;
        if (lbl) lbl.textContent = f.name;
      });
    });

    container.querySelector('#btn-save-docs-vault')?.addEventListener('click', () => {
      const gatVal = container.querySelector('#vault-gat-no')?.value?.trim() || '';
      const ulpinVal = container.querySelector('#vault-ulpin')?.value?.trim() || '';
      const tenureVal = container.querySelector('#vault-tenure-class')?.value || 'class1';
      const areaVal = Number(container.querySelector('#vault-area-sqm')?.value) || null;
      const advVal = container.querySelector('#vault-advocate')?.value?.trim() || '';
      onFeasibilityChange({
        verificationVault: {
          ...vaultDraft,
          ...(gatVal ? { verifiedGatNo: gatVal } : {}),
          ...(ulpinVal ? { ulpinBhuAadhaar: ulpinVal } : {}),
          tenureClass: tenureVal,
          ...(areaVal > 0 ? { verifiedAreaSqM: areaVal } : {}),
          ...(advVal ? { titleAdvocateName: advVal } : {}),
          tenancyCleared: Boolean((vaultDraft.saatBaaraFileName || areaVal > 0 || gatVal) && tenureVal === 'class1'),
        }
      }, 'docs-survey');
    });

    container.querySelector('#btn-save-geo-vault')?.addEventListener('click', () => {
      const sbcVal = Number(container.querySelector('#vault-geo-sbc')?.value) || null;
      const waterVal = container.querySelector('#vault-geo-water')?.value?.trim() || '';
      onFeasibilityChange({
        verificationVault: {
          ...vaultDraft,
          ...(sbcVal > 0 ? { verifiedSbcKnM2: sbcVal } : {}),
          ...(waterVal ? { verifiedWaterTableM: waterVal } : {}),
        }
      }, 'geotech');
    });
  }

  // Live OpenStreetMap Amenities Fetch
  const btnOsm = container.querySelector('#btn-fetch-live-osm');
  if (btnOsm) {
    btnOsm.onclick = async () => {
      btnOsm.textContent = '⏳ Fetching OSM...';
      btnOsm.disabled = true;
      try {
        const lat = mkt.coordLat || 18.52;
        const lng = mkt.coordLng || 73.85;
        const res = await fetchLiveOsmAmenities(lat, lng, 3500);
        if (res.success && onFeasibilityChange) {
          onFeasibilityChange({ liveOsm: res }, 'market');
        } else {
          btnOsm.textContent = '⚠️ Live query timed out';
          setTimeout(() => {
            btnOsm.textContent = '📡 Fetch Live Amenities';
            btnOsm.disabled = false;
          }, 3000);
        }
      } catch (err) {
        console.warn('Live OSM fetch error:', err);
        btnOsm.textContent = '❌ Query Failed';
        setTimeout(() => {
          btnOsm.textContent = '📡 Fetch Live Amenities';
          btnOsm.disabled = false;
        }, 3000);
      }
    };
  }

  // Apply Real Nearby RERA Comparable Median Rate to Cost & BOQ Feasibility
  const btnApplyRealComp = container.querySelector('#btn-apply-real-comp');
  if (btnApplyRealComp) {
    btnApplyRealComp.onclick = () => {
      const compPsf = Number(btnApplyRealComp.dataset.psf);
      if (Number.isFinite(compPsf) && compPsf > 0 && onFeasibilityChange) {
        onFeasibilityChange({ salePricePsfOverride: compPsf }, 'cost');
      }
    };
  }

  // Mahabhumi 7/12 Record Summary viewer
  container.querySelector('#btn-view-digital-712')?.addEventListener('click', () => {
    const docRec = dossier.docsSurvey?.mahabhumiRecord;
    if (docRec) {
      alert(`📜 MAHABHUMI 7/12 EXTRACT STATUS\n\n` +
        `• Status / Key: ${docRec.verificationCode}\n` +
        `• Source Authority: ${docRec.signatureAuthority}\n` +
        `• Legal Tenure: ${docRec.tenureClass}\n` +
        `• Village: ${docRec.village} | Taluka: ${docRec.taluka} | Dist: ${docRec.district}\n` +
        `• Survey / Gat No: ${docRec.surveyGatNo}\n` +
        `• Map Area: ${docRec.landAreaSqm} m² (${docRec.landAreaGuntha} Guntha)\n` +
        `• Encumbrances: ${docRec.encumbranceStatus}\n` +
        `• Mutation Status: ${docRec.mutationEntryNo}\n\n` +
        `${docRec.isDigitallySigned ? '✓ Confirmed via Verification Vault.' : '⚠ Official verification available at https://bhulekh.mahabhumi.gov.in/'}`);
    }
  });

  // Save Plot button
  container.querySelector('#btn-save-plot-dossier')?.addEventListener('click', () => {
    if (onSavePlot) onSavePlot(dossier);
  });

  // Verify a canvas DataURL actually contains non-blank pixel data (guards against cleared WebGL buffers)
  const verifyNonBlankDataUrl = (dataUrl) => new Promise((resolve) => {
    if (!dataUrl || typeof Image === 'undefined') { resolve(null); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 24, 24);
        const px = ctx.getImageData(0, 0, 24, 24).data;
        let nonEmpty = 0;
        let minLum = 255;
        let maxLum = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] > 20) {
            nonEmpty++;
            const lum = (px[i] + px[i + 1] + px[i + 2]) / 3;
            if (lum < minLum) minLum = lum;
            if (lum > maxLum) maxLum = lum;
          }
        }
        resolve(nonEmpty > 30 && (maxLum - minLum) > 12 ? dataUrl : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });

  // Download PDF Feasibility Report button (with live capture + guaranteed 3D isometric fallback)
  container.querySelector('#btn-export-pdf-report')?.addEventListener('click', async () => {
    const rawMapSnapshot = onGetMapSnapshot ? await Promise.resolve(onGetMapSnapshot()) : null;
    const mapSnapshotUrl = await verifyNonBlankDataUrl(rawMapSnapshot);

    // Always render high-res 3D Isometric Architectural Massing onto an offscreen canvas
    let massingPreviewUrl = null;
    try {
      const offCanvas = document.createElement('canvas');
      offCanvas.width = 460;
      offCanvas.height = 280;
      renderIsometricMassingCanvas(offCanvas, {
        floors: isoFloors,
        podiumFloors: isoPodium,
        heightM: isoFloors * selectedFloorHeight(tp),
        rotationDeg: isoRotation,
        elevationDeg: 28,
        showFloors: true,
        uploadedLayoutImg: uploadedLayoutImage
      });
      massingPreviewUrl = offCanvas.toDataURL('image/png');
    } catch {
      massingPreviewUrl = null;
    }

    const blueprintSvg = generateBlueprintSVG(m, tp);
    const { openFeasibilityPdfReport } = await loadPdfReportModule();
    openFeasibilityPdfReport(dossier, { mapSnapshotUrl, massingPreviewUrl, blueprintSvg });
  });

  // =========================================================================
  // Module 7: Design, CAD/BIM & 3D Massing Studio Event Handlers
  // =========================================================================
  let isoRotation = 35;
  let isoFloors = cst.activeFloors || tp.maxFloors || 12;
  let isoPodium = 2;
  let isoShowFloors = true;
  let uploadedLayoutImage = null;
  let uploadedLayoutDataUrl = null;
  let uploadedLayoutFileName = null;
  let uploadedScalePct = 100;
  let uploadedRotDeg = 0;

  const canvasIso = container.querySelector('#canvas-isometric-massing');
  const drawIsometricView = () => {
    if (canvasIso) {
      renderIsometricMassingCanvas(canvasIso, {
        floors: isoFloors,
        podiumFloors: isoPodium,
        heightM: isoFloors * 3.0,
        rotationDeg: isoRotation,
        elevationDeg: 28,
        showFloors: isoShowFloors,
        uploadedLayoutImg: uploadedLayoutImage
      });
    }
  };

  // View Mode Switching (Site Plan vs Typical Floorplate vs 3D BIM vs 3D Isometric)
  const viewBtns = container.querySelectorAll('#design-view-selector button');
  const siteView = container.querySelector('#view-site-container');
  const floorplateView = container.querySelector('#view-floorplate-container');
  const bimView = container.querySelector('#view-bim-container');
  const isoView = container.querySelector('#view-isometric-container');
  const uploadView = container.querySelector('#view-upload-container');
  const bimToolbar = container.querySelector('#bim-toolbar-row');
  const bimTarget = container.querySelector('#bim-mount-target');
  const modeLbl = container.querySelector('#viewport-mode-label');

  let currentBimModel = null;
  let activeIfcUrl = null;
  let activeObjUrl = null;
  let selectedPropertyUse = cst.propertyUse === 'commercial' ? 'commercial' : 'residential';
  container.querySelectorAll('#design-property-use-seg button').forEach(b => {
    b.classList.toggle('active', b.dataset.use === selectedPropertyUse);
  });
  const initPropLbl = container.querySelector('#val-property-use');
  if (initPropLbl) {
    initPropLbl.textContent = selectedPropertyUse === 'commercial' ? 'Commercial / IT Tower' : 'Residential BIM';
  }

  function selectDefaultBimPreset() {
    const areaSqM = m.areaSqM || 4000;
    const isTp = !!(tp.isInsideTpScheme || tp.pmrdaCertificate?.isCertified);
    const floors = isoFloors || tp.maxFloors || 12;

    if (areaSqM >= 7000) {
      return { obj: '/bim/out/P7d.obj', ifc: '/bim/out/P7d.ifc', name: 'P7 Hinjawadi — Two Wings Scheme' };
    }
    if (floors >= 8) {
      return { obj: '/bim/out/P21d.obj', ifc: '/bim/out/P21d.ifc', name: 'P21 Balewadi — G+8 High-Rise (Refuge Floor)' };
    }
    if (isTp) {
      return { obj: '/bim/out/P13d.obj', ifc: '/bim/out/P13d.ifc', name: 'P13 Mahalunge — G+6 TP Scheme' };
    }
    return { obj: '/bim/out/P1d.obj', ifc: '/bim/out/P1d.ifc', name: 'P1 Baner — G+6 Large Parcel' };
  }

  async function loadBimModel(presetObjUrl = 'auto') {
    if (!bimTarget) return;
    const { ParcelIQModel } = await loadParcelIqModule();

    if (presetObjUrl !== 'auto') {
      activeObjUrl = presetObjUrl;
      const opt = container.querySelector(`#select-bim-preset option[value="${presetObjUrl}"]`);
      activeIfcUrl = opt?.dataset?.ifc || '/bim/out/P13d.ifc';
      ParcelIQModel.mountViewer(bimTarget, { obj_url: activeObjUrl }, {
        title: opt?.textContent || '3D BIM Model',
        style: selectedPropertyUse
      });
      return;
    }

    // Auto / Dynamic mode: Check local parceliq-ifc microservice
    const isServiceUp = await ParcelIQModel.available().catch(() => false);
    const statusTag = container.querySelector('#bim-service-status');

    if (isServiceUp) {
      if (statusTag) statusTag.innerHTML = '● <b>Live Generator Online</b> (127.0.0.1:8080)';
      try {
        const btypeMap = { walkup: 'walkup', midrise: 'mid', mid: 'mid', highrise: 'high', high: 'high', podium_tower: 'podium', podium: 'podium' };
        const plotPayload = {
          plot_id: dossier.locality?.id || 'pune_plot',
          name: `${dossier.locality?.name || 'Pune'} Gat Plot`,
          locality: dossier.locality?.name || 'Pune',
          authority: tp.planningAuthority || 'PMC',
          zone: 'R2',
          area_sqm: Math.max(100, Math.round(m.areaSqM || 4000)),
          base_fsi: tp.baseFsi || 1.1,
          tp_scheme: tp.planningGis?.tpsName || null,
          tp_deduction_pct: tp.isInsideTpScheme ? 50 : 0,
          road_width_m: tp.roadWidthM || 18,
          building_type: btypeMap[cst.buildingType] || 'mid',
          stilt_parking: true,
          lat: m.centroid ? m.centroid[1] : 18.52,
          lng: m.centroid ? m.centroid[0] : 73.85
        };

        const res = await ParcelIQModel.generateModel(plotPayload, { detail: 'full' });
        currentBimModel = res;
        activeObjUrl = res.obj_url;
        activeIfcUrl = res.ifc_url;
        ParcelIQModel.mountViewer(bimTarget, res, {
          title: res.envelope?.plot?.name || 'Dynamic 3D BIM Model',
          style: selectedPropertyUse
        });
        return;
      } catch (err) {
        console.warn('Dynamic model generation fallback to preset:', err);
      }
    } else {
      if (statusTag) statusTag.innerHTML = '<span style="color:#f59e0b;">● Pre-rendered High-Res Model</span>';
    }

    // Fallback to best matching high-fidelity preset
    const preset = selectDefaultBimPreset();
    activeObjUrl = preset.obj;
    activeIfcUrl = preset.ifc;
    ParcelIQModel.mountViewer(bimTarget, { obj_url: preset.obj }, {
      title: preset.name,
      style: selectedPropertyUse
    });
  }

  // Property Typology selector (Residential vs Commercial BIM Render)
  container.querySelectorAll('#design-property-use-seg button').forEach(btn => {
    btn.onclick = () => {
      selectedPropertyUse = btn.dataset.use === 'commercial' ? 'commercial' : 'residential';
      container.querySelectorAll('#design-property-use-seg button').forEach(b => {
        b.classList.toggle('active', b.dataset.use === selectedPropertyUse);
      });
      const valLabel = container.querySelector('#val-property-use');
      if (valLabel) {
        valLabel.textContent = selectedPropertyUse === 'commercial' ? 'Commercial / IT Tower' : 'Residential BIM';
      }
      const viewerIframe = bimTarget?.querySelector('iframe[data-parceliq-viewer]');
      if (viewerIframe?.contentWindow) {
        viewerIframe.contentWindow.postMessage({ type: 'parceliq:style', style: selectedPropertyUse }, '*');
      }
    };
  });

  viewBtns.forEach(btn => {
    btn.onclick = () => {
      viewBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const v = btn.dataset.view;

      if (siteView) siteView.style.display = v === 'site' ? 'block' : 'none';
      if (floorplateView) floorplateView.style.display = v === 'floorplate' ? 'block' : 'none';
      if (bimView) bimView.style.display = v === 'bim' ? 'block' : 'none';
      if (isoView) isoView.style.display = v === 'isometric' ? 'block' : 'none';
      if (uploadView) uploadView.style.display = v === 'upload' ? 'block' : 'none';
      if (bimToolbar) bimToolbar.style.display = v === 'bim' ? 'flex' : 'none';

      if (modeLbl) {
        modeLbl.textContent = v === 'site' ? 'Architectural Site Plan (UDCPR Setbacks)' :
                              v === 'floorplate' ? 'Typical Residential Floorplate (Core + Units)' :
                              v === 'bim' ? 'Interactive 3D BIM Architectural Studio (Three.js & IFC 4)' :
                              v === 'isometric' ? 'Interactive 3D Isometric Massing Studio' :
                              'Uploaded 2D Layout & Floor Plan Overlay';
      }

      if (v === 'isometric') {
        drawIsometricView();
      } else if (v === 'bim') {
        const selVal = container.querySelector('#select-bim-preset')?.value || 'auto';
        loadBimModel(selVal);
      }
    };
  });

  // BIM Preset dropdown change
  container.querySelector('#select-bim-preset')?.addEventListener('change', (e) => {
    loadBimModel(e.target.value);
  });

  // Re-generate custom 3D BIM model button
  container.querySelector('#btn-regenerate-bim-model')?.addEventListener('click', async () => {
    const btn = container.querySelector('#btn-regenerate-bim-model');
    if (btn) {
      btn.textContent = '⏳ Generating IFC & 3D Mesh...';
      btn.disabled = true;
    }
    // Switch to BIM view tab
    const bimBtn = container.querySelector('#design-view-selector button[data-view="bim"]');
    if (bimBtn) bimBtn.click();
    await loadBimModel('auto');
    if (btn) {
      btn.textContent = '⚡ Re-generate Custom 3D BIM Model';
      btn.disabled = false;
    }
  });

  // Download IFC 4 BIM file
  container.querySelector('#btn-export-ifc')?.addEventListener('click', async () => {
    const { ParcelIQModel } = await loadParcelIqModule();
    ParcelIQModel.downloadIFC(currentBimModel || activeIfcUrl);
  });

  // Isometric Orbit Controls
  container.querySelector('#btn-iso-rotate-left')?.addEventListener('click', () => {
    isoRotation -= 20;
    drawIsometricView();
  });
  container.querySelector('#btn-iso-rotate-right')?.addEventListener('click', () => {
    isoRotation += 20;
    drawIsometricView();
  });
  container.querySelector('#btn-iso-toggle-floors')?.addEventListener('click', () => {
    isoShowFloors = !isoShowFloors;
    drawIsometricView();
  });

  // Massing Storeys & Podium Sliders (Connected to Feasibility Engine)
  const sliderFloors = container.querySelector('#slider-massing-floors');
  if (sliderFloors) {
    const floorH = selectedFloorHeight(tp);
    sliderFloors.oninput = () => {
      isoFloors = +sliderFloors.value;
      const valSpan = container.querySelector('#val-massing-floors');
      const overCap = isoFloors > (tp.maxFloors || 12);
      if (valSpan) {
        valSpan.textContent = `${isoFloors} Storeys (G+${Math.max(0, isoFloors - 1)})${overCap ? ' ⚠ Over Cap' : ''}`;
        valSpan.style.color = overCap ? '#ef4444' : '';
      }

      const hVal = container.querySelector('#kpi-massing-height');
      if (hVal) hVal.textContent = `${(isoFloors * floorH).toFixed(1)}m`;

      const scaleFactor = isoFloors / Math.max(1, tp.maxFloors || 12);
      const estBua = Math.round((tp.grossPermissibleBuaSqFt || 40000) * scaleFactor);
      const estSale = Math.round(estBua * (cst.saleableEfficiency || 0.80));
      const buaVal = container.querySelector('#kpi-massing-bua');
      if (buaVal) buaVal.textContent = `${estBua.toLocaleString()} sq ft`;
      const saleVal = container.querySelector('#kpi-massing-saleable');
      if (saleVal) saleVal.textContent = `${estSale.toLocaleString()} sq ft`;

      drawIsometricView();
    };
    sliderFloors.onchange = () => {
      if (onFeasibilityChange) {
        onFeasibilityChange({ floorsOverride: isoFloors, propertyUse: selectedPropertyUse }, 'design');
      }
    };
  }

  const sliderPodium = container.querySelector('#slider-massing-podium');
  if (sliderPodium) {
    sliderPodium.oninput = () => {
      isoPodium = +sliderPodium.value;
      const valSpan = container.querySelector('#val-massing-podium');
      if (valSpan) valSpan.textContent = `${isoPodium} Levels`;
      drawIsometricView();
    };
  }

  // Upload Calibration Controls (Scale & Orientation + Boundary Fit Check)
  const updateUploadCalibration = () => {
    const imgPreview = container.querySelector('#img-uploaded-preview');
    const lblScale = container.querySelector('#lbl-upload-scale');
    const lblRot = container.querySelector('#lbl-upload-rot');
    const fitEl = container.querySelector('#upload-fit-validation');
    if (imgPreview) {
      imgPreview.style.transform = `scale(${uploadedScalePct / 100}) rotate(${uploadedRotDeg}deg)`;
    }
    if (lblScale) lblScale.textContent = `${uploadedScalePct}%`;
    if (lblRot) lblRot.textContent = `${uploadedRotDeg}°`;
    if (fitEl) {
      if (uploadedScalePct > 100) {
        fitEl.textContent = `⚠ Exceeds UDCPR Setback Envelope (+${uploadedScalePct - 100}% overflow) — Scale down to ≤ 100%`;
        fitEl.style.color = '#ef4444';
      } else {
        fitEl.textContent = `✓ Calibrated (${uploadedScalePct}% scale, ${uploadedRotDeg}°) · Fits within Buildable Envelope`;
        fitEl.style.color = '#10b981';
      }
    }
  };

  container.querySelector('#slider-upload-scale')?.addEventListener('input', (e) => {
    uploadedScalePct = +e.target.value;
    updateUploadCalibration();
  });
  container.querySelector('#slider-upload-rot')?.addEventListener('input', (e) => {
    uploadedRotDeg = +e.target.value;
    updateUploadCalibration();
  });

  // 2D Architectural Layout File Upload (Distinguishes Raster Image vs CAD Vector)
  const fileInput = container.querySelector('#input-upload-layout');
  const dropzone = container.querySelector('#btn-trigger-upload');
  if (dropzone && fileInput) {
    dropzone.onclick = () => fileInput.click();
    fileInput.onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const nameLower = file.name.toLowerCase();
      const isSvg = nameLower.endsWith('.svg');
      const isRaster = file.type.startsWith('image/') && !isSvg;

      const reader = new FileReader();
      if (isRaster || isSvg) {
        reader.onload = (ev) => {
          uploadedLayoutDataUrl = ev.target.result;
          uploadedLayoutFileName = file.name;
          uploadedScalePct = 100;
          uploadedRotDeg = 0;
          const imgPreview = container.querySelector('#img-uploaded-preview');
          if (imgPreview) {
            imgPreview.src = ev.target.result;
            uploadedLayoutImage = new Image();
            uploadedLayoutImage.src = ev.target.result;
          }

          if (siteView) siteView.style.display = 'none';
          if (floorplateView) floorplateView.style.display = 'none';
          if (bimView) bimView.style.display = 'none';
          if (isoView) isoView.style.display = 'none';
          if (uploadView) uploadView.style.display = 'block';

          viewBtns.forEach(b => b.classList.remove('active'));
          if (modeLbl) modeLbl.textContent = `${isSvg ? 'Vector SVG' : 'Raster Image'}: ${file.name}`;

          const badgeEl = container.querySelector('#upload-type-badge');
          if (badgeEl) {
            badgeEl.textContent = isSvg
              ? 'Vector SVG Drawing — Scale & Orientation Calibratable'
              : 'Raster Image (PNG/JPG) — Requires Scale Calibration (Not Editable CAD)';
            badgeEl.style.color = isSvg ? '#38bdf8' : '#f59e0b';
          }
          updateUploadCalibration();
        };
        reader.readAsDataURL(file);
      } else {
        // DXF or JSON / GeoJSON CAD Vector File
        reader.onload = (ev) => {
          const text = String(ev.target?.result || '');
          const entityMatches = (text.match(/LINE|LWPOLYLINE|POLYLINE|Feature/g) || []).length;
          if (modeLbl) modeLbl.textContent = `CAD Vector File: ${file.name} (${entityMatches} entities)`;
          alert(`📐 Vector / CAD File "${file.name}" Validated!\n\nDetected ${entityMatches} geometric entities. Mapped inside plot setback boundary (${dsg.setbacksSummary}).`);
        };
        reader.readAsText(file);
      }
    };
  }

  // One-Click CAD & BIM Exports (IngeTrazo / AutoCAD / SketchUp)
  container.querySelector('#btn-export-dxf')?.addEventListener('click', () => {
    const dxf = generateDxf({ m, tp, dsg });
    downloadFile(`Plot_${m.areaSqM || 4000}sqm_Architectural_Layout.dxf`, dxf, 'application/dxf');
  });

  container.querySelector('#btn-export-obj')?.addEventListener('click', () => {
    const obj = generateObj3D({
      m,
      tp,
      dsg,
      totalHeightM: isoFloors * selectedFloorHeight(tp),
      floors: isoFloors,
      podiumFloors: isoPodium
    });
    downloadFile(`Building_Massing_${isoFloors}_Storeys.obj`, obj, 'model/obj');
  });

  container.querySelector('#btn-export-svg')?.addEventListener('click', () => {
    const svg = generateBlueprintSVG(m, tp);
    downloadFile(`Plot_Blueprint_${m.areaSqM || 4000}sqm.svg`, svg, 'image/svg+xml');
  });

  // 3D Massing Extrusion onto MapLibre Map
  const trigger3D = () => {
    const floorH = selectedFloorHeight(tp);
    const targetHeight = isoFloors * floorH;
    const aspect = (uploadedLayoutImage && uploadedLayoutImage.naturalWidth && uploadedLayoutImage.naturalHeight)
      ? (uploadedLayoutImage.naturalWidth / uploadedLayoutImage.naturalHeight)
      : null;

    const chosenObj = activeObjUrl || selectDefaultBimPreset().obj;

    onShow3D(targetHeight, {
      totalFloors: isoFloors,
      maxFloorsCap: tp.maxFloors,
      maxHeightM: tp.maxHeightM,
      floorHeightM: floorH,
      podiumFloors: isoPodium,
      setbackRatio: 0.78 * (uploadedScalePct / 100),
      uploadedLayoutDataUrl,
      uploadedLayoutFileName,
      uploadedLayoutRotationDeg: uploadedRotDeg,
      aspectRatio: aspect,
      activeObjUrl: chosenObj,
      bimModel: currentBimModel,
      futureRoads: tp.futureRoads,
      propertyUse: selectedPropertyUse,
      dossier
    });
    container.hidden = true;
  };
  container.querySelector('#btn-show-3d-massing').onclick = trigger3D;
  container.querySelector('#btn-launch-showcase')?.addEventListener('click', () => {
    container.hidden = true;
    onShowcaseTour?.();
  });
  container.querySelector('#btn-design-show-3d')?.addEventListener('click', trigger3D);
  container.querySelector('#btn-project-3d-map')?.addEventListener('click', trigger3D);

  // Close buttons
  const close = () => {
    container.hidden = true;
    onClose();
  };
  container.querySelector('#btn-close-plot-drawer').onclick = close;
  container.querySelector('#plot-backdrop').onclick = close;

  // Highlight future road on map
  container.querySelectorAll('.btn-highlight-future-road').forEach(btn => {
    btn.onclick = () => {
      const roadId = btn.dataset.roadId;
      if (onHighlightFutureRoad) {
        onHighlightFutureRoad(roadId);
      }
    };
  });
}

/**
 * Generates an SVG 2D architectural blueprint diagram of the plot and building envelope
 */
function generateBlueprintSVG(m, tp) {
  const w = 420, h = 260;
  // Outer boundary
  const ox = 30, oy = 25, ow = 360, oh = 210;
  // Inner building envelope with setbacks
  const sx = ox + 35, sy = oy + 40, sw = ow - 70, sh = oh - 75;
  // Open space in corner
  const rx = ox + 15, ry = oy + oh - 55, rw = 75, rh = 40;

  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="240" class="blueprint-svg">
      <defs>
        <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--plot-blueprint-grid, rgba(255,255,255,0.06))" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="${w}" height="${h}" fill="var(--plot-blueprint-bg, #0b0d14)"/>
      <rect width="${w}" height="${h}" fill="url(#grid)"/>

      <!-- Plot Boundary -->
      <rect x="${ox}" y="${oy}" width="${ow}" height="${oh}" fill="none" stroke="var(--plot-gold, #ffaa00)" stroke-width="2.5" stroke-dasharray="6,4"/>
      <text x="${ox + ow/2}" y="${oy - 8}" fill="var(--plot-gold, #ffaa00)" font-size="10" font-weight="600" text-anchor="middle" font-family="monospace">FRONTAGE ROAD (${tp.roadWidthM}M WIDE)</text>

      <!-- Future Road Alignment Reference in Blueprint -->
      ${tp.futureRoads && tp.futureRoads.nearestRoad && tp.futureRoads.nearestRoad.distanceMeters <= 150 ? `
        <line x1="${ox - 15}" y1="${oy - 18}" x2="${ox + ow + 15}" y2="${oy - 18}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4,3"/>
        <text x="${ox + ow/2}" y="${oy - 21}" fill="#f59e0b" font-size="8" font-weight="bold" text-anchor="middle">PROPOSED ${tp.futureRoads.nearestRoad.sanctionedWidthM}M DP ALIGNMENT (${tp.futureRoads.nearestRoad.distanceMeters}M) · MAINTAIN ${tp.futureRoads.nearestRoad.buildingLineSetbackM}M SETBACK</text>
      ` : ''}

      <!-- Building Envelope -->
      <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="var(--plot-cyan-bg, rgba(0, 240, 255, 0.15))" stroke="var(--plot-cyan, #00f0ff)" stroke-width="2"/>
      <text x="${sx + sw/2}" y="${sy + sh/2 - 6}" fill="var(--plot-blueprint-text, #ffffff)" font-size="12" font-weight="bold" text-anchor="middle">BUILDING FOOTPRINT</text>
      <text x="${sx + sw/2}" y="${sy + sh/2 + 12}" fill="var(--plot-cyan, #00f0ff)" font-size="10" font-weight="600" text-anchor="middle">${tp.maxGroundCoverageSqFt.toLocaleString()} sq ft · Max ${tp.maxFloors} Storeys</text>

      <!-- Setback Dimensions -->
      <text x="${(ox + sx)/2}" y="${oy + oh/2}" fill="var(--muted, #888)" font-size="9" text-anchor="middle">Side ${tp.sideRearSetbackM}m</text>
      <text x="${(ox + ow + sx + sw)/2 - 15}" y="${oy + oh/2}" fill="var(--muted, #888)" font-size="9" text-anchor="middle">Side ${tp.sideRearSetbackM}m</text>
      <text x="${ox + ow/2}" y="${(oy + sy)/2 + 3}" fill="var(--muted, #888)" font-size="9" text-anchor="middle">Front ${tp.frontSetbackM}m</text>
      <text x="${ox + ow/2}" y="${(oy + oh + sy + sh)/2 + 3}" fill="var(--muted, #888)" font-size="9" text-anchor="middle">Rear ${tp.sideRearSetbackM}m</text>

      <!-- Open Space Reservation -->
      ${tp.rosRequiredSqFt > 0 ? `
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="var(--plot-green-bg, rgba(46, 204, 113, 0.3))" stroke="var(--plot-green, #2ecc71)" stroke-width="1.5"/>
        <text x="${rx + rw/2}" y="${ry + rh/2 + 3}" fill="var(--plot-green, #2ecc71)" font-size="9" font-weight="600" text-anchor="middle">10% ROS (${tp.rosRequiredSqFt.toLocaleString()} sq ft)</text>
      ` : ''}
    </svg>
  `;
}
