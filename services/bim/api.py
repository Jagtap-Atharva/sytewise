#!/usr/bin/env python3
"""
HTTP API in front of the ParcelIQ rules engine and IFC generator.

This is what the portal talks to. The portal stays a static page; everything
that needs Python - the geometry kernel in particular - lives here.

    pip install -r requirements.txt
    uvicorn api:app --host 0.0.0.0 --port 8080

Endpoints
    GET  /api/health                  is it up, and what versions
    GET  /api/plots                   the stored demo plots
    POST /api/envelope                rules only, no file written  (~5 ms)
    POST /api/model                   generate IFC + OBJ           (~1-6 s)
    GET  /api/model/{key}/model.ifc   download the IFC
    GET  /api/model/{key}/model.obj   the mesh the viewer reads
    GET  /viewer/                     the bundled three.js viewer

Results are cached on disk by a hash of the inputs, so asking for the same
scheme twice is free.
"""

import hashlib
import json
import subprocess
import os
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import building_rules as R
import generate_building as G
import ifc_to_obj
import verify_ifc

HERE = Path(__file__).parent
PLOTS = HERE / "plots"
CACHE = Path(os.environ.get("PARCELIQ_CACHE", HERE / "cache"))
CACHE.mkdir(parents=True, exist_ok=True)

# Lock this down to your portal's origin in production. "*" is fine while the
# portal is a file:// page or on localhost.
ORIGINS = [o.strip() for o in os.environ.get("PARCELIQ_ORIGINS", "*").split(",")]

app = FastAPI(title="ParcelIQ model service", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS,
                   allow_methods=["GET", "POST"], allow_headers=["*"])


# ---------------------------------------------------------------------------
# request shape - everything the portal already knows about a parcel
# ---------------------------------------------------------------------------

class Plot(BaseModel):
    plot_id: str = "custom"
    name: str = "Custom parcel"
    locality: str | None = None
    authority: str | None = None
    zone: str = "R2"
    area_sqm: float = Field(gt=50, le=2_000_000)
    base_fsi: float = Field(default=1.1, ge=0, le=6)
    tp_scheme: str | None = None
    tp_deduction_pct: float = Field(default=0, ge=0, lt=90)
    tdr: float = Field(default=0, ge=0, le=2)
    building_type: Literal["walkup", "mid", "high", "podium"] = "mid"
    road_width_m: float = Field(default=12, ge=3, le=90)
    stilt_parking: bool = True
    max_ground_cover: float = Field(default=0.65, gt=0.1, le=0.95)
    height_cap_m: float | None = None
    heritage_cap_m: float | None = None
    road_ratio_rule: bool = False
    lat: float | None = None
    lng: float | None = None

    def key(self) -> str:
        raw = json.dumps(self.model_dump(), sort_keys=True).encode()
        return hashlib.sha256(raw).hexdigest()[:16]


def summarise(p: dict, e: dict) -> dict[str, Any]:
    m, pl = e["margins"], e["plan"]
    return {
        "plot": {"name": p.get("name"), "zone": p.get("zone"),
                 "authority": p.get("authority"),
                 "tp_scheme": p.get("tp_scheme") or None,
                 "original_plot_sqm": round(e["original_plot"], 1),
                 "final_plot_sqm": round(e["final_plot"], 1)},
        "fsi": {"basis": e["basis_fsi"], "premium": R.PREMIUM_FSI, "tdr": e["tdr"],
                "permissible": e["max_fsi"], "achieved": e["fsi_achieved"],
                "built_up_permissible_sqm": round(e["built_up_permissible"], 1),
                "built_up_achieved_sqm": round(e["built_up_achieved"], 1),
                "shortfall_sqm": round(max(0.0, e["built_up_permissible"]
                                           - e["built_up_achieved"]), 1)},
        "margins_m": {**m, "abutting_road_m": e["road_width"]},
        "buildable_m": {"w": round(e["buildable_w"], 2), "d": round(e["buildable_d"], 2)},
        "height": {"height_m": round(e["height"], 2), "floors": e["floors"],
                   "label": f"G+{e['floors'] - 1}",
                   "floor_to_floor_m": e["floor_height"],
                   "stilt_parking": e["stilt"],
                   "binding_limit": {"reason": e["limits"]["binding"][0],
                                     "cap_m": round(e["limits"]["binding"][1], 1)},
                   "all_limits": [{"reason": n, "cap_m": round(v, 1)}
                                  for n, v in e["limits"]["caps"]],
                   "refuge_floor_level": e["refuge_floor"]},
        "structure": {"system": e["structure"]["system"],
                      "column_m": list(e["structure"]["col"]),
                      "beam_m": list(e["structure"]["beam"]),
                      "core_wall_m": e["structure"]["core_wall"]},
        "plate": {"wings": e["wings"], "w": round(e["plate_w"], 2),
                  "d": round(e["plate_d"], 2), "depth_cap_m": R.MAX_PLATE_D,
                  "corridor_m": pl["corridor"]["w"],
                  "flat_w": round(pl["flat_w"], 2),
                  "flat_depth": round(pl["flat_depth"], 2),
                  "flat_mix": sorted({f["type"] for f in pl["flats"]}),
                  "flats_per_floor": e["flats_per_floor"]},
        "yield": {"units": e["units"],
                  "saleable_sqm": round(e["saleable"], 1),
                  "saleable_sqft": round(e["saleable"] * R.SQM_TO_SQFT),
                  "parking_bays": e["parking"],
                  "ground_cover_pct": round(e["ground_cover"] * 100, 1)},
        "compliance_notes": e["limits"]["notes"],
        "caveat": ("Feasibility-grade. Marginal distances and height bands are "
                   "indicative; the sanctioned zone certificate governs."),
    }


# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    import ifcopenshell
    return {"ok": True, "service": "parceliq-model", "version": app.version,
            "ifcopenshell": ifcopenshell.version,
            "cached_models": len(list(CACHE.glob("*/model.ifc")))}


@app.get("/api/plots")
def plots():
    out = []
    for f in sorted(PLOTS.glob("*.json")):
        out.append(json.loads(f.read_text()))
    return {"plots": out}


@app.post("/api/envelope")
def envelope(plot: Plot):
    """Rules only. Fast enough to call on every slider move."""
    p = plot.model_dump()
    try:
        e = R.envelope(p)
    except Exception as exc:
        raise HTTPException(422, f"Could not resolve an envelope: {exc}")
    return summarise(p, e)


@app.post("/api/model")
def model(plot: Plot, detail: Literal["full", "shell"] = "full",
          verify: bool = True):
    """Generate the detailed IFC and the viewer mesh. Cached by input hash."""
    key = plot.key() + ("" if detail == "full" else "-shell")
    d = CACHE / key
    ifc, obj, meta = d / "model.ifc", d / "model.obj", d / "meta.json"

    if meta.exists() and ifc.exists() and obj.exists():
        out = json.loads(meta.read_text())
        out["cached"] = True
        return out

    p = plot.model_dump()
    t0 = time.time()
    try:
        e = R.envelope(p)
        M = G.build(p, e, detail=detail)
    except Exception as exc:
        raise HTTPException(422, f"Could not build a model: {exc}")

    d.mkdir(parents=True, exist_ok=True)
    M.f.write(str(ifc))
    n, v, faces, failed = ifc_to_obj.convert(str(ifc), str(obj), verbose=False)

    out: dict[str, Any] = {
        "key": key,
        "detail": detail,
        "envelope": summarise(p, e),
        "elements": dict(sorted(M.count.items(), key=lambda kv: -kv[1])),
        "mesh": {"shapes": n, "vertices": v, "faces": faces, "failed": failed},
        "ifc_url": f"/api/model/{key}/model.ifc",
        "obj_url": f"/api/model/{key}/model.obj",
        "ifc_size_kb": round(ifc.stat().st_size / 1024),
        "seconds": round(time.time() - t0, 2),
        "cached": False,
    }

    if verify:
        import contextlib
        import io
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            code = verify_ifc.main(str(ifc))
        out["verification"] = {"passed": code == 0,
                               "report": buf.getvalue().strip().splitlines()}

    meta.write_text(json.dumps(out))
    return out


def _send(key: str, name: str, media: str):
    f = CACHE / key / name
    if not f.exists():
        raise HTTPException(404, "No such model - generate it first via POST /api/model")
    return FileResponse(f, media_type=media,
                        headers={"Cache-Control": "public, max-age=31536000"})


@app.get("/api/model/{key}/model.ifc")
def get_ifc(key: str):
    return _send(key, "model.ifc", "application/x-step")


@app.get("/api/model/{key}/model.obj")
def get_obj(key: str):
    return _send(key, "model.obj", "text/plain")


# ---------------------------------------------------------------------------
# Disk-cached live external data proxies (Open Topo Data, India-WRIS, Open-Meteo, Overpass)
# Degrade gracefully: live -> cached -> stale -> bundled offline baseline.
# ---------------------------------------------------------------------------

EXT_CACHE = CACHE / "ext_proxy"
EXT_CACHE.mkdir(parents=True, exist_ok=True)


def _ext_cache_get(bucket: str, key: str, ttl_seconds: int | None):
    p = EXT_CACHE / bucket / f"{hashlib.sha256(key.encode()).hexdigest()[:20]}.json"
    if not p.exists():
        return None, False
    try:
        obj = json.loads(p.read_text(encoding="utf-8"))
        age = time.time() - obj.get("ts", 0)
        fresh = (ttl_seconds is None) or (age <= ttl_seconds)
        return obj, fresh
    except Exception:
        return None, False


def _ext_cache_put(bucket: str, key: str, payload: dict[str, Any]):
    d = EXT_CACHE / bucket
    d.mkdir(parents=True, exist_ok=True)
    p = d / f"{hashlib.sha256(key.encode()).hexdigest()[:20]}.json"
    p.write_text(json.dumps({**payload, "ts": time.time()}), encoding="utf-8")


def _http_get_json(url: str, timeout: float = 5.0, post_data: bytes | None = None) -> Any:
    req = urllib.request.Request(
        url,
        data=post_data,
        headers={"User-Agent": "Sytewise/1.0 (+local-cache-proxy)", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.URLError:
        # Fallback to system curl (uses macOS Keychain/SecureTransport CA store for *.gov.in hosts)
        cmd = ["curl", "-sS", "-m", str(max(1, int(timeout))), "-H", "Accept: application/json"]
        if post_data is not None:
            cmd.extend(["-X", "POST", "--data-raw", post_data.decode("utf-8", errors="ignore")])
        cmd.append(url)
        res = subprocess.run(cmd, capture_output=True, text=True, check=True)
        return json.loads(res.stdout)


@app.get("/api/terrain")
def proxy_terrain(locations: str):
    key = locations.strip()[:400]
    cached, fresh = _ext_cache_get("terrain", key, ttl_seconds=None)  # DEM does not change
    if cached and fresh:
        return {"ok": True, "status": "cached", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}

    pairs = [p.strip() for p in locations.split("|") if "," in p][:100]
    # 1. Try Open Topo Data (srtm30m)
    try:
        otd = _http_get_json(f"https://api.opentopodata.org/v1/srtm30m?locations={urllib.parse.quote('|'.join(pairs))}", timeout=5.0)
        results = otd.get("results") or []
        elevs = [r.get("elevation") for r in results if isinstance(r.get("elevation"), (int, float))]
        if elevs:
            now_iso = datetime.now(timezone.utc).isoformat()
            out = {"source": "Open Topo Data SRTM 30m DEM (Cached Proxy)", "fetchedAt": now_iso, "data": {"elevations": elevs}}
            _ext_cache_put("terrain", key, out)
            return {"ok": True, "status": "live", **out}
    except Exception:
        pass

    # 2. Fallback to Open-Meteo Elevation
    try:
        lats = ",".join(p.split(",")[0].strip() for p in pairs)
        lngs = ",".join(p.split(",")[1].strip() for p in pairs)
        om = _http_get_json(f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lngs}", timeout=5.0)
        elevs = [e for e in (om.get("elevation") or []) if isinstance(e, (int, float))]
        if elevs:
            now_iso = datetime.now(timezone.utc).isoformat()
            out = {"source": "Copernicus / SRTM DEM via Open-Meteo (Cached Proxy)", "fetchedAt": now_iso, "data": {"elevations": elevs}}
            _ext_cache_put("terrain", key, out)
            return {"ok": True, "status": "live", **out}
    except Exception:
        pass

    if cached:
        return {"ok": True, "status": "stale", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}
    return {"ok": True, "status": "bundled", "source": "Pune Regional Baseline Elevation (Offline Fallback)", "fetchedAt": None, "data": {"elevations": [560]}}


@app.get("/api/rainfall")
def proxy_rainfall(lat: float, lng: float):
    key = f"{round(lat, 2)},{round(lng, 2)}"
    cached, fresh = _ext_cache_get("rainfall", key, ttl_seconds=365 * 86400)
    if cached and fresh:
        return {"ok": True, "status": "cached", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}

    try:
        end_d = datetime.now(timezone.utc).date() - timedelta(days=7)
        start_d = end_d - timedelta(days=365)
        url = (
            f"https://archive-api.open-meteo.com/v1/archive?latitude={lat:.4f}&longitude={lng:.4f}"
            f"&start_date={start_d}&end_date={end_d}&daily=precipitation_sum&timezone=Asia%2FKolkata"
        )
        om = _http_get_json(url, timeout=6.0)
        vals = [v for v in ((om.get("daily") or {}).get("precipitation_sum") or []) if isinstance(v, (int, float))]
        if len(vals) > 30:
            now_iso = datetime.now(timezone.utc).isoformat()
            data = {"annualRainfallMm": round(sum(vals)), "maxDailyRainMm": round(max(vals), 1)}
            out = {"source": "Open-Meteo ERA5 365-Day Daily Rainfall Archive (Cached Proxy)", "fetchedAt": now_iso, "data": data}
            _ext_cache_put("rainfall", key, out)
            return {"ok": True, "status": "live", **out}
    except Exception:
        pass

    if cached:
        return {"ok": True, "status": "stale", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}
    return {"ok": True, "status": "bundled", "source": "IMD Pune Historical Rainfall Baseline (Bundled)", "fetchedAt": None, "data": {"annualRainfallMm": 740, "maxDailyRainMm": 98}}


@app.get("/api/groundwater")
def proxy_groundwater(lat: float, lng: float, district: str = "Pune"):
    key = f"{round(lat, 2)},{round(lng, 2)},{district.lower()}"
    cached, fresh = _ext_cache_get("groundwater", key, ttl_seconds=30 * 86400)
    if cached and fresh:
        return {"ok": True, "status": "cached", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}

    # Attempt India-WRIS CGWB endpoint (no auth query when reachable)
    try:
        end_d = datetime.now(timezone.utc).date()
        start_d = end_d - timedelta(days=365)
        params = urllib.parse.urlencode({
            "stateName": "Maharashtra",
            "districtName": district,
            "agencyName": "CGWB",
            "startdate": str(start_d),
            "enddate": str(end_d),
            "download": "false",
            "page": 0,
            "size": 250,
        })
        wris = _http_get_json(f"https://indiawris.gov.in/Dataset/Ground%20Water%20Level?{params}", timeout=12.0, post_data=b"")
        rows = wris.get("data") if isinstance(wris, dict) else None
        if isinstance(rows, list) and rows:
            # Group readings by stationCode and pick the nearest station to (lat, lng)
            by_station: dict[str, list[dict[str, Any]]] = {}
            for r in rows:
                val = r.get("dataValue")
                if not isinstance(val, (int, float)):
                    continue
                sc = str(r.get("stationCode") or r.get("stationName") or "CGWB")
                by_station.setdefault(sc, []).append(r)

            if by_station:
                def _dist_sq(st_rows: list[dict[str, Any]]) -> float:
                    r0 = st_rows[0]
                    slat = r0.get("latitude")
                    slng = r0.get("longitude")
                    if isinstance(slat, (int, float)) and isinstance(slng, (int, float)):
                        return (float(slat) - lat) ** 2 + (float(slng) - lng) ** 2
                    return 9999.0

                best_rows = min(by_station.values(), key=_dist_sq)
                r0 = best_rows[0]
                levels = [abs(float(r["dataValue"])) for r in best_rows]
                pre_m = round(max(levels), 1)
                post_m = round(min(levels), 1)
                slat = float(r0.get("latitude") or lat)
                slng = float(r0.get("longitude") or lng)
                dist_km = round((((slat - lat) * 111.0) ** 2 + ((slng - lng) * 105.0) ** 2) ** 0.5, 1)
                latest_dt = max((str(r.get("dataTime") or "") for r in best_rows), default="")[:10]
                now_iso = datetime.now(timezone.utc).isoformat()
                data = {
                    "preMonsoonDepthM": pre_m,
                    "postMonsoonDepthM": post_m,
                    "seasonalSwingM": round(pre_m - post_m, 1),
                    "stationCode": r0.get("stationCode"),
                    "stationName": f"{r0.get('stationName') or district} CGWB Well ({dist_km} km, India-WRIS)",
                    "distanceKm": dist_km,
                    "wellDepthM": r0.get("wellDepth"),
                    "wellAquiferType": r0.get("wellAquiferType"),
                    "latestDate": latest_dt,
                }
                out = {"source": "India-WRIS CGWB Ground Water Level API (Cached Proxy)", "fetchedAt": now_iso, "data": data}
                _ext_cache_put("groundwater", key, out)
                return {"ok": True, "status": "live", **out}
    except Exception:
        pass

    if cached:
        return {"ok": True, "status": "stale", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}
    return {
        "ok": True,
        "status": "bundled",
        "source": "CGWB Pune District Groundwater Brochure Baseline (Bundled)",
        "fetchedAt": None,
        "data": {"preMonsoonDepthM": 10.5, "postMonsoonDepthM": 4.2, "seasonalSwingM": 6.3, "stationName": "Pune CGWB Regional Baseline"},
    }


@app.get("/api/amenities")
def proxy_amenities(lat: float, lng: float, radius: int = 3500):
    key = f"{round(lat, 3)},{round(lng, 3)},{radius}"
    cached, fresh = _ext_cache_get("amenities", key, ttl_seconds=7 * 86400)
    if cached and fresh:
        return {"ok": True, "status": "cached", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}

    q = (
        f"[out:json][timeout:12];("
        f"nwr(around:{min(radius, 5000)},{lat},{lng})[amenity~\"school|college|hospital|clinic\"];"
        f"nwr(around:{min(radius, 5000)},{lat},{lng})[shop~\"mall|supermarket\"];"
        f");out center 120;"
    )
    try:
        res = _http_get_json("https://overpass-api.de/api/interpreter", timeout=10.0, post_data=f"data={urllib.parse.quote(q)}".encode())
        elems = res.get("elements") or []
        now_iso = datetime.now(timezone.utc).isoformat()
        out = {"source": "OpenStreetMap Overpass API (Cached 7-Day Proxy)", "fetchedAt": now_iso, "data": {"elements": elems}}
        _ext_cache_put("amenities", key, out)
        return {"ok": True, "status": "live", **out}
    except Exception:
        pass

    if cached:
        return {"ok": True, "status": "stale", "source": cached.get("source"), "fetchedAt": cached.get("fetchedAt"), "data": cached.get("data")}
    return {"ok": True, "status": "bundled", "source": "Overpass Unreachable — Using Local Fallback", "fetchedAt": None, "data": {"elements": []}}


app.mount("/viewer", StaticFiles(directory=HERE / "viewer", html=True), name="viewer")
