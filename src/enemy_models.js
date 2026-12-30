// Phase 5 realistic rigged medieval enemy GLB models (CC0 1.0 Grab3D, decimated to ~9–13.5k tris
// with 512x512 albedo + normal + metallicRoughness PBR maps and native walk/run animations).
// Layers root-relative combat overlays (idle breathing, attack windup/strike, ranged aim/recoil,
// hit flinch, stun stagger, death collapse) without breaking skinning or gameplay hit spheres.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { makeInkMaterial, INK } from './render.js';
import { clamp, damp } from './util.js';

const BASE = './assets/models/enemies/';
const VARIANT_FILES = {
  warrior: 'warrior.glb',
  barbarian: 'barbarian.glb',
  skeleton: 'skeleton.glb',
  rogue: 'rogue.glb',
  knight: 'knight.glb',
};

// Map enemy archetypes in TYPES to realistic rigged GLB variants
export const TYPE_VARIANT = {
  grunt: 'warrior',
  rusher: 'barbarian',
  heavy: 'barbarian',
  sniper: 'rogue',
  shield: 'knight',
  assassin: 'rogue',
  paladin: 'knight',
  pyromancer: 'rogue',
  frostknight: 'skeleton',
  boss: 'skeleton',
};

export const enemyAssets = {
  ready: false,
  loadedCount: 0,
  promise: null,
  variants: {}, // name -> { template, clips: { walk, run }, height, minY, albedo, normal, rough }
};

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _rq = new THREE.Quaternion();
const _ax = new THREE.Vector3();

// Apply rotation around an axis defined in enemy root space (+Z forward, +Y up, +X enemy's left)
function rotateBoneRoot(bone, root, axisX, axisY, axisZ, angle) {
  if (!bone || Math.abs(angle) < 1e-4) return;
  _ax.set(axisX, axisY, axisZ).normalize();
  root.getWorldQuaternion(_rq);
  _ax.applyQuaternion(_rq);
  _q.setFromAxisAngle(_ax, angle);
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_pq);
    _pq.invert();
    bone.getWorldQuaternion(_rq);
    _rq.premultiply(_q);
    _rq.premultiply(_pq);
    bone.quaternion.copy(_rq);
  } else {
    bone.quaternion.premultiply(_q);
  }
  bone.updateMatrixWorld(true);
}

export function loadEnemyModels() {
  if (enemyAssets.promise) return enemyAssets.promise;
  const loader = new GLTFLoader();
  enemyAssets.promise = Promise.all(
    Object.entries(VARIANT_FILES).map(async ([name, file]) => {
      try {
        const gltf = await loader.loadAsync(BASE + file);
        const scene = gltf.scene;
        let albedo = null, normal = null, rough = null;
        scene.traverse((o) => {
          if (!o.isMesh || !o.material) return;
          const m = o.material;
          if (m.map) { m.map.colorSpace = THREE.NoColorSpace; albedo = albedo || m.map; }
          if (m.normalMap) { m.normalMap.colorSpace = THREE.NoColorSpace; normal = normal || m.normalMap; }
          if (m.roughnessMap) { m.roughnessMap.colorSpace = THREE.NoColorSpace; rough = rough || m.roughnessMap; }
        });

        const clips = {};
        for (const c of (gltf.animations || [])) {
          const k = c.name.toLowerCase();
          if (k.includes('walk')) clips.walk = c;
          else if (k.includes('run')) clips.run = c;
        }

        scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(scene);
        const height = Math.max(0.5, box.max.y - box.min.y);
        enemyAssets.variants[name] = {
          template: scene, clips, height, minY: box.min.y,
          albedo, normal: normal || albedo, rough: rough || null,
        };
        enemyAssets.loadedCount++;
      } catch (err) {
        console.warn(`Enemy GLB ${file} failed to load`, err);
      }
    })
  ).then(() => {
    enemyAssets.ready = enemyAssets.loadedCount > 0;
  });
  return enemyAssets.promise;
}

export function hasEnemyModel(type) {
  const v = TYPE_VARIANT[type];
  return !!(v && enemyAssets.variants[v]);
}

// Builds a rigged enemy model matching enemies.js's expected { root, parts, J, tip, face, hit, mat, gear, glbEnemy }
export function buildGlbEnemy(type, T, solid, buildWeaponPropFn) {
  const vName = TYPE_VARIANT[type];
  const V = vName ? enemyAssets.variants[vName] : null;
  if (!V) return null;

  // Normalize mesh to base height 1.85m; enemies.js scales root by T.scale
  const baseH = 1.85;
  const s = baseH / V.height;
  const model = skeletonClone(V.template);

  const mat = makeInkMaterial({
    ink: T.ink ?? INK.STEEL,
    albedo: V.albedo,
    normalMap: V.normal,
    roughnessMap: V.rough,
    shirtTint: false,
    normStr: 0.9,
    noCut: true,
    side: THREE.DoubleSide,
  });
  const gear = makeInkMaterial({ ink: T.gear ?? INK.STEEL, noCut: true, noTex: true });

  model.traverse((o) => {
    if (o.isMesh) {
      o.material = mat;
      o.frustumCulled = false;
    }
  });

  // Holder isolates death collapse tilt from root yaw
  const holder = new THREE.Group();
  model.scale.setScalar(s);
  model.position.y = -(V.minY || 0) * s;
  holder.add(model);

  const root = new THREE.Group();
  root.add(holder);

  const B = {};
  model.traverse((o) => {
    if (o.isBone) B[o.name.replace(/^mixamorig:?/, '')] = o;
  });
  // Normalize Grab3D bone aliases (neck / Spine01 / Spine02)
  const Bmap = {
    Hips: B.Hips,
    Spine: B.Spine,
    Spine1: B.Spine01 || B.Spine1,
    Spine2: B.Spine02 || B.Spine2,
    Neck: B.neck || B.Neck,
    Head: B.Head,
    HeadTop: B.head_end || B.HeadTop_End,
    LeftArm: B.LeftArm, LeftForeArm: B.LeftForeArm, LeftHand: B.LeftHand,
    RightArm: B.RightArm, RightForeArm: B.RightForeArm, RightHand: B.RightHand,
    LeftUpLeg: B.LeftUpLeg, LeftLeg: B.LeftLeg, LeftFoot: B.LeftFoot,
    RightUpLeg: B.RightUpLeg, RightLeg: B.RightLeg, RightFoot: B.RightFoot,
  };

  // Hit sphere anchors matching enemies.js HIT list
  const parts = {};
  const anchor = (key, bone, child, f) => {
    const o = new THREE.Object3D();
    if (bone) {
      if (child) o.position.copy(child.position).multiplyScalar(f);
      bone.add(o);
    } else {
      root.add(o);
    }
    parts[key] = o;
  };
  anchor('head', Bmap.Head, Bmap.HeadTop, 0.45);
  anchor('torso', Bmap.Spine1 || Bmap.Spine, Bmap.Spine2, 0.5);
  anchor('hips', Bmap.Hips, null, 0);
  anchor('armL', Bmap.LeftArm, Bmap.LeftForeArm, 0.5);
  anchor('armR', Bmap.RightArm, Bmap.RightForeArm, 0.5);
  anchor('foreL', Bmap.LeftForeArm, Bmap.LeftHand, 0.5);
  anchor('foreR', Bmap.RightForeArm, Bmap.RightHand, 0.5);
  anchor('legL', Bmap.LeftUpLeg, Bmap.LeftLeg, 0.5);
  anchor('legR', Bmap.RightUpLeg, Bmap.RightLeg, 0.5);
  anchor('shinL', Bmap.LeftLeg, Bmap.LeftFoot, 0.5);
  anchor('shinR', Bmap.RightLeg, Bmap.RightFoot, 0.5);

  const hit = [
    ['head', 0.28], ['torso', 0.34], ['hips', 0.24],
    ['armL', 0.13], ['armR', 0.13], ['foreL', 0.12], ['foreR', 0.12],
    ['legL', 0.15], ['legR', 0.15], ['shinL', 0.13], ['shinR', 0.13],
  ];

  // Weapon socket anchored to RightHand (scaled back from 0.01 Armature space to meters)
  const inv = 1 / (0.01 * s);
  const wScale = T.weapon === 'boss' ? 0.52 : 1.0;
  const gun = new THREE.Group();
  gun.scale.setScalar(inv * wScale);
  if (Bmap.RightHand) Bmap.RightHand.add(gun); else holder.add(gun);
  if (buildWeaponPropFn) buildWeaponPropFn(gun, gear, solid, T);
  // Prevent MAT_TEX stone/wood textures from crawling on procedural weapon sub-meshes
  gun.traverse((o) => {
    const ms = o.material ? [].concat(o.material) : [];
    for (const m2 of ms) if (m2.defines && m2.defines.MAT_TEX) { delete m2.defines.MAT_TEX; m2.needsUpdate = true; }
  });
  // Keep Lich King staff upright & clear of the floor
  if (T.weapon === 'boss') { gun.position.set(0, 6, 4); gun.rotation.set(0.35, 0, 0); }
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.05, (T.weapon === 'blade' || T.weapon === 'warhammer') ? 0.96 : T.weapon === 'boss' ? 0.4 : (T.weapon === 'frostlance' || T.weapon === 'emberstaff') ? 1.45 : 0.78);
  gun.add(tip);

  // Offhand dagger / Ten Rings weapon on LeftHand
  if (T.weapon === 'daggers' || T.weapon === 'sniper' || T.weapon === 'tenrings') {
    const off = new THREE.Group();
    off.scale.setScalar(inv);
    if (Bmap.LeftHand) Bmap.LeftHand.add(off);
    if (buildWeaponPropFn) buildWeaponPropFn(off, gear, solid, T);
    off.traverse((o) => {
      const ms = o.material ? [].concat(o.material) : [];
      for (const m2 of ms) if (m2.defines && m2.defines.MAT_TEX) { delete m2.defines.MAT_TEX; m2.needsUpdate = true; }
    });
  }

  // Heater shield for Shield Knight in root space (always upright, angled across left front chest)
  let shieldG = null;
  if (T.shield) {
    shieldG = new THREE.Group();
    const shMat = makeInkMaterial({ ink: INK.STEEL, noCut: true, noTex: true });
    const rimMat = makeInkMaterial({ ink: INK.BLACK, noCut: true, noTex: true });
    const goldTrim = makeInkMaterial({ ink: INK.GOLD, noCut: true, noTex: true });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.82, 0.055), shMat);
    const point = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.0, 0.28, 4, 1), shMat);
    point.rotation.y = Math.PI / 4; point.scale.set(1, 1, 0.14); point.position.y = -0.55;
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 5), goldTrim);
    boss.position.set(0, 0.05, 0.04);
    const hCross = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.068), rimMat);
    hCross.position.set(0, 0.12, 0.005);
    const vCross = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.068), rimMat);
    vCross.position.set(0, -0.02, 0.005);
    shieldG.add(plate, point, boss, hCross, vCross);
    shieldG.position.set(0.30, 1.08, 0.34);
    shieldG.rotation.set(-0.08, 0.28, 0);
    root.add(shieldG);
    parts.shield = new THREE.Object3D();
    shieldG.add(parts.shield);
    hit.unshift(['shield', 0.56]);
  }

  // Subtle glowing eyes tucked cleanly inside shadow hood / skull sockets
  if (T.glowEyes != null && Bmap.Head) {
    const em = makeInkMaterial({ ink: T.glowEyes, fill: true, noCut: true, noTex: true });
    const eg = new THREE.Group();
    eg.scale.setScalar(inv);
    eg.position.set(0, 6.2, 8.8);
    Bmap.Head.add(eg);
    for (const sx of [-0.036, 0.036]) {
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 4), em);
      gl.position.set(sx, 0, 0);
      eg.add(gl);
    }
  }
  if (T.boss && T.hat === 'crown' && Bmap.Head) {
    const cg = new THREE.Group();
    cg.scale.setScalar(inv);
    cg.position.set(0, 19, 0);
    Bmap.Head.add(cg);
    const goldMat = makeInkMaterial({ ink: INK.GOLD, noCut: true, noTex: true });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.018, 5, 14), goldMat);
    band.rotation.x = Math.PI / 2;
    cg.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.022, i % 2 ? 0.08 : 0.13, 4), goldMat);
      sp.position.set(Math.cos(a) * 0.095, i % 2 ? 0.045 : 0.07, Math.sin(a) * 0.095);
      cg.add(sp);
    }
  }

  // Optional distinct cape for Lich King / Paladin / Pyromancer / Shield Knight
  let cape = null;
  if (T.cape && Bmap.Spine2) {
    const cMat = makeInkMaterial({ ink: T.capeInk ?? INK.RED, side: THREE.DoubleSide, noCut: true, noTex: true });
    cape = new THREE.Group();
    cape.scale.setScalar(inv);
    cape.position.set(0, 14, -18);
    const cGeo = new THREE.PlaneGeometry(0.46, 0.98, 4, 7);
    cGeo.translate(0, -0.49, 0);
    const cp = cGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const y = -cp.getY(i) / 0.98;
      cp.setX(i, cp.getX(i) * (0.8 + 0.42 * y));
      cp.setZ(i, -0.05 - 0.14 * y * y);
    }
    cGeo.computeVertexNormals();
    cape.add(new THREE.Mesh(cGeo, cMat));
    // Re-anchor in root space for clean drape behind shoulders
    root.updateMatrixWorld(true);
    Bmap.Spine2.getWorldPosition(_v);
    root.worldToLocal(_v);
    cape.scale.setScalar(1);
    cape.position.set(_v.x, _v.y + 0.14, _v.z - 0.20);
    root.add(cape);
  }

  // Native walk & run animation mixer
  const mixer = new THREE.AnimationMixer(model);
  const act = {}, wt = {};
  for (const k of ['walk', 'run']) {
    if (!V.clips[k]) continue;
    const a = mixer.clipAction(V.clips[k]);
    a.enabled = true;
    a.setEffectiveWeight(k === 'walk' ? 0.01 : 0);
    a.play();
    act[k] = a;
    wt[k] = 0;
  }

  const rig = {
    variant: vName, model, holder, B: Bmap, mixer, act, wt,
    cape, capeT: Math.random() * 6,
    walkW: 0, runW: 0, aimW: 0, atkW: 0, flinchW: 0, stunW: 0, deadT: 0,
    fallAxis: Math.random() < 0.5 ? 'x' : 'z',
    fallSign: Math.random() < 0.5 ? 1 : -1,
    lodAccum: 0,
  };

  // J matches enemies.js references (hips.parent used by legacy topple, gun, shieldG, cape)
  const J = { hips: model, gun, shieldG, cape };
  return { root, parts, J, tip, face: null, hit, mat, gear, glbEnemy: rig };
}

// Per-frame animation update: blends native walk/run clips + root-space idle, attack, aim, hit, stun, death
export function animateGlbEnemy(e, dt, distSq = 0) {
  const G = e.glbEnemy;
  if (!G) return;
  const B = G.B, R = e.root;

  // Simple mobile LOD: past 36m update skeleton mixer every other tick
  if (e.alive && distSq > 1296) {
    G.lodAccum += dt;
    if (G.lodAccum < 0.036) return;
    dt = G.lodAccum;
    G.lodAccum = 0;
  }

  if (!e.alive) {
    G.deadT += dt;
    const p = clamp(G.deadT / 0.55, 0, 1);
    const ease = 1 - Math.pow(1 - p, 2);
    // Smooth directional fall & knee collapse to the ground
    const ang = ease * (Math.PI * 0.48) * G.fallSign;
    if (G.fallAxis === 'x') {
      G.holder.rotation.x = ang;
      G.holder.position.y = ease * 0.14;
    } else {
      G.holder.rotation.z = ang;
      G.holder.position.y = ease * 0.16;
    }
    if (G.cape) G.cape.rotation.x = damp(G.cape.rotation.x, 0.02, 8, dt);
    // Stop mixer once grounded to save CPU
    if (p < 0.6) {
      G.mixer.update(dt * 0.35);
      R.updateMatrixWorld(true);
      rotateBoneRoot(B.LeftArm, R, 0, 0, 1, -0.6 * ease);
      rotateBoneRoot(B.RightArm, R, 0, 0, 1, 0.6 * ease);
      rotateBoneRoot(B.Spine1, R, 1, 0, 0, -0.25 * ease);
    }
    return;
  }

  const sp = Math.hypot(e.body.vel.x, e.body.vel.z);
  const tgWalk = clamp((sp - 0.18) / 1.3, 0, 1) * (1 - clamp((sp - 4.2) / 1.8, 0, 1));
  const tgRun = clamp((sp - 4.2) / 1.8, 0, 1);
  G.walkW = damp(G.walkW, tgWalk, 10, dt);
  G.runW = damp(G.runW, tgRun, 10, dt);

  if (G.act.walk) {
    G.act.walk.setEffectiveWeight(Math.max(0.001, G.walkW));
    G.act.walk.timeScale = sp > 0.25 ? clamp(sp / 2.2, 0.5, 1.8) : 0.08;
  }
  if (G.act.run) {
    G.act.run.setEffectiveWeight(G.runW);
    G.act.run.timeScale = clamp(sp / 5.2, 0.75, 1.65);
  }

  G.mixer.update(dt);
  R.updateMatrixWorld(true);

  // Subtle idle breathing when standing still
  const idleAmt = clamp(1 - G.walkW - G.runW, 0, 1);
  if (idleAmt > 0.05) {
    const br = Math.sin(e.t * 2.1 + e.phase);
    rotateBoneRoot(B.Spine1, R, 1, 0, 0, (0.03 + br * 0.025) * idleAmt);
    rotateBoneRoot(B.Head, R, 0, 1, 0, Math.sin(e.t * 0.9 + e.phase) * 0.08 * idleAmt);
  }

  // Smooth combat pose weights
  const atkOn = e.attackT > 0 || !!e.bossAtk;
  G.atkW = damp(G.atkW, atkOn ? 1 : 0, 14, dt);
  G.aimW = damp(G.aimW, (!atkOn && e.aimAmt > 0.15) ? e.aimAmt : 0, 11, dt);
  G.flinchW = damp(G.flinchW, e.flinch > 0.05 ? e.flinch : 0, 16, dt);
  G.stunW = damp(G.stunW, e.state === 'stunned' ? 1 : 0, 10, dt);

  // Ranged aim raise (crossbow / staff / Mystic rings)
  if (G.aimW > 0.02) {
    const a = G.aimW;
    rotateBoneRoot(B.RightArm, R, 1, 0, 0, -1.18 * a);
    rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.22 * a);
    if (e.T.weapon === 'sniper' || e.T.weapon === 'tenrings') {
      rotateBoneRoot(B.LeftArm, R, 1, 0, 0, -1.05 * a);
      rotateBoneRoot(B.LeftForeArm, R, 0, 1, 0, -0.45 * a);
    }
  }

  // Melee / Boss attack swing (wind-up then snap strike)
  if (G.atkW > 0.02) {
    const k = G.atkW;
    const slam = !!e._doingSlam || (e.bossAtk && e.bossAtk.kind === 'stomp');
    if (slam) {
      const wind = e.attackT > 0.25 || (e.bossAtk && e.bossAtk.t < 0.72);
      const ang = wind ? -2.1 : -0.4;
      rotateBoneRoot(B.Spine1, R, 1, 0, 0, (wind ? -0.18 : 0.42) * k);
      rotateBoneRoot(B.RightArm, R, 1, 0, 0, ang * k);
      rotateBoneRoot(B.LeftArm, R, 1, 0, 0, ang * 0.9 * k);
    } else {
      const wind = e.attackT > 0.22;
      rotateBoneRoot(B.Spine1, R, 0, 1, 0, (wind ? -0.45 : 0.42) * k);
      rotateBoneRoot(B.RightArm, R, 1, 0, 0, (wind ? -1.85 : -0.85) * k);
      rotateBoneRoot(B.RightArm, R, 0, 0, 1, (wind ? -0.35 : 0.25) * k);
      rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.35 * k);
    }
  }

  // Shield raised forward on Shield Knight (tracks LeftForeArm lightly)
  if (e.J.shieldG && e.J.shieldG.parent === R) {
    rotateBoneRoot(B.LeftArm, R, 1, 0, 0, -0.78);
    rotateBoneRoot(B.LeftForeArm, R, 0, 1, 0, -0.72);
    if (B.LeftForeArm) {
      B.LeftForeArm.getWorldPosition(_v);
      R.worldToLocal(_v);
      e.J.shieldG.position.set(_v.x + 0.08, _v.y + 0.04, _v.z + 0.20);
    }
  }
  // Lich King holds his skull staff upright in front of him
  if (e.T.weapon === 'boss' && G.atkW < 0.1) {
    rotateBoneRoot(B.RightArm, R, 1, 0, 0, -0.68);
    rotateBoneRoot(B.RightForeArm, R, 1, 0, 0, -0.45);
  }

  // Hit flinch snap-back
  if (G.flinchW > 0.02) {
    const f = G.flinchW;
    rotateBoneRoot(B.Spine1, R, 1, 0, 0, -0.28 * f);
    rotateBoneRoot(B.Head, R, 1, 0, 0, -0.22 * f);
  }

  // Stunned / staggered sway
  if (G.stunW > 0.02) {
    const st = G.stunW;
    rotateBoneRoot(B.Spine1, R, 1, 0, 0, 0.22 * st);
    rotateBoneRoot(B.Spine1, R, 0, 0, 1, Math.sin(e.t * 14) * 0.14 * st);
  }

  // Flowing cape tracking Spine2
  if (G.cape && B.Spine2) {
    B.Spine2.getWorldPosition(_v);
    R.worldToLocal(_v);
    G.cape.position.set(_v.x, _v.y + 0.14, _v.z - 0.20);
    G.capeT += dt * (2.4 + Math.min(4.5, sp * 0.5));
    const lift = Math.min(0.62, sp * 0.08);
    G.cape.rotation.x = 0.08 + lift + Math.sin(G.capeT) * (0.04 + lift * 0.14);
  }
}
