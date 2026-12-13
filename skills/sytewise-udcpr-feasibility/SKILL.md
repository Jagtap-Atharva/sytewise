---
name: sytewise-udcpr-feasibility
description: >-
  Domain skill for the Sytewise Land Intelligence & UDCPR 2020 Feasibility suite (Pune / PMC / PCMC / PMRDA).
  Enforces strict FSI/Ancillary/BOQ/ROI reconciliation, authentic data provenance statuses, zero fabrication,
  Turf.js polygon setbacks, Three.js disposal discipline, and mandatory Vitest + Vite build verification.
---

# Sytewise UDCPR 2020 Feasibility & Accuracy Skill

## Scope
All work inside `/Users/atharvajagtap/Downloads/flat finder` (`web/`, `services/bim/`). Never import from or reference Flat Finder directories.

## Non-Negotiable Accuracy Invariants
1. **FSI & BUA Reconciliation (`web/src/plot_intelligence.js`)**:
   - Separate **Base FSI**, **Premium FSI**, and **TDR** cleanly; subtotal MUST equal `Base + Premium + TDR` × Plot Area.
   - Show **Non-FSI Ancillary Area** (`+60%` / `+80%` per UDCPR Reg 6.8) separately; `Total Constructible Gross BUA = Chargeable FSI BUA + Ancillary`.
   - Separate **Net Saleable Area** (`saleableEfficiency`) from Gross BUA; compute residential & commercial revenue from saleable areas, never blindly from Gross BUA.
2. **Construction Core & CapEx Reconciliation**:
   - Construction Core = `RCC + MEP + Finishes + External Dev` — component sum must match Construction Core with zero hidden gap.
   - `Total CapEx = Land Acquisition + Construction Core + Statutory Premiums/TDR + Soft/Approval Fees + Contingency`.
3. **Strict Verification Provenance (`web/src/provenance.js`)**:
   - Every key figure carries one of six explicit statuses: `Verified`, `Official Source`, `Sourced`, `Estimated`, `Inferred`, `Pending`.
   - Unuploaded Vault fields (Zone Cert, 7/12 Extract, Geo-Lab SBC, Approved Layout) must NEVER display as `Verified`.
4. **3D Massing <-> Feasibility Engine Sync (`web/src/map_3d_model.js`, `web/src/plot_measure.js`)**:
   - Changing floor count, building type, spec tier, or setback must update building height, FSI utilization, BOQ CapEx, revenue, ROI, and PDF preview simultaneously.
   - Dispose replaced Three.js `BufferGeometry` & `Material` instances (`dispose()`) on every rebuild (`threejs-performance`).
   - Compute setbacks & remaining buildable pad cleanly from polygon edges rather than rough rectangles (`turf-skills`).
5. **Performance Discipline**:
   - Never block `map` initialization on heavy static JSON payloads; index parcel/RERA search & catchment in Web Workers or lazy chunks.
   - Keep `three`, PDF report, and CAD studio lazy-loaded via dynamic `import()`.
6. **Mandatory Verification Before Completion**:
   - Run `npm test` (`vitest run`) and `npm run build` (`vite build`) inside `web/` after every behavioral or calculation change.
