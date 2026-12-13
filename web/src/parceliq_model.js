/*
 * parceliq-model.js - the only file the portal needs in order to talk to the
 * model service. Drop it into the app, set the base URL once, call three
 * functions.
 *
 * Load it as a plain script (it attaches window.ParcelIQModel) or inline the
 * whole thing into the single-file build - it has no imports and no build step.
 *
 *   ParcelIQModel.configure({ baseUrl: "https://models.yourdomain.in" });
 *
 *   const env = await ParcelIQModel.envelope(plot);     // ~5 ms, call freely
 *   const m   = await ParcelIQModel.generateModel(plot, { detail: "shell" });
 *   ParcelIQModel.mountViewer(document.querySelector("#model3d"), m);
 *
 * Everything degrades: if the service is unreachable the portal keeps working
 * with its own client-side estimates, and `available()` tells you which state
 * you are in so the UI can say so honestly.
 */
(function (global) {
  "use strict";

  var cfg = {
    baseUrl: "/api/bim",
    directUrl: "http://127.0.0.1:8080",
    timeoutMs: 120000,
    envelopeTimeoutMs: 8000,
  };

  var state = { reachable: null, checkedAt: 0, lastError: null };

  function configure(opts) {
    Object.assign(cfg, opts || {});
    cfg.baseUrl = (cfg.baseUrl || "").replace(/\/+$/, "");
    state.reachable = null;
    return cfg;
  }

  function url(path) {
    return cfg.baseUrl + path;
  }

  function withTimeout(ms) {
    var c = new AbortController();
    var t = setTimeout(function () { c.abort(); }, ms);
    return { signal: c.signal, done: function () { clearTimeout(t); } };
  }

  async function call(path, body, ms) {
    var t = withTimeout(ms || cfg.timeoutMs);
    var targets = [cfg.baseUrl + path, cfg.directUrl + path];
    var lastErr = null;

    for (var i = 0; i < targets.length; i++) {
      var targetUrl = targets[i];
      try {
        var r = await fetch(targetUrl, {
          method: body ? "POST" : "GET",
          headers: body ? { "content-type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
          signal: t.signal,
        });
        if (!r.ok) {
          var detail = "";
          try {
            var j = await r.json();
            detail = typeof j.detail === "string"
              ? j.detail
              : Array.isArray(j.detail)
                ? j.detail.map(function (d) { return d.loc.slice(1).join(".") + ": " + d.msg; }).join("; ")
                : "";
          } catch (e) { /* non-JSON error body */ }
          throw new Error("Model service returned " + r.status + (detail ? " - " + detail : ""));
        }
        state.reachable = true;
        state.lastError = null;
        return await r.json();
      } catch (err) {
        lastErr = err;
        if (err.name === "AbortError") break;
      }
    }
    state.reachable = false;
    state.lastError = lastErr ? (lastErr.name === "AbortError" ? "The model service did not respond in time." : String(lastErr.message || lastErr)) : "Unreachable";
    t.done();
    throw lastErr || new Error(state.lastError);
  }

  /* --- is the service there? Cached for 30 s so the UI can ask often. ----- */
  async function available(force) {
    var now = Date.now();
    if (!force && state.reachable !== null && now - state.checkedAt < 30000) {
      return state.reachable;
    }
    state.checkedAt = now;
    if (!cfg.baseUrl) { state.reachable = false; state.lastError = "No baseUrl configured."; return false; }
    try {
      await call("/api/health", null, 5000);
      return true;
    } catch (e) {
      return false;
    }
  }

  function lastError() { return state.lastError; }

  /* --- map the portal's parcel object onto the service's request shape ----
   * Keep this function as the single place the two vocabularies meet. If the
   * portal renames a field, change it here and nowhere else.
   */
  var BTYPE_MAP = {
    walkup: "walkup",
    mid: "mid",
    midrise: "mid",
    high: "high",
    highrise: "high",
    podium: "podium",
    podium_tower: "podium",
  };

  function toPlot(p) {
    var rawType = p.building_type || p.type || "mid";
    var normType = BTYPE_MAP[rawType] || "mid";
    return {
      plot_id: p.id || p.plot_id || "custom",
      name: p.name || "Selected parcel",
      locality: p.locality || null,
      authority: p.authority || null,
      zone: p.zone || "R2",
      area_sqm: Number(p.area_sqm != null ? p.area_sqm : p.area),
      base_fsi: Number(p.base_fsi != null ? p.base_fsi : 1.1),
      tp_scheme: p.tp_scheme || null,
      tp_deduction_pct: Number(p.tp_deduction_pct || 0),
      tdr: Number(p.tdr || 0),
      building_type: normType,
      road_width_m: Number(p.road_width_m != null ? p.road_width_m : 12),
      stilt_parking: p.stilt_parking !== false,
      max_ground_cover: Number(p.max_ground_cover || 0.65),
      height_cap_m: p.height_cap_m != null ? Number(p.height_cap_m) : null,
      heritage_cap_m: p.heritage_cap_m != null ? Number(p.heritage_cap_m) : null,
      road_ratio_rule: !!p.road_ratio_rule,
      lat: p.lat != null ? Number(p.lat) : null,
      lng: p.lng != null ? Number(p.lng) : null,
    };
  }

  /* --- the rules, with no file written. Fast enough for a slider. -------- */
  var pending = null;
  async function envelope(p) {
    return call("/api/envelope", toPlot(p), cfg.envelopeTimeoutMs);
  }

  /* Debounced variant for inputs the user drags. Resolves only for the last
   * call in a burst; earlier ones resolve to null so callers can ignore them. */
  function envelopeDebounced(p, waitMs) {
    if (pending) clearTimeout(pending.timer);
    return new Promise(function (resolve, reject) {
      var token = {};
      pending = {
        token: token,
        timer: setTimeout(function () {
          envelope(p).then(function (r) {
            resolve(pending && pending.token === token ? r : null);
          }, reject);
        }, waitMs == null ? 250 : waitMs),
      };
    });
  }

  /* --- generate the building -------------------------------------------
   * detail "shell"  ~2-4 s, no room partitions - good for a first look
   * detail "full"   ~6-12 s, flats partitioned into rooms
   * Returns absolute ifc_url / obj_url so they can be used directly.
   */
  async function generateModel(p, opts) {
    opts = opts || {};
    var q = "?detail=" + (opts.detail || "full") +
            "&verify=" + (opts.verify === false ? "false" : "true");
    var m = await call("/api/model" + q, toPlot(p), opts.timeoutMs);
    m.ifc_url = url(m.ifc_url);
    m.obj_url = url(m.obj_url);
    return m;
  }

  /* --- show it ----------------------------------------------------------
   * The viewer is served by the same service, so it is embedded in an iframe
   * rather than pulling three.js into the portal bundle. Calling mountViewer
   * again on the same element swaps the model without reloading the frame.
   */
  function mountViewer(el, model, opts) {
    opts = opts || {};
    var objUrl = typeof model === "string" ? model : (model && model.obj_url) ? model.obj_url : "/bim/out/P13d.obj";
    var title = opts.title || (model && model.envelope && model.envelope.plot && model.envelope.plot.name) || "3D BIM Model";
    var style = opts.style === "commercial" ? "commercial" : "residential";
    var existing = el.querySelector("iframe[data-parceliq-viewer]");
    if (existing && existing.dataset.ready === "1") {
      existing.contentWindow.postMessage(
        { type: "parceliq:load", obj: objUrl, title: title, style: style }, "*");
      return existing;
    }
    el.innerHTML = "";
    var f = document.createElement("iframe");
    f.setAttribute("data-parceliq-viewer", "1");
    f.title = "3D building model";
    f.loading = "lazy";
    f.style.cssText = "width:100%;height:100%;min-height:" +
      (opts.minHeight || "450px") + ";border:0;border-radius:10px;background:#e9edf0";
    
    // Check if relative or local viewer
    var viewerBase = "/bim/viewer/index.html";
    f.src = viewerBase + "?obj=" + encodeURIComponent(objUrl) +
            "&title=" + encodeURIComponent(title) +
            "&style=" + encodeURIComponent(style);
    f.addEventListener("load", function () { f.dataset.ready = "1"; });
    el.appendChild(f);
    return f;
  }

  /* --- download helper: hands the user the IFC ------------------------- */
  function downloadIFC(model, filename) {
    var ifcUrl = typeof model === "string" ? model : (model && model.ifc_url) ? model.ifc_url : "/bim/out/P13d.ifc";
    var a = document.createElement("a");
    a.href = ifcUrl;
    a.download = filename || ((model && model.envelope && model.envelope.plot && model.envelope.plot.name) || "model")
      .replace(/[^\w-]+/g, "-") + ".ifc";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  global.ParcelIQModel = {
    configure: configure, available: available, lastError: lastError,
    envelope: envelope, envelopeDebounced: envelopeDebounced,
    generateModel: generateModel, mountViewer: mountViewer,
    downloadIFC: downloadIFC, toPlot: toPlot,
    get config() { return Object.assign({}, cfg); },
  };
})(typeof window !== "undefined" ? window : this);

export const ParcelIQModel = (typeof window !== "undefined" ? window.ParcelIQModel : globalThis.ParcelIQModel);
