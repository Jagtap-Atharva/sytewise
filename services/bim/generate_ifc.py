#!/usr/bin/env python3
"""
Turn a ParcelIQ feasibility envelope into a real IFC 4 building model.

Instead of an extruded box, this writes actual IFC elements - storeys, slabs,
perimeter walls, a column grid and spaces - each carrying the regulatory
numbers that produced it, and georeferenced to the plot's real coordinates.

    python3 generate_ifc.py --plot plots/P13.json --out out/P13.ifc

The envelope maths mirrors the app: a plot inside a TP scheme reconstitutes to
a smaller final plot with a compensating FSI, land is measured on the original
plot, and yield on the final plot.
"""

import argparse
import json
import math
import os
import sys

import ifcopenshell
import ifcopenshell.api.root
import ifcopenshell.api.unit
import ifcopenshell.api.context
import ifcopenshell.api.aggregate
import ifcopenshell.api.spatial
import ifcopenshell.api.geometry
import ifcopenshell.api.pset
import numpy as np

# ----------------------------------------------------------------------------
# Envelope maths - the same rules the app applies
# ----------------------------------------------------------------------------

PREMIUM_FSI = 0.30
TPS_FSI_MULT = 1.25
TYPES = {
    "walkup":  {"label": "G+3 walk-up",   "max_floors": 4,  "eff": 0.82, "unit": 820,  "park": 1.0, "fh": 3.0},
    "mid":     {"label": "Mid-rise G+7",  "max_floors": 7,  "eff": 0.80, "unit": 1000, "park": 1.2, "fh": 3.0},
    "high":    {"label": "High-rise",     "max_floors": 23, "eff": 0.78, "unit": 1150, "park": 1.3, "fh": 3.1},
    "podium":  {"label": "Podium+tower",  "max_floors": 30, "eff": 0.77, "unit": 1240, "park": 1.5, "fh": 3.1},
}
SQM_TO_SQFT = 10.7639


def envelope(p):
    """Everything the model needs, derived exactly as the app derives it."""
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

    ratio = 1.25
    w = math.sqrt(fp * ratio)
    d = fp / w

    floors_by_fsi = math.ceil(built_up / (w * d * 0.62))
    floors = max(2, min(t["max_floors"], floors_by_fsi))
    height = floors * t["fh"]
    setback = 3.0 if height <= 15 else 4.5 if height <= 24 else 6.0 if height <= 36 else 9.0

    fw = max(8.0, w - 2 * setback)
    fd = max(8.0, d - 1.8 * setback)
    footprint = fw * fd
    saleable = built_up * t["eff"]
    units = max(1, int(saleable * SQM_TO_SQFT / t["unit"]))
    parking = math.ceil(units * t["park"])

    return {
        "type": t, "original_plot": op, "final_plot": fp, "basis_fsi": basis_fsi,
        "max_fsi": max_fsi, "built_up": built_up, "plot_w": w, "plot_d": d,
        "floors": floors, "floor_height": t["fh"], "height": height, "setback": setback,
        "foot_w": fw, "foot_d": fd, "footprint": footprint,
        "ground_cover": min(0.62, footprint / fp), "saleable": saleable,
        "units": units, "parking": parking,
    }


# ----------------------------------------------------------------------------
# Plain-IFC geometry helpers (stable across IfcOpenShell versions)
# ----------------------------------------------------------------------------

def rect(cx, cy, w, d):
    hw, hd = w / 2.0, d / 2.0
    return [(cx - hw, cy - hd), (cx + hw, cy - hd), (cx + hw, cy + hd), (cx - hw, cy + hd)]


def profile(f, pts, name=None):
    pl_pts = [f.create_entity("IfcCartesianPoint", Coordinates=(float(x), float(y))) for x, y in pts]
    pl_pts.append(pl_pts[0])
    line = f.create_entity("IfcPolyline", Points=pl_pts)
    return f.create_entity("IfcArbitraryClosedProfileDef",
                           ProfileType="AREA", ProfileName=name, OuterCurve=line)


def extrude(f, prof, depth, z=0.0):
    pos = f.create_entity(
        "IfcAxis2Placement3D",
        Location=f.create_entity("IfcCartesianPoint", Coordinates=(0.0, 0.0, float(z))))
    return f.create_entity("IfcExtrudedAreaSolid", SweptArea=prof, Position=pos,
                           ExtrudedDirection=f.create_entity("IfcDirection", DirectionRatios=(0.0, 0.0, 1.0)),
                           Depth=float(depth))


def body_rep(f, ctx, items):
    return f.create_entity("IfcShapeRepresentation", ContextOfItems=ctx,
                           RepresentationIdentifier="Body", RepresentationType="SweptSolid",
                           Items=items)


def place(f, element, x=0.0, y=0.0, z=0.0):
    m = np.eye(4)
    m[:, 3][0:3] = (float(x), float(y), float(z))
    ifcopenshell.api.geometry.edit_object_placement(f, product=element, matrix=m, is_si=True)


def give_body(f, element, ctx, solids):
    ifcopenshell.api.geometry.assign_representation(
        f, product=element, representation=body_rep(f, ctx, solids))


def dms(value):
    """Decimal degrees -> the (deg, min, sec, millionths) tuple IFC wants."""
    sign = -1 if value < 0 else 1
    value = abs(value)
    deg = int(value)
    rem = (value - deg) * 60
    mins = int(rem)
    rem = (rem - mins) * 60
    secs = int(rem)
    micros = int(round((rem - secs) * 1_000_000))
    return (sign * deg, sign * mins, sign * secs, sign * micros)


# ----------------------------------------------------------------------------
# Model
# ----------------------------------------------------------------------------

def build(p, e):
    f = ifcopenshell.file(schema="IFC4")

    project = ifcopenshell.api.root.create_entity(
        f, ifc_class="IfcProject", name=p.get("name", "Feasibility scheme"))
    ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "METERS"})

    parent = ifcopenshell.api.context.add_context(f, context_type="Model")
    body = ifcopenshell.api.context.add_context(
        f, context_type="Model", context_identifier="Body",
        target_view="MODEL_VIEW", parent=parent)

    site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name=p.get("locality", "Site"))
    if p.get("lat") is not None and p.get("lng") is not None:
        site.RefLatitude = dms(float(p["lat"]))
        site.RefLongitude = dms(float(p["lng"]))
    site.CompositionType = "ELEMENT"

    building = ifcopenshell.api.root.create_entity(
        f, ifc_class="IfcBuilding", name=p.get("name", "Proposed building"))
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
    ifcopenshell.api.aggregate.assign_object(f, products=[building], relating_object=site)

    # plot boundary as site geometry, so the model carries the land it sits on
    plot_pts = rect(0, 0, e["plot_w"], e["plot_d"])
    give_body(f, site, body, [extrude(f, profile(f, plot_pts, "Plot"), 0.12, -0.12)])
    place(f, site)

    fw, fd, sb = e["foot_w"], e["foot_d"], e["setback"]
    foot_pts = rect(0, 0, fw, fd)

    wall_t = 0.23
    col = 0.45
    created = {"storeys": 0, "slabs": 0, "walls": 0, "columns": 0, "spaces": 0}

    for i in range(e["floors"]):
        z = i * e["floor_height"]
        storey = ifcopenshell.api.root.create_entity(
            f, ifc_class="IfcBuildingStorey",
            name=("Ground floor" if i == 0 else f"Floor {i}"))
        storey.Elevation = float(z)
        ifcopenshell.api.aggregate.assign_object(f, products=[storey], relating_object=building)
        place(f, storey, 0, 0, z)
        created["storeys"] += 1

        # slab
        slab = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSlab", name=f"Slab L{i}")
        slab.PredefinedType = "FLOOR"
        give_body(f, slab, body, [extrude(f, profile(f, foot_pts, "Slab"), 0.15, -0.15)])
        place(f, slab, 0, 0, z)
        ifcopenshell.api.spatial.assign_container(f, products=[slab], relating_structure=storey)
        created["slabs"] += 1

        # perimeter walls, one per edge
        clear = e["floor_height"] - 0.15
        edges = [
            ("South", 0.0, -fd / 2 + wall_t / 2, fw, wall_t),
            ("North", 0.0,  fd / 2 - wall_t / 2, fw, wall_t),
            ("West", -fw / 2 + wall_t / 2, 0.0, wall_t, fd - 2 * wall_t),
            ("East",  fw / 2 - wall_t / 2, 0.0, wall_t, fd - 2 * wall_t),
        ]
        for nm, cx, cy, ww, wd in edges:
            wall = ifcopenshell.api.root.create_entity(
                f, ifc_class="IfcWall", name=f"{nm} wall L{i}")
            wall.PredefinedType = "SOLIDWALL"
            give_body(f, wall, body, [extrude(f, profile(f, rect(0, 0, ww, wd), "Wall"), clear)])
            place(f, wall, cx, cy, z + 0.15)
            ifcopenshell.api.spatial.assign_container(f, products=[wall], relating_structure=storey)
            created["walls"] += 1

        # column grid on roughly 7 m centres
        nx = max(2, int(fw // 7) + 1)
        ny = max(2, int(fd // 7) + 1)
        for ix in range(nx):
            for iy in range(ny):
                cx = -fw / 2 + wall_t + ix * ((fw - 2 * wall_t) / max(1, nx - 1))
                cy = -fd / 2 + wall_t + iy * ((fd - 2 * wall_t) / max(1, ny - 1))
                column = ifcopenshell.api.root.create_entity(
                    f, ifc_class="IfcColumn", name=f"Column {ix+1}-{iy+1} L{i}")
                give_body(f, column, body,
                          [extrude(f, profile(f, rect(0, 0, col, col), "Column"), clear)])
                place(f, column, cx, cy, z + 0.15)
                ifcopenshell.api.spatial.assign_container(f, products=[column], relating_structure=storey)
                created["columns"] += 1

        # the usable floor as a space, so quantity takeoff has something to measure
        space = ifcopenshell.api.root.create_entity(
            f, ifc_class="IfcSpace", name=f"Floor plate L{i}")
        space.PredefinedType = "INTERNAL"
        space.CompositionType = "ELEMENT"
        inner = rect(0, 0, fw - 2 * wall_t, fd - 2 * wall_t)
        give_body(f, space, body, [extrude(f, profile(f, inner, "Space"), clear)])
        place(f, space, 0, 0, z + 0.15)
        # a space is a spatial element: it aggregates into the storey, not contained in it
        ifcopenshell.api.aggregate.assign_object(f, products=[space], relating_object=storey)
        created["spaces"] += 1

        pset = ifcopenshell.api.pset.add_pset(f, product=space, name="Pset_SpaceCommon")
        ifcopenshell.api.pset.edit_pset(f, pset=pset, properties={
            "GrossPlannedArea": float(fw * fd),
            "NetPlannedArea": float((fw - 2 * wall_t) * (fd - 2 * wall_t)),
        })

    # the regulatory basis travels with the model
    pset = ifcopenshell.api.pset.add_pset(f, product=building, name="ParcelIQ_Feasibility")
    ifcopenshell.api.pset.edit_pset(f, pset=pset, properties={
        "PlotReference": str(p.get("plot_id", "")),
        "Locality": str(p.get("locality", "")),
        "Authority": str(p.get("authority", "")),
        "Zone": str(p.get("zone", "")),
        "OriginalPlotAreaSqm": round(e["original_plot"], 2),
        "FinalPlotAreaSqm": round(e["final_plot"], 2),
        "TPScheme": str(p.get("tp_scheme", "") or "Not in a TP scheme"),
        "TPDeductionPercent": float(p.get("tp_deduction_pct", 0) or 0),
        "BasisFSI": e["basis_fsi"],
        "PremiumFSI": PREMIUM_FSI,
        "TDRLoaded": float(p.get("tdr", 0) or 0),
        "TotalPermissibleFSI": e["max_fsi"],
        "PermissibleBuiltUpSqm": round(e["built_up"], 2),
        "SaleableAreaSqm": round(e["saleable"], 2),
        "BuildingType": e["type"]["label"],
        "Floors": e["floors"],
        "HeightM": round(e["height"], 2),
        "MarginalDistanceM": e["setback"],
        "GroundCoverPercent": round(e["ground_cover"] * 100, 1),
        "DwellingUnits": e["units"],
        "ParkingBays": e["parking"],
        "Basis": "Feasibility-grade envelope. Not a sanctionable design.",
    })

    return f, created


def main():
    ap = argparse.ArgumentParser(description="Generate an IFC model from a ParcelIQ plot.")
    ap.add_argument("--plot", required=True, help="JSON file describing the plot")
    ap.add_argument("--out", required=True, help="IFC file to write")
    ap.add_argument("--type", help="Override building type: walkup, mid, high, podium")
    ap.add_argument("--tdr", type=float, help="Override TDR loaded")
    args = ap.parse_args()

    with open(args.plot) as fh:
        p = json.load(fh)
    if args.type:
        p["building_type"] = args.type
    if args.tdr is not None:
        p["tdr"] = args.tdr

    e = envelope(p)
    model, created = build(p, e)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)) or ".", exist_ok=True)
    model.write(args.out)

    print(f"{p.get('name', 'Plot')}  ->  {args.out}")
    print(f"  original plot {e['original_plot']:,.0f} m2", end="")
    if e["final_plot"] != e["original_plot"]:
        print(f"  ->  final plot {e['final_plot']:,.0f} m2 (TP deduction)", end="")
    print()
    print(f"  FSI {e['basis_fsi']} + {PREMIUM_FSI} premium + {p.get('tdr', 0)} TDR = {e['max_fsi']}")
    print(f"  built-up {e['built_up']:,.0f} m2 | saleable {e['saleable']:,.0f} m2")
    print(f"  G+{e['floors']-1}, {e['height']:.1f} m, {e['setback']} m margins")
    print(f"  {e['units']} units | {e['parking']} parking bays")
    print(f"  elements: " + ", ".join(f"{v} {k}" for k, v in created.items()))
    print(f"  size: {os.path.getsize(args.out)/1024:.0f} KB")


if __name__ == "__main__":
    sys.exit(main())
