#!/usr/bin/env python3
"""
Convert a generated IFC into an OBJ mesh for web display.

The IFC is the deliverable for BIM tools. This is the lightweight version the
browser shows, grouped by element class so the viewer can colour and toggle
walls, slabs, columns, beams, windows, doors, stairs and the margin outlines
independently.

    python3 ifc_to_obj.py out/P13.ifc out/P13.obj

IfcSpace is deliberately left out: the spaces matter in the IFC for areas and
quantities, but as solids they would fill the rooms and hide the building.
Opening subtractions are applied by the geometry kernel, so the windows and
doors come through as real holes in the walls.
"""
import os
import sys
import collections
import multiprocessing

import ifcopenshell
import ifcopenshell.geom

CLASSES = ["IfcSlab", "IfcWall", "IfcColumn", "IfcBeam", "IfcWindow", "IfcDoor",
           "IfcStairFlight", "IfcRailing", "IfcTransportElement",
           "IfcBuildingElementProxy", "IfcAnnotation", "IfcGeographicElement"]


def convert(src, dst, classes=None, verbose=True):
    f = ifcopenshell.open(src)
    settings = ifcopenshell.geom.settings()
    # without this every element comes back in its own local frame, so the
    # storeys would all collapse onto the ground floor
    settings.set("use-world-coords", True)

    wanted = classes or CLASSES
    include = []
    for c in wanted:
        include += f.by_type(c)
    if not include:
        raise SystemExit("nothing to convert")

    it = ifcopenshell.geom.iterator(settings, f, multiprocessing.cpu_count(),
                                    include=include)
    if not it.initialize():
        raise SystemExit("no geometry could be built")

    verts = []
    tris = collections.defaultdict(list)   # class -> list of (a, b, c), 1-based
    counts = collections.Counter()
    failed = 0
    while True:
        sh = it.get()
        try:
            g = sh.geometry
            vs, fs = g.verts, g.faces
        except Exception:
            failed += 1
            if not it.next():
                break
            continue
        off = len(verts)
        for i in range(len(vs) // 3):
            verts.append((vs[3 * i], vs[3 * i + 1], vs[3 * i + 2]))
        cls = sh.product.is_a()
        for i in range(len(fs) // 3):
            tris[cls].append((fs[3 * i] + off + 1, fs[3 * i + 1] + off + 1, fs[3 * i + 2] + off + 1))
        counts[cls] += 1
        if not it.next():
            break

    nf = sum(len(v) for v in tris.values())
    with open(dst, "w") as o:
        o.write(f"# {os.path.basename(src)} via IfcOpenShell\n")
        o.write(f"# {sum(counts.values())} elements, {len(verts)} vertices, {nf} faces\n")
        # IFC is Z-up, three.js is Y-up - swap on the way out
        for x, y, z in verts:
            o.write(f"v {x:.4f} {z:.4f} {-y:.4f}\n")
        for cls in sorted(tris, key=lambda c: -len(tris[c])):
            o.write(f"g {cls}\n")
            for a, b, c in tris[cls]:
                o.write(f"f {a} {b} {c}\n")

    if verbose:
        print(f"{src} -> {dst}")
        print(f"  {sum(counts.values())} shapes, {len(verts):,} vertices, {nf:,} faces, "
              f"{os.path.getsize(dst) / 1024:.0f} KB" + (f", {failed} failed" if failed else ""))
        print("  " + "  ".join(f"{k.replace('Ifc', '')}:{v}" for k, v in counts.most_common()))
    return sum(counts.values()), len(verts), nf, failed


if __name__ == "__main__":
    convert(sys.argv[1], sys.argv[2])
