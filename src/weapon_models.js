// Phase 6 detailed CC0 1.0 first-person weapon GLB loader & attacher (Mint.gg + Grab3D).
// Each model is decimated for mobile (3.2k-6.1k tris) with embedded 512x512 JPEG PBR maps
// (albedo, normal, metallic-roughness) totaling 2.00 MB across all 7 weapons.
// Renders in the deferred renderer's first-person layer (view: true -> r = 2.0) so weapons
// stay crisp, lit by the HDRI/sun, and never clip into world geometry or shadows.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeInkMaterial } from './render.js';

const BASE = './assets/models/weapons/';
const WEAPON_FILES = {
  dragon_head: 'dragon_head.glb',
  magic_staff: 'magic_staff.glb',
  runeblade: 'runeblade.glb',
  laser_blaster: 'laser_blaster.glb',
  war_hammer: 'war_hammer.glb',
  scythe: 'scythe.glb',
  recurve_bow: 'recurve_bow.glb',
};

export const weaponAssets = {
  ready: false,
  loadedCount: 0,
  promise: null,
  models: {}, // key -> { template, size, min, max, mat }
};

const _waiters = [];

export function loadWeaponModels() {
  if (weaponAssets.promise) return weaponAssets.promise;
  const loader = new GLTFLoader();
  weaponAssets.promise = Promise.all(
    Object.entries(WEAPON_FILES).map(async ([key, file]) => {
      try {
        const gltf = await loader.loadAsync(BASE + file);
        const scene = gltf.scene;
        let albedo = null, normal = null, rough = null;
        scene.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = false;
          o.userData.noShadow = true;
          const m = o.material;
          if (m) {
            if (m.map) { m.map.colorSpace = THREE.NoColorSpace; albedo = albedo || m.map; }
            if (m.normalMap) { m.normalMap.colorSpace = THREE.NoColorSpace; normal = normal || m.normalMap; }
            if (m.roughnessMap) { m.roughnessMap.colorSpace = THREE.NoColorSpace; rough = rough || m.roughnessMap; }
          }
        });
        const inkMat = albedo
          ? makeInkMaterial({
              view: true,
              albedo,
              normalMap: normal || albedo,
              roughnessMap: rough || null,
              shirtTint: false,
              noCut: true,
              normStr: 0.9,
            })
          : null;
        if (inkMat) {
          scene.traverse((o) => {
            if (o.isMesh) o.material = inkMat;
          });
        }
        scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        weaponAssets.models[key] = { template: scene, size, center, min: box.min.clone(), max: box.max.clone(), mat: inkMat };
        weaponAssets.loadedCount++;
      } catch (err) {
        console.warn(`Weapon GLB ${file} failed to load`, err);
      }
    })
  ).then(() => {
    weaponAssets.ready = weaponAssets.loadedCount > 0;
    while (_waiters.length) {
      const fn = _waiters.shift();
      try { fn(); } catch (err) { console.warn('weapon waiter error', err); }
    }
  });
  return weaponAssets.promise;
}

export function hasWeaponModel(key) {
  return !!weaponAssets.models[key];
}

// Attaches a normalized GLB clone to `parent` once loaded (immediately if ready, else async).
// opts: { targetLen, pos:[x,y,z], rot:[x,y,z], hide:[Mesh/Obj...], onAttach(holder, entry) }
export function attachWeaponGlb(key, parent, opts = {}) {
  const mount = () => {
    const entry = weaponAssets.models[key];
    if (!entry || !parent) return null;
    const clone = entry.template.clone(true);
    const holder = new THREE.Group();
    holder.name = `glb_${key}`;
    holder.userData.noShadow = true;

    const maxDim = Math.max(entry.size.x, entry.size.y, entry.size.z, 1e-4);
    const s = (opts.targetLen ?? 1.0) / maxDim;
    clone.scale.setScalar(s);
    if (opts.center !== false) {
      clone.position.set(-entry.center.x * s, -entry.center.y * s, -entry.center.z * s);
    }
    holder.add(clone);
    if (opts.rot) holder.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts.pos) holder.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    parent.add(holder);

    if (opts.hide) {
      for (const o of opts.hide) {
        if (o && o !== holder) o.visible = false;
      }
    }
    if (opts.onAttach) opts.onAttach(holder, entry);
    return holder;
  };

  if (weaponAssets.models[key]) return mount();
  _waiters.push(() => { if (!parent.userData[`_glb_${key}_done`]) { parent.userData[`_glb_${key}_done`] = true; mount(); } });
  return null;
}
