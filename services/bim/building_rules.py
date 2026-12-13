#!/usr/bin/env python3
"""
The rules layer: margins, height restrictions, block massing and floor-plate layout.

Separated from the IFC writing so the numbers can be read, tested and argued with on
their own. Everything here is feasibility-grade and indicative - the marginal distance
and height bands are the common UDCPR-2020 reading, but the sanctioned zone
certificate and the licensed architect decide.
"""

import math

SQM_TO_SQFT = 10.7639
PREMIUM_FSI = 0.30
TPS_FSI_MULT = 1.25

TYPES = {
    "walkup": {"label": "G+3 walk-up",  "max_floors": 4,  "eff": 0.82, "unit": 820,  "park": 1.0, "fh": 3.0},
    "mid":    {"label": "Mid-rise G+7", "max_floors": 7,  "eff": 0.80, "unit": 1000, "park": 1.2, "fh": 3.0},
    "high":   {"label": "High-rise",    "max_floors": 23, "eff": 0.78, "unit": 1150, "park": 1.3, "fh": 3.1},
    "podium": {"label": "Podium+tower", "max_floors": 30, "eff": 0.77, "unit": 1240, "park": 1.5, "fh": 3.1},
}

# Structural system follows height, not preference.
STRUCTURE = [
    (15.0, {"system": "RCC framed structure, load-bearing infill masonry",
            "col": (0.30, 0.60), "beam": (0.23, 0.45), "core_wall": 0.20, "core_rcc": False}),
    (24.0, {"system": "RCC framed structure, moment-resisting frames",
            "col": (0.30, 0.75), "beam": (0.23, 0.50), "core_wall": 0.20, "core_rcc": False}),
    (45.0, {"system": "RCC frame with shear-wall core (dual system)",
            "col": (0.40, 0.90), "beam": (0.25, 0.60), "core_wall": 0.25, "core_rcc": True}),
    (999.0, {"system": "RCC shear-wall core with outrigger frame",
             "col": (0.50, 1.10), "beam": (0.30, 0.70), "core_wall": 0.30, "core_rcc": True}),
]

# Plate geometry that keeps every habitable room on an external wall.
CORRIDOR_W = 2.00     # internal corridor, double-loaded
FLAT_DEPTH = 10.00    # front-to-back depth of a flat
MAX_PLATE_D = 2 * FLAT_DEPTH + CORRIDOR_W   # 22.0 m - the light-and-air limit
WING_GAP = 6.00       # separation between parallel wings
BALCONY_D = 1.50
CORE_W = 8.60


def structure_for(height):
    for limit, spec in STRUCTURE:
        if height <= limit:
            return dict(spec)
    return dict(STRUCTURE[-1][1])


def front_margin(road_w):
    """Front marginal distance follows the width of the abutting road."""
    if road_w < 9.0:
        return 3.0
    if road_w <= 12.0:
        return 3.0
    if road_w <= 18.0:
        return 4.5
    if road_w <= 30.0:
        return 6.0
    return 9.0


def side_margin(height):
    """Side and rear marginal distance follows building height."""
    if height <= 15.0:
        return 3.0
    if height <= 24.0:
        return 4.5
    if height <= 36.0:
        return 6.0
    if height <= 45.0:
        return 7.5
    return 9.0


# Minimum width of abutting road for each height band - the UDCPR approach to
# limiting height on narrow roads. Read as: to exceed this height, you need a
# road at least this wide.
ROAD_FOR_HEIGHT = [(15.0, 9.0), (24.0, 12.0), (36.0, 15.0), (45.0, 18.0), (999.0, 24.0)]


def height_cap_from_road(road_w):
    cap = 15.0
    for h, need in ROAD_FOR_HEIGHT:
        if road_w >= need:
            cap = h
    return cap


def height_limits(p, height, front):
    """Every restriction that can cap the height, with the reason attached."""
    road_w = float(p.get("road_width_m", 12.0))
    caps, notes = [], []

    caps.append((f"Abutting road {road_w:.0f} m - height band for that road width",
                 height_cap_from_road(road_w)))

    if p.get("road_ratio_rule"):
        caps.append(("Local ratio rule 1.5 x (road + front margin)",
                     1.5 * (road_w + front)))
    if p.get("height_cap_m"):
        caps.append(("Airport / obstacle limitation surface", float(p["height_cap_m"])))
    if p.get("heritage_cap_m"):
        caps.append(("Heritage precinct control", float(p["heritage_cap_m"])))

    if height > 15.0:
        notes.append("Height over 15 m - Chief Fire Officer NOC required; 6 m wide "
                     "fire tender access and hard standing to be provided.")
    if height >= 24.0:
        notes.append("Height 24 m or more - high-rise provisions: two staircases, one "
                     "of them fire-rated with a pressurised lobby, and a refuge floor.")
    if height > 45.0:
        notes.append("Height over 45 m - wind and seismic design governs; shear-wall "
                     "core assumed in the structural system.")

    binding = min(caps, key=lambda c: c[1])
    return {"caps": caps, "binding": binding, "notes": notes, "road_width": road_w}


def envelope(p):
    """Converge on floors, height and per-side margins - each depends on the others."""
    t = TYPES[p.get("building_type", "mid")]
    op = float(p["area_sqm"])

    ded = float(p.get("tp_deduction_pct", 0) or 0) / 100.0
    if ded > 0:
        fp = op * (1 - ded)
        basis_fsi = round((op / fp) * TPS_FSI_MULT, 2)
    else:
        fp = op
        basis_fsi = float(p.get("base_fsi", 1.1))

    tdr = float(p.get("tdr", 0) or 0)
    max_fsi = round(basis_fsi + PREMIUM_FSI + tdr, 2)
    built_up = fp * max_fsi

    plot_w = math.sqrt(fp * 1.25)
    plot_d = fp / plot_w
    road_w = float(p.get("road_width_m", 12.0))
    front = front_margin(road_w)
    fh = t["fh"]

    stilt = bool(p.get("stilt_parking", True))
    cover_max = float(p.get("max_ground_cover", 0.65))

    # Search floor counts rather than iterating to a fixed point: every count
    # implies its own margins, which imply a different buildable rectangle. Take
    # the scheme that gets closest to the permissible FSI without passing it, and
    # among equals the lowest building.
    best = None
    for n in range(2, t["max_floors"] + 1):
        h = n * fh
        side = side_margin(h)
        if h > height_limits(p, h, front)["binding"][1]:
            continue
        bw = plot_w - 2 * side
        bd = plot_d - front - side
        if bw < 22.0 or bd < 14.0:
            continue
        res = n - (1 if stilt else 0)
        if res < 1:
            continue
        need = built_up / res

        # balconies cantilever BALCONY_D off each long face and must themselves
        # stay inside the marginal distances
        avail_d = bd - 2 * BALCONY_D
        opts = []
        if avail_d >= 14.0:
            opts.append((1, min(avail_d, MAX_PLATE_D)))
        if bd >= 2 * MAX_PLATE_D + WING_GAP + 2 * BALCONY_D:
            opts.append((2, MAX_PLATE_D))

        for wg, pd in opts:
            pw = min(bw, need / (wg * pd))
            if pw < 22.0:
                continue                      # bar too short to plan sensibly
            foot = wg * pd * pw
            ach = foot * res
            if ach > built_up * 1.02 or foot / fp > cover_max:
                continue
            cand = (round(ach, 1), -n)
            if best is None or cand > best[0]:
                best = (cand, dict(floors=n, side=side, bw=bw, bd=bd,
                                   wings=wg, plate_d=pd, plate_w=pw))

    if best is None:                          # nothing fits - fall back, and say so
        n = t["max_floors"]
        h = n * fh
        cap = height_limits(p, h, front)["binding"][1]
        n = max(2, min(n, int(cap // fh)))
        side = side_margin(n * fh)
        bw, bd = plot_w - 2 * side, plot_d - front - side
        best = ((0, 0), dict(floors=n, side=side, bw=max(22.0, bw), bd=max(14.0, bd),
                             wings=1, plate_d=min(max(14.0, bd), MAX_PLATE_D),
                             plate_w=max(22.0, bw)))

    b = best[1]
    floors, side = b["floors"], b["side"]
    rear = side
    height = floors * fh
    bw, bd = b["bw"], b["bd"]
    wings, plate_d, plate_w = b["wings"], b["plate_d"], b["plate_w"]
    lim = height_limits(p, height, front)

    res_floors = floors - 1 if stilt else floors
    struct = structure_for(height)

    # Refuge floor for high-rise - first floor whose level clears 24 m.
    refuge = None
    if height >= 24.0:
        for i in range(floors):
            if i * fh >= 24.0:
                refuge = i
                break

    plan = layout(plate_w, plate_d, t, struct, refuge is not None)

    flats_per_floor = len(plan["flats"]) * wings
    units = flats_per_floor * max(0, res_floors - (1 if refuge is not None else 0))
    footprint = plate_w * plate_d * wings
    achieved = footprint * res_floors
    parking = math.ceil(units * t["park"])

    return {
        "type": t, "structure": struct,
        "original_plot": op, "final_plot": fp,
        "basis_fsi": basis_fsi, "max_fsi": max_fsi, "tdr": tdr,
        "built_up_permissible": built_up,
        "built_up_achieved": achieved,
        "fsi_achieved": round(achieved / fp, 2),
        "plot_w": plot_w, "plot_d": plot_d,
        "margins": {"front": front, "rear": rear, "left": side, "right": side},
        "road_width": road_w,
        "buildable_w": bw, "buildable_d": bd,
        "wings": wings, "plate_w": plate_w, "plate_d": plate_d,
        "floors": floors, "res_floors": res_floors, "stilt": stilt,
        "floor_height": fh, "height": height,
        "limits": lim, "refuge_floor": refuge,
        "footprint": footprint,
        "ground_cover": footprint / fp,
        "saleable": achieved * t["eff"],
        "flats_per_floor": flats_per_floor, "units": units, "parking": parking,
        "plan": plan,
    }


def _label(area):
    if area < 42:
        return "1 RK"
    if area < 62:
        return "1 BHK"
    if area < 100:
        return "2 BHK"
    if area < 145:
        return "3 BHK"
    return "4 BHK"


def layout(plate_w, plate_d, t, struct, two_stairs):
    """
    Lay out one wing's typical floor: a central core, a double-loaded corridor,
    and flats on both sides with every one of them reaching an external wall.

    Returns coordinates in the wing's own frame, origin at the plate centre.
    """
    corridor = CORRIDOR_W
    depth = (plate_d - corridor) / 2.0
    y_n0 = corridor / 2.0                 # inner face, north band
    y_s0 = -corridor / 2.0                # inner face, south band

    core_w = min(CORE_W, plate_w * 0.35)
    cx0, cx1 = -core_w / 2.0, core_w / 2.0

    target = (t["unit"] / SQM_TO_SQFT) * 0.95
    wing_x = (plate_w - core_w) / 2.0
    want_w = max(6.0, min(13.0, target / depth))
    n = max(1, round(wing_x / want_w))
    fw = wing_x / n

    flats, k = [], 0
    for side, (y0, y1) in (("N", (y_n0, y_n0 + depth)), ("S", (y_s0 - depth, y_s0))):
        for seg_x0 in (-plate_w / 2.0, cx1):
            for i in range(n):
                x0 = seg_x0 + i * fw
                x1 = x0 + fw
                k += 1
                area = fw * depth
                flats.append({
                    "id": k, "name": f"{_label(area)} - flat {k}",
                    "type": _label(area),
                    "x0": x0, "x1": x1, "y0": y0, "y1": y1,
                    "side": side, "area": area,
                    "end": i == 0 and seg_x0 == -plate_w / 2.0 or (i == n - 1 and seg_x0 == cx1),
                })

    # Core: two stairs, a lift bank and a services shaft, around the lift lobby.
    core = {
        "x0": cx0, "x1": cx1, "w": core_w,
        "stair_a": {"x0": cx0, "x1": cx0 + 4.0, "y0": y_n0, "y1": y_n0 + 5.60, "name": "Staircase A"},
        "lifts":   {"x0": cx0 + 4.30, "x1": cx1, "y0": y_n0, "y1": y_n0 + 2.80,
                    "n": 2, "name": "Lift bank"},
        "shaft":   {"x0": cx0 + 4.30, "x1": cx1, "y0": y_n0 + 3.00, "y1": y_n0 + 5.60,
                    "name": "Services shaft"},
        "lobby":   {"x0": cx0, "x1": cx1, "y0": y_s0, "y1": y_n0, "name": "Lift lobby"},
    }
    if two_stairs:
        core["stair_b"] = {"x0": cx0, "x1": cx0 + 4.0, "y0": y_s0 - 5.60, "y1": y_s0,
                           "name": "Staircase B (fire)"}

    # Structural grid: column lines land on party walls, never inside a room.
    xs = sorted({round(v, 3) for f in flats for v in (f["x0"], f["x1"])} | {cx0, cx1})
    ys = [-plate_d / 2.0, y_s0, y_n0, plate_d / 2.0]

    return {
        "corridor": {"w": corridor, "y0": y_s0, "y1": y_n0, "x0": -plate_w / 2.0, "x1": plate_w / 2.0},
        "flat_depth": depth, "flat_w": fw, "per_band": n,
        "flats": flats, "core": core,
        "grid_x": xs, "grid_y": ys,
        "col": struct["col"], "beam": struct["beam"],
    }


def report(p, e):
    m = e["margins"]
    L = e["limits"]
    lines = [
        f"{p.get('name')}  ({p.get('locality')}, {p.get('zone')})",
        "",
        f"  land        original plot {e['original_plot']:,.0f} m2"
        + (f"  ->  final plot {e['final_plot']:,.0f} m2 (TP deduction)" if e['final_plot'] < e['original_plot'] else ""),
        f"              notional plot rectangle {e['plot_w']:.1f} x {e['plot_d']:.1f} m",
        f"  FSI         {e['basis_fsi']} basis + {PREMIUM_FSI} premium + {e['tdr']} TDR = {e['max_fsi']}",
        f"              permissible {e['built_up_permissible']:,.0f} m2   "
        f"achieved {e['built_up_achieved']:,.0f} m2 (FSI {e['fsi_achieved']})",
        "",
        f"  margins     front {m['front']:.1f} m (abutting road {e['road_width']:.0f} m)",
        f"              rear {m['rear']:.1f} m   left {m['left']:.1f} m   right {m['right']:.1f} m",
        f"              buildable rectangle {e['buildable_w']:.1f} x {e['buildable_d']:.1f} m",
        "",
        f"  height      {e['height']:.1f} m  -  {e['floors']} floors at {e['floor_height']:.1f} m"
        + ("  (ground floor stilt parking)" if e["stilt"] else ""),
        f"              binding cap: {L['binding'][0]} = {L['binding'][1]:.1f} m",
    ]
    for name, cap in L["caps"]:
        if name != L["binding"][0]:
            lines.append(f"              also: {name} = {cap:.1f} m")
    if e["refuge_floor"] is not None:
        lines.append(f"              refuge floor at level {e['refuge_floor']}")
    lines += ["", f"  structure   {e['structure']['system']}",
              f"              columns {e['structure']['col'][0]:.2f} x {e['structure']['col'][1]:.2f} m, "
              f"beams {e['structure']['beam'][0]:.2f} x {e['structure']['beam'][1]:.2f} m, "
              f"core walls {e['structure']['core_wall']:.2f} m"]
    pl = e["plan"]
    lines += ["",
              f"  plate       {e['wings']} wing(s) of {e['plate_w']:.1f} x {e['plate_d']:.1f} m"
              f"  (depth capped at {MAX_PLATE_D:.0f} m for light and ventilation)",
              f"              {pl['corridor']['w']:.1f} m double-loaded corridor, "
              f"flats {pl['flat_w']:.1f} x {pl['flat_depth']:.1f} m",
              f"              {e['flats_per_floor']} flats per floor x "
              f"{e['res_floors']} residential floors = {e['units']} units",
              f"              {e['parking']} parking bays required",
              f"              ground cover {e['ground_cover'] * 100:.1f}%"]
    if L["notes"]:
        lines.append("")
        for n in L["notes"]:
            lines.append(f"  !  {n}")
    return "\n".join(lines)


if __name__ == "__main__":
    import json
    import sys
    for path in sys.argv[1:] or ["plots/P13.json"]:
        p = json.loads(open(path).read())
        print(report(p, envelope(p)))
        print()
