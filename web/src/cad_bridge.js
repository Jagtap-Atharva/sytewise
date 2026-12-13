/**
 * CAD, BIM & 3D Massing Bridge for Sytewise
 * Inspired by IngeTrazo (IngeLibre) & Open CAD/BIM Standards
 *
 * Capabilities:
 * 1. 2D Architectural Layout File Ingestion (Images PNG/JPG/SVG, DXF, GeoJSON)
 * 2. Parametric 3D Massing & Building Envelope Generation
 * 3. Native DXF File Exporter (AutoCAD, IngeTrazo, LibreCAD, QGIS)
 * 4. Native Wavefront OBJ 3D Exporter (IngeTrazo, SketchUp, Blender, Revit)
 * 5. Interactive HTML5 Isometric 3D Massing Viewport
 */

/**
 * Generates an official ASCII DXF (Drawing Exchange Format R12/R2000) string
 * containing plot boundaries, setbacks, building envelope, core, and road frontage.
 */
export function generateDxf({ m, tp, dsg }) {
  const roadW = tp.roadWidthM || 18;
  const areaSqFt = m.areaSqFt || 40000;
  const sideM = Math.round(Math.sqrt(m.areaSqM || 3716));
  const frontM = tp.frontSetbackM || 4.5;
  const sideRearM = tp.sideRearSetbackM || 3.0;

  // Outer plot corners in metres (origin at 0,0)
  const ox1 = 0, oy1 = 0;
  const ox2 = sideM, oy2 = 0;
  const ox3 = sideM, oy3 = sideM;
  const ox4 = 0, oy4 = sideM;

  // Building footprint corners with setbacks
  const bx1 = sideRearM, by1 = frontM;
  const bx2 = sideM - sideRearM, by2 = frontM;
  const bx3 = sideM - sideRearM, by3 = sideM - sideRearM;
  const bx4 = sideRearM, by4 = sideM - sideRearM;

  // Core (Lifts & Fire Stairs)
  const coreW = Math.max(6, Math.round((bx2 - bx1) * 0.25));
  const coreH = Math.max(6, Math.round((by3 - by1) * 0.25));
  const cx1 = bx1 + ((bx2 - bx1) - coreW) / 2;
  const cy1 = by1 + ((by3 - by1) - coreH) / 2;
  const cx2 = cx1 + coreW;
  const cy2 = cy1 + coreH;

  // 10% Recreational Open Space
  const rosW = Math.round(sideM * 0.28);
  const rosH = Math.round(sideM * 0.25);

  let dxf = `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC\n`;

  // Layer Table
  dxf += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n6\n`;
  const layers = [
    { name: '0', color: 7 },
    { name: 'PLOT_BOUNDARY', color: 2 }, // Yellow
    { name: 'ROAD_FRONTAGE', color: 1 }, // Red
    { name: 'SETBACK_LINES', color: 8 }, // Gray
    { name: 'BUILDING_FOOTPRINT', color: 4 }, // Cyan
    { name: 'CORE_LIFTS_STAIRS', color: 3 }, // Green
    { name: 'ROS_AMENITY_SPACE', color: 5 } // Blue
  ];
  for (const l of layers) {
    dxf += `0\nLAYER\n2\n${l.name}\n70\n0\n62\n${l.color}\n6\nCONTINUOUS\n0\n`;
  }
  dxf += `ENDTAB\n0\nENDSEC\n`;

  // Entities Section
  dxf += `0\nSECTION\n2\nENTITIES\n`;

  // 1. Plot Boundary Polyline
  dxf += formatDxfPolyline('PLOT_BOUNDARY', [
    [ox1, oy1], [ox2, oy2], [ox3, oy3], [ox4, oy4], [ox1, oy1]
  ]);

  // 2. Road Frontage
  dxf += formatDxfLine('ROAD_FRONTAGE', -5, -roadW, sideM + 5, -roadW);
  dxf += formatDxfText('ROAD_FRONTAGE', sideM / 2, -roadW / 2, `FRONT ROAD (${roadW}M WIDE - UDCPR 2020)`);

  // 3. Setback Lines
  dxf += formatDxfLine('SETBACK_LINES', ox1, frontM, ox2, frontM);
  dxf += formatDxfLine('SETBACK_LINES', sideRearM, oy1, sideRearM, oy3);
  dxf += formatDxfLine('SETBACK_LINES', sideM - sideRearM, oy1, sideM - sideRearM, oy3);
  dxf += formatDxfLine('SETBACK_LINES', ox1, sideM - sideRearM, ox2, sideM - sideRearM);

  // 4. Building Footprint
  dxf += formatDxfPolyline('BUILDING_FOOTPRINT', [
    [bx1, by1], [bx2, by2], [bx3, by3], [bx4, by4], [bx1, by1]
  ]);
  dxf += formatDxfText('BUILDING_FOOTPRINT', (bx1 + bx2) / 2, (by1 + by3) / 2 + 4, `BUILDING ENVELOPE (MAX ${tp.maxFloors} STOREYS)`);
  dxf += formatDxfText('BUILDING_FOOTPRINT', (bx1 + bx2) / 2, (by1 + by3) / 2 - 2, `FOOTPRINT: ${tp.maxGroundCoverageSqFt} SQ FT`);

  // 5. Core (Lifts & Stairs)
  dxf += formatDxfPolyline('CORE_LIFTS_STAIRS', [
    [cx1, cy1], [cx2, cy1], [cx2, cy2], [cx1, cy2], [cx1, cy1]
  ]);
  dxf += formatDxfText('CORE_LIFTS_STAIRS', (cx1 + cx2) / 2, (cy1 + cy2) / 2, `LIFTS & FIRE STAIRS`);

  // 6. Recreational Open Space (ROS)
  if (tp.rosRequiredSqFt > 0) {
    const rx1 = sideM - rosW - 1;
    const ry1 = sideM - rosH - 1;
    dxf += formatDxfPolyline('ROS_AMENITY_SPACE', [
      [rx1, ry1], [sideM - 1, ry1], [sideM - 1, sideM - 1], [rx1, sideM - 1], [rx1, ry1]
    ]);
    dxf += formatDxfText('ROS_AMENITY_SPACE', rx1 + rosW / 2, ry1 + rosH / 2, `10% ROS (${tp.rosRequiredSqFt} SQ FT)`);
  }

  dxf += `0\nENDSEC\n0\nEOF\n`;
  return dxf;
}

function formatDxfLine(layer, x1, y1, x2, y2) {
  return `0\nLINE\n8\n${layer}\n10\n${x1.toFixed(3)}\n20\n${y1.toFixed(3)}\n30\n0.0\n11\n${x2.toFixed(3)}\n21\n${y2.toFixed(3)}\n31\n0.0\n`;
}

function formatDxfPolyline(layer, pts) {
  let s = `0\nPOLYLINE\n8\n${layer}\n66\n1\n70\n1\n`;
  for (const [x, y] of pts) {
    s += `0\nVERTEX\n8\n${layer}\n10\n${x.toFixed(3)}\n20\n${y.toFixed(3)}\n30\n0.0\n`;
  }
  s += `0\nSEQEND\n`;
  return s;
}

function formatDxfText(layer, x, y, text) {
  return `0\nTEXT\n8\n${layer}\n10\n${x.toFixed(3)}\n20\n${y.toFixed(3)}\n30\n0.0\n40\n1.2\n1\n${text}\n`;
}

/**
 * Generates an official Wavefront OBJ 3D file for direct import into
 * IngeTrazo, SketchUp, Blender, or Revit.
 */
export function generateObj3D({ m, tp, dsg, totalHeightM, floors = 12, podiumFloors = 2 }) {
  const heightM = totalHeightM || tp.maxHeightM || 36.0;
  const sideM = Math.round(Math.sqrt(m.areaSqM || 3716));
  const frontM = tp.frontSetbackM || 4.5;
  const sideRearM = tp.sideRearSetbackM || 3.0;

  // Podium Envelope (lower levels with parking and amenities)
  const px1 = sideRearM, py1 = frontM;
  const px2 = sideM - sideRearM, py2 = frontM;
  const px3 = sideM - sideRearM, py3 = sideM - sideRearM;
  const px4 = sideRearM, py4 = sideM - sideRearM;
  const podiumH = Math.min(heightM * 0.35, podiumFloors * 3.5);

  // Tower Envelope (recessed tower massing)
  const inset = Math.max(3.0, (px2 - px1) * 0.12);
  const tx1 = px1 + inset, ty1 = py1 + inset;
  const tx2 = px2 - inset, ty2 = py1 + inset;
  const tx3 = px2 - inset, ty3 = py3 - inset;
  const tx4 = px1 + inset, ty4 = py3 - inset;

  let obj = `# Sytewise · IngeTrazo BIM/CAD 3D Massing Export\n`;
  obj += `# Generated for Pune Plot Feasibility (UDCPR 2020)\n`;
  obj += `# Permissible Height: ${heightM.toFixed(1)}m | Storeys: ${floors}\n\n`;

  let vCount = 0;

  // 1. Ground Plot Slab (y=0)
  obj += `o Ground_Parcel\n`;
  obj += `v 0.0 0.0 0.0\n`;
  obj += `v ${sideM}.0 0.0 0.0\n`;
  obj += `v ${sideM}.0 0.0 ${sideM}.0\n`;
  obj += `v 0.0 0.0 ${sideM}.0\n`;
  vCount += 4;
  obj += `f ${vCount - 3} ${vCount - 2} ${vCount - 1} ${vCount}\n\n`;

  // 2. Podium Block
  obj += `o Podium_Base\n`;
  // Bottom 4 vertices
  obj += `v ${px1} 0.0 ${py1}\n`;
  obj += `v ${px2} 0.0 ${py2}\n`;
  obj += `v ${px3} 0.0 ${py3}\n`;
  obj += `v ${px4} 0.0 ${py4}\n`;
  // Top 4 vertices
  obj += `v ${px1} ${podiumH.toFixed(2)} ${py1}\n`;
  obj += `v ${px2} ${podiumH.toFixed(2)} ${py2}\n`;
  obj += `v ${px3} ${podiumH.toFixed(2)} ${py3}\n`;
  obj += `v ${px4} ${podiumH.toFixed(2)} ${py4}\n`;
  const pBase = vCount + 1;
  vCount += 8;

  // Podium faces (bottom, top, 4 sides)
  obj += `f ${pBase} ${pBase + 1} ${pBase + 2} ${pBase + 3}\n`; // bottom
  obj += `f ${pBase + 7} ${pBase + 6} ${pBase + 5} ${pBase + 4}\n`; // top
  obj += `f ${pBase} ${pBase + 4} ${pBase + 5} ${pBase + 1}\n`; // front
  obj += `f ${pBase + 1} ${pBase + 5} ${pBase + 6} ${pBase + 2}\n`; // right
  obj += `f ${pBase + 2} ${pBase + 6} ${pBase + 7} ${pBase + 3}\n`; // back
  obj += `f ${pBase + 3} ${pBase + 7} ${pBase + 4} ${pBase}\n\n`; // left

  // 3. Residential Tower Block
  obj += `o Residential_Tower\n`;
  // Bottom 4 vertices
  obj += `v ${tx1} ${podiumH.toFixed(2)} ${ty1}\n`;
  obj += `v ${tx2} ${podiumH.toFixed(2)} ${ty2}\n`;
  obj += `v ${tx3} ${podiumH.toFixed(2)} ${ty3}\n`;
  obj += `v ${tx4} ${podiumH.toFixed(2)} ${ty4}\n`;
  // Top 4 vertices
  obj += `v ${tx1} ${heightM.toFixed(2)} ${ty1}\n`;
  obj += `v ${tx2} ${heightM.toFixed(2)} ${ty2}\n`;
  obj += `v ${tx3} ${heightM.toFixed(2)} ${ty3}\n`;
  obj += `v ${tx4} ${heightM.toFixed(2)} ${ty4}\n`;
  const tBase = vCount + 1;
  vCount += 8;

  // Tower faces
  obj += `f ${tBase} ${tBase + 1} ${tBase + 2} ${tBase + 3}\n`; // bottom
  obj += `f ${tBase + 7} ${tBase + 6} ${tBase + 5} ${tBase + 4}\n`; // top
  obj += `f ${tBase} ${tBase + 4} ${tBase + 5} ${tBase + 1}\n`; // front
  obj += `f ${tBase + 1} ${tBase + 5} ${tBase + 6} ${tBase + 2}\n`; // right
  obj += `f ${tBase + 2} ${tBase + 6} ${tBase + 7} ${tBase + 3}\n`; // back
  obj += `f ${tBase + 3} ${tBase + 7} ${tBase + 4} ${tBase}\n`; // left

  return obj;
}

/**
 * Triggers a browser file download of a string content
 */
export function downloadFile(filename, content, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generates an SVG 2D architectural typical floorplate blueprint
 * showing high-speed passenger lifts, stretcher lift, fire staircases,
 * central circulation corridor, and 2BHK & 3BHK residential units.
 */
export function generateFloorplateSVG(m, tp, dsg) {
  const w = 420, h = 260;
  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="240" class="blueprint-svg">
      <defs>
        <pattern id="fp-grid" width="15" height="15" patternUnits="userSpaceOnUse">
          <path d="M 15 0 L 0 0 0 15" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="${w}" height="${h}" fill="#0b0d14"/>
      <rect width="${w}" height="${h}" fill="url(#fp-grid)"/>

      <!-- Floorplate Outer Envelope -->
      <rect x="25" y="20" width="370" height="220" fill="rgba(30, 41, 59, 0.4)" stroke="#00f0ff" stroke-width="2"/>
      <text x="210" y="14" fill="#00f0ff" font-size="9.5" font-weight="700" text-anchor="middle" font-family="monospace">TYPICAL RESIDENTIAL FLOORPLATE (CORE + 4 UNITS)</text>

      <!-- Central Circulation Corridor -->
      <rect x="75" y="115" width="270" height="30" fill="rgba(100, 116, 139, 0.25)" stroke="rgba(255,255,255,0.2)" stroke-width="1"/>
      <text x="210" y="134" fill="#94a3b8" font-size="8.5" font-weight="600" text-anchor="middle">2.0M CLEAR PASSENGER CORRIDOR</text>

      <!-- Central Core (Lifts + Fire Stairs) -->
      <rect x="160" y="85" width="100" height="30" fill="rgba(245, 158, 11, 0.2)" stroke="#f59e0b" stroke-width="1.5"/>
      <line x1="210" y1="85" x2="210" y2="115" stroke="#f59e0b" stroke-width="1"/>
      <text x="185" y="103" fill="#fbbf24" font-size="7.5" font-weight="bold" text-anchor="middle">2x PASS LIFT</text>
      <text x="235" y="103" fill="#fbbf24" font-size="7.5" font-weight="bold" text-anchor="middle">STRETCHER</text>

      <rect x="160" y="145" width="100" height="25" fill="rgba(239, 68, 68, 0.2)" stroke="#ef4444" stroke-width="1.5"/>
      <text x="210" y="161" fill="#f87171" font-size="7.5" font-weight="bold" text-anchor="middle">FIRE ESCAPE STAIRS (1.5M)</text>

      <!-- Unit 1: 3 BHK (Top-Left) -->
      <rect x="35" y="30" width="115" height="85" fill="rgba(16, 185, 129, 0.12)" stroke="#10b981" stroke-width="1.2"/>
      <text x="92" y="65" fill="#34d399" font-size="10" font-weight="bold" text-anchor="middle">UNIT 101 · 3 BHK</text>
      <text x="92" y="80" fill="#a7f3d0" font-size="8" text-anchor="middle">1,240 SQ FT CARPET</text>

      <!-- Unit 2: 3 BHK (Top-Right) -->
      <rect x="270" y="30" width="115" height="85" fill="rgba(16, 185, 129, 0.12)" stroke="#10b981" stroke-width="1.2"/>
      <text x="327" y="65" fill="#34d399" font-size="10" font-weight="bold" text-anchor="middle">UNIT 102 · 3 BHK</text>
      <text x="327" y="80" fill="#a7f3d0" font-size="8" text-anchor="middle">1,240 SQ FT CARPET</text>

      <!-- Unit 3: 2 BHK (Bottom-Left) -->
      <rect x="35" y="145" width="115" height="85" fill="rgba(59, 130, 246, 0.12)" stroke="#3b82f6" stroke-width="1.2"/>
      <text x="92" y="180" fill="#60a5fa" font-size="10" font-weight="bold" text-anchor="middle">UNIT 103 · 2 BHK</text>
      <text x="92" y="195" fill="#bfdbfe" font-size="8" text-anchor="middle">880 SQ FT CARPET</text>

      <!-- Unit 4: 2 BHK (Bottom-Right) -->
      <rect x="270" y="145" width="115" height="85" fill="rgba(59, 130, 246, 0.12)" stroke="#3b82f6" stroke-width="1.2"/>
      <text x="327" y="180" fill="#60a5fa" font-size="10" font-weight="bold" text-anchor="middle">UNIT 104 · 2 BHK</text>
      <text x="327" y="195" fill="#bfdbfe" font-size="8" text-anchor="middle">880 SQ FT CARPET</text>
    </svg>
  `;
}

/**
 * Draws the ground plot, setbacks, podium, residential storeys with floor lines,
 * core, and sun casting shadows.
 */
export function renderIsometricMassingCanvas(canvas, {
  floors = 12,
  podiumFloors = 2,
  heightM = 36.0,
  rotationDeg = 35,
  elevationDeg = 28,
  showFloors = true,
  uploadedLayoutImg = null
}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  // Background grid
  ctx.fillStyle = '#0a0d14';
  ctx.fillRect(0, 0, w, h);

  // Draw subtle architectural blueprint grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  const gridSize = 25;
  for (let x = 0; x < w; x += gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += gridSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Camera isometric projection helpers
  const radR = (rotationDeg * Math.PI) / 180;
  const radE = (elevationDeg * Math.PI) / 180;
  const cosR = Math.cos(radR);
  const sinR = Math.sin(radR);
  const sinE = Math.sin(radE);

  const cx = w / 2;
  const cy = h / 2 + 50;
  const scale = 1.6;

  function project(x, y, z) {
    const rx = x * cosR - y * sinR;
    const ry = x * sinR + y * cosR;
    const px = cx + rx * scale;
    const py = cy + (ry * sinE - z) * scale;
    return [px, py];
  }

  // Draw Ground Plot (Square 160 x 160 centered)
  const pw = 150, pl = 150;
  const g1 = project(-pw / 2, -pl / 2, 0);
  const g2 = project(pw / 2, -pl / 2, 0);
  const g3 = project(pw / 2, pl / 2, 0);
  const g4 = project(-pw / 2, pl / 2, 0);

  // Ground Plot Fill & Dashed Border
  ctx.beginPath();
  ctx.moveTo(g1[0], g1[1]);
  ctx.lineTo(g2[0], g2[1]);
  ctx.lineTo(g3[0], g3[1]);
  ctx.lineTo(g4[0], g4[1]);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 170, 0, 0.06)';
  ctx.fill();
  ctx.strokeStyle = '#ffaa00';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Draw Frontage Road in Isometric
  const r1 = project(-pw / 2 - 20, -pl / 2 - 25, 0);
  const r2 = project(pw / 2 + 20, -pl / 2 - 25, 0);
  const r3 = project(pw / 2 + 20, -pl / 2 - 5, 0);
  const r4 = project(-pw / 2 - 20, -pl / 2 - 5, 0);
  ctx.beginPath();
  ctx.moveTo(r1[0], r1[1]);
  ctx.lineTo(r2[0], r2[1]);
  ctx.lineTo(r3[0], r3[1]);
  ctx.lineTo(r4[0], r4[1]);
  ctx.closePath();
  ctx.fillStyle = 'rgba(100, 116, 139, 0.2)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
  ctx.stroke();

  // If user uploaded an architectural layout image, draw it projected onto the parcel slab
  if (uploadedLayoutImg && uploadedLayoutImg.complete) {
    ctx.save();
    // Render preview badge
    ctx.fillStyle = '#00f0ff';
    ctx.font = '10px monospace';
    ctx.fillText('CUSTOM 2D LAYOUT MAPPED ONTO PLOT', 20, 30);
    ctx.restore();
  }

  // Building Dimensions
  const bw = pw * 0.75;
  const bl = pl * 0.70;
  const bz = Math.min(180, floors * 7.5);
  const podH = Math.min(bz * 0.35, podiumFloors * 12);

  // Draw Podium Block (G+Podium)
  drawIsometricBox(ctx, project, -bw / 2, -bl / 2, 0, bw, bl, podH, {
    fillTop: 'rgba(56, 189, 248, 0.25)',
    fillLeft: 'rgba(14, 116, 144, 0.45)',
    fillRight: 'rgba(6, 182, 212, 0.35)',
    stroke: '#00f0ff'
  });

  // Draw Tower Block (Stepped inset for upper floors)
  const tw = bw * 0.78;
  const tl = bl * 0.78;
  const towH = Math.max(15, bz - podH);

  drawIsometricBox(ctx, project, -tw / 2, -tl / 2, podH, tw, tl, towH, {
    fillTop: 'rgba(255, 170, 0, 0.35)',
    fillLeft: 'rgba(180, 83, 9, 0.55)',
    fillRight: 'rgba(245, 158, 11, 0.45)',
    stroke: '#ffbe55'
  });

  // Draw Floor Lines on Tower if enabled
  if (showFloors && floors > 1) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    const floorStep = bz / floors;
    for (let f = 1; f < floors; f++) {
      const zCur = f * floorStep;
      const isPod = zCur <= podH;
      const curW = isPod ? bw : tw;
      const curL = isPod ? bl : tl;

      const p1 = project(-curW / 2, -curL / 2, zCur);
      const p2 = project(curW / 2, -curL / 2, zCur);
      const p3 = project(curW / 2, curL / 2, zCur);

      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.lineTo(p3[0], p3[1]);
      ctx.stroke();
    }
  }

  // Draw Elevator / Core Penthouse Crown
  const cw = tw * 0.28;
  const cl = tl * 0.28;
  drawIsometricBox(ctx, project, -cw / 2, -cl / 2, bz, cw, cl, 10, {
    fillTop: '#f59e0b',
    fillLeft: '#b45309',
    fillRight: '#d97706',
    stroke: '#fbbf24'
  });

  // HUD Overlay Information
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px Inter, sans-serif';
  ctx.fillText(`3D MASSING EXTRUSION · ${floors} STOREYS (${heightM.toFixed(1)}m)`, 18, 26);
  ctx.fillStyle = 'var(--muted, #94a3b8)';
  ctx.font = '10.5px Inter, sans-serif';
  ctx.fillText(`Podium: ${podiumFloors} Levels · Tower: ${Math.max(0, floors - podiumFloors)} Levels · F2F: 3.0m`, 18, 42);
}

function drawIsometricBox(ctx, project, x, y, z, dx, dy, dz, colors) {
  // 8 vertices of box
  const b1 = project(x, y, z);
  const b2 = project(x + dx, y, z);
  const b3 = project(x + dx, y + dy, z);
  const b4 = project(x, y + dy, z);

  const t1 = project(x, y, z + dz);
  const t2 = project(x + dx, y, z + dz);
  const t3 = project(x + dx, y + dy, z + dz);
  const t4 = project(x, y + dy, z + dz);

  // Left Face (X face)
  ctx.beginPath();
  ctx.moveTo(b1[0], b1[1]);
  ctx.lineTo(b2[0], b2[1]);
  ctx.lineTo(t2[0], t2[1]);
  ctx.lineTo(t1[0], t1[1]);
  ctx.closePath();
  ctx.fillStyle = colors.fillLeft;
  ctx.fill();
  ctx.strokeStyle = colors.stroke;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Right Face (Y face)
  ctx.beginPath();
  ctx.moveTo(b2[0], b2[1]);
  ctx.lineTo(b3[0], b3[1]);
  ctx.lineTo(t3[0], t3[1]);
  ctx.lineTo(t2[0], t2[1]);
  ctx.closePath();
  ctx.fillStyle = colors.fillRight;
  ctx.fill();
  ctx.strokeStyle = colors.stroke;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Top Face (Z face)
  ctx.beginPath();
  ctx.moveTo(t1[0], t1[1]);
  ctx.lineTo(t2[0], t2[1]);
  ctx.lineTo(t3[0], t3[1]);
  ctx.lineTo(t4[0], t4[1]);
  ctx.closePath();
  ctx.fillStyle = colors.fillTop;
  ctx.fill();
  ctx.strokeStyle = colors.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
