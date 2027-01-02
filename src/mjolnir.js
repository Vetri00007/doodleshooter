// Phase 1: Hero with Mjölnir — 7 player-controlled Norse thunder abilities.
// All tuning values live in src/abilities_config.js (MJOLNIR_CFG).
// Reuses CC0 assets: billy_goat.glb (x2), war_chariot.glb, and existing war_hammer.glb.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MJOLNIR_CFG, scaleAbilityDamage } from './abilities_config.js';
import { makeInkMaterial, INK } from './render.js';
import { SEE_THROUGH } from './physics.js';
import { rand, clamp, TAU } from './util.js';
import { audio } from './audio.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export const mjolnirAssets = {
  ready: false,
  promise: null,
  goat: null,
  chariot: null,
  hammer: null,
};

function prepGlb(gltf, normStr = 0.85) {
  const scene = gltf.scene;
  let albedo = null, normal = null, rough = null;
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m.map) { m.map.colorSpace = THREE.NoColorSpace; albedo = albedo || m.map; }
    if (m.normalMap) { m.normalMap.colorSpace = THREE.NoColorSpace; normal = normal || m.normalMap; }
    if (m.roughnessMap) { m.roughnessMap.colorSpace = THREE.NoColorSpace; rough = rough || m.roughnessMap; }
  });
  const mat = albedo
    ? makeInkMaterial({ albedo, normalMap: normal || albedo, roughnessMap: rough || null, shirtTint: false, noCut: true, normStr })
    : makeInkMaterial({ ink: INK.STEEL, noCut: true });
  scene.traverse((o) => {
    if (o.isMesh) {
      o.material = mat;
      o.castShadow = true;
      o.receiveShadow = true;
      o.userData.noShadow = false;
    }
  });
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3(); const center = new THREE.Vector3();
  box.getSize(size); box.getCenter(center);
  return { scene, size, center, minY: box.min.y, mat };
}

export function loadMjolnirAssets() {
  if (mjolnirAssets.promise) return mjolnirAssets.promise;
  const loader = new GLTFLoader();
  const A = MJOLNIR_CFG.assets;
  mjolnirAssets.promise = Promise.all([
    loader.loadAsync(A.goatUrl).then((g) => { mjolnirAssets.goat = prepGlb(g); }).catch((e) => console.warn('billy_goat.glb load failed', e)),
    loader.loadAsync(A.chariotUrl).then((g) => { mjolnirAssets.chariot = prepGlb(g); }).catch((e) => console.warn('war_chariot.glb load failed', e)),
    loader.loadAsync(A.hammerUrl).then((g) => { mjolnirAssets.hammer = prepGlb(g, 0.95); }).catch((e) => console.warn('war_hammer.glb load failed', e)),
  ]).then(() => {
    mjolnirAssets.ready = !!(mjolnirAssets.goat && mjolnirAssets.chariot && mjolnirAssets.hammer);
  });
  return mjolnirAssets.promise;
}

function makeNormalizedClone(entry, targetSize, onGround = false) {
  const g = new THREE.Group();
  const clone = entry.scene.clone(true);
  const maxD = Math.max(entry.size.x, entry.size.y, entry.size.z, 1e-4);
  const s = targetSize / maxD;
  clone.scale.setScalar(s);
  clone.position.set(-entry.center.x * s, onGround ? -entry.minY * s : -entry.center.y * s, -entry.center.z * s);
  g.add(clone);
  return g;
}

export class MjolnirAbilities {
  constructor(ctx) {
    this.ctx = ctx;
    this.cd = { throw: 0, lightning: 0, slam: 0, clap: 0, belt: 0, chariot: 0, storm: 0 };
    this.beltT = 0;
    this.stormT = 0;
    this.stormFlash = 0;
    this.stormStrikeT = 0;
    this.stormKills = 0;
    this.hammerActive = false;
    this.chariots = [];
    this.thrown = null;
    this.animT = 0;
    this.animKind = '';
    this._rain = null;
    this._rainPos = null;
    this._rainMax = 0;
    this._ui = null;
    this._uiT = 0;
    this._beltAura = null;
    this._carveBudget = 0;
    this._buildBar();
    this._buildRainPool(MJOLNIR_CFG.storm.rainCount.high);
    this._buildOdinPool(MJOLNIR_CFG.weapon.maxPool);
  }

  get dmgMult() { return this.beltT > 0 ? MJOLNIR_CFG.belt.damageMult : 1.0; }
  get stormReady() { return this.stormKills >= MJOLNIR_CFG.storm.killsRequired && this.stormT <= 0; }
  get stormAmt() { return this.stormT > 0 ? Math.min(1, Math.min(this.stormT, MJOLNIR_CFG.storm.duration - this.stormT + 0.5) * 2.2) : 0; }

  _buildBar() {
    if (typeof document === 'undefined' || document.getElementById('mjolnirBar')) return;
    const bar = document.createElement('div');
    bar.id = 'mjolnirBar';
    bar.setAttribute('aria-label', 'Mjölnir Abilities');
    const style = document.createElement('style');
    style.textContent = `
      #mjolnirBar {
        position: fixed; left: 43%; bottom: 12px; transform: translateX(-50%);
        display: none; gap: 5px; z-index: 28; pointer-events: auto;
        padding: 4px 6px; border-radius: 999px;
        background: rgba(12, 18, 28, 0.66); border: 1px solid rgba(135, 200, 255, 0.32);
        backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      }
      body.touch-fs #mjolnirBar { bottom: 58px; left: 50%; gap: 4px; padding: 3px 5px; }
      .mj-btn {
        --cd-deg: 0deg; --cd-col: rgba(96, 196, 255, 0.9);
        position: relative; min-width: 42px; height: 36px; padding: 0 6px; border-radius: 12px;
        border: 1px solid rgba(160, 215, 255, 0.35); background: rgba(20, 30, 48, 0.88);
        color: #e8f4ff; font: 700 8.5px/1.05 system-ui, sans-serif; letter-spacing: 0.03em;
        cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center;
        overflow: hidden; user-select: none; -webkit-tap-highlight-color: transparent;
        transition: transform 0.08s ease, border-color 0.15s ease;
      }
      .mj-btn::before {
        content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 2px;
        background: conic-gradient(var(--cd-col) var(--cd-deg), rgba(255,255,255,0.08) 0deg);
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none;
      }
      body.touch-fs .mj-btn { min-width: 37px; height: 33px; padding: 0 4px; font-size: 7.6px; }
      .mj-btn:active { transform: scale(0.92); }
      .mj-btn .mj-k { font-size: 7.5px; opacity: 0.65; }
      body.touch-fs .mj-btn .mj-k { display: none; }
      .mj-btn .mj-fill { position: absolute; inset: 2px; border-radius: 10px; height: 0%; background: rgba(96, 188, 255, 0.18); pointer-events: none; transition: height 0.1s linear; }
      .mj-btn.on-cd { opacity: 0.72; border-color: rgba(140, 160, 185, 0.25); --cd-col: rgba(145, 195, 255, 0.85); }
      .mj-btn.active-buff { border-color: #ffd56b; box-shadow: 0 0 10px rgba(255, 200, 60, 0.65); --cd-col: #ffd56b; }
      .mj-btn.ult-ready { border-color: #6ad7ff; box-shadow: 0 0 12px rgba(80, 200, 255, 0.85); --cd-col: #6ad7ff; }
      .mj-cd { position: relative; z-index: 1; font-size: 8.5px; color: #ffe28c; }
      .mj-lbl { position: relative; z-index: 1; }
    `;
    document.head.appendChild(style);
    const list = ['throw', 'lightning', 'slam', 'clap', 'belt', 'chariot', 'storm'];
    this._ui = {};
    for (const id of list) {
      const c = MJOLNIR_CFG[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mj-btn';
      b.dataset.mj = id;
      b.innerHTML = `<span class="mj-fill"></span><span class="mj-lbl">${c.label}</span><span class="mj-cd mj-k">${c.keyLabel}</span>`;
      const fire = (ev) => { ev.preventDefault(); ev.stopPropagation(); this.cast(id); };
      b.addEventListener('pointerdown', fire);
      bar.appendChild(b);
      this._ui[id] = { btn: b, fill: b.querySelector('.mj-fill'), sub: b.querySelector('.mj-cd'), cfg: c };
    }
    document.body.appendChild(bar);
    this._bar = bar;
  }

  _buildRainPool(maxCount) {
    // Single GPU draw call LineSegments rainstorm (scaled dynamically by drawRange for mobile presets)
    const pos = new Float32Array(maxCount * 6);
    const seeds = new Float32Array(maxCount * 3);
    for (let i = 0; i < maxCount; i++) {
      seeds[i * 3] = rand(-22, 22);
      seeds[i * 3 + 1] = rand(0, 24);
      seeds[i * 3 + 2] = rand(-22, 22);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({ color: 0xc2e6ff, transparent: true, opacity: 0.72, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.visible = false;
    lines.userData.noShadow = true;
    this.ctx.scene.add(lines);
    this._rain = lines;
    this._rainPos = pos;
    this._rainSeeds = seeds;
    this._rainMax = maxCount;
  }

  _buildOdinPool(maxCount) {
    // 2 GPU draw calls total for homing Odin-Force lightning-missiles (core lance + crackling aura trail)
    const coreGeo = new THREE.ConeGeometry(0.11, 1.35, 6);
    const trailGeo = new THREE.CylinderGeometry(0.055, 0.22, 1.0, 6, 1, true);
    trailGeo.translate(0, -0.5, 0);
    const coreMat = makeInkMaterial({ ink: INK.BOLT, fill: true });
    const trailMat = makeInkMaterial({ ink: INK.GOLD, fill: true, side: THREE.DoubleSide });
    this._odinCore = new THREE.InstancedMesh(coreGeo, coreMat, maxCount);
    this._odinTrail = new THREE.InstancedMesh(trailGeo, trailMat, maxCount);
    for (const m of [this._odinCore, this._odinTrail]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.visible = false;
      m.count = 0;
      m.userData.noShadow = true;
      this.ctx.scene.add(m);
    }
    this._odinPool = Array.from({ length: maxCount }, () => ({
      active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
      target: null, life: 0, dmg: 75, range: 85, arcT: 0, blastR: 5.6, chainN: 2,
    }));
    this._odinDummy = new THREE.Object3D();
    this._odinQuat = new THREE.Quaternion();
  }

  fireOdinMissiles(origin, forward, count = 3, opts = {}) {
    if (!this._odinPool) return 0;
    const wcfg = MJOLNIR_CFG.weapon, ctx = this.ctx;
    const dmg = opts.damage ?? wcfg.missileDamage;
    const range = opts.range ?? wcfg.missileRange;
    const speed = opts.speed ?? wcfg.missileSpeed;
    const spread = opts.spread ?? 0.42;
    const blastR = opts.blastRadius ?? wcfg.blastRadius;
    const chainN = opts.chainCount ?? wcfg.chainCount;
    const live = (ctx.enemies && ctx.enemies.enemies)
      ? ctx.enemies.enemies.filter((e) => e.alive && e.center.distanceTo(origin) <= range)
      : [];
    // Sort closest to aim ray so homing spreads evenly across visible threats
    const fwd = forward.clone().normalize();
    live.sort((a, b) => {
      const da = a.center.clone().sub(origin).normalize().dot(fwd);
      const db = b.center.clone().sub(origin).normalize().dot(fwd);
      return db - da;
    });
    const right = new THREE.Vector3().crossVectors(fwd, _up);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

    let fired = 0;
    for (let c = 0; c < count; c++) {
      const slot = this._odinPool.find((s) => !s.active);
      if (!slot) break;
      const fan = count > 1 ? (c / (count - 1) - 0.5) * 2 : 0;
      const lift = (opts.arcLift ?? 0.34) + (c % 2) * 0.16;
      const dir = fwd.clone()
        .addScaledVector(right, fan * spread + rand(-0.08, 0.08))
        .addScaledVector(up, lift + rand(-0.06, 0.14))
        .normalize();
      slot.active = true;
      slot.pos.copy(origin).addScaledVector(fwd, 0.65).addScaledVector(right, fan * 0.32);
      slot.vel.copy(dir).multiplyScalar(speed * rand(0.88, 1.1));
      slot.target = live.length ? live[c % live.length] : null;
      slot.life = opts.life ?? (range / speed + 1.0);
      slot.dmg = dmg;
      slot.range = range;
      slot.blastR = blastR;
      slot.chainN = chainN;
      slot.arcT = rand(0.02, 0.08);
      fired++;
    }
    if (fired && ctx.realVfx) {
      ctx.realVfx.sparkBurst(origin, fwd, Math.min(18, 5 + fired * 2), [1.3, 2.7, 4.0], 14);
      ctx.realVfx.flash(origin, 1.1, 0.08, [1.4, 2.7, 4.0]);
    }
    if (fired && ctx.effects && ctx.effects.flashLight) {
      ctx.effects.flashLight(origin, [0.45, 0.88, 1.0], 10, 4.2, 0.14);
    }
    return fired;
  }

  reset() {
    for (const k of Object.keys(this.cd)) this.cd[k] = 0;
    this.beltT = 0; this.stormT = 0; this.stormFlash = 0; this.stormStrikeT = 0;
    this.stormKills = 0;
    if (this.thrown) { this.ctx.scene.remove(this.thrown.mesh); this.thrown = null; }
    for (const ch of this.chariots) this.ctx.scene.remove(ch.group);
    this.chariots.length = 0;
    if (this._odinPool) for (const s of this._odinPool) s.active = false;
    if (this._odinCore) { this._odinCore.count = 0; this._odinCore.visible = false; }
    if (this._odinTrail) { this._odinTrail.count = 0; this._odinTrail.visible = false; }
    if (this._rain) this._rain.visible = false;
    if (this.ctx.renderer && this.ctx.renderer.setStorm) this.ctx.renderer.setStorm(0, 0);
    this.syncBar();
  }

  onKill() {
    if (this.stormT <= 0) {
      this.stormKills = Math.min(MJOLNIR_CFG.storm.killsRequired, this.stormKills + 1);
    }
  }

  _dmgEnemy(e, baseDmg, dir, source, opts = {}) {
    if (!e || !e.alive) return;
    // Scale to enemy HP; Belt of Strength 2x is applied automatically in enemies.damage()
    const dmg = scaleAbilityDamage(baseDmg, e, 1);
    this.ctx.enemies.damage(e, dmg, {
      point: e.center.clone(),
      dir: (dir || _up).clone(),
      part: 'torso',
      source: 'mjolnir_' + source,
      crit: !!opts.crit,
    });
  }

  _pulseWeaponAnim(kind, dur = 0.28) {
    this.animKind = kind;
    this.animT = dur;
  }

  cast(id) {
    const P = this.ctx.player;
    if (!P || !P.alive || this.ctx.game?.state !== 'play') return false;
    let ok = false;
    if (id === 'storm') ok = this._castStorm();
    else if (this.cd[id] > 0) return false;
    else switch (id) {
      case 'throw': ok = this._castThrow(); break;
      case 'lightning': ok = this._castLightning(); break;
      case 'slam': ok = this._castSlam(); break;
      case 'clap': ok = this._castClap(); break;
      case 'belt': ok = this._castBelt(); break;
      case 'chariot': ok = this._castChariot(); break;
      default: return false;
    }
    if (ok) this._updateUi();
    return ok;
  }

  // 1. Hammer Throw: 15m pierce out, returns to hand, 40 scaled dmg, 3s CD
  _castThrow() {
    if (this.thrown) return false;
    const cfg = MJOLNIR_CFG.throw, ctx = this.ctx, P = ctx.player;
    this.cd.throw = cfg.cooldown;
    this._pulseWeaponAnim('throw', 0.34);
    audio.mjolnirThrow(); ctx.input.haptic('tap');
    const mesh = mjolnirAssets.hammer
      ? makeNormalizedClone(mjolnirAssets.hammer, 0.92, false)
      : new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.72), makeInkMaterial({ ink: INK.STEEL, noCut: true }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), makeInkMaterial({ ink: INK.BOLT, fill: true }));
    mesh.add(glow);
    mesh.userData.noShadow = true;
    const start = P.eye.clone().addScaledVector(P.forward, 0.9).addScaledVector(P.right, 0.25);
    mesh.position.copy(start);
    ctx.scene.add(mesh);
    this.thrown = {
      mesh, start, dir: P.forward.clone().normalize(), dist: 0, returning: false,
      hitOut: new Set(), hitBack: new Set(), trailT: 0,
    };
    if (ctx.effects.flashLight) ctx.effects.flashLight(start, cfg.color, 9, 4.2, 0.14);
    if (ctx.realVfx) ctx.realVfx.sparkBurst(start, P.forward, 8, [1.2, 2.5, 3.6], 11);
    this.fireOdinMissiles(start, P.forward, 2, { damage: 55, range: cfg.range * 2.2, spread: 0.36 });
    return true;
  }

  // 2. Lightning Strike: hits aimed target & chains to 4 nearby enemies, 60 scaled dmg, 8s CD
  _castLightning() {
    const cfg = MJOLNIR_CFG.lightning, ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.cd.lightning = cfg.cooldown;
    this._pulseWeaponAnim('bolt', 0.28);
    const hw = ctx.world.raycast(P.eye, P.forward, cfg.range, SEE_THROUGH);
    const he = ctx.enemies.raycast(P.eye, P.forward, hw ? hw.dist : cfg.range);
    let first = he ? he.enemy : null;
    if (!first) {
      let bd = 12;
      const aimPt = hw ? hw.point : P.eye.clone().addScaledVector(P.forward, 18);
      for (const e of ctx.enemies.enemies) {
        if (!e.alive) continue;
        const d = e.center.distanceTo(aimPt);
        if (d < bd) { bd = d; first = e; }
      }
    }
    const targetPt = first ? first.center.clone() : (hw ? hw.point.clone() : P.eye.clone().addScaledVector(P.forward, 18));
    targetPt.y = Math.max(0.2, targetPt.y);
    audio.mjolnirBolt(targetPt); ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.42;
    this.stormFlash = Math.max(this.stormFlash, 0.55);

    const skyPt = targetPt.clone().add(new THREE.Vector3(rand(-2, 2), 34, rand(-2, 2)));
    fx.bolt(skyPt, targetPt, 0.22, 0.14, 0.46, 5);
    fx.bolt(skyPt, targetPt, 0.08, 0.22, 0.36, 4);
    fx.ring(targetPt.clone().setY(Math.max(0.15, targetPt.y - 0.6)), 4.6, 0.34);
    if (ctx.effects.flashLight) ctx.effects.flashLight(targetPt, cfg.color, 20, 6.2, 0.28);
    if (ctx.realVfx) {
      ctx.realVfx.flash(targetPt, 2.8, 0.12, [1.4, 2.6, 3.8]);
      ctx.realVfx.sparkBurst(targetPt, null, 18, [1.2, 2.6, 3.8], 16);
      ctx.realVfx.dustBurst(targetPt, 3.2, 5, { size: 1.4 });
    }
    ctx.effects.decal(targetPt, _up, INK.BLACK, 1.5, 'splat');
    if (ctx.destroy) {
      const gn = (hw && hw.normal) ? hw.normal : _up;
      ctx.destroy(targetPt.clone(), cfg.carveR, { push: 16, debris: 0.44, maxDebris: 36, chunky: true, hot: 0.55 });
      if (ctx.effects.crack) ctx.effects.crack(targetPt, gn, cfg.crackR);
    }

    // Chain to 4 nearby enemies (5 total including primary!)
    const hit = [];
    if (first) {
      hit.push(first);
      this._dmgEnemy(first, cfg.damage, _up.clone().negate(), 'lightning', { crit: true });
      ctx.enemies.shock(first, cfg.stunDur);
      let cur = first;
      for (let i = 0; i < cfg.chains; i++) {
        let next = null, nd = cfg.chainRadius;
        for (const e of ctx.enemies.enemies) {
          if (!e.alive || hit.includes(e)) continue;
          const d = e.center.distanceTo(cur.center);
          if (d < nd) { nd = d; next = e; }
        }
        if (!next) break;
        hit.push(next);
        fx.bolt(cur.center.clone(), next.center.clone(), 0.12, 0.1, 0.36, 3);
        this._dmgEnemy(next, cfg.damage, next.center.clone().sub(cur.center).normalize(), 'lightning');
        ctx.enemies.shock(next, cfg.stunDur);
        if (ctx.realVfx) ctx.realVfx.sparkBurst(next.center, null, 8, [1.2, 2.6, 3.6], 11);
        cur = next;
      }
    }
    return true;
  }

  // 3. Ground Slam: 6m shockwave knocking enemies down, 50 scaled dmg, 10s CD
  _castSlam() {
    const cfg = MJOLNIR_CFG.slam, ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.cd.slam = cfg.cooldown;
    this._pulseWeaponAnim('slam', 0.42);
    const p = P.body.pos.clone();
    const flatFwd = new THREE.Vector3(P.forward.x, 0, P.forward.z).normalize();
    if (flatFwd.lengthSq() < 1e-4) flatFwd.set(0, 0, -1);
    const impact = p.clone().addScaledVector(flatFwd, 1.85);
    const gy = ctx.world ? ctx.world.groundBelow(impact.x, p.y + 4, impact.z, 16) : p.y;
    if (gy > -4) impact.y = gy;
    audio.mjolnirSlam(impact); ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.72;
    fx.ring(p.clone().add(_v.set(0, 0.25, 0)), cfg.radius * 1.22, 0.48);
    fx.ring(p.clone().add(_v.set(0, 0.85, 0)), cfg.radius * 0.85, 0.34);
    if (ctx.effects.flashLight) ctx.effects.flashLight(impact, cfg.color, 20, 6.2, 0.34);
    if (ctx.destroy) {
      ctx.destroy(impact.clone(), cfg.carveR, { push: 18, debris: 0.52, maxDebris: 56, chunky: true, hot: 0.3 });
    }
    if (ctx.effects.crack) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + rand(-0.22, 0.22);
        const rr = cfg.carveR + rand(0.9, 2.2);
        const sp = impact.clone().add(_v.set(Math.cos(a) * rr, 0, Math.sin(a) * rr));
        ctx.effects.crack(sp, _up, cfg.crackR * rand(0.42, 0.58));
      }
    }
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(p, cfg.radius * 1.45, 0.52, null, [2.6, 2.0, 1.0]);
      ctx.realVfx.dustBurst(impact, cfg.radius, 12, { size: 1.9 });
      ctx.realVfx.sparkBurst(impact, null, 20, [3.2, 2.4, 0.9], 16);
    }
    for (const e of ctx.enemies.enemies) {
      if (!e.alive) continue;
      const d = e.center.distanceTo(p);
      if (d > cfg.radius) continue;
      const dir = e.center.clone().sub(p).setY(0.35).normalize();
      if (!e.T.boss) {
        e.body.vel.addScaledVector(dir, cfg.knockback);
        e.body.vel.y = Math.max(e.body.vel.y, cfg.lift);
        e.body.onGround = false;
        e.state = 'stunned'; e.t = 0; e.stunDur = Math.max(e.stunDur || 0, 1.25);
      }
      this._dmgEnemy(e, cfg.damage, dir, 'slam', { crit: d < cfg.radius * 0.5 });
    }
    this.fireOdinMissiles(p.clone().add(_v.set(0, 1.4, 0)), P.forward, 6, { damage: 65, range: 70, spread: 0.9, arcLift: 0.65 });
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('GROUND SLAM!', 'combo');
    return true;
  }

  // 4. Thunderclap: stuns all enemies within 10m for 2s, 15s CD
  _castClap() {
    const cfg = MJOLNIR_CFG.clap, ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.cd.clap = cfg.cooldown;
    this._pulseWeaponAnim('clap', 0.3);
    const p = P.center.clone();
    const flatFwd = new THREE.Vector3(P.forward.x, 0, P.forward.z).normalize();
    if (flatFwd.lengthSq() < 1e-4) flatFwd.set(0, 0, -1);
    audio.mjolnirClap(p); ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.52;
    this.stormFlash = Math.max(this.stormFlash, 0.38);
    fx.ring(p, cfg.radius * 1.15, 0.42);
    if (ctx.destroy) {
      ctx.destroy(P.body.pos.clone().addScaledVector(flatFwd, 2.4), cfg.carveR, { filter: ctx.WOOD_ONLY, push: 18, debris: 0.45, maxDebris: 24 });
    }
    if (ctx.effects.crack) ctx.effects.crack(P.body.pos, _up, cfg.crackR);
    if (ctx.effects.flashLight) ctx.effects.flashLight(p, cfg.color, 22, 6.0, 0.25);
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(P.body.pos, cfg.radius * 1.25, 0.44, null, [1.5, 2.5, 3.6]);
      ctx.realVfx.sparkBurst(p, null, 18, [1.4, 2.6, 3.8], 18);
    }
    let stunned = 0;
    for (const e of ctx.enemies.enemies) {
      if (!e.alive || e.center.distanceTo(p) > cfg.radius) continue;
      stunned++;
      e.shockT = Math.max(e.shockT || 0, cfg.stunDur);
      if (!e.T.boss) {
        e.state = 'stunned'; e.t = 0; e.stunDur = Math.max(e.stunDur || 0, cfg.stunDur);
        const push = e.center.clone().sub(p).setY(0.15).normalize();
        e.body.vel.addScaledVector(push, cfg.knockback);
      }
      fx.bolt(p, e.center.clone(), 0.06, 0.08, 0.22, 1);
    }
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop(stunned ? `STUN ×${stunned}!` : 'THUNDERCLAP!', 'combo');
    return true;
  }

  // 5. Belt of Strength: double damage for 8s, 30s CD
  _castBelt() {
    const cfg = MJOLNIR_CFG.belt, ctx = this.ctx, P = ctx.player;
    this.cd.belt = cfg.cooldown;
    this.beltT = cfg.duration;
    this._pulseWeaponAnim('belt', 0.36);
    audio.mjolnirBelt(); ctx.input.haptic('crit');
    P.kickFov(4.0);
    if (ctx.effects.flashLight) ctx.effects.flashLight(P.center, cfg.color, 14, 5.2, 0.45);
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(P.body.pos, 5.5, 0.48, null, [3.0, 2.2, 0.7]);
      ctx.realVfx.sparkBurst(P.center, null, 20, [3.6, 2.6, 0.8], 11);
    }
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('2× STRENGTH!', 'combo');
    return true;
  }

  // 6. Goat Chariot: two horned goats pull a war chariot through the enemy line, 80 scaled dmg, 45s CD
  _castChariot() {
    const cfg = MJOLNIR_CFG.chariot, ctx = this.ctx, P = ctx.player;
    this.cd.chariot = cfg.cooldown;
    this._pulseWeaponAnim('chariot', 0.34);
    const flatFwd = new THREE.Vector3(P.forward.x, 0, P.forward.z).normalize();
    if (flatFwd.lengthSq() < 1e-4) flatFwd.set(0, 0, -1);
    const start = P.body.pos.clone().addScaledVector(flatFwd, 2.2);
    start.y = ctx.world.groundBelow(start.x, P.body.pos.y + 4, start.z, 20);
    if (start.y < -4) start.y = 0;

    audio.mjolnirChariot(start); ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.48;

    const grp = new THREE.Group();
    grp.position.copy(start);
    grp.rotation.y = Math.atan2(flatFwd.x, flatFwd.z); // +Z forward!

    const cartObj = mjolnirAssets.chariot
      ? makeNormalizedClone(mjolnirAssets.chariot, 3.1, true)
      : new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 2.2), makeInkMaterial({ ink: INK.ORANGE, noCut: true }));
    cartObj.position.set(0, 0, -0.8);
    grp.add(cartObj);

    const goats = [];
    for (const sx of [-0.62, 0.62]) {
      const gt = mjolnirAssets.goat
        ? makeNormalizedClone(mjolnirAssets.goat, 1.48, true)
        : new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 1.2), makeInkMaterial({ ink: INK.BONE, noCut: true }));
      gt.position.set(sx, 0, 1.95);
      grp.add(gt);
      goats.push(gt);
    }
    ctx.scene.add(grp);
    this.chariots.push({
      group: grp, goats, dir: flatFwd, dist: 0, hit: new Set(), dustT: 0, sparkT: 0, phase: 0,
    });
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(start, 6.2, 0.45, null, [1.4, 2.5, 3.6]);
      ctx.realVfx.dustBurst(start, 4.0, 9, { size: 1.6 });
    }
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('GOAT CHARIOT!', 'combo');
    return true;
  }

  // 7. Ultimate: Great Storm — dark sky, rain & repeated lightning for 8s (charged by kills)
  _castStorm() {
    if (!this.stormReady) return false;
    const cfg = MJOLNIR_CFG.storm, ctx = this.ctx, P = ctx.player;
    this.stormKills = 0;
    this.stormT = cfg.duration;
    this.stormStrikeT = 0.08;
    this.stormFlash = 0.72;
    this._pulseWeaponAnim('storm', 0.5);
    audio.mjolnirStorm(); ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.65;
    P.kickFov(4.5);
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('GREAT STORM!', 'combo');
    return true;
  }

  _updateThrown(dt) {
    const th = this.thrown; if (!th) return;
    const cfg = MJOLNIR_CFG.throw, ctx = this.ctx, P = ctx.player;
    th.mesh.rotation.x += dt * 24;
    th.mesh.rotation.z += dt * 8;
    if (!th.returning) {
      const step = cfg.speed * dt;
      const hw = ctx.world.raycast(th.mesh.position, th.dir, Math.max(0.65, step * 1.15), SEE_THROUGH);
      th.mesh.position.addScaledVector(th.dir, hw ? Math.max(0, hw.dist - 0.1) : step);
      th.dist += step;
      if (hw || th.dist >= cfg.range) {
        th.returning = true;
        if (hw) {
          if (ctx.destroy) ctx.destroy(hw.point.clone(), cfg.carveR, { push: 15, debris: 0.44, maxDebris: 34, chunky: true, hot: 0.2 });
          if (ctx.effects.crack) ctx.effects.crack(hw.point, hw.normal, cfg.crackR);
          if (ctx.effects.flashLight) ctx.effects.flashLight(hw.point, cfg.color, 14, 5.0, 0.2);
          if (ctx.realVfx) {
            ctx.realVfx.sparkBurst(hw.point, hw.normal, 14, [1.2, 2.6, 3.8], 13);
            ctx.realVfx.dustBurst(hw.point, 2.4, 5, { size: 1.4 });
          }
          ctx.effects.shakeAmt += 0.22;
        }
      }
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || th.hitOut.has(e)) continue;
        if (e.center.distanceTo(th.mesh.position) <= cfg.hitRadius + 0.4 * e.T.scale) {
          th.hitOut.add(e);
          this._dmgEnemy(e, cfg.damage, th.dir, 'throw');
          ctx.enemies.shock(e, 0.25);
          if (ctx.realVfx) ctx.realVfx.sparkBurst(e.center, null, 10, [1.2, 2.5, 3.6], 12);
        }
      }
    } else {
      const handPt = _v.copy(P.eye).addScaledVector(P.right, 0.22).addScaledVector(P.forward, 0.65);
      _v2.subVectors(handPt, th.mesh.position);
      const d = _v2.length();
      if (d <= 1.25) {
        ctx.scene.remove(th.mesh); this.thrown = null;
        audio.mjolnirCatch(); ctx.input.haptic('tap');
        return;
      }
      _v2.divideScalar(d);
      th.mesh.position.addScaledVector(_v2, cfg.speed * 1.25 * dt);
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || th.hitBack.has(e)) continue;
        if (e.center.distanceTo(th.mesh.position) <= cfg.hitRadius + 0.4 * e.T.scale) {
          th.hitBack.add(e);
          this._dmgEnemy(e, cfg.damage, _v2, 'throw');
          if (ctx.realVfx) ctx.realVfx.sparkBurst(e.center, null, 9, [1.2, 2.5, 3.6], 11);
        }
      }
    }
    th.trailT -= dt;
    if (th.trailT <= 0 && ctx.realVfx) {
      th.trailT = 0.04;
      ctx.realVfx.flash(th.mesh.position, 0.72, 0.08, [1.1, 2.2, 3.4]);
    }
  }

  _updateChariots(dt) {
    const cfg = MJOLNIR_CFG.chariot, ctx = this.ctx;
    for (let i = this.chariots.length - 1; i >= 0; i--) {
      const ch = this.chariots[i];
      const step = cfg.speed * dt;
      ch.group.position.addScaledVector(ch.dir, step);
      ch.dist += step;
      ch.phase += dt * 16;
      const gy = ctx.world.groundBelow(ch.group.position.x, ch.group.position.y + 4, ch.group.position.z, 20);
      if (gy > -4) ch.group.position.y = gy;
      ch.goats.forEach((gt, k) => {
        gt.position.y = Math.abs(Math.sin(ch.phase + k * 0.9)) * 0.28;
        gt.rotation.x = Math.sin(ch.phase + k * 0.9) * 0.16;
      });
      ch.dustT -= dt;
      if (ch.dustT <= 0) {
        ch.dustT = 0.09;
        if (ctx.realVfx) ctx.realVfx.dustBurst(ch.group.position, 2.2, 3, { size: 1.25 });
        if (ctx.destroy && this._carveBudget > 0) {
          this._carveBudget--;
          ctx.destroy(ch.group.position.clone().add(_v.set(0, 0.9, 0)), cfg.carveR, { filter: ctx.WOOD_ONLY, push: 16, debris: 0.4, maxDebris: 16, quiet: true });
        }
        if (ctx.effects.crack && Math.random() < 0.35) ctx.effects.crack(ch.group.position, _up, 2.0);
      }
      ch.sparkT -= dt;
      if (ch.sparkT <= 0 && ctx.realVfx) {
        ch.sparkT = 0.09;
        ctx.realVfx.sparkBurst(ch.group.position.clone().add(_v.set(0, 0.8, 0)), _up, 4, [1.3, 2.6, 3.8], 8);
      }
      const rSq = (cfg.width * 0.5 + 1.0) ** 2;
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || ch.hit.has(e)) continue;
        const dx = e.center.x - ch.group.position.x, dz = e.center.z - ch.group.position.z;
        if (dx * dx + dz * dz <= rSq) {
          ch.hit.add(e);
          this._dmgEnemy(e, cfg.damage, ch.dir, 'chariot', { crit: true });
          if (!e.T.boss) {
            e.body.vel.addScaledVector(ch.dir, cfg.knockback);
            e.body.vel.y = Math.max(e.body.vel.y, cfg.lift);
            e.body.onGround = false;
            e.state = 'stunned'; e.t = 0; e.stunDur = Math.max(e.stunDur || 0, 1.1);
          }
          if (ctx.realVfx) ctx.realVfx.sparkBurst(e.center, null, 12, [1.4, 2.6, 3.8], 13);
        }
      }
      if (ch.dist >= cfg.distance) {
        if (ctx.realVfx) ctx.realVfx.dustBurst(ch.group.position, 3.5, 6, { size: 1.6 });
        ctx.scene.remove(ch.group);
        this.chariots.splice(i, 1);
      }
    }
  }

  _updateStorm(dt) {
    const cfg = MJOLNIR_CFG.storm, ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.stormFlash = Math.max(0, this.stormFlash - dt * 2.4);
    const active = this.stormT > 0;
    if (ctx.renderer && ctx.renderer.setStorm) ctx.renderer.setStorm(this.stormAmt, this.stormFlash);
    if (!active) {
      if (this._rain) this._rain.visible = false;
      return;
    }
    this.stormT = Math.max(0, this.stormT - dt);

    // Update instanced rain streaks centered on camera
    if (this._rain) {
      const q = (ctx.renderer && ctx.renderer.qualityPreset) || 'balanced';
      const cnt = Math.min(this._rainMax, cfg.rainCount[q] || cfg.rainCount.balanced);
      const pos = this._rainPos, sd = this._rainSeeds, cp = P.eye;
      for (let i = 0; i < cnt; i++) {
        const i3 = i * 3, i6 = i * 6;
        sd[i3 + 1] -= 34 * dt;
        if (sd[i3 + 1] < -2) sd[i3 + 1] += 26;
        const x = cp.x + sd[i3], y = cp.y - 4 + sd[i3 + 1], z = cp.z + sd[i3 + 2];
        pos[i6] = x; pos[i6 + 1] = y; pos[i6 + 2] = z;
        pos[i6 + 3] = x - 0.22; pos[i6 + 4] = y - 2.15; pos[i6 + 5] = z;
      }
      this._rain.geometry.attributes.position.needsUpdate = true;
      this._rain.geometry.setDrawRange(0, cnt * 2);
      this._rain.visible = true;
    }

    // Repeated storm lightning strikes
    this.stormStrikeT -= dt;
    if (this.stormStrikeT <= 0) {
      this.stormStrikeT = cfg.strikeInterval;
      const alive = ctx.enemies.enemies.filter((e) => e.alive && e.center.distanceTo(P.center) <= cfg.radius);
      const tgt = alive.length ? alive[Math.floor(Math.random() * alive.length)] : null;
      const pt = tgt ? tgt.center.clone() : P.body.pos.clone().add(new THREE.Vector3(rand(-18, 18), 0, rand(-18, 18)));
      pt.y = Math.max(0.2, pt.y);
      const sky = pt.clone().add(new THREE.Vector3(rand(-3, 3), 36, rand(-3, 3)));
      fx.bolt(sky, pt, 0.2, 0.14, 0.4, 4);
      fx.ring(pt.clone().setY(Math.max(0.15, pt.y - 0.5)), 4.2, 0.3);
      this.stormFlash = 0.65;
      ctx.effects.shakeAmt += 0.18;
      if (ctx.effects.flashLight) ctx.effects.flashLight(pt, cfg.color, 18, 5.8, 0.22);
      if (ctx.destroy) ctx.destroy(pt.clone(), cfg.carveR, { push: 14, debris: 0.32, maxDebris: 20, chunky: true, hot: 0.45, quiet: true });
      if (ctx.effects.crack) ctx.effects.crack(pt, _up, cfg.crackR);
      if (ctx.realVfx) {
        ctx.realVfx.flash(pt, 2.4, 0.1, [1.5, 2.6, 3.8]);
        ctx.realVfx.sparkBurst(pt, null, 12, [1.3, 2.6, 3.8], 14);
      }
      audio.mjolnirBolt(pt);
      if (tgt) {
        this._dmgEnemy(tgt, cfg.strikeDamage, _up.clone().negate(), 'storm', { crit: true });
        ctx.enemies.shock(tgt, 0.35);
      }
      this.fireOdinMissiles(sky.clone().setY(Math.max(12, P.eye.y + 16)), new THREE.Vector3(0, -1, 0), 2, {
        damage: 65, range: cfg.radius, arcLift: -0.25, spread: 0.65,
      });
    }
  }

  _updateOdinMissiles(dt) {
    if (!this._odinPool || !this._odinCore || !this._odinTrail) return;
    const ctx = this.ctx, fx = ctx.spellfx, rv = ctx.realVfx;
    const pool = this._odinPool, wcfg = MJOLNIR_CFG.weapon;
    let instN = 0;
    const dummy = this._odinDummy, qDir = this._odinQuat;
    for (let i = 0; i < pool.length; i++) {
      const m = pool[i];
      if (!m.active) continue;
      m.life -= dt;
      if (m.life <= 0) { m.active = false; continue; }

      // Acquire nearest live enemy if target died
      if (!m.target || !m.target.alive) {
        let best = null, bd = m.range * 0.85;
        if (ctx.enemies && ctx.enemies.enemies) {
          for (const e of ctx.enemies.enemies) {
            if (!e.alive) continue;
            const d = e.center.distanceTo(m.pos);
            if (d < bd) { bd = d; best = e; }
          }
        }
        m.target = best;
      }

      // Smooth homing steering + electric sine weave
      const spd = Math.max(24, m.vel.length());
      if (m.target && m.target.alive) {
        _v.subVectors(m.target.center, m.pos);
        const d = _v.length();
        if (d > 0.01) {
          _v.divideScalar(d);
          const turn = Math.min(1, dt * 8.5);
          m.vel.normalize().lerp(_v, turn).normalize().multiplyScalar(Math.min(72, spd + dt * 18));
        }
      }

      const step = m.vel.length() * dt;
      _v2.copy(m.vel).normalize();
      m.pos.addScaledVector(m.vel, dt);

      // Periodic crackling micro-bolt trailing the missile
      m.arcT -= dt;
      if (m.arcT <= 0 && fx && fx.bolt) {
        m.arcT = 0.08;
        _v3.copy(m.pos).addScaledVector(_v2, -2.2);
        fx.bolt(_v3, m.pos.clone(), 0.05, 0.08, 0.14, 1);
      }

      // Hit check: enemy proximity or ground/wall impact
      let hit = false, hitPt = m.pos, hitE = null, hitN = _up;
      if (ctx.enemies && ctx.enemies.enemies) {
        for (const e of ctx.enemies.enemies) {
          if (!e.alive) continue;
          if (e.center.distanceTo(m.pos) <= wcfg.hitRadius + 0.35 * (e.T.scale || 1)) {
            hit = true; hitPt = e.center.clone(); hitE = e; break;
          }
        }
      }
      if (!hit && ctx.world) {
        const hw = ctx.world.raycast(m.pos, _v2, Math.max(0.5, step * 0.65), SEE_THROUGH);
        if (hw) { hit = true; hitPt = hw.point.clone(); hitN = hw.normal || _up; }
        else if (m.pos.y < -1) { hit = true; hitPt = m.pos.clone().setY(0.15); }
      }

      if (hit) {
        m.active = false;
        if (fx) {
          fx.ring(hitPt.clone().setY(Math.max(0.15, hitPt.y - 0.3)), m.blastR * 0.9, 0.28);
          if (hitE) fx.bolt(hitPt.clone().add(_v.set(rand(-1.4, 1.4), 6.5, rand(-1.4, 1.4))), hitPt, 0.11, 0.1, 0.24, 2);
        }
        if (rv) {
          rv.flash(hitPt, 1.55, 0.1, [1.4, 2.7, 4.0]);
          rv.sparkBurst(hitPt, null, 10, [1.4, 2.7, 4.0], 14);
        }
        if (ctx.destroy && this._carveBudget > 0) {
          this._carveBudget--;
          const cr = Math.max(1.35, Math.min(wcfg.missileCarveR || 1.9, m.blastR * 0.34));
          ctx.destroy(hitPt.clone(), cr, { push: 15, debris: 0.36, maxDebris: 24, chunky: true, hot: 0.42, quiet: true });
          if (ctx.effects.crack) ctx.effects.crack(hitPt, hitN, cr * 1.38);
        }
        if (ctx.effects && ctx.effects.flashLight) ctx.effects.flashLight(hitPt, [0.45, 0.88, 1.0], 12, 4.6, 0.16);
        audio.mjolnirBolt(hitPt);

        // Blast AoE + chain lightning arcs
        const hitList = [];
        if (ctx.enemies && ctx.enemies.enemies) {
          for (const e of ctx.enemies.enemies) {
            if (!e.alive) continue;
            if (e === hitE || e.center.distanceTo(hitPt) <= m.blastR) {
              hitList.push(e);
              this._dmgEnemy(e, m.dmg, _v2, 'odin_missile', { crit: e === hitE });
              ctx.enemies.shock(e, 0.3);
            }
          }
          // Chain bolts off primary target to nearby foes
          let cur = hitE;
          for (let ch = 0; cur && ch < m.chainN; ch++) {
            let nx = null, nd = wcfg.chainRadius;
            for (const e of ctx.enemies.enemies) {
              if (!e.alive || hitList.includes(e)) continue;
              const d = e.center.distanceTo(cur.center);
              if (d < nd) { nd = d; nx = e; }
            }
            if (!nx) break;
            hitList.push(nx);
            if (fx) fx.bolt(cur.center.clone(), nx.center.clone(), 0.08, 0.08, 0.24, 2);
            this._dmgEnemy(nx, Math.round(m.dmg * 0.72), nx.center.clone().sub(cur.center).normalize(), 'odin_missile');
            ctx.enemies.shock(nx, 0.25);
            cur = nx;
          }
        }
        continue;
      }

      // Render instanced Odin lightning-missile lance + gold-electric tail
      qDir.setFromUnitVectors(_up, _v2);
      dummy.position.copy(m.pos);
      dummy.quaternion.copy(qDir);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      this._odinCore.setMatrixAt(instN, dummy.matrix);

      dummy.position.copy(m.pos).addScaledVector(_v2, -0.45);
      dummy.scale.set(0.72, 2.2 + Math.sin(m.life * 40 + i) * 0.45, 0.72);
      dummy.updateMatrix();
      this._odinTrail.setMatrixAt(instN, dummy.matrix);
      instN++;
    }
    this._odinCore.count = instN;
    this._odinTrail.count = instN;
    const vis = instN > 0;
    this._odinCore.visible = vis;
    this._odinTrail.visible = vis;
    if (vis) {
      this._odinCore.instanceMatrix.needsUpdate = true;
      this._odinTrail.instanceMatrix.needsUpdate = true;
    }
  }

  syncBar() {
    if (!this._bar) return;
    const g = this.ctx.game, dom = this.ctx.domain;
    const show = !!(g && g.state === 'play' && !g.menu && !g.wheelOpen && !(dom && dom.cutscene));
    this._bar.style.display = show ? 'flex' : 'none';
  }

  _updateUi() {
    if (!this._ui) return;
    this.syncBar();
    const isTouch = !!(this.ctx.input && (this.ctx.input.touchMode || this.ctx.input.usingTouch));
    for (const [id, ui] of Object.entries(this._ui)) {
      const c = ui.cfg;
      if (id === 'storm') {
        const pct = this.stormT > 0 ? Math.min(1, this.stormT / c.duration) : Math.min(1, this.stormKills / c.killsRequired);
        ui.btn.style.setProperty('--cd-deg', `${Math.round(pct * 360)}deg`);
        ui.fill.style.height = '0%';
        ui.btn.classList.toggle('ult-ready', this.stormReady);
        ui.btn.classList.toggle('active-buff', this.stormT > 0);
        ui.btn.classList.toggle('on-cd', !this.stormReady && this.stormT <= 0);
        ui.sub.textContent = this.stormT > 0 ? `${Math.ceil(this.stormT)}s` : this.stormReady ? (isTouch ? 'READY' : c.keyLabel) : `${this.stormKills}/${c.killsRequired}`;
      } else {
        const left = this.cd[id] || 0;
        const frac = id === 'belt' && this.beltT > 0 ? (this.beltT / c.duration) : left > 0 ? (1 - left / c.cooldown) : 1;
        ui.btn.style.setProperty('--cd-deg', `${Math.round(clamp(frac, 0, 1) * 360)}deg`);
        ui.fill.style.height = '0%';
        ui.btn.classList.toggle('on-cd', left > 0);
        ui.btn.classList.toggle('active-buff', id === 'belt' && this.beltT > 0);
        ui.sub.textContent = id === 'belt' && this.beltT > 0 ? `${Math.ceil(this.beltT)}s` : left > 0 ? `${Math.ceil(left)}s` : (isTouch ? '' : c.keyLabel);
      }
    }
  }

  update(dt) {
    this._carveBudget = 3; // cap voxel carves per frame for rock-solid 60 FPS during barrages
    for (const k of Object.keys(this.cd)) if (this.cd[k] > 0) this.cd[k] = Math.max(0, this.cd[k] - dt);
    if (this.beltT > 0) this.beltT = Math.max(0, this.beltT - dt);

    // Subtle first-person weapon animation pulse on cast
    if (this.animT > 0 && this.ctx.player && this.ctx.player.weapon && this.ctx.player.weapon.recoil) {
      this.animT = Math.max(0, this.animT - dt);
      if (this.animKind === 'slam') this.ctx.player.weapon.recoil.kick(0, -0.18, 0.25);
      else if (this.animKind === 'throw') this.ctx.player.weapon.recoil.kick(0.12, 0.08, -0.3);
      else if (this.animKind === 'bolt' || this.animKind === 'storm') this.ctx.player.weapon.recoil.kick(0, 0.14, 0.05);
    }

    this._updateThrown(dt);
    this._updateChariots(dt);
    this._updateOdinMissiles(dt);
    this._updateStorm(dt);

    this._uiT -= dt;
    if (this._uiT <= 0) { this._uiT = 0.08; this._updateUi(); }
  }
}
