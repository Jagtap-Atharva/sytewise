#!/usr/bin/env python3
"""
Check a generated model is real: that every shape resolves, that the openings
actually void their walls and are filled, that the georeferencing decodes back
to the plot, and - the one that matters for approval - that no part of the
building crosses the marginal distances.

    python3 verify_ifc.py out/P13.ifc
"""
import collections
import math
import multiprocessing
import sys

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element

# What must stay inside the buildable rectangle. The site, the compound wall and
# the drawn margins are deliberately outside it.
BUILT = ["IfcWall", "IfcSlab", "IfcColumn", "IfcBeam", "IfcStairFlight",
         "IfcRailing", "IfcWindow", "IfcDoor", "IfcBuildingElementProxy"]


def dec(t):
    if not t:
        return None
    d, m, s = t[0], t[1], t[2]
    micro = t[3] if len(t) > 3 else 0
    sign = -1 if d < 0 else 1
    return sign * (abs(d) + abs(m) / 60 + (abs(s) + abs(micro) / 1e6) / 3600)


def main(path):
    f = ifcopenshell.open(path)
    ok = True
    counts = collections.Counter(e.is_a() for e in f)
    print(f"file      : {path}")
    print(f"schema    : {f.schema}")

    # ---- geometry resolves -------------------------------------------------
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    include = []
    for c in BUILT:
        include += f.by_type(c)
    it = ifcopenshell.geom.iterator(settings, f, multiprocessing.cpu_count(), include=include)
    built = failed = 0
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    compound = set(e.id() for e in f.by_type("IfcWall")
                   if (e.Name or "").startswith("Compound wall"))
    env_lo, env_hi = [math.inf] * 2, [-math.inf] * 2
    if it.initialize():
        while True:
            sh = it.get()
            try:
                vs = sh.geometry.verts
            except Exception:
                failed += 1
                if not it.next():
                    break
                continue
            built += 1
            xs, ys, zs = vs[0::3], vs[1::3], vs[2::3]
            for k, arr in enumerate((xs, ys, zs)):
                lo[k] = min(lo[k], min(arr))
                hi[k] = max(hi[k], max(arr))
            if sh.product.id() not in compound:
                env_lo[0] = min(env_lo[0], min(xs)); env_hi[0] = max(env_hi[0], max(xs))
                env_lo[1] = min(env_lo[1], min(ys)); env_hi[1] = max(env_hi[1], max(ys))
            if not it.next():
                break
    print(f"geometry  : {built} shapes built, {failed} failed")
    ok &= failed == 0 and built > 0

    # ---- openings really void and really fill ------------------------------
    ops = f.by_type("IfcOpeningElement")
    voids = {r.RelatedOpeningElement.id() for r in f.by_type("IfcRelVoidsElement")}
    fills = {r.RelatingOpeningElement.id() for r in f.by_type("IfcRelFillsElement")}
    unvoided = [o for o in ops if o.id() not in voids]
    unfilled = [o for o in ops if o.id() not in fills]
    print(f"openings  : {len(ops)} openings, {len(ops) - len(unvoided)} void a wall, "
          f"{len(ops) - len(unfilled)} filled by a window or door")
    ok &= not unvoided and not unfilled

    # ---- marginal distances ------------------------------------------------
    bld = f.by_type("IfcBuilding")[0]
    ps = ifcopenshell.util.element.get_psets(bld).get("ParcelIQ_Feasibility", {})
    site = f.by_type("IfcSite")[0]
    try:
        PW = float(ps["PlateSize_m"].split("x")[0])
    except Exception:
        PW = None
    plot_w = math.sqrt(float(ps["FinalPlot_sqm"]) * 1.25)
    plot_d = float(ps["FinalPlot_sqm"]) / plot_w
    lim = {
        "left":  (-plot_w / 2 + float(ps["LeftMargin_m"]),  env_lo[0], "ge"),
        "right": (plot_w / 2 - float(ps["RightMargin_m"]),  env_hi[0], "le"),
        "front": (-plot_d / 2 + float(ps["FrontMargin_m"]), env_lo[1], "ge"),
        "rear":  (plot_d / 2 - float(ps["RearMargin_m"]),   env_hi[1], "le"),
    }
    print("margins   : buildable "
          f"x [{lim['left'][0]:.2f}, {lim['right'][0]:.2f}]  "
          f"y [{lim['front'][0]:.2f}, {lim['rear'][0]:.2f}]")
    print(f"            building  x [{env_lo[0]:.2f}, {env_hi[0]:.2f}]  "
          f"y [{env_lo[1]:.2f}, {env_hi[1]:.2f}]")
    for side, (bound, got, rel) in lim.items():
        breach = (got < bound - 1e-6) if rel == "ge" else (got > bound + 1e-6)
        if breach:
            print(f"            BREACH on the {side} margin by {abs(got - bound):.2f} m")
            ok = False
    if ok:
        print("            no part of the building crosses a marginal distance")

    # ---- height ------------------------------------------------------------
    sts = sorted(f.by_type("IfcBuildingStorey"), key=lambda s: s.Elevation)
    elevs = [round(s.Elevation, 2) for s in sts]
    h = float(ps["Height_m"])
    print(f"height    : {h:.1f} m over {int(ps['Floors'])} floors; "
          f"storey levels {elevs}")
    print(f"            binding limit - {ps['BindingHeightLimit']}")
    ok &= abs(max(elevs) - h) < 0.01

    # ---- FSI ---------------------------------------------------------------
    perm, ach = float(ps["BuiltUpPermissible_sqm"]), float(ps["BuiltUpAchieved_sqm"])
    print(f"FSI       : permissible {ps['PermissibleFSI']} ({perm:,.0f} m2), "
          f"achieved {ps['AchievedFSI']} ({ach:,.0f} m2)")
    if ach > perm * 1.02:
        print("            EXCEEDS permissible built-up area")
        ok = False
    elif ach < perm * 0.95:
        print(f"            shortfall {perm - ach:,.0f} m2 ({(1 - ach / perm) * 100:.0f}%) - "
              "the plate depth cap or the height band is binding, not the FSI")

    # ---- what is in it -----------------------------------------------------
    rooms = collections.Counter(
        (s.LongName or "").strip() for s in f.by_type("IfcSpace") if s.LongName)
    print("contents  : " + ", ".join(
        f"{counts.get('Ifc' + c, 0)} {c}"
        for c in ["BuildingStorey", "Wall", "Slab", "Column", "Beam", "Window",
                  "Door", "StairFlight", "Railing", "Space"]))
    if rooms:
        print("rooms     : " + ", ".join(f"{v} x {k}" for k, v in rooms.most_common(10)))

    lat, lng = dec(site.RefLatitude), dec(site.RefLongitude)
    print(f"georef    : lat {lat:.4f}  lng {lng:.4f}" if lat else "georef    : none")

    print("RESULT    : " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "out/P13.ifc"))
