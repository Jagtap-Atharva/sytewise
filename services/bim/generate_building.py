#!/usr/bin/env python3
"""
Write a detailed IFC 4 residential building from a ParcelIQ feasibility envelope.

Not a massing block. This lays out an actual floor plate - a central core with
stairs and a lift bank, a double-loaded corridor, flats that each reach an
external wall, windows and doors cut as real openings, balconies, stilt parking
at ground level, a refuge floor where the height demands one, and a structural
frame of columns and beams sized to the height band.

    python3 generate_building.py --plot plots/P13.json --out out/P13.ifc

The rules that drive it - per-side marginal distances, the height restrictions,
the plate depth cap - live in building_rules.py so they can be read separately.
"""

import argparse
import json
import math
import os
import sys

import numpy as np
import ifcopenshell
import ifcopenshell.api.root
import ifcopenshell.api.unit
import ifcopenshell.api.context
import ifcopenshell.api.aggregate
import ifcopenshell.api.spatial
import ifcopenshell.api.geometry
import ifcopenshell.api.pset
import ifcopenshell.api.feature

import building_rules as R

EXT_T = 0.23      # external wall
PARTY_T = 0.15    # between flats
PART_T = 0.10     # corridor partition
SLAB_T = 0.15
PARAPET_H = 1.10
PARAPET_T = 0.15
WIN_W, WIN_H, SILL = 1.50, 1.50, 0.90
DOOR_W, DOOR_H = 1.00, 2.10


# ----------------------------------------------------------------------------
# geometry helpers - plain IFC, stable across IfcOpenShell versions
# ----------------------------------------------------------------------------

def rect(w, d, cx=0.0, cy=0.0):
    hw, hd = w / 2.0, d / 2.0
    return [(cx - hw, cy - hd), (cx + hw, cy - hd), (cx + hw, cy + hd), (cx - hw, cy + hd)]


def ring(w, d, t):
    """U-less closed ring: outer rectangle with an inner rectangle removed."""
    o, i = rect(w, d), rect(w - 2 * t, d - 2 * t)
    return o, i


def profile(f, pts, name=None):
    pl = [f.create_entity("IfcCartesianPoint", Coordinates=(float(x), float(y))) for x, y in pts]
    pl.append(pl[0])
    return f.create_entity("IfcArbitraryClosedProfileDef", ProfileType="AREA",
                           ProfileName=name, OuterCurve=f.create_entity("IfcPolyline", Points=pl))


def profile_voids(f, outer, inners, name=None):
    def poly(pts):
        pl = [f.create_entity("IfcCartesianPoint", Coordinates=(float(x), float(y))) for x, y in pts]
        pl.append(pl[0])
        return f.create_entity("IfcPolyline", Points=pl)
    return f.create_entity("IfcArbitraryProfileDefWithVoids", ProfileType="AREA",
                           ProfileName=name, OuterCurve=poly(outer),
                           InnerCurves=[poly(p) for p in inners])


def extrude(f, prof, depth, z=0.0):
    pos = f.create_entity("IfcAxis2Placement3D",
                          Location=f.create_entity("IfcCartesianPoint",
                                                   Coordinates=(0.0, 0.0, float(z))))
    return f.create_entity("IfcExtrudedAreaSolid", SweptArea=prof, Position=pos,
                           ExtrudedDirection=f.create_entity("IfcDirection",
                                                             DirectionRatios=(0.0, 0.0, 1.0)),
                           Depth=float(depth))


def dms(v):
    s = -1 if v < 0 else 1
    v = abs(v)
    deg = int(v)
    rem = (v - deg) * 60
    mi = int(rem)
    rem = (rem - mi) * 60
    se = int(rem)
    return (s * deg, s * mi, s * se, s * int(round((rem - se) * 1_000_000)))


class Model:
    """Thin wrapper that keeps the boilerplate out of the layout code."""

    def __init__(self, p, e):
        self.p, self.e = p, e
        f = self.f = ifcopenshell.file(schema="IFC4")
        self.project = ifcopenshell.api.root.create_entity(
            f, ifc_class="IfcProject", name=p.get("name", "Proposed residential building"))
        ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "METERS"})
        parent = ifcopenshell.api.context.add_context(f, context_type="Model")
        self.body = ifcopenshell.api.context.add_context(
            f, context_type="Model", context_identifier="Body",
            target_view="MODEL_VIEW", parent=parent)
        self.count = {}
        self.mats = {}

    # -- plumbing ----------------------------------------------------------
    def new(self, cls, name, storey=None, **kw):
        el = ifcopenshell.api.root.create_entity(self.f, ifc_class=cls, name=name)
        for k, v in kw.items():
            try:                       # schema varies by class; skip what it has not got
                setattr(el, k, v)
            except Exception:
                pass
        if storey is not None:
            ifcopenshell.api.spatial.assign_container(
                self.f, products=[el], relating_structure=storey)
        self.count[cls] = self.count.get(cls, 0) + 1
        return el

    def body_of(self, el, solids, kind="SweptSolid"):
        rep = self.f.create_entity("IfcShapeRepresentation", ContextOfItems=self.body,
                                   RepresentationIdentifier="Body",
                                   RepresentationType=kind, Items=solids)
        ifcopenshell.api.geometry.assign_representation(self.f, product=el, representation=rep)

    def at(self, el, x=0.0, y=0.0, z=0.0):
        m = np.eye(4)
        m[0:3, 3] = (float(x), float(y), float(z))
        ifcopenshell.api.geometry.edit_object_placement(self.f, product=el, matrix=m, is_si=True)

    def at_m(self, el, m):
        ifcopenshell.api.geometry.edit_object_placement(self.f, product=el, matrix=m, is_si=True)

    def material(self, el, name):
        try:
            import ifcopenshell.api.material as M
            if name not in self.mats:
                self.mats[name] = M.add_material(self.f, name=name)
            M.assign_material(self.f, products=[el], material=self.mats[name])
        except Exception:
            pass

    # -- the pieces --------------------------------------------------------
    def box(self, cls, name, storey, x0, x1, y0, y1, z0, h, mat=None, **kw):
        w, d = abs(x1 - x0), abs(y1 - y0)
        if w < 1e-4 or d < 1e-4 or h < 1e-4:
            return None
        el = self.new(cls, name, storey, **kw)
        self.body_of(el, [extrude(self.f, profile(self.f, rect(w, d), name), h)])
        self.at(el, (x0 + x1) / 2.0, (y0 + y1) / 2.0, z0)
        if mat:
            self.material(el, mat)
        return el

    def wall(self, name, storey, x0, x1, y0, y1, z0, h, t_mat="AAC block masonry 200"):
        return self.box("IfcWall", name, storey, x0, x1, y0, y1, z0, h,
                        mat=t_mat, PredefinedType="SOLIDWALL")

    def slab(self, name, storey, x0, x1, y0, y1, z_top, t=SLAB_T, kind="FLOOR"):
        return self.box("IfcSlab", name, storey, x0, x1, y0, y1, z_top - t, t,
                        mat="RCC M30", PredefinedType=kind)

    def opening(self, wall, storey, cx, cy, w, d, z0, h, fill_cls, fill_name):
        """Cut a hole in a wall and fill it with a real window or door."""
        op = self.new("IfcOpeningElement", f"Opening {fill_name}",
                      PredefinedType="OPENING")
        self.body_of(op, [extrude(self.f, profile(self.f, rect(w, d), "Opening"), h)])
        self.at(op, cx, cy, z0)
        ifcopenshell.api.feature.add_feature(self.f, feature=op, element=wall)

        panel = 0.06
        el = self.new(fill_cls, fill_name, storey)
        pw, pd = (w, panel) if d > w else (panel, h and w or w)
        if d > w:            # wall runs along y, opening is deep in y
            pw, pd = panel, w
        else:
            pw, pd = w, panel
        self.body_of(el, [extrude(self.f, profile(self.f, rect(pw, pd), fill_name), h)])
        self.at(el, cx, cy, z0)
        self.material(el, "Aluminium glazing" if fill_cls == "IfcWindow" else "Flush door, hardwood frame")
        if fill_cls == "IfcWindow":
            el.OverallWidth, el.OverallHeight = float(w), float(h)
        ifcopenshell.api.feature.add_filling(self.f, opening=op, element=el)
        return el

    def flight(self, name, storey, x0, width, y0, z0, rise, forward=True):
        """A stepped flight - one solid whose section is the actual staircase."""
        n = max(3, int(round(rise / 0.155)))
        r, g = rise / n, 0.280
        pts = [(0.0, 0.0)]
        for i in range(1, n + 1):
            pts += [((i - 1) * g, i * r), (i * g, i * r)]
        pts += [(n * g, n * r - 0.30), (0.0, -0.30)]
        el = self.new("IfcStairFlight", name, storey, PredefinedType="STRAIGHT",
                      NumberOfRisers=n, NumberOfTreads=n - 1,
                      RiserHeight=float(r), TreadLength=float(g))
        self.body_of(el, [extrude(self.f, profile(self.f, pts, name), width)])
        # local x -> world y (run), local y -> world z (rise), local z -> world x
        m = np.array([[0.0, 0.0, 1.0, x0],
                      [1.0 if forward else -1.0, 0.0, 0.0, y0],
                      [0.0, 1.0, 0.0, z0],
                      [0.0, 0.0, 0.0, 1.0]])
        if not forward:                     # mirror the run, keep a right-handed frame
            m[:, 2] = [-1.0, 0.0, 0.0, 0.0]
            m[0, 2], m[2, 2] = -1.0, 0.0
            m = np.array([[0.0, 0.0, -1.0, x0 + width],
                          [-1.0, 0.0, 0.0, y0],
                          [0.0, 1.0, 0.0, z0],
                          [0.0, 0.0, 0.0, 1.0]])
        self.at_m(el, m)
        self.material(el, "RCC M30")
        return el, n * g


# ----------------------------------------------------------------------------
# the building
# ----------------------------------------------------------------------------

def build(p, e, detail="full"):
    """detail: "full" partitions each flat into rooms; "shell" leaves them open."""
    M = Model(p, e)
    M.detail = detail
    f = M.f
    pl, st = e["plan"], e["structure"]
    fh = e["floor_height"]
    clear = fh - SLAB_T

    site = M.new("IfcSite", p.get("locality", "Site"), CompositionType="ELEMENT")
    if p.get("lat") is not None:
        site.RefLatitude, site.RefLongitude = dms(float(p["lat"])), dms(float(p["lng"]))
    building = M.new("IfcBuilding", p.get("name", "Proposed building"), CompositionType="ELEMENT")
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=M.project)
    ifcopenshell.api.aggregate.assign_object(f, products=[building], relating_object=site)

    PW, PD = e["plot_w"], e["plot_d"]
    m = e["margins"]
    M.body_of(site, [extrude(f, profile(f, rect(PW, PD), "Plot"), 0.15, -0.15)])
    M.at(site)
    M.material(site, "Ground")

    # --- the margins, drawn, so they can be seen and measured -------------
    bx0, bx1 = -PW / 2 + m["left"], PW / 2 - m["right"]
    by0, by1 = -PD / 2 + m["front"], PD / 2 - m["rear"]
    ann = M.new("IfcGeographicElement", "Buildable area after marginal distances")
    M.body_of(ann, [extrude(f, profile(f, rect(bx1 - bx0, by1 - by0), "Buildable"), 0.04)])
    M.at(ann, (bx0 + bx1) / 2, (by0 + by1) / 2, 0.0)

    for nm, (x0, x1, y0, y1) in {
        f"Front margin {m['front']:.1f} m (road {e['road_width']:.0f} m)":
            (-PW / 2, PW / 2, -PD / 2, -PD / 2 + m["front"]),
        f"Rear margin {m['rear']:.1f} m": (-PW / 2, PW / 2, PD / 2 - m["rear"], PD / 2),
        f"Left margin {m['left']:.1f} m": (-PW / 2, -PW / 2 + m["left"], by0, by1),
        f"Right margin {m['right']:.1f} m": (PW / 2 - m["right"], PW / 2, by0, by1),
    }.items():
        a = M.new("IfcAnnotation", nm, PredefinedType="USERDEFINED")
        M.body_of(a, [extrude(f, profile(f, rect(x1 - x0, y1 - y0), "Margin"), 0.02)])
        M.at(a, (x0 + x1) / 2, (y0 + y1) / 2, 0.02)

    # --- where the wings sit inside the buildable rectangle ---------------
    wings = []
    if e["wings"] == 1:
        wings.append((0.0, (by0 + by1) / 2.0))
    else:
        span = 2 * e["plate_d"] + R.WING_GAP
        y0 = (by0 + by1) / 2.0 - span / 2.0
        wings.append((0.0, y0 + e["plate_d"] / 2.0))
        wings.append((0.0, y0 + span - e["plate_d"] / 2.0))

    storeys = []
    for i in range(e["floors"]):
        z = i * fh
        nm = ("Stilt / parking level" if (i == 0 and e["stilt"]) else
              "Ground floor" if i == 0 else
              f"Refuge floor (level {i})" if i == e["refuge_floor"] else
              f"Floor {i}")
        s = M.new("IfcBuildingStorey", nm, Elevation=float(z), CompositionType="ELEMENT")
        ifcopenshell.api.aggregate.assign_object(f, products=[s], relating_object=building)
        M.at(s, 0, 0, z)
        storeys.append(s)

    roof = M.new("IfcBuildingStorey", "Terrace", Elevation=float(e["floors"] * fh),
                 CompositionType="ELEMENT")
    ifcopenshell.api.aggregate.assign_object(f, products=[roof], relating_object=building)
    M.at(roof, 0, 0, e["floors"] * fh)
    storeys.append(roof)

    for wi, (ox, oy) in enumerate(wings, 1):
        tag = "" if e["wings"] == 1 else f" W{wi}"
        for i in range(e["floors"]):
            floor_plate(M, p, e, pl, st, storeys[i], i, z=i * fh, ox=ox, oy=oy, tag=tag)
        terrace(M, p, e, pl, st, roof, e["floors"] * fh, ox, oy, tag)

    compound_wall(M, e, storeys[0], PW, PD)
    psets(M, p, e, building)
    return M


def floor_plate(M, p, e, pl, st, storey, i, z, ox, oy, tag):
    f = M.f
    fh = e["floor_height"]
    clear = fh - SLAB_T
    PWd, PDd = e["plate_w"], e["plate_d"]
    x0p, x1p = ox - PWd / 2, ox + PWd / 2
    y0p, y1p = oy - PDd / 2, oy + PDd / 2
    stilt = e["stilt"] and i == 0
    refuge = i == e["refuge_floor"]
    core = pl["core"]

    M.slab(f"Floor slab L{i}{tag}", storey, x0p, x1p, y0p, y1p, z + SLAB_T)

    # ---- structural frame ------------------------------------------------
    cw, cd = st["col"]
    gxs, gys = pl["grid_x"], pl["grid_y"]
    for gx in gxs:
        ix = (cw / 2 if gx == gxs[0] else -cw / 2 if gx == gxs[-1] else 0.0)
        for gy in gys:
            iy = (cd / 2 if gy == gys[0] else -cd / 2 if gy == gys[-1] else 0.0)
            M.box("IfcColumn", f"Column {gx:+.1f}/{gy:+.1f} L{i}{tag}", storey,
                  ox + gx + ix - cw / 2, ox + gx + ix + cw / 2,
                  oy + gy + iy - cd / 2, oy + gy + iy + cd / 2,
                  z + SLAB_T, clear, mat="RCC M30", PredefinedType="COLUMN")
    bw, bd = st["beam"]
    for gy in gys:
        jy = (bw / 2 if gy == gys[0] else -bw / 2 if gy == gys[-1] else 0.0)
        M.box("IfcBeam", f"Beam X @{gy:+.1f} L{i}{tag}", storey,
              ox + gxs[0], ox + gxs[-1],
              oy + gy + jy - bw / 2, oy + gy + jy + bw / 2,
              z + fh - SLAB_T - bd, bd, mat="RCC M30", PredefinedType="BEAM")
    for gx in gxs:
        jx = (bw / 2 if gx == gxs[0] else -bw / 2 if gx == gxs[-1] else 0.0)
        M.box("IfcBeam", f"Beam Y @{gx:+.1f} L{i}{tag}", storey,
              ox + gx + jx - bw / 2, ox + gx + jx + bw / 2,
              oy + gys[0] + bw / 2, oy + gys[-1] - bw / 2,
              z + fh - SLAB_T - bd, bd, mat="RCC M30", PredefinedType="BEAM")

    # ---- core: walls, stairs, lifts -------------------------------------
    ct = st["core_wall"]
    cmat = "RCC M30 shear wall" if st["core_rcc"] else "AAC block masonry 200"
    for key in ("stair_a", "stair_b", "lifts", "shaft"):
        r = core.get(key)
        if not r:
            continue
        x0, x1 = ox + r["x0"], ox + r["x1"]
        y0, y1 = oy + r["y0"], oy + r["y1"]
        M.wall(f"{r['name']} wall S L{i}{tag}", storey, x0, x1, y0, y0 + ct, z + SLAB_T, clear, cmat)
        M.wall(f"{r['name']} wall N L{i}{tag}", storey, x0, x1, y1 - ct, y1, z + SLAB_T, clear, cmat)
        M.wall(f"{r['name']} wall W L{i}{tag}", storey, x0, x0 + ct, y0 + ct, y1 - ct, z + SLAB_T, clear, cmat)
        M.wall(f"{r['name']} wall E L{i}{tag}", storey, x1 - ct, x1, y0 + ct, y1 - ct, z + SLAB_T, clear, cmat)
        sp = M.new("IfcSpace", f"{r['name']} L{i}{tag}", PredefinedType="INTERNAL",
                   CompositionType="ELEMENT")
        M.body_of(sp, [extrude(f, profile(f, rect(x1 - x0 - 2 * ct, y1 - y0 - 2 * ct), "Space"), clear)])
        M.at(sp, (x0 + x1) / 2, (y0 + y1) / 2, z + SLAB_T)
        ifcopenshell.api.aggregate.assign_object(f, products=[sp], relating_object=storey)

    # stair flights - two per floor, dog-leg around a half-landing
    for key, fwd in (("stair_a", True), ("stair_b", True)):
        r = core.get(key)
        if not r:
            continue
        fw = 1.70
        x0 = ox + r["x0"] + ct + 0.05
        ybase = oy + r["y0"] + ct
        _, run = M.flight(f"{r['name']} flight 1 L{i}{tag}", storey,
                          x0, fw, ybase, z + SLAB_T, fh / 2.0, forward=True)
        M.slab(f"{r['name']} half landing L{i}{tag}", storey,
               x0, x0 + 2 * fw + 0.10, ybase + run, ybase + run + 1.15,
               z + SLAB_T + fh / 2.0, t=0.18, kind="LANDING")
        M.flight(f"{r['name']} flight 2 L{i}{tag}", storey,
                 x0 + fw + 0.10, fw, ybase + run, z + SLAB_T + fh / 2.0,
                 fh / 2.0, forward=False)

    lf = core["lifts"]
    for k in range(lf["n"]):
        wx = (lf["x1"] - lf["x0"] - 2 * ct) / lf["n"]
        x0 = ox + lf["x0"] + ct + k * wx
        el = M.new("IfcTransportElement", f"Lift {k + 1} L{i}{tag}", storey,
                   PredefinedType="ELEVATOR")
        M.body_of(el, [extrude(f, profile(f, rect(wx - 0.12, lf["y1"] - lf["y0"] - 2 * ct - 0.12),
                                         "Lift car"), 2.40)])
        M.at(el, x0 + wx / 2, oy + (lf["y0"] + lf["y1"]) / 2, z + SLAB_T)

    # ---- stilt level: parking, and nothing else -------------------------
    if stilt:
        bay_w, bay_d = 2.50, 5.00
        n = max(1, int((PWd - core["w"]) / bay_w))
        made = 0
        for sgn in (-1, 1):
            for k in range(n // 2):
                bx = ox + sgn * (core["w"] / 2 + 0.3 + k * bay_w)
                if abs(bx - ox) + bay_w > PWd / 2:
                    continue
                for yy in (y0p + 0.3, y1p - 0.3 - bay_d):
                    sp = M.new("IfcSpace", f"Parking bay {made + 1}{tag}",
                               PredefinedType="PARKING", CompositionType="ELEMENT")
                    M.body_of(sp, [extrude(f, profile(f, rect(bay_w - 0.1, bay_d), "Bay"), 0.05)])
                    M.at(sp, bx + sgn * bay_w / 2, yy + bay_d / 2, z + SLAB_T)
                    ifcopenshell.api.aggregate.assign_object(
                        f, products=[sp], relating_object=storey)
                    made += 1
        return

    # ---- corridor --------------------------------------------------------
    co = pl["corridor"]
    cy0, cy1 = oy + co["y0"], oy + co["y1"]
    sp = M.new("IfcSpace", f"Corridor L{i}{tag}", PredefinedType="INTERNAL",
               CompositionType="ELEMENT")
    M.body_of(sp, [extrude(f, profile(f, rect(PWd, cy1 - cy0), "Corridor"), clear)])
    M.at(sp, ox, (cy0 + cy1) / 2, z + SLAB_T)
    ifcopenshell.api.aggregate.assign_object(f, products=[sp], relating_object=storey)

    # ---- flats -----------------------------------------------------------
    for fl in pl["flats"]:
        x0, x1 = ox + fl["x0"], ox + fl["x1"]
        y0, y1 = oy + fl["y0"], oy + fl["y1"]
        north = fl["side"] == "N"
        y_out, y_in = (y1, y0) if north else (y0, y1)
        nm = f"Refuge area {fl['id']}" if refuge else fl["name"]

        if refuge:
            s = M.new("IfcSpace", f"{nm} L{i}{tag}", PredefinedType="INTERNAL",
                      CompositionType="ELEMENT")
            M.body_of(s, [extrude(f, profile(f, rect(x1 - x0, y1 - y0), "Refuge"), clear)])
            M.at(s, (x0 + x1) / 2, (y0 + y1) / 2, z + SLAB_T)
            ifcopenshell.api.aggregate.assign_object(f, products=[s], relating_object=storey)
            continue

        # external wall, with windows
        ey0, ey1 = (y_out - EXT_T, y_out) if north else (y_out, y_out + EXT_T)
        ext = M.wall(f"External wall {fl['id']} L{i}{tag}", storey,
                     x0, x1, ey0, ey1, z + SLAB_T, clear)
        if ext:
            for frac in (0.28, 0.72):
                M.opening(ext, storey, x0 + (x1 - x0) * frac, (ey0 + ey1) / 2,
                          WIN_W, EXT_T + 0.10, z + SLAB_T + SILL, WIN_H,
                          "IfcWindow", f"Window {fl['id']}-{frac:.2f} L{i}{tag}")

        # party wall on the low-x side (one per boundary, not two)
        pwall = M.wall(f"Party wall {fl['id']} L{i}{tag}", storey,
                       x0, x0 + PARTY_T, min(y0, y1), max(y0, y1), z + SLAB_T, clear)

        # corridor partition, with the flat's entrance door
        iy0, iy1 = (y_in, y_in + PART_T) if north else (y_in - PART_T, y_in)
        part = M.wall(f"Corridor partition {fl['id']} L{i}{tag}", storey,
                      x0, x1, iy0, iy1, z + SLAB_T, clear)
        if part:
            M.opening(part, storey, (x0 + x1) / 2, (iy0 + iy1) / 2,
                      DOOR_W, PART_T + 0.10, z + SLAB_T, DOOR_H,
                      "IfcDoor", f"Entrance door {fl['id']} L{i}{tag}")

        # the flat itself
        s = M.new("IfcSpace", f"{nm} L{i}{tag}", PredefinedType="INTERNAL",
                  CompositionType="ELEMENT", LongName=fl["type"])
        M.body_of(s, [extrude(f, profile(f, rect(x1 - x0 - PARTY_T, abs(y1 - y0) - EXT_T - PART_T),
                                         "Flat"), clear)])
        M.at(s, (x0 + x1) / 2, (y0 + y1) / 2, z + SLAB_T)
        ifcopenshell.api.aggregate.assign_object(f, products=[s], relating_object=storey)
        if getattr(M, "detail", "full") == "full":
            fit_out(M, storey, s, fl, ox, oy, z, clear, i, tag)

        # balcony, cantilevered off the external face
        bw = (x1 - x0) - 1.20
        if north:
            b0, b1 = y_out, y_out + R.BALCONY_D
        else:
            b0, b1 = y_out - R.BALCONY_D, y_out
        bx0 = x0 + 0.60
        M.slab(f"Balcony {fl['id']} L{i}{tag}", storey, bx0, bx0 + bw, b0, b1,
               z + SLAB_T, t=0.12)
        outer, inner = rect(bw, R.BALCONY_D), rect(bw - 2 * PARAPET_T, R.BALCONY_D)
        pr = M.new("IfcRailing", f"Balcony parapet {fl['id']} L{i}{tag}", storey,
                   PredefinedType="BALUSTRADE")
        # three sides only - the face against the building stays open
        u = [(-bw / 2, b0 - b0), (bw / 2, 0.0), (bw / 2, R.BALCONY_D),
             (bw / 2 - PARAPET_T, R.BALCONY_D), (bw / 2 - PARAPET_T, PARAPET_T),
             (-bw / 2 + PARAPET_T, PARAPET_T), (-bw / 2 + PARAPET_T, R.BALCONY_D),
             (-bw / 2, R.BALCONY_D)]
        if north:
            pts = [(x, y) for x, y in u]
            M.body_of(pr, [extrude(f, profile(f, pts, "Parapet"), PARAPET_H)])
            M.at(pr, bx0 + bw / 2, b0, z + SLAB_T)
        else:
            pts = [(x, -y) for x, y in u]
            M.body_of(pr, [extrude(f, profile(f, pts, "Parapet"), PARAPET_H)])
            M.at(pr, bx0 + bw / 2, b1, z + SLAB_T)
        M.material(pr, "RCC M30")

    # plate end walls
    for x0, x1 in ((x0p, x0p + EXT_T), (x1p - EXT_T, x1p)):
        M.wall(f"Gable wall {x0:+.1f} L{i}{tag}", storey, x0, x1, y0p, y1p, z + SLAB_T, clear)


# Room layout inside a flat, as fractions of (width, depth) with the corridor
# at v = 0 and the external wall with the balcony at v = 1. Every habitable
# room reaches the external wall; services sit on the corridor side.
ROOMS_2BHK = [
    ("Foyer",          0.00, 1.00, 0.00, 0.14),
    ("Kitchen",        0.00, 0.32, 0.14, 0.44),
    ("Bathroom 1",     0.32, 0.55, 0.14, 0.33),
    ("Bathroom 2",     0.55, 0.78, 0.14, 0.33),
    ("Utility / store", 0.78, 1.00, 0.14, 0.44),
    ("Living / dining", 0.00, 0.45, 0.44, 1.00),
    ("Bedroom 1",      0.45, 0.78, 0.33, 1.00),
    ("Bedroom 2",      0.78, 1.00, 0.44, 1.00),
]
ROOMS_1BHK = [
    ("Foyer",          0.00, 1.00, 0.00, 0.16),
    ("Kitchen",        0.00, 0.40, 0.16, 0.46),
    ("Bathroom",       0.40, 0.72, 0.16, 0.40),
    ("Living / dining", 0.00, 0.52, 0.46, 1.00),
    ("Bedroom 1",      0.52, 1.00, 0.40, 1.00),
]
PART_IN = 0.10
DOORWAY = 0.90


def fit_out(M, storey, parent, flat, ox, oy, z, clear, i, tag):
    """Partition one flat into rooms, leaving a doorway in each partition."""
    f = M.f
    x0, x1 = ox + flat["x0"] + PARTY_T, ox + flat["x1"]
    y0, y1 = oy + flat["y0"], oy + flat["y1"]
    north = flat["side"] == "N"
    # v runs from the corridor face into the flat
    base = y0 + PART_T if north else y1 - PART_T
    sgn = 1.0 if north else -1.0
    fw = x1 - x0
    depth = abs(y1 - y0) - PART_T - EXT_T
    rooms = ROOMS_2BHK if flat["type"] not in ("1 RK", "1 BHK") else ROOMS_1BHK

    def Y(v):
        return base + sgn * v * depth

    drawn = set()

    def part(ax0, ax1, ay0, ay1, tagname):
        key = (round(ax0, 2), round(ax1, 2), round(min(ay0, ay1), 2), round(max(ay0, ay1), 2))
        if key in drawn:
            return
        drawn.add(key)
        horiz = abs(ax1 - ax0) >= abs(ay1 - ay0)
        length = abs(ax1 - ax0) if horiz else abs(ay1 - ay0)
        if length < 0.4:
            return
        if length > 1.9:                       # leave a doorway in the middle
            mid = ((ax0 + ax1) / 2.0) if horiz else ((ay0 + ay1) / 2.0)
            a, b = mid - DOORWAY / 2, mid + DOORWAY / 2
            segs = ([(ax0, a, ay0, ay1), (b, ax1, ay0, ay1)] if horiz
                    else [(ax0, ax1, ay0, a), (ax0, ax1, b, ay1)])
        else:
            segs = [(ax0, ax1, ay0, ay1)]
        for k, (sx0, sx1, sy0, sy1) in enumerate(segs):
            M.box("IfcWall", f"Partition {tagname} {flat['id']}.{k} L{i}{tag}", storey,
                  sx0, sx1, min(sy0, sy1), max(sy0, sy1), z + SLAB_T, clear,
                  mat="AAC block masonry 100", PredefinedType="PARTITIONING")

    for name, u0, u1, v0, v1 in rooms:
        rx0, rx1 = x0 + u0 * fw, x0 + u1 * fw
        ry0, ry1 = Y(v0), Y(v1)
        if v0 > 0.001:
            part(rx0, rx1, min(ry0, ry0 + sgn * PART_IN), max(ry0, ry0 + sgn * PART_IN), name)
        if v1 < 0.999:
            part(rx0, rx1, min(ry1, ry1 - sgn * PART_IN), max(ry1, ry1 - sgn * PART_IN), name)
        if u0 > 0.001:
            part(rx0, rx0 + PART_IN, min(ry0, ry1), max(ry0, ry1), name)
        if u1 < 0.999:
            part(rx1 - PART_IN, rx1, min(ry0, ry1), max(ry0, ry1), name)

        sp = M.new("IfcSpace", f"{name} - flat {flat['id']} L{i}{tag}",
                   PredefinedType="INTERNAL", CompositionType="ELEMENT", LongName=name)
        M.body_of(sp, [extrude(f, profile(f, rect(max(0.3, rx1 - rx0 - PART_IN),
                                                  max(0.3, abs(ry1 - ry0) - PART_IN)), name), clear)])
        M.at(sp, (rx0 + rx1) / 2, (ry0 + ry1) / 2, z + SLAB_T)
        ifcopenshell.api.aggregate.assign_object(f, products=[sp], relating_object=parent)


def terrace(M, p, e, pl, st, roof, z, ox, oy, tag):
    f = M.f
    PWd, PDd = e["plate_w"], e["plate_d"]
    x0p, x1p = ox - PWd / 2, ox + PWd / 2
    y0p, y1p = oy - PDd / 2, oy + PDd / 2
    M.slab(f"Terrace slab{tag}", roof, x0p, x1p, y0p, y1p, z + SLAB_T, t=SLAB_T, kind="ROOF")

    outer, inner = ring(PWd, PDd, PARAPET_T)
    pr = M.new("IfcWall", f"Terrace parapet{tag}", roof, PredefinedType="PARAPET")
    M.body_of(pr, [extrude(f, profile_voids(f, outer, [inner], "Parapet"), PARAPET_H)])
    M.at(pr, ox, oy, z + SLAB_T)
    M.material(pr, "RCC M30")

    core = pl["core"]
    lf = core["lifts"]
    M.box("IfcBuildingElementProxy", f"Lift machine room{tag}", roof,
          ox + lf["x0"] - 0.3, ox + lf["x1"] + 0.3,
          oy + lf["y0"] - 0.3, oy + lf["y1"] + 0.3,
          z + SLAB_T, 2.60, mat="RCC M30")
    sa = core["stair_a"]
    M.box("IfcBuildingElementProxy", f"Stair headroom{tag}", roof,
          ox + sa["x0"], ox + sa["x1"], oy + sa["y0"], oy + sa["y1"],
          z + SLAB_T, 2.40, mat="RCC M30")
    tank_w = min(8.0, PWd * 0.2)
    M.box("IfcBuildingElementProxy", f"Overhead water tank{tag}", roof,
          ox + PWd / 2 - tank_w - 1.0, ox + PWd / 2 - 1.0,
          oy + PDd / 2 - 4.5, oy + PDd / 2 - 1.0,
          z + SLAB_T, 2.20, mat="RCC M30")


def compound_wall(M, e, storey, PW, PD):
    """Boundary wall with a gate opening on the road side."""
    f = M.f
    t, h = 0.23, 1.80
    gate = 6.0
    segs = [
        ("Compound wall rear", -PW / 2, PW / 2, PD / 2 - t, PD / 2),
        ("Compound wall left", -PW / 2, -PW / 2 + t, -PD / 2, PD / 2),
        ("Compound wall right", PW / 2 - t, PW / 2, -PD / 2, PD / 2),
        ("Compound wall front A", -PW / 2, -gate / 2, -PD / 2, -PD / 2 + t),
        ("Compound wall front B", gate / 2, PW / 2, -PD / 2, -PD / 2 + t),
    ]
    for nm, x0, x1, y0, y1 in segs:
        M.wall(nm, storey, x0, x1, y0, y1, 0.0, h, "Rubble masonry")


def psets(M, p, e, building):
    f = M.f
    m, L = e["margins"], e["limits"]
    pl = e["plan"]
    props = {
        "Authority": str(p.get("authority", "")),
        "Zone": str(p.get("zone", "")),
        "TP_Scheme": str(p.get("tp_scheme") or "Not in a TP scheme"),
        "OriginalPlot_sqm": round(e["original_plot"], 1),
        "FinalPlot_sqm": round(e["final_plot"], 1),
        "BasisFSI": e["basis_fsi"],
        "PremiumFSI": R.PREMIUM_FSI,
        "TDR_Loaded": e["tdr"],
        "PermissibleFSI": e["max_fsi"],
        "AchievedFSI": e["fsi_achieved"],
        "BuiltUpPermissible_sqm": round(e["built_up_permissible"], 1),
        "BuiltUpAchieved_sqm": round(e["built_up_achieved"], 1),
        "Saleable_sqft": round(e["saleable"] * R.SQM_TO_SQFT),
        "AbuttingRoadWidth_m": e["road_width"],
        "FrontMargin_m": m["front"],
        "RearMargin_m": m["rear"],
        "LeftMargin_m": m["left"],
        "RightMargin_m": m["right"],
        "BindingHeightLimit": f"{L['binding'][0]} = {L['binding'][1]:.1f} m",
        "Height_m": round(e["height"], 2),
        "Floors": e["floors"],
        "StiltParking": bool(e["stilt"]),
        "RefugeFloorLevel": -1 if e["refuge_floor"] is None else e["refuge_floor"],
        "StructuralSystem": e["structure"]["system"],
        "ColumnSize_m": f"{e['structure']['col'][0]:.2f} x {e['structure']['col'][1]:.2f}",
        "BeamSize_m": f"{e['structure']['beam'][0]:.2f} x {e['structure']['beam'][1]:.2f}",
        "CoreWallThickness_m": e["structure"]["core_wall"],
        "Wings": e["wings"],
        "PlateSize_m": f"{e['plate_w']:.1f} x {e['plate_d']:.1f}",
        "PlateDepthCap_m": R.MAX_PLATE_D,
        "CorridorWidth_m": pl["corridor"]["w"],
        "FlatSize_m": f"{pl['flat_w']:.1f} x {pl['flat_depth']:.1f}",
        "FlatsPerFloor": e["flats_per_floor"],
        "DwellingUnits": e["units"],
        "ParkingBaysRequired": e["parking"],
        "GroundCover_pct": round(e["ground_cover"] * 100, 1),
        "Status": "Feasibility-grade. Indicative marginal distances and height "
                  "bands; verify against the sanctioned zone certificate and a "
                  "licensed architect before any submission.",
    }
    ps = ifcopenshell.api.pset.add_pset(f, product=building, name="ParcelIQ_Feasibility")
    ifcopenshell.api.pset.edit_pset(f, pset=ps, properties=props)

    notes = {f"Note_{i + 1}": n for i, n in enumerate(e["limits"]["notes"])}
    if notes:
        ps2 = ifcopenshell.api.pset.add_pset(f, product=building, name="ParcelIQ_Compliance")
        ifcopenshell.api.pset.edit_pset(f, pset=ps2, properties=notes)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plot", default="plots/P13.json")
    ap.add_argument("--out", default=None)
    ap.add_argument("--type", default=None)
    ap.add_argument("--tdr", type=float, default=None)
    ap.add_argument("--detail", choices=["full", "shell"], default="full")
    a = ap.parse_args()

    p = json.loads(open(a.plot).read())
    if a.type:
        p["building_type"] = a.type
    if a.tdr is not None:
        p["tdr"] = a.tdr

    e = R.envelope(p)
    print(R.report(p, e))
    print()

    M = build(p, e, detail=a.detail)
    out = a.out or f"out/{p.get('plot_id', 'model')}.ifc"
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    M.f.write(out)

    print(f"  wrote       {out}  ({os.path.getsize(out) / 1024:.0f} KB)")
    print("  elements    " + ", ".join(
        f"{v} {k.replace('Ifc', '')}" for k, v in sorted(M.count.items(), key=lambda kv: -kv[1])))


if __name__ == "__main__":
    main()
