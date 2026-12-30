// Phase 3 Castle & Buildings props upgrade:
//   - Replaces primitive breakable barrels & crates with real CC0 Poly Haven GLTF models
//     (wine_barrel_01, wooden_crate_01) while keeping exact breakable hitboxes, HP & shatter physics.
//   - Adds weathered medieval courtyard dressing (ceramic_pot, brass_pot_01, and two flanking
//     gothic_statue plinths scaled by low/balanced/high quality preset).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeInkMaterial, INK } from './render.js';

function prepTex(tex, aniso = 4) {
  if (!tex) return null;
  tex.colorSpace = THREE.NoColorSpace; // InkRenderer reads sRGB bytes directly
  tex.anisotropy = aniso;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Convert a loaded GLTF root into a bottom-centered, InkRenderer-compatible group scaled to targetH
function buildNormalizedModel(gltf, targetH, opts = {}) {
  const src = gltf.scene;
  src.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(src);
  const sz = new THREE.Vector3(); bb.getSize(sz);
  const center = new THREE.Vector3(); bb.getCenter(center);
  const s = targetH / Math.max(0.01, sz.y);

  const root = new THREE.Group();
  src.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const mat = makeInkMaterial({
      albedo: prepTex(m.map, 4),
      normalMap: prepTex(m.normalMap, 2),
      roughnessMap: prepTex(m.roughnessMap, 2),
      shirtTint: false,
      noCut: true,
      normStr: opts.normStr ?? 0.92,
      ink: opts.ink ?? INK.BLUE,
      side: m.side ?? THREE.FrontSide,
    });
    const clone = new THREE.Mesh(o.geometry, mat);
    clone.applyMatrix4(o.matrixWorld);
    clone.position.x -= center.x;
    clone.position.y -= bb.min.y;
    clone.position.z -= center.z;
    clone.userData.noShadow = !!opts.noShadow;
    clone.userData.staticShadow = !opts.noShadow && !!opts.staticShadow;
    root.add(clone);
  });
  root.scale.setScalar(s);
  return root;
}

const COUNTS = {
  low:      { pots: 4, brass: 1, statues: 0 },
  balanced: { pots: 8, brass: 3, statues: 2 },
  high:     { pots: 12, brass: 4, statues: 2 },
};

export class CastleProps {
  constructor(scene, level, preset = 'balanced') {
    this.scene = scene;
    this.level = level;
    this.preset = COUNTS[preset] ? preset : 'balanced';
    this.ready = false;
    this.group = new THREE.Group();
    this.group.name = 'castle_props_p3';
    this.scene.add(this.group);
    this._models = {};
    this._pots = [];
    this._brass = [];
    this._statues = [];
    this.stats = { upgradedBarrels: 0, upgradedCrates: 0, pots: 0, brass: 0, statues: 0, gltfLoaded: [] };
    this._load().catch((e) => console.warn('CastleProps load error', e));
  }

  async _load() {
    const tl = new GLTFLoader();
    const loadOne = (slug) => tl.loadAsync(`./assets/models/${slug}/${slug}.gltf`).catch((e) => { console.warn(slug, 'failed', e); return null; });
    const [barrelG, crateG, potG, brassG, statueG] = await Promise.all([
      loadOne('wine_barrel_01'),
      loadOne('wooden_crate_01'),
      loadOne('ceramic_pot'),
      loadOne('brass_pot_01'),
      loadOne('gothic_statue'),
    ]);
    if (barrelG) { this._models.barrel = barrelG; this.stats.gltfLoaded.push('wine_barrel_01'); }
    if (crateG)  { this._models.crate  = crateG;  this.stats.gltfLoaded.push('wooden_crate_01'); }
    if (potG)    { this._models.pot    = potG;    this.stats.gltfLoaded.push('ceramic_pot'); }
    if (brassG)  { this._models.brass  = brassG;  this.stats.gltfLoaded.push('brass_pot_01'); }
    if (statueG) { this._models.statue = statueG; this.stats.gltfLoaded.push('gothic_statue'); }

    this.applyToLevel(this.level, true);
    this.setQuality(this.preset);
    this.ready = true;
  }

  applyToLevel(level, isCastle = true) {
    this.level = level;
    // Clear previous courtyard decorative props
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this._pots.length = 0; this._brass.length = 0; this._statues.length = 0;
    this.stats.upgradedBarrels = 0; this.stats.upgradedCrates = 0;
    if (!isCastle || !level) return;

    // 1. Upgrade live breakable barrels & crates in-place (exact same hitbox, HP & shatter behavior!)
    for (const br of (level.breakables || [])) {
      if (!br.alive || !br.group || br.group.userData.p3Upgraded) continue;
      if (br.kind === 'barrel' && this._models.barrel) {
        br.group.clear();
        const m = buildNormalizedModel(this._models.barrel, 1.18, { noShadow: false, staticShadow: false, normStr: 0.95 });
        m.rotation.y = (br.id * 1.37) % (Math.PI * 2);
        br.group.add(m);
        br.group.userData.p3Upgraded = true;
        this.stats.upgradedBarrels++;
      } else if (br.kind === 'crate' && this._models.crate) {
        br.group.clear();
        const m = buildNormalizedModel(this._models.crate, 1.08, { noShadow: false, staticShadow: false, normStr: 0.95 });
        m.rotation.y = ((br.id * 0.85) % 0.4) - 0.2;
        br.group.add(m);
        br.group.userData.p3Upgraded = true;
        this.stats.upgradedCrates++;
      }
    }

    // 2. Weathered medieval ceramic pots flanking well, stalls & walls (non-blocking clutter)
    if (this._models.pot) {
      const potSpots = [
        [1.75, 0, 32.7, 0.72], [-1.7, 0, 31.4, 0.62], [1.95, 0, 31.8, 0.50],
        [-10.95, 0, 45.4, 0.78], [10.95, 0, 45.4, 0.74], [-5.05, 0, 45.2, 0.58], [5.05, 0, 45.2, 0.66],
        [-15.8, 0, 36.2, 0.72], [12.0, 0, 34.4, 0.68], [-22.4, 0, 22.8, 0.75], [22.4, 0, 22.8, 0.70],
        [-9.2, 0, 39.2, 0.60],
      ];
      potSpots.forEach(([x, y, z, h], i) => {
        const m = buildNormalizedModel(this._models.pot, h, { noShadow: true, normStr: 0.9 });
        m.position.set(x, y, z);
        m.rotation.y = i * 1.45;
        this.group.add(m);
        this._pots.push(m);
      });
    }

    // 3. Gleaming brass vessels on the market stall counters & well rim
    if (this._models.brass) {
      const brassSpots = [
        [-8.6, 0.9, 45.9, 0.48], [8.5, 0.9, 45.9, 0.52], [-7.2, 0.9, 46.2, 0.36], [0.85, 1.0, 32.7, 0.42],
      ];
      brassSpots.forEach(([x, y, z, h], i) => {
        const m = buildNormalizedModel(this._models.brass, h, { noShadow: true, normStr: 0.9, ink: INK.GOLD });
        m.position.set(x, y, z);
        m.rotation.y = i * 1.1;
        this.group.add(m);
        this._brass.push(m);
      });
    }

    // 4. Two flanking gothic stone statues on carved masonry plinths facing the courtyard approach
    if (this._models.statue) {
      const plinthMat = makeInkMaterial({ ink: INK.BLUE, noCut: true });
      const capMat = makeInkMaterial({ ink: INK.STEEL, noCut: true });
      for (const [x, z, yaw] of [[-4.5, 25.0, 0.35], [4.5, 25.0, -0.35]]) {
        const sg = new THREE.Group();
        sg.position.set(x, 0, z);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 1.45), plinthMat);
        plinth.position.y = 0.475; plinth.userData.staticShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 1.65), plinthMat);
        cap.position.y = 1.02; cap.userData.staticShadow = true;
        const trim = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 1.55), capMat);
        trim.position.y = 0.04; trim.userData.noShadow = true;
        const st = buildNormalizedModel(this._models.statue, 2.35, { staticShadow: true, normStr: 1.0 });
        st.position.y = 1.09;
        st.rotation.y = yaw;
        sg.add(plinth, cap, trim, st);
        this.group.add(sg);
        this._statues.push(sg);
      }
    }

    this.setQuality(this.preset);
  }

  setQuality(preset = 'balanced') {
    const p = COUNTS[preset] ? preset : 'balanced';
    this.preset = p;
    const c = COUNTS[p];
    this._pots.forEach((m, i) => { m.visible = i < c.pots; });
    this._brass.forEach((m, i) => { m.visible = i < c.brass; });
    this._statues.forEach((m, i) => { m.visible = i < c.statues; });
    this.stats.pots = Math.min(this._pots.length, c.pots);
    this.stats.brass = Math.min(this._brass.length, c.brass);
    this.stats.statues = Math.min(this._statues.length, c.statues);
  }
}
