#!/usr/bin/env python3
"""
Slims web/public/data/pune.json to only the fields actively consumed by Sytewise
(comparables, MahaRERA ongoing construction layer, locality lookup, and search),
eliminating unused Flat Finder arrays (`events`, `unit_types`, `plan_links`, `amenities`, etc.).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUNE_JSON = ROOT / "web" / "public" / "data" / "pune.json"

KEEP_SOCIETY_FIELDS = (
    "id",
    "name",
    "developer",
    "locality",
    "lat",
    "lng",
    "status",
    "possession",
    "rera_id",
    "units",
    "towers",
    "acres",
    "price_min",
    "price_max",
    "kind",
    "config_text",
    "url",
    "brochure_url",
    "verified",
    "psf_now",
    "psf",
    "price_psf",
)


def main():
    if not PUNE_JSON.exists():
        raise SystemExit(f"Missing {PUNE_JSON}")

    before_bytes = PUNE_JSON.stat().st_size
    raw = json.loads(PUNE_JSON.read_text(encoding="utf-8"))

    slim_societies = []
    for s in raw.get("societies", []):
        entry = {}
        for k in KEEP_SOCIETY_FIELDS:
            if k in s and s[k] is not None and s[k] != "":
                entry[k] = s[k]
        slim_societies.append(entry)

    out = {
        "city": raw.get("city", {"id": "pune", "name": "Pune", "center": [73.86, 18.52], "zoom": 12.8}),
        "counts": raw.get("counts", {"on_map": len(slim_societies)}),
        "societies": slim_societies,
    }

    PUNE_JSON.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    after_bytes = PUNE_JSON.stat().st_size
    print(
        f"Optimized {PUNE_JSON.name}: {len(slim_societies)} records | "
        f"{before_bytes / 1024 / 1024:.2f} MB -> {after_bytes / 1024 / 1024:.2f} MB "
        f"({100 * (1 - after_bytes / before_bytes):.1f}% smaller)"
    )


if __name__ == "__main__":
    main()
