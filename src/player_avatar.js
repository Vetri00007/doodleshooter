// Phase 4 realistic rigged player character built from hero_vanguard.glb
// (Mixamo Vanguard armored human, 1.83 m, real adult proportions, embedded albedo + normal PBR maps,
// native Idle / Walk / Run clips) with a bone-anchored flowing cloth cape and root-relative
// combat pose overlays (melee strike, ranged recoil, block guard, airborne flight, Enmaten Domain seal, death).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { makeInkMaterial, INK } from './render.js';
import { clamp, damp } from './util.js';
import { attachWeaponGlb } from './weapon_models.js';

const VIKING_URL = './assets/models/mjolnir/hero_viking.glb';
const HERO_URL = './assets/models/player/hero_vanguard.glb';

export const heroAsset = {
  ready: false,
  failed: false,
  isViking: false,
  promise: null,
  template: null,
  clips: null,
  height: 1.844,
  albedo: null,
  normal: null,
  rough: null,
  visorAlbedo: null,
  visorNormal: null,
};

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _rq = new THREE.Quaternion();
const _ax = new THREE.Vector3();

// Apply a rotation around an axis defined in hero root space, independent of bone rest orientation
function rotateBoneRoot(bone, root, axisX, axisY, axisZ, angle) {
  if (!bone || Math.abs(angle) < 1e-4) return;
  _ax.set(axisX, axisY, axisZ).normalize();
  root.getWorldQuaternion(_rq);
  _ax.applyQuaternion(_rq);
  _q.setFromAxisAngle(_ax, angle);
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_pq);
    _pq.invert();
    // Apply delta in world space: qNewWorld = _q * qOldWorld => qNewLocal = inv(parentW) * _q * parentW * qOldLocal
    bone.getWorldQuaternion(_rq); // reuse _rq for old world
    _rq.premultiply(_q);
    _rq.premultiply(_pq);
    bone.quaternion.copy(_rq);
  } else {
    bone.quaternion.premultiply(_q);
  }
  bone.updateMatrixWorld(true);
}

export function loadHeroAvatar() {
  if (heroAsset.promise) return heroAsset.promise;
  heroAsset.promise = (async () => {
    const loader = new GLTFLoader();
    let gltf = null;
    try {
      gltf = await loader.loadAsync(VIKING_URL);
      heroAsset.isViking = true;
    } catch (e) {
      console.warn('hero_viking.glb failed to load; falling back to hero_vanguard.glb', e);
      try {
        gltf = await loader.loadAsync(HERO_URL);
        heroAsset.isViking = false;
      } catch (e2) {
        console.warn('hero_vanguard.glb failed to load; using fallback humanoid', e2);
        heroAsset.failed = true;
        return;
      }
    }
    const scene = gltf.scene;
    let bodyMap = null, bodyNorm = null, bodyRough = null, visorMap = null, visorNorm = null;

    scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (!m) return;
      if (m.map) m.map.colorSpace = THREE.NoColorSpace;
      if (m.normalMap) m.normalMap.colorSpace = THREE.NoColorSpace;
      if (m.roughnessMap) m.roughnessMap.colorSpace = THREE.NoColorSpace;
      if (/visor/i.test(o.name) || /visor/i.test(m.name)) {
        visorMap = m.map || visorMap;
        visorNorm = m.normalMap || visorNorm;
      } else {
        bodyMap = m.map || bodyMap;
        bodyNorm = m.normalMap || bodyNorm;
        bodyRough = m.roughnessMap || bodyRough;
      }
    });

    const clips = {};
    for (const c of (gltf.animations || [])) {
      const key = c.name.toLowerCase();
      if (key.includes('idle')) clips.idle = c;
      else if (key.includes('walk')) clips.walk = c;
      else if (key.includes('run')) clips.run = c;
      else if (key.includes('tpose')) clips.tpose = c;
    }

    // Compute native height standing upright
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const h = box.max.y - box.min.y;
    if (h > 0.5 && h < 4.0) heroAsset.height = h;
    heroAsset.minY = box.min.y;

    heroAsset.template = scene;
    heroAsset.clips = clips;
    heroAsset.albedo = bodyMap;
    heroAsset.normal = bodyNorm || bodyMap;
    heroAsset.rough = bodyRough || null;
    heroAsset.visorAlbedo = visorMap || bodyMap;
    heroAsset.visorNormal = visorNorm || bodyNorm || bodyMap;
    heroAsset.ready = true;
  })();
  return heroAsset.promise;
}

// Attaches a tapered flowing cloth cape in root space anchored behind Spine2/Spine02 shoulders
function attachCape(root, B, opts = {}) {
  if (opts.cape === false || (heroAsset.isViking && opts.cape == null)) return null;
  const cloth = makeInkMaterial({
    ink: opts.capeInk ?? INK.RED,
    side: THREE.DoubleSide,
    noCut: true,
    noTex: true,
  });

  // Compute shoulder anchor in root space (always upright, -Z behind hero when hero faces +Z)
  root.updateMatrixWorld(true);
  const spine = B.Spine2 || B.Spine02 || B.Spine1 || B.Spine01 || B.Spine;
  if (!spine) return null;
  const wPos = new THREE.Vector3();
  spine.getWorldPosition(wPos);
  const rPos = root.worldToLocal(wPos.clone());

  const capePivot = new THREE.Group();
  capePivot.position.set(rPos.x, rPos.y + 0.14, rPos.z - 0.185);

  const w = 0.44, len = 1.02;
  const capeGeo = new THREE.PlaneGeometry(w, len, 5, 10);
  capeGeo.translate(0, -len * 0.5, 0);
  const cp = capeGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const y = -cp.getY(i) / len;
    const x = cp.getX(i);
    cp.setX(i, x * (0.78 + 0.46 * y));
    cp.setZ(i, -0.05 - 0.16 * y * y + Math.cos(x * 8) * 0.018 * y);
  }
  capeGeo.computeVertexNormals();
  const capeMesh = new THREE.Mesh(capeGeo, cloth);
  capeMesh.frustumCulled = false;
  capePivot.add(capeMesh);
  root.add(capePivot);
  return { pivot: capePivot, mat: cloth, basePos: capePivot.position.clone() };
}

export function buildArmoredHero(opts = {}) {
  const A = heroAsset;
  if (!A.ready || !A.template) return null;

  const targetH = opts.height ?? 1.86;
  const s = targetH / A.height;
  const model = skeletonClone(A.template);

  // Subtle team tint via cape & visor accent; armor body stays authentic PBR battle-worn plate
  const bodyMat = makeInkMaterial({
    ink: INK.STEEL,
    albedo: A.albedo,
    normalMap: A.normal,
    roughnessMap: A.rough || null,
    shirtTint: false,
    normStr: 1.0,
    noCut: true,
  });
  const visorMat = makeInkMaterial({
    ink: INK.BLACK,
    albedo: A.visorAlbedo,
    normalMap: A.visorNormal,
    shirtTint: false,
    normStr: 0.7,
    noCut: true,
  });

  model.traverse((o) => {
    if (o.isMesh) {
      o.material = /visor/i.test(o.name) ? visorMat : bodyMat;
      o.frustumCulled = false;
    }
  });

  // Grab3D hero_viking faces +Z natively; Mixamo Soldier.glb faces -Z natively
  const holder = new THREE.Group();
  holder.rotation.y = A.isViking ? 0 : Math.PI;
  model.scale.setScalar(s);
  model.position.y = -(A.minY || 0) * s;
  holder.add(model);

  const root = new THREE.Group();
  root.add(holder);

  const B = {};
  model.traverse((o) => {
    if (o.isBone) B[o.name.replace(/^mixamorig:?/, '')] = o;
  });

  // Hit anchors matching RemotePlayer HIT list
  const parts = {};
  const anchor = (key, bone, child, f) => {
    if (!bone) return;
    const o = new THREE.Object3D();
    if (child) o.position.copy(child.position).multiplyScalar(f);
    bone.add(o);
    parts[key] = o;
  };
  anchor('head', B.Head, B.HeadTop_End, 0.45);
  anchor('torso', B.Spine1, B.Spine2, 0.5);
  anchor('hips', B.Hips, null, 0);
  for (const [sd, S] of [['L', 'Left'], ['R', 'Right']]) {
    anchor('arm' + sd, B[S + 'Arm'], B[S + 'ForeArm'], 0.5);
    anchor('fore' + sd, B[S + 'ForeArm'], B[S + 'Hand'], 0.5);
    anchor('leg' + sd, B[S + 'UpLeg'], B[S + 'Leg'], 0.5);
    anchor('shin' + sd, B[S + 'Leg'], B[S + 'Foot'], 0.5);
  }

  // Right-hand weapon socket normalized to real meters via bone world scale
  const handSlot = new THREE.Group();
  if (B.RightHand) {
    root.updateMatrixWorld(true);
    const ws = new THREE.Vector3(1, 1, 1);
    B.RightHand.getWorldScale(ws);
    handSlot.scale.set(1 / Math.max(ws.x, 1e-4), 1 / Math.max(ws.y, 1e-4), 1 / Math.max(ws.z, 1e-4));
    B.RightHand.add(handSlot);
    if (A.isViking) {
      attachWeaponGlb('war_hammer', handSlot, {
        targetLen: 0.92,
        pos: [0.02, 0.08, 0.02],
        rot: [Math.PI * 0.5, 0, Math.PI * 0.15],
      });
    }
  }

  const mixer = new THREE.AnimationMixer(model);
  const act = {}, wt = {};
  for (const k in A.clips) {
    const a = mixer.clipAction(A.clips[k]);
    a.enabled = true;
    a.setEffectiveWeight(k === 'idle' ? 1 : 0);
    if (k === 'idle') a.play();
    act[k] = a;
    wt[k] = k === 'idle' ? 1 : 0;
  }

  // Initialize one frame so bone world positions are exact before cape placement
  mixer.update(0.016);
  const capeObj = attachCape(root, B, opts);
  const steelMat = makeInkMaterial({ ink: INK.STEEL, noCut: true });

  // Capture rest quaternions for rigs lacking a native idle clip (e.g. hero_viking.glb)
  const restQ = {};
  for (const k in B) restQ[k] = B[k].quaternion.clone();

  return {
    root, holder, model, mat: bodyMat, visorMat, B, restQ, parts, handSlot,
    armor: { steel: steelMat, cloth: capeObj ? capeObj.mat : null },
    cape: capeObj ? capeObj.pivot : null,
    capeBase: capeObj ? capeObj.basePos : null,
    mixer, act, wt,
    over: null, overT: 0, overLen: 0,
    blkW: 0, airW: 0, castW: 0, deadW: 0, capeT: 0, idleT: 0,
    isHeroRig: true,
    isViking: !!A.isViking,
  };
}

export function triggerHeroAction(hero, name, speed = 1.15) {
  if (!hero || !hero.isHeroRig) return;
  hero.over = name;
  hero.overT = 0;
  hero.overLen = (name === 'punch' || name === 'kick' ? 0.55 : name === 'recoil' ? 0.28 : 0.9) / Math.max(0.25, speed);
}

// Smooth MoCap locomotion (native Idle/Walk/Run) + root-space damped combat pose overlays
export function updateHeroAnim(hero, dt, st = {}) {
  if (!hero || !hero.isHeroRig) return;
  const A = hero.act;
  const vx = st.vx ?? 0, vz = st.vz ?? 0;
  const sp = st.speed != null ? st.speed : Math.hypot(vx, vz);

  // 1. Native GLB locomotion weights (Idle -> Walk -> Run)
  const wWalk = st.dead ? 0 : clamp((sp - 0.15) / 1.4, 0, 1) * (1 - clamp((sp - 3.0) / 1.6, 0, 1));
  const wRun  = st.dead ? 0 : clamp((sp - 3.0) / 1.6, 0, 1);
  const wIdle = clamp(1 - wWalk - wRun, 0, 1);
  const tg = { idle: wIdle, walk: wWalk, run: wRun };

  for (const k in A) {
    const t = tg[k] || 0;
    let w = hero.wt[k] ?? 0;
    w += (t - w) * (1 - Math.exp(-10 * dt));
    if (t === 0 && w < 0.005) w = 0;
    hero.wt[k] = w;
    const a = A[k];
    if (w > 0) {
      if (!a.isRunning()) a.play();
      a.setEffectiveWeight(w);
      if (k === 'walk') a.timeScale = clamp(sp / 1.7, 0.65, 1.65);
      else if (k === 'run') a.timeScale = clamp(sp / 4.2, 0.75, 1.55);
      else a.timeScale = 1;
    } else if (a.isRunning()) {
      a.stop();
    }
  }

  if (!A.idle && hero.restQ && wIdle > 0.005) {
    for (const k in hero.B) {
      if (hero.restQ[k]) hero.B[k].quaternion.slerp(hero.restQ[k], wIdle);
    }
    hero.root.updateMatrixWorld(true);
  }

  hero.mixer.update(dt);
  hero.root.updateMatrixWorld(true);

  // 2. Smooth pose overlay blend weights
  hero.blkW = damp(hero.blkW, st.blocking && !st.dead ? 1 : 0, 12, dt);
  hero.airW = damp(hero.airW, st.airborne && !st.dead ? 1 : 0, 10, dt);
  hero.castW = damp(hero.castW, st.casting && !st.dead ? 1 : 0, 10, dt);
  hero.deadW = damp(hero.deadW, st.dead ? 1 : 0, 6, dt);

  const B = hero.B, R = hero.root;

  // Procedural relaxed combat-idle stance when GLB has no native idle clip (avoids wide A-pose)
  if (!A.idle && wIdle > 0.01 && !st.dead) {
    hero.idleT = (hero.idleT || 0) + dt;
    const breath = Math.sin(hero.idleT * 2.1);
    const sp1 = B.Spine1 || B.Spine01;
    const sp2 = B.Spine2 || B.Spine02;
    rotateBoneRoot(sp1, R, 1, 0, 0, (0.03 + 0.015 * breath) * wIdle);
    rotateBoneRoot(sp2, R, 1, 0, 0, (-0.02 + 0.012 * breath) * wIdle);
    rotateBoneRoot(B.LeftArm, R, 0, 0, 1, (-0.54 - 0.02 * breath) * wIdle);
    rotateBoneRoot(B.RightArm, R, 0, 0, 1, (0.54 + 0.02 * breath) * wIdle);
    rotateBoneRoot(B.LeftArm, R, 1, 0, 0, -0.08 * wIdle);
    rotateBoneRoot(B.RightArm, R, 1, 0, 0, -0.14 * wIdle);
    rotateBoneRoot(B.LeftForeArm, R, 1, 0, 0, -0.34 * wIdle);
    rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.44 * wIdle);
    rotateBoneRoot(B.Head, R, 1, 0, 0, -0.02 * breath * wIdle);
  }

  // Melee / Recoil one-shot overlay (hero faces +Z in root space; +X = hero's left side, +Y = up)
  if (hero.over && !st.dead) {
    hero.overT += dt;
    const u = clamp(hero.overT / Math.max(0.05, hero.overLen), 0, 1);
    const pulse = Math.sin(u * Math.PI);
    if (hero.over === 'punch' || hero.over === 'kick') {
      // Wind up, explosive forward right-arm strike, recover
      const swing = Math.sin(clamp((u - 0.12) / 0.62, 0, 1) * Math.PI);
      rotateBoneRoot(B.Spine1, R, 0, 1, 0, 0.34 * swing - 0.18 * pulse * (1 - u));
      rotateBoneRoot(B.Spine1, R, 1, 0, 0, 0.12 * swing);
      rotateBoneRoot(B.RightArm, R, 1, 0, 0, -1.32 * swing);
      rotateBoneRoot(B.RightArm, R, 0, 0, 1, 0.18 * swing);
      rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.35 * swing);
      rotateBoneRoot(B.RightForeArm, R, 0, 1, 0, 0.32 * swing);
      rotateBoneRoot(B.LeftArm, R, 1, 0, 0, 0.28 * swing);
      rotateBoneRoot(B.LeftForeArm, R, 1, 0, 0, -0.52 * swing);
    } else if (hero.over === 'recoil') {
      rotateBoneRoot(B.Spine2, R, 1, 0, 0, -0.12 * pulse);
      rotateBoneRoot(B.RightArm, R, 1, 0, 0, -0.95 * pulse);
      rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.22 * pulse);
    }
    if (u >= 1) hero.over = null;
  }

  // Block guard stance (arms raised forward-inward across chest)
  if (hero.blkW > 0.01) {
    const b = hero.blkW;
    rotateBoneRoot(B.Spine1, R, 1, 0, 0, 0.08 * b);
    rotateBoneRoot(B.LeftArm, R, 1, 0, 0, -0.92 * b);
    rotateBoneRoot(B.LeftForeArm, R, 1, 0, 0, -0.45 * b);
    rotateBoneRoot(B.LeftForeArm, R, 0, 1, 0, -0.72 * b);
    rotateBoneRoot(B.RightArm, R, 1, 0, 0, -1.02 * b);
    rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.48 * b);
    rotateBoneRoot(B.RightForeArm, R, 0, 1, 0, 0.78 * b);
  }

  // Airborne / flight tuck
  if (hero.airW > 0.01) {
    const a = hero.airW;
    rotateBoneRoot(B.Spine, R, 1, 0, 0, 0.20 * a);
    rotateBoneRoot(B.LeftUpLeg, R, 1, 0, 0, -0.32 * a);
    rotateBoneRoot(B.LeftLeg, R, 1, 0, 0, 0.50 * a);
    rotateBoneRoot(B.RightUpLeg, R, 1, 0, 0, 0.16 * a);
    rotateBoneRoot(B.RightLeg, R, 1, 0, 0, 0.38 * a);
  }

  // Domain Expansion Enmaten mudra seal pose: upright stance, both forearms clasped before chest
  if (hero.castW > 0.01) {
    const c = hero.castW;
    rotateBoneRoot(B.Spine1, R, 1, 0, 0, -0.04 * c);
    rotateBoneRoot(B.Head, R, 1, 0, 0, -0.06 * c);
    rotateBoneRoot(B.LeftArm, R, 1, 0, 0, -0.88 * c);
    rotateBoneRoot(B.LeftForeArm, R, 1, 0, 0, -0.38 * c);
    rotateBoneRoot(B.LeftForeArm, R, 0, 1, 0, -0.92 * c);
    rotateBoneRoot(B.RightArm, R, 1, 0, 0, -0.88 * c);
    rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.38 * c);
    rotateBoneRoot(B.RightForeArm, R, 0, 1, 0, 0.92 * c);
  }

  // Smooth collapse on death
  if (hero.deadW > 0.01) {
    hero.holder.rotation.x = -hero.deadW * (Math.PI * 0.48);
    hero.holder.position.y = hero.deadW * 0.16;
  } else {
    hero.holder.rotation.x = 0;
    hero.holder.position.y = 0;
  }

  // 3. Track Spine2 anchor & animate flowing cape
  if (hero.cape && B.Spine2) {
    B.Spine2.getWorldPosition(_v);
    R.worldToLocal(_v);
    hero.cape.position.set(_v.x, _v.y + 0.14, _v.z - 0.185);
    hero.capeT += dt * (2.6 + Math.min(5, sp * 0.55));
    const lift = Math.min(0.68, sp * 0.085 + (st.airborne ? 0.34 : 0) + (st.casting ? 0.24 : 0));
    hero.cape.rotation.x = 0.08 + lift + Math.sin(hero.capeT) * (0.045 + lift * 0.14);
    hero.cape.rotation.z = Math.sin(hero.capeT * 0.65) * 0.04;
  }
}

// Local first-person player real-time body shadow (shadowOnly: invisible in G-buffer, casts crisp sunset shadow)
export class PlayerHeroShadow {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.hero = null;
    this.enabled = true;
    this.root = null;
    this._wasFire = false;
  }

  ensureBuilt() {
    if (this.hero || !heroAsset.ready) return;
    this.hero = buildArmoredHero({ height: 1.84, capeInk: INK.RED });
    if (!this.hero) return;
    this.root = this.hero.root;
    this.root.name = 'player_hero_shadow';
    this.root.userData.shadowOnly = true;
    this.root.visible = this.enabled;
    this.scene.add(this.root);
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.root) this.root.visible = this.enabled;
  }

  update(dt, active = true, firing = false) {
    if (!this.enabled || !active || !this.player) {
      if (this.root) this.root.visible = false;
      return;
    }
    if (!this.hero) this.ensureBuilt();
    if (!this.hero) return;
    this.root.visible = true;
    const P = this.player, b = P.body;
    this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.root.rotation.y = P.yaw + Math.PI;
    if (firing && !this._wasFire) {
      const k = P.weapon && P.weapon.kind;
      triggerHeroAction(this.hero, (k === 'sword' || k === 'quake' || k === 'reaper') ? 'punch' : 'recoil', 1.25);
    }
    this._wasFire = !!firing;
    updateHeroAnim(this.hero, dt, {
      vx: b.vel.x, vz: b.vel.z, yaw: P.yaw,
      airborne: !b.onGround || P.flying,
      blocking: P.isBlocking,
      dead: !P.alive,
    });
  }
}
