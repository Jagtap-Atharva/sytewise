/**
 * 3D BIM Architectural Map Layer for MapLibre GL JS
 * Integrates Three.js custom layer (renderingMode: '3d') to render real-world
 * georeferenced IFC / Wavefront OBJ building models (columns, beams, slabs,
 * windows, doors, balconies, stilt parking, elevator cores) directly onto
 * the measured plot at exact GPS coordinates.
 */

import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import maplibregl from 'maplibre-gl';

// Material specifications per IFC entity type (matching ParcelIQ architectural renderer)
const STRUCTURAL_CLASSES = new Set(['IfcColumn', 'IfcBeam', 'IfcSlab']);

function makeMat(color, opts = {}) {
  return new THREE.MeshLambertMaterial({
    color,
    side: THREE.DoubleSide,
    ...opts
  });
}

export const IFC_MATERIALS_RESIDENTIAL = {
  IfcSlab: { c: 0xcfd6db, label: 'Slabs', m: () => makeMat(0xcfd6db) },
  IfcWall: { c: 0xeae4d9, label: 'Walls', m: () => makeMat(0xeae4d9) },
  IfcColumn: { c: 0x8b949c, label: 'Columns', m: () => makeMat(0x8b949c) },
  IfcBeam: { c: 0xa2abb2, label: 'Beams', m: () => makeMat(0xa2abb2) },
  IfcWindow: {
    c: 0x5fa8d3,
    label: 'Windows',
    m: () => makeMat(0x5fa8d3, { transparent: true, opacity: 0.65, depthWrite: false })
  },
  IfcDoor: { c: 0x9a6b43, label: 'Doors', m: () => makeMat(0x9a6b43) },
  IfcStairFlight: { c: 0xb9a07a, label: 'Stairs', m: () => makeMat(0xb9a07a) },
  IfcRailing: { c: 0xdcd3c6, label: 'Balcony parapets', m: () => makeMat(0xdcd3c6) },
  IfcTransportElement: { c: 0xd98324, label: 'Lifts', m: () => makeMat(0xd98324) },
  IfcBuildingElementProxy: { c: 0xbcc4ca, label: 'Terrace structures', m: () => makeMat(0xbcc4ca) },
  IfcAnnotation: {
    c: 0xc4584f,
    label: 'Marginal distances',
    m: () => makeMat(0xc4584f, { transparent: true, opacity: 0.35, depthWrite: false })
  },
  IfcGeographicElement: {
    c: 0x4f9d69,
    label: 'Buildable area',
    m: () => makeMat(0x4f9d69, { transparent: true, opacity: 0.30, depthWrite: false })
  }
};

export const IFC_MATERIALS_COMMERCIAL = {
  IfcSlab: { c: 0xd8e2ec, label: 'Floor Bands', m: () => makeMat(0xd8e2ec) },
  IfcWall: { c: 0x2b3a4d, label: 'Curtain Spandrel', m: () => makeMat(0x2b3a4d) },
  IfcColumn: { c: 0x475569, label: 'Steel/RCC Piers', m: () => makeMat(0x475569) },
  IfcBeam: { c: 0x64748b, label: 'Facade Mullions', m: () => makeMat(0x64748b) },
  IfcWindow: {
    c: 0x38bdf8,
    label: 'Curtain Glazing',
    m: () => makeMat(0x38bdf8, { transparent: true, opacity: 0.78, depthWrite: false })
  },
  IfcDoor: { c: 0x0284c7, label: 'Retail Atrium Entry', m: () => makeMat(0x0284c7) },
  IfcStairFlight: { c: 0x94a3b8, label: 'Core Stairs', m: () => makeMat(0x94a3b8) },
  IfcRailing: {
    c: 0x7dd3fc,
    label: 'Glass Balustrades',
    m: () => makeMat(0x7dd3fc, { transparent: true, opacity: 0.72, depthWrite: false })
  },
  IfcTransportElement: { c: 0x0ea5e9, label: 'Panoramic Lifts', m: () => makeMat(0x0ea5e9) },
  IfcBuildingElementProxy: { c: 0x94a3b8, label: 'MEP / Crown', m: () => makeMat(0x94a3b8) },
  IfcAnnotation: {
    c: 0xc4584f,
    label: 'Marginal distances',
    m: () => makeMat(0xc4584f, { transparent: true, opacity: 0.32, depthWrite: false })
  },
  IfcGeographicElement: {
    c: 0x3f8f65,
    label: 'Landscaped Plaza',
    m: () => makeMat(0x3f8f65, { transparent: true, opacity: 0.30, depthWrite: false })
  }
};

export const IFC_MATERIALS = IFC_MATERIALS_RESIDENTIAL;

const FALLBACK_MAT = { c: 0xb6c0c8, label: 'Other', m: () => makeMat(0xb6c0c8) };

export class Bim3DMapLayer {
  constructor(options = {}) {
    this.id = options.id || 'plot-3d-bim-model-layer';
    this.type = 'custom';
    this.renderingMode = '3d';

    this.centroid = options.centroid || [73.85, 18.52]; // [lng, lat]
    this.altitude = options.altitude || 0;
    this.modelUrl = options.modelUrl || '/bim/out/P13d.obj';
    this.rotationRad = options.rotationRad || 0;
    this.targetHeight = options.targetHeight || null;
    this.plotBounds = options.plotBounds || null; // { widthM, heightM }
    this.propertyUse = options.propertyUse === 'commercial' ? 'commercial' : 'residential';

    this.structureOnly = false;
    this.glassMode = false;
    this.cutaway = false;
    this.hiddenLayers = new Set();

    this.camera = null;
    this.scene = null;
    this.renderer = null;
    this.map = null;
    this.buildingGroup = null;
    this.meshes = [];
    this.stats = { triangles: 0, elements: 0, size: [0, 0, 0] };
    this.scaleFactor = 1.0;
    this.scaleXZ = 1.0;
    this.scaleY = 1.0;
    this.isLoaded = false;
    this.onLoadCallbacks = [];
    this.sunHour = 12;
    this.sunSeason = 'equinox'; // 'equinox' | 'winter' | 'summer'
    this.sunLight = null;
    this.shadowMesh = null;
  }

  onAdd(map, gl) {
    this.map = map;
    this.camera = new THREE.Camera();
    this.scene = new THREE.Scene();

    // Natural outdoor architectural lighting matching BIM studio viewer
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8d9aa5, 1.85);
    this.scene.add(hemiLight);

    const sun = new THREE.DirectionalLight(0xfff6e8, 1.75);
    sun.position.set(80, 150, 80).normalize();
    this.scene.add(sun);
    this.sunLight = sun;

    const fill = new THREE.DirectionalLight(0xdce8ff, 0.75);
    fill.position.set(-80, 60, -80).normalize();
    this.scene.add(fill);

    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true
    });
    this.renderer.autoClear = false;

    // Load the 3D model
    this.loadModel(this.modelUrl);
  }

  async loadModel(url) {
    try {
      let resp;
      try {
        resp = await fetch(url);
        if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`);
      } catch (e) {
        if (url !== '/bim/out/P13d.obj') {
          console.warn(`[Bim3DMapLayer] Could not fetch ${url}, falling back to /bim/out/P13d.obj:`, e);
          resp = await fetch('/bim/out/P13d.obj');
        } else {
          throw e;
        }
      }
      const text = await resp.text();
      const obj = new OBJLoader().parse(text);

      if (this.buildingGroup) {
        this.scene.remove(this.buildingGroup);
      }

      this.meshes = [];
      let totalTris = 0;

      const palette = this.propertyUse === 'commercial' ? IFC_MATERIALS_COMMERCIAL : IFC_MATERIALS_RESIDENTIAL;
      obj.traverse((child) => {
        if (!child.isMesh) return;
        // Crucial: MapLibre custom layer uses Mercator projection matrix;
        // Three.js default frustum culling uses standard view-space sphere tests
        // which underflow with Mercator scale (10^-8) and discard visible geometry.
        child.frustumCulled = false;

        const spec = palette[child.name] || FALLBACK_MAT;
        const mat = spec.m();
        child.material = mat;
        child.userData.defaultMat = mat;
        child.userData.ifcClass = child.name;

        child.geometry.computeVertexNormals();
        const pos = child.geometry.getAttribute('position');
        if (pos) totalTris += Math.round(pos.count / 3);

        this.meshes.push(child);
      });

      // Calculate bounding box and center the model
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());

      // Center horizontally on centroid, base anchored on ground level (Y=0)
      obj.position.set(-center.x, -box.min.y, -center.z);

      const rootGroup = new THREE.Group();
      rootGroup.add(obj);
      this.scene.add(rootGroup);
      this.buildingGroup = rootGroup;
      this.modelBBox = box;
      this.modelSize = size;

      // Compute scale factors and apply to rootGroup
      this.computeScale(size);

      this.stats = {
        triangles: totalTris,
        elements: this.meshes.length,
        size: [size.x, size.y, size.z],
        layers: this.getLayersSummary()
      };
      this.isLoaded = true;

      this.applyDisplayFilters();
      this.updateShadowMesh();
      this.map?.triggerRepaint();

      this.onLoadCallbacks.forEach((cb) => cb(this.stats));
    } catch (err) {
      console.error('[Bim3DMapLayer] Error loading OBJ:', err);
    }
  }

  getLayersSummary() {
    const palette = this.propertyUse === 'commercial' ? IFC_MATERIALS_COMMERCIAL : IFC_MATERIALS_RESIDENTIAL;
    const seen = new Set(this.meshes.map(m => m.userData.ifcClass));
    const list = [];
    for (const [ifcClass, spec] of Object.entries(palette)) {
      if (this.meshes.length === 0 || seen.has(ifcClass)) {
        list.push({
          ifcClass,
          label: spec.label,
          color: `#${spec.c.toString(16).padStart(6, '0')}`,
          visible: !this.hiddenLayers.has(ifcClass),
        });
      }
    }
    return list;
  }

  setLayerVisibility(ifcClass, visible) {
    if (!ifcClass) return;
    if (visible) {
      this.hiddenLayers.delete(ifcClass);
    } else {
      this.hiddenLayers.add(ifcClass);
    }
    this.applyDisplayFilters();
    this.map?.triggerRepaint();
  }

  setAllLayersVisible(visible = true) {
    if (visible) {
      this.hiddenLayers.clear();
    } else {
      const palette = this.propertyUse === 'commercial' ? IFC_MATERIALS_COMMERCIAL : IFC_MATERIALS_RESIDENTIAL;
      Object.keys(palette).forEach(k => this.hiddenLayers.add(k));
    }
    this.applyDisplayFilters();
    this.map?.triggerRepaint();
  }

  addOnLoad(cb) {
    if (this.isLoaded) {
      cb(this.stats);
    } else {
      this.onLoadCallbacks.push(cb);
    }
  }

  computeScale(size) {
    if (!size || size.y <= 0) return;

    let sXZ = 1.0;
    if (this.plotBounds && this.plotBounds.widthM > 0 && this.plotBounds.heightM > 0) {
      const plotMax = Math.max(this.plotBounds.widthM, this.plotBounds.heightM);
      const plotMin = Math.min(this.plotBounds.widthM, this.plotBounds.heightM);
      const objMax = Math.max(size.x, size.z) || 1;
      const objMin = Math.min(size.x, size.z) || 1;
      sXZ = Math.min((plotMax * 1.04) / objMax, (plotMin * 1.04) / objMin);
    } else if (this.targetHeight && this.targetHeight > 0) {
      sXZ = this.targetHeight / size.y;
    }
    this.scaleXZ = Math.max(0.2, Math.min(sXZ, 3.0));

    let sY = this.scaleXZ;
    if (this.targetHeight && this.targetHeight > 0) {
      sY = this.targetHeight / size.y;
    }
    this.scaleY = Math.max(0.25, Math.min(sY, 5.0));
    this.scaleFactor = 1.0;

    if (this.buildingGroup) {
      this.buildingGroup.scale.set(this.scaleXZ, this.scaleY, this.scaleXZ);
    }
  }

  setPropertyUse(use) {
    const normalized = use === 'commercial' ? 'commercial' : 'residential';
    if (this.propertyUse === normalized) return;
    this.propertyUse = normalized;

    const palette = normalized === 'commercial' ? IFC_MATERIALS_COMMERCIAL : IFC_MATERIALS_RESIDENTIAL;
    for (const mesh of this.meshes) {
      const ifcClass = mesh.userData.ifcClass;
      const spec = palette[ifcClass] || FALLBACK_MAT;
      const mat = spec.m();
      mesh.userData.defaultMat = mat;
    }
    this.applyDisplayFilters();
    this.map?.triggerRepaint();
  }

  setTargetHeight(heightM) {
    this.targetHeight = heightM;
    if (this.modelSize && this.modelSize.y > 0) {
      this.computeScale(this.modelSize);
      this.updateShadowMesh();
      this.map?.triggerRepaint();
    }
  }

  setSunTime(hour, season = this.sunSeason) {
    this.sunHour = hour;
    this.sunSeason = season || 'equinox';
    const normHour = Math.max(6, Math.min(hour, 18));
    const angleRad = ((normHour - 6) / 12) * Math.PI;
    const seasonShift = this.sunSeason === 'winter' ? -0.35 : this.sunSeason === 'summer' ? 0.25 : 0;
    const elevation = Math.max(0.18, Math.sin(angleRad) + seasonShift * 0.25);
    const azimuth = Math.cos(angleRad);

    const sunX = azimuth * 120;
    const sunY = Math.max(25, elevation * 200);
    const declinationZ = this.sunSeason === 'winter' ? 75 : this.sunSeason === 'summer' ? -25 : 22;
    const sunZ = declinationZ + (normHour < 12 ? -1 : 1) * Math.sin(angleRad * 0.5) * 35;

    if (this.sunLight) {
      this.sunLight.position.set(sunX, sunY, sunZ).normalize();
      if (normHour <= 9) {
        this.sunLight.color.setHex(0xffdfb3);
        this.sunLight.intensity = 1.9;
      } else if (normHour >= 16) {
        this.sunLight.color.setHex(0xffaa5e);
        this.sunLight.intensity = 2.0;
      } else {
        this.sunLight.color.setHex(0xfff8ee);
        this.sunLight.intensity = 1.8;
      }
    }
    this.updateShadowMesh();
    this.map?.triggerRepaint();
  }

  updateShadowMesh() {
    if (!this.modelSize || !this.buildingGroup) return;
    if (this.shadowMesh) {
      this.scene.remove(this.shadowMesh);
      this.shadowMesh = null;
    }

    const normHour = this.sunHour || 12;
    const season = this.sunSeason || 'equinox';
    const angleRad = ((normHour - 6) / 12) * Math.PI;
    const seasonFactor = season === 'winter' ? 1.55 : season === 'summer' ? 0.58 : 1.0;
    const elevation = Math.max(0.20, Math.sin(angleRad) * (season === 'winter' ? 0.72 : season === 'summer' ? 1.08 : 0.92));
    const azimuth = Math.cos(angleRad);

    const actualHeightM = this.modelSize.y * (this.scaleY || 1.0);
    const shadowLen = ((actualHeightM * 0.85) / Math.tan(Math.asin(Math.min(0.95, elevation)))) * seasonFactor;
    const dx = -azimuth * Math.min(shadowLen, 110);
    const southBias = season === 'winter' ? -Math.min(55, shadowLen * 0.65) : season === 'summer' ? Math.min(22, shadowLen * 0.25) : -Math.min(24, shadowLen * 0.3);
    const dz = southBias + (normHour < 12 ? 1 : -1) * (1 - Math.min(0.95, elevation)) * 18;

    const bw = this.modelSize.x * (this.scaleXZ || 1.0) * 0.88;
    const bd = this.modelSize.z * (this.scaleXZ || 1.0) * 0.88;

    const shadowGeo = new THREE.BufferGeometry();
    const p1 = [-bw / 2, 0.12, -bd / 2];
    const p2 = [bw / 2, 0.12, -bd / 2];
    const p3 = [bw / 2 + dx, 0.12, bd / 2 + dz];
    const p4 = [-bw / 2 + dx, 0.12, bd / 2 + dz];

    const verts = new Float32Array([
      p1[0], p1[1], p1[2],  p2[0], p2[1], p2[2],  p3[0], p3[1], p3[2],
      p1[0], p1[1], p1[2],  p3[0], p3[1], p3[2],  p4[0], p4[1], p4[2],
    ]);
    shadowGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    shadowGeo.computeVertexNormals();

    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x080c14,
      transparent: true,
      opacity: season === 'winter' ? 0.42 : 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide
    });

    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.frustumCulled = false;
    this.scene.add(this.shadowMesh);
  }

  setCentroid(lngLat) {
    this.centroid = lngLat;
    this.map?.triggerRepaint();
  }

  setRotation(rad) {
    this.rotationRad = rad;
    this.map?.triggerRepaint();
  }

  setStructureOnly(active) {
    this.structureOnly = active;
    this.applyDisplayFilters();
    this.map?.triggerRepaint();
  }

  setGlassMode(active) {
    this.glassMode = active;
    this.applyDisplayFilters();
    this.map?.triggerRepaint();
  }

  setCutaway(active) {
    this.cutaway = active;
    this.applyDisplayFilters();
    this.map?.triggerRepaint();
  }

  applyDisplayFilters() {
    if (!this.modelBBox) return;
    const cutY = this.modelSize.y * (this.scaleY || 1.0) * 0.55;
    if (this.cutaway) {
      if (!this._cutPlane) this._cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), cutY);
      this._cutPlane.constant = cutY;
    }

    for (const mesh of this.meshes) {
      const ifcClass = mesh.userData.ifcClass;
      let visible = !this.hiddenLayers.has(ifcClass);

      if (this.structureOnly && !STRUCTURAL_CLASSES.has(ifcClass)) {
        visible = false;
      }
      mesh.visible = visible;

      if (!visible) continue;

      let targetMat = mesh.userData.defaultMat;
      if (this.glassMode && (ifcClass === 'IfcWall' || ifcClass === 'IfcRailing')) {
        if (!mesh.userData.glassMat) {
          mesh.userData.glassMat = makeMat(0xc8d6e5, {
            transparent: true,
            opacity: 0.28,
            depthWrite: false
          });
        }
        targetMat = mesh.userData.glassMat;
      }

      if (this.cutaway) {
        if (!targetMat._cutawayClone) {
          targetMat._cutawayClone = targetMat.clone();
        }
        targetMat._cutawayClone.clippingPlanes = [this._cutPlane];
        mesh.material = targetMat._cutawayClone;
      } else {
        mesh.material = targetMat;
      }
    }

    if (this.renderer) {
      this.renderer.localClippingEnabled = this.cutaway;
    }
  }

  render(gl, matrixOrOptions) {
    if (!this.centroid || !this.buildingGroup) return;

    // Support both MapLibre v5+ CustomRenderMethodInput object and legacy flat matrix array
    const matrixArray =
      (Array.isArray(matrixOrOptions) || ArrayBuffer.isView(matrixOrOptions))
        ? matrixOrOptions
        : (matrixOrOptions?.defaultProjectionData?.mainMatrix ||
           matrixOrOptions?.modelViewProjectionMatrix);
    if (!matrixArray) return;

    // Geographic to WebGL Mercator coordinate transformation
    const mercator = maplibregl.MercatorCoordinate.fromLngLat(
      this.centroid,
      this.altitude || 0
    );

    const mScale = mercator.meterInMercatorCoordinateUnits() * (this.scaleFactor || 1.0);

    // Three.js transformation matrix (rotationY turns around vertical UP axis)
    const m = new THREE.Matrix4().fromArray(matrixArray);
    const l = new THREE.Matrix4()
      .makeTranslation(mercator.x, mercator.y, mercator.z)
      .scale(new THREE.Vector3(mScale, -mScale, mScale));

    const rotationX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const rotationY = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 1, 0), this.rotationRad || 0);
    const mRotation = new THREE.Matrix4().multiplyMatrices(rotationX, rotationY);

    this.camera.projectionMatrix = m.multiply(l).multiply(mRotation);
    if (this.camera.projectionMatrixInverse) {
      this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    }

    if (gl && gl.enable) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
    }

    if (typeof this.renderer.resetState === 'function') {
      this.renderer.resetState();
    } else if (this.renderer.state && typeof this.renderer.state.reset === 'function') {
      this.renderer.state.reset();
    }
    this.renderer.render(this.scene, this.camera);
  }

  onRemove() {
    for (const mesh of this.meshes || []) {
      mesh.geometry?.dispose?.();
      mesh.userData?.defaultMat?._cutawayClone?.dispose?.();
      mesh.userData?.defaultMat?.dispose?.();
      mesh.userData?.glassMat?._cutawayClone?.dispose?.();
      mesh.userData?.glassMat?.dispose?.();
    }
    this.meshes = [];
    if (this.shadowMesh) {
      this.shadowMesh.geometry?.dispose?.();
      this.shadowMesh.material?.dispose?.();
    }
    if (this.buildingGroup && this.scene) {
      this.scene.remove(this.buildingGroup);
    }
    if (this.shadowMesh && this.scene) {
      this.scene.remove(this.shadowMesh);
    }
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
