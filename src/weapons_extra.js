// Five new Kingdom of Dawn arsenal weapons (Phase 4):
// 7 QUAKE (Earthbreaker Warhammer) · 8 GLAIVE (Twin Astral Chakrams) · 9 STARBOW (Astral Rail-Longbow)
// 10 REAPER (Crimson Soul Scythe) · 11 MORTAR (Alchemist Arcane Cannon)
// Built strictly with native InkRenderer materials so shading, outlines, and bloom match the world.
import * as THREE from 'three';
import { makeInkMaterial, INK } from './render.js';
import { getTextures } from './textures.js';
import { SEE_THROUGH } from './physics.js';
import { rand, clamp, damp, Spring3, TAU } from './util.js';
import { audio } from './audio.js';
import { attachWeaponGlb } from './weapon_models.js';
import { MJOLNIR_CFG, WEAPON_BOOST, scaleAbilityDamage } from './abilities_config.js';

const _w = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function bx(w, h, d, x, y, z, mat, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
function cyl(r, h, x, y, z, mat, parent, axis = 'z', seg = 8) { const g = new THREE.CylinderGeometry(r, r, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); parent.add(m); return m; }
function sph(r, x, y, z, mat, parent, seg = 8) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat); m.position.set(x, y, z); parent.add(m); return m; }
function hand(mat, x, y, z, parent, dir = [0.4, -0.5, 1], len = 0.42) {
  sph(0.06, x, y, z, mat, parent);
  const d = new THREE.Vector3(...dir).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, len, 7), mat);
  arm.position.set(x + d.x * len / 2, y + d.y * len / 2, z + d.z * len / 2);
  arm.quaternion.setFromUnitVectors(_up, d); parent.add(arm); return arm;
}

class ExtraBase {
  constructor(ctx, cfg) {
    this.ctx = ctx;
    this.name = cfg.name;
    this.hint = cfg.hint;
    this.kind = cfg.kind;
    this.short = cfg.short;
    this.icon = cfg.icon || cfg.kind;
    this.isGun = !!cfg.isGun;
    this.isSpell = !!cfg.isSpell;
    this.isMag = !!cfg.isMag;
    this.maxMana = cfg.maxMana || 100;
    this.mana = this.maxMana;
    this.regenRate = cfg.regenRate || 22;
    this.regenDelay = cfg.regenDelay || 0.6;
    this.regenT = 0;
    this.minCost = cfg.minCost || 0;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.basePos = new THREE.Vector3(0.24, -0.24, -0.4);
    this.baseRot = new THREE.Vector3(0, 0, 0);
    this.recoil = new Spring3(240, 20);
    this.recoilRot = new Spring3(200, 18);
    this.bobT = 0;
    this.equipped = false;
    this.equipAmt = 0;
    const T = getTextures();
    this.wood = makeInkMaterial({ ink: INK.LEATHER, view: true, ...(T ? { albedo: T.tacticalLeather.albedo, normalMap: T.tacticalLeather.normal } : {}) });
    this.steel = makeInkMaterial({ ink: INK.STEEL, view: true, ...(T ? { albedo: T.forgedSteel.albedo, normalMap: T.forgedSteel.normal } : {}) });
    this.gold = makeInkMaterial({ ink: INK.GOLD, view: true });
    this.glove = makeInkMaterial({ ink: INK.LEATHER, view: true, ...(T ? { albedo: T.tacticalLeather.albedo, normalMap: T.tacticalLeather.normal } : {}) });
  }
  get spreadPx() { return 1; }
  equip() { this.equipped = true; this.root.visible = true; this.equipAmt = 0; }
  unequip() { this.equipped = false; this.root.visible = false; if (this.stopCast) this.stopCast(); }
  resetSpell() { this.mana = this.maxMana; this.regenT = 0; }
  refill(frac = 0.5) { this.mana = Math.min(this.maxMana, this.mana + this.maxMana * frac); }
  regen(dt) { this.regenT -= dt; if (this.regenT <= 0) this.mana = Math.min(this.maxMana, this.mana + this.regenRate * dt); }
  animate(dt, st) {
    this.equipAmt = damp(this.equipAmt, this.equipped ? 1 : 0, 12, dt);
    const spd = Math.min(1, (st.speed || 0) / 8);
    this.bobT += dt * (2.2 + spd * 7.5);
    const rv = this.recoil.update(dt);
    const rr = this.recoilRot.update(dt);
    const p = this.root.position, r = this.root.rotation;
    p.copy(this.basePos);
    p.x += Math.cos(this.bobT * 0.5) * 0.01 * spd + rv.x * 0.04;
    p.y += Math.sin(this.bobT) * 0.01 * spd - (1 - this.equipAmt) * 0.28 + rv.y * 0.04;
    p.z += rv.z * 0.08;
    r.set(this.baseRot.x + rr.x * 0.06, this.baseRot.y + rr.y * 0.06, this.baseRot.z + rr.z * 0.06);
    this.update(dt, st);
  }
  frame(dt, st) { this.animate(dt, st); }
}

// 7. QUAKE — Earthbreaker Warhammer (Heavy Crowd-Control Melee)
export class Earthbreaker extends ExtraBase {
  constructor(ctx) {
    super(ctx, { name: 'Earthbreaker', short: 'QUAKE', kind: 'quake', hint: 'Heavy crush sweep · secondary Seismic Slam launches foes', isSpell: false });
    this.basePos.set(0.28, -0.27, -0.44);
    this.swingT = 0; this.swingDur = 0.42; this.hitDone = false; this.cd = 0; this.slamCd = 0; this.slamAir = false;
    this.build();
  }
  build() {
    const g = this.root, dark = makeInkMaterial({ ink: INK.BLACK });
    const rune = makeInkMaterial({ ink: INK.ORANGE, fill: true });
    const raw = [];
    raw.push(cyl(0.032, 1.32, 0, 0, -0.18, this.wood, g, 'z', 8));
    for (const z of [-0.08, 0.14]) raw.push(cyl(0.04, 0.06, 0, 0, z, this.gold, g, 'z', 8));
    raw.push(bx(0.42, 0.22, 0.22, 0, 0.02, -0.82, dark, g));
    raw.push(bx(0.44, 0.14, 0.12, 0, 0.02, -0.82, rune, g));
    for (const sx of [-1, 1]) raw.push(bx(0.04, 0.25, 0.25, sx * 0.22, 0.02, -0.82, this.gold, g));
    attachWeaponGlb('war_hammer', g, {
      targetLen: 1.36,
      pos: [0, 0.02, -0.26],
      rot: [-Math.PI / 2, 0, 0],
      hide: raw,
    });
    hand(this.glove, 0.02, -0.02, 0.06, g, [0.45, -0.45, 1]);
  }
  _seismicSlam() {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.slamCd = 2.8;
    const p = P.body.pos.clone();
    audio.quakeSlam ? audio.quakeSlam(p) : audio.crash(p, 0.95);
    ctx.effects.shakeAmt += 0.65; ctx.input.haptic('crit');
    fx.ring(p.clone().add(_w.set(0, 0.2, 0)), 7.2, 0.48);
    fx.ring(p.clone().add(_w.set(0, 0.5, 0)), 5.0, 0.34);
    if (ctx.effects.flashLight) ctx.effects.flashLight(p, [1.0, 0.58, 0.16], 16, 5.4, 0.28);
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(p, 7.6, 0.45, null, [2.4, 1.55, 0.65]);
      ctx.realVfx.dustBurst(p, 5.2, 10, { size: 1.75 });
      ctx.realVfx.sparkBurst(p, null, 14, [3.4, 1.9, 0.7], 15);
    }
    if (fx.smoke) fx.smoke.burst(p, 8, { hot: 0.35, size: 0.42, rise: 2.2, life: 1.1, radius: 1.8 });
    ctx.effects.strokeBurst(p.clone().add(_w.set(0, 0.5, 0)), INK.ORANGE, 36, 16, { life: 0.44, size: 0.058 });
    for (const e of ctx.enemies.enemies) {
      if (!e.alive || e.center.distanceTo(p) > 6.4 * WEAPON_BOOST.rangeMult) continue;
      const d = e.center.clone().sub(p).setY(0.35).normalize();
      e.body.vel.addScaledVector(d, 10); e.body.vel.y = Math.max(e.body.vel.y, 12.5); e.body.onGround = false;
      ctx.enemies.damage(e, 115, { point: e.center.clone(), dir: d, part: 'torso', source: 'quake', crit: true });
    }
    if (ctx.destroy) ctx.destroy(p.clone().setY(0.1), 2.1, { push: 9, debris: 0.35, hot: 0.2 });
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('SEISMIC SLAM!', 'combo');
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player;
    this.cd = Math.max(0, this.cd - dt);
    this.slamCd = Math.max(0, this.slamCd - dt);
    if (this.slamAir) {
      if (this.slamTimer > 0) {
        this.slamTimer -= dt;
        if (this.slamTimer <= 0) P.body.vel.y = Math.min(P.body.vel.y, -24);
      }
      if (P.body.onGround) { this.slamAir = false; this.slamTimer = 0; this._seismicSlam(); }
    }
    if (st.aim && !st.blockFire && this.slamCd <= 0) {
      if (!P.body.onGround) { P.body.vel.y = Math.min(P.body.vel.y, -26); this.slamAir = true; this.slamTimer = 0; this.slamCd = 2.8; }
      else { P.body.vel.y = Math.max(P.body.vel.y, 8.2); P.body.onGround = false; this.slamAir = true; this.slamTimer = 0.14; this.slamCd = 2.8; }
      this.recoilRot.kick(-10, 0, 2);
    }
    if (this.swingT > 0) {
      this.swingT -= dt;
      const t = clamp(1 - this.swingT / this.swingDur, 0, 1);
      this.root.rotation.z += 1.4 - 2.9 * t;
      this.root.rotation.x += 0.6 - 1.3 * t;
      this.root.position.x += 0.25 - 0.55 * t;
      if (!this.hitDone && t > 0.38) {
        this.hitDone = true;
        const hits = ctx.enemies.inArc(P.eye, P.forward, 3.8 * WEAPON_BOOST.rangeMult, Math.cos(1.1));
        for (const h of hits) {
          const d = h.enemy.center.clone().sub(P.center).normalize();
          h.enemy.body.vel.addScaledVector(d, 13); h.enemy.body.vel.y = Math.max(h.enemy.body.vel.y, 5);
          ctx.enemies.damage(h.enemy, 105, { point: h.enemy.center.clone(), dir: d, part: 'torso', source: 'quake', crit: false });
        }
        if (hits.length) {
          audio.quakeSlam ? audio.quakeSlam(P.eye) : audio.crash(P.eye, 0.7);
          ctx.game.hitstop(0.08, 0.15); ctx.effects.shakeAmt += 0.24; ctx.input.haptic('crit');
        }
      }
    } else if ((st.firePressed || st.fire) && !st.blockFire && this.cd <= 0) {
      this.swingT = this.swingDur; this.hitDone = false; this.cd = 0.54;
      audio.katanaSwing(); this.recoil.kick(0, 0, 1.4);
    }
  }
}

// 8. GLAIVE — Twin Astral Chakrams (Ricochet Boomerang)
export class AstralChakrams extends ExtraBase {
  constructor(ctx) {
    super(ctx, { name: 'Astral Chakrams', short: 'GLAIVE', kind: 'glaive', hint: 'Throws ricocheting chakram · secondary Orbital Ring shields you', isSpell: true, maxMana: 100, regenRate: 24, regenDelay: 0.5, minCost: 14 });
    this.basePos.set(0.24, -0.2, -0.38);
    this.cd = 0; this.orbitT = 0; this.orbitCd = 0; this.orbitBlades = [];
    this.build();
  }
  build() {
    const g = this.root, edge = makeInkMaterial({ ink: INK.BOLT, fill: true });
    this.ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 6, 20), this.gold);
    this.ringMesh.position.set(0, 0, -0.28); this.ringMesh.rotation.x = Math.PI * 0.42; g.add(this.ringMesh);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      const b = bx(0.05, 0.012, 0.09, Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17, edge, this.ringMesh);
      b.rotation.y = -a;
    }
    hand(this.glove, 0.04, -0.05, 0.08, g, [0.45, -0.5, 1]);
  }
  _throw(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.cd = ult ? 0.25 : 0.62;
    if (!ult) { this.mana = Math.max(0, this.mana - 14); this.regenT = this.regenDelay; }
    audio.glaiveThrow ? audio.glaiveThrow(P.eye) : audio.runeWave();
    this.ringMesh.visible = false;
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 16), makeInkMaterial({ ink: INK.GOLD, fill: true }));
    mesh.position.copy(P.eye).addScaledVector(P.forward, 0.8);
    ctx.scene.add(mesh);
    let dir = P.forward.clone(), hits = 0, returning = false, t = 0;
    const hitSet = new Set();
    fx.add({
      update: (dt) => {
        t += dt; mesh.rotation.x = Math.PI * 0.5; mesh.rotation.z += dt * 22;
        if (!returning) {
          mesh.position.addScaledVector(dir, 30 * dt);
          for (const e of ctx.enemies.enemies) {
            if (!e.alive || hitSet.has(e) || e.center.distanceTo(mesh.position) > 1.25) continue;
            hitSet.add(e); hits++;
            ctx.enemies.damage(e, 68, { point: e.center.clone(), dir: dir.clone(), part: 'torso', source: 'glaive', crit: false });
            ctx.effects.strokeBurst(e.center, INK.GOLD, 16, 11, { life: 0.3, size: 0.045 });
            fx.ring(e.center.clone(), 2.4, 0.22);
            if (ctx.effects.flashLight) ctx.effects.flashLight(e.center, [1.0, 0.82, 0.28], 9, 3.6, 0.14);
            // ricochet to next enemy within 8m
            let next = null, nd = 8.2;
            for (const o of ctx.enemies.enemies) { if (!o.alive || hitSet.has(o)) continue; const d = o.center.distanceTo(mesh.position); if (d < nd) { nd = d; next = o; } }
            if (next && hits < 4) dir.subVectors(next.center, mesh.position).normalize();
            else { returning = true; break; }
          }
          const hw = ctx.world.raycast(mesh.position, dir, 1.0, SEE_THROUGH);
          if (hw || t > 0.72 || hits >= 4) returning = true;
        } else {
          _w.subVectors(P.eye, mesh.position);
          const d = _w.length();
          if (d < 1.35) {
            this.ringMesh.visible = true;
            this.cd = Math.min(this.cd, 0.08);
            return false;
          }
          mesh.position.addScaledVector(_w.divideScalar(d), 34 * dt);
        }
        if (t > 2.2) { this.ringMesh.visible = true; return false; }
        return true;
      },
      dispose: () => { this.ringMesh.visible = true; ctx.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); },
    });
  }
  _orbitalRing(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.orbitCd = ult ? 2.8 : 6.0;
    if (!ult) { this.mana = Math.max(0, this.mana - 30); this.regenT = this.regenDelay; }
    const blades = Array.from({ length: 3 }, () => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 5, 14), makeInkMaterial({ ink: INK.BOLT, fill: true }));
      ctx.scene.add(m); return m;
    });
    let t = 0, hitT = 0;
    audio.glaiveThrow ? audio.glaiveThrow(P.center) : audio.runeWave();
    fx.add({
      update: (dt) => {
        t += dt; hitT -= dt;
        blades.forEach((b, i) => {
          const a = t * 7.5 + (i * TAU) / 3;
          b.position.set(P.center.x + Math.cos(a) * 2.1, P.center.y, P.center.z + Math.sin(a) * 2.1);
          b.rotation.x = Math.PI * 0.5; b.rotation.z = a * 2;
        });
        if (ctx.enemies.projectiles) {
          ctx.enemies.projectiles.deflectArc(P.center, P.forward, 2.7, -1, P);
        }
        if (hitT <= 0) {
          hitT = 0.25;
          for (const e of ctx.enemies.enemies) {
            if (e.alive && e.center.distanceTo(P.center) < 2.9) {
              ctx.enemies.damage(e, 34, { point: e.center.clone(), dir: _up.clone(), part: 'torso', source: 'glaive', crit: false });
            }
          }
        }
        return t < 4.0 && P.alive;
      },
      dispose: () => { for (const b of blades) { ctx.scene.remove(b); b.geometry.dispose(); b.material.dispose(); } },
    });
  }
  update(dt, st) {
    const ult = ultOnCheck(this.ctx);
    this.cd = Math.max(0, this.cd - dt);
    this.orbitCd = Math.max(0, this.orbitCd - dt);
    this.ringMesh.rotation.z += dt * 4.5;
    if (!ult) this.regen(dt); else this.mana = this.maxMana;
    if (st.aim && !st.blockFire && this.orbitCd <= 0 && (ult || this.mana >= 30)) this._orbitalRing(ult);
    if ((st.firePressed || st.fire) && !st.blockFire && this.cd <= 0 && (ult || this.mana >= 14)) this._throw(ult);
  }
}

// 9. STARBOW — Astral Rail-Longbow (Precision / Anti-Dragon Sniper)
export class Starbow extends ExtraBase {
  constructor(ctx) {
    super(ctx, { name: 'Starbow', short: 'STAR', kind: 'starbow', hint: 'Hold to draw piercing light-lance (3x vs Dragons) · secondary Starfall', isSpell: true, isGun: true, maxMana: 100, regenRate: 22, regenDelay: 0.6, minCost: 16 });
    this.basePos.set(0.2, -0.2, -0.4);
    this.charge = 0; this.charging = false; this.cd = 0; this.rainCd = 0;
    this.build();
  }
  build() {
    const g = this.root, starM = makeInkMaterial({ ink: INK.GOLD, fill: true });
    const raw = [];
    for (const sy of [-1, 1]) {
      const limb = bx(0.032, 0.36, 0.04, 0, sy * 0.2, -0.18, this.gold, g);
      limb.rotation.x = sy * -0.28;
      raw.push(limb);
    }
    this.string = bx(0.005, 0.72, 0.005, 0, 0, -0.01, starM, g);
    this.arrow = cyl(0.008, 0.62, 0, 0, -0.22, starM, g, 'z', 6);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0, -0.6); g.add(this.muzzle);
    attachWeaponGlb('recurve_bow', g, {
      targetLen: 1.05,
      pos: [0, 0, -0.14],
      rot: [0, Math.PI, 0],
      hide: raw,
    });
    hand(this.glove, -0.01, -0.04, -0.10, g, [-0.28, -0.5, 1.0], 0.34);
  }
  _fireLance(c, ult) {
    const ctx = this.ctx, P = ctx.player;
    this.cd = 0.28;
    if (!ult) { this.mana = Math.max(0, this.mana - Math.round(16 + 14 * c)); this.regenT = this.regenDelay; }
    audio.starbowShot ? audio.starbowShot(P.eye) : audio.crossbowFire(P.eye);
    ctx.input.haptic('crit');
    const o = P.eye, d = P.forward.clone();
    const hitW = ctx.world.raycast(o, d, 180, SEE_THROUGH);
    const maxD = hitW ? hitW.dist : 180;
    const endPt = hitW ? hitW.point.clone() : o.clone().addScaledVector(d, maxD);
    this.muzzle.getWorldPosition(_w);
    ctx.effects.tracer(_w, endPt, INK.GOLD, 0.058 + 0.058 * c, 0.26);
    if (ctx.effects.flashLight) ctx.effects.flashLight(_w, [1.0, 0.84, 0.36], 11, 4.4, 0.16);
    // Pierce EVERY enemy in line; 3x bonus damage against flying Sky Dragons
    let rem = maxD, start = o.clone(), ignore = null;
    for (let k = 0; k < 6; k++) {
      const he = ctx.enemies.raycast(start, d, rem, ignore);
      if (!he) break;
      const isDragon = !!he.enemy.T.flying;
      const baseDmg = 95 + 185 * c;
      const dmg = Math.round(baseDmg * (he.part === 'head' ? 1.8 : 1) * (isDragon ? 3 : 1));
      ctx.enemies.damage(he.enemy, dmg, { point: he.point.clone(), dir: d.clone(), part: he.part, source: 'starbow', crit: he.part === 'head' || isDragon });
      ctx.effects.strokeBurst(he.point, INK.GOLD, 18, 12, { life: 0.32, size: 0.048 });
      ctx.spellfx && ctx.spellfx.ring(he.point.clone(), isDragon ? 4.4 : 2.6, 0.24);
      ignore = he.enemy; rem -= he.dist; start.copy(he.point).addScaledVector(d, 0.25);
      if (rem <= 0.5) break;
    }
    if (hitW) ctx.effects.bulletImpact(hitW.point, hitW.normal, INK.GOLD);
  }
  _starfall(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.rainCd = ult ? 2.0 : 5.0;
    if (!ult) { this.mana = Math.max(0, this.mana - 32); this.regenT = this.regenDelay; }
    const hitW = ctx.world.raycast(P.eye, P.forward, 55, SEE_THROUGH);
    const target = hitW ? hitW.point.clone() : P.eye.clone().addScaledVector(P.forward, 20);
    target.y = Math.max(0.2, target.y);
    let left = 12, t = 0;
    fx.ring(target.clone().add(_w.set(0, 0.2, 0)), 6.6, 1.8);
    if (ctx.effects.flashLight) ctx.effects.flashLight(target, [1.0, 0.82, 0.32], 16, 4.8, 0.38);
    fx.add({
      update: (dt) => {
        t -= dt;
        if (t <= 0 && left > 0) {
          t = 0.16; left--;
          const p = target.clone().add(_w2.set(rand(-4.8, 4.8), 0, rand(-4.8, 4.8)));
          const s = p.clone().add(_w3.set(rand(-2, 2), 28, rand(-2, 2)));
          ctx.effects.tracer(s, p, INK.GOLD, 0.095, 0.3);
          ctx.effects.strokeBurst(p, INK.GOLD, 12, 9, { life: 0.28, size: 0.044 });
          fx.ring(p.clone(), 2.8, 0.22);
          audio.bladeRain && audio.bladeRain(p);
          for (const e of ctx.enemies.enemies) {
            if (e.alive && e.center.distanceTo(p) < 3.6) ctx.enemies.damage(e, 58, { point: e.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'starbow', crit: false });
          }
        }
        return left > 0;
      },
      dispose: () => {},
    });
  }
  update(dt, st) {
    const ult = ultOnCheck(this.ctx);
    this.cd = Math.max(0, this.cd - dt); this.rainCd = Math.max(0, this.rainCd - dt);
    if (!ult && !this.charging) this.regen(dt); else if (ult) this.mana = this.maxMana;
    if (st.aim && !st.blockFire && this.rainCd <= 0 && (ult || this.mana >= 32)) this._starfall(ult);
    const fire = st.fire && !st.blockFire;
    if (fire && !this.charging && this.cd <= 0 && (ult || this.mana >= 16)) { this.charging = true; this.charge = 0; }
    if (this.charging) {
      this.charge = Math.min(1, this.charge + dt / (ult ? 0.35 : 0.72));
      this.string.position.z = -0.01 + this.charge * 0.16;
      this.arrow.position.z = -0.22 + this.charge * 0.14;
      if (!fire) { const c = this.charge; this.charging = false; this.charge = 0; this._fireLance(c, ult); }
    } else {
      this.string.position.z = -0.01;
      this.arrow.position.z = -0.22;
    }
  }
  stopCast() { this.charging = false; this.charge = 0; }
}

// 10. REAPER — Crimson Soul Scythe (Lifesteal & Domain Builder)
export class SoulScythe extends ExtraBase {
  constructor(ctx) {
    super(ctx, { name: 'Soul Scythe', short: 'REAP', kind: 'reaper', hint: '160° sweep heals +4 HP & +2.5% Domain · secondary Soul Harvest pulls & marks', isSpell: false });
    this.basePos.set(0.28, -0.24, -0.44);
    this.swingT = 0; this.swingDur = 0.34; this.hitDone = false; this.cd = 0; this.pullCd = 0;
    this.build();
  }
  build() {
    const g = this.root, dark = makeInkMaterial({ ink: INK.BLACK }), crim = makeInkMaterial({ ink: INK.RED, fill: true });
    const raw = [];
    raw.push(cyl(0.024, 1.48, 0, 0, -0.22, dark, g, 'z', 8));
    // Sweeping curved crescent scythe blade (fallback until GLB loads)
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.quadraticCurveTo(0.24, 0.3, 0.62, 0.12); sh.quadraticCurveTo(0.32, 0.12, 0.06, -0.08); sh.closePath();
    const bg = new THREE.ShapeGeometry(sh, 10); bg.rotateY(-Math.PI * 0.5); bg.rotateZ(-0.2);
    const blade = new THREE.Mesh(bg, crim); blade.position.set(0, 0.04, -0.92); g.add(blade); raw.push(blade);
    attachWeaponGlb('scythe', g, {
      targetLen: 1.56,
      pos: [0.02, -0.02, -0.36],
      rot: [Math.PI, -Math.PI / 2, -0.55],
      hide: raw,
    });
    hand(this.glove, 0.02, -0.02, 0.1, g, [0.45, -0.45, 1]);
  }
  _soulHarvest() {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.pullCd = 3.2;
    audio.reaperSwing ? audio.reaperSwing(P.eye) : audio.katanaSwing();
    const fwd = P.forward.clone();
    fx.ring(P.eye.clone().addScaledVector(fwd, 5.5), 5.2, 0.35);
    let n = 0;
    for (const e of ctx.enemies.enemies) {
      if (!e.alive) continue;
      _w.subVectors(e.center, P.eye);
      const d = _w.length();
      if (d > 14 || d < 1.2) continue;
      if (_w.divideScalar(d).dot(fwd) < 0.68) continue;
      e.soulMark = true; n++;
      const pull = P.center.clone().sub(e.center).normalize();
      e.body.vel.addScaledVector(pull, 14); e.body.vel.y = Math.max(e.body.vel.y, 4);
      ctx.effects.tracer(P.eye.clone().addScaledVector(fwd, 0.9), e.center.clone(), INK.PINK, 0.04, 0.25);
    }
    if (n > 0 && ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop(`SOUL MARK ×${n}`, 'combo');
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player;
    this.cd = Math.max(0, this.cd - dt); this.pullCd = Math.max(0, this.pullCd - dt);
    if (st.aim && !st.blockFire && this.pullCd <= 0) this._soulHarvest();
    if (this.swingT > 0) {
      this.swingT -= dt;
      const t = clamp(1 - this.swingT / this.swingDur, 0, 1);
      this.root.rotation.z += 1.6 - 3.3 * t;
      this.root.rotation.y += -0.6 + 1.3 * t;
      this.root.position.x += 0.28 - 0.58 * t;
      if (!this.hitDone && t > 0.34) {
        this.hitDone = true;
        const hits = ctx.enemies.inArc(P.eye, P.forward, 3.8 * WEAPON_BOOST.rangeMult, Math.cos(1.4)); // ~160 deg wide sweep
        for (const h of hits) {
          ctx.enemies.damage(h.enemy, 84, { point: h.enemy.center.clone(), dir: P.forward.clone(), part: 'torso', source: 'reaper', crit: false });
          P.hp = Math.min(P.maxHp, P.hp + 4);
          if (ctx.domain && ctx.domain.cd > 0) ctx.domain.cd = Math.max(0, ctx.domain.cd - (ctx.domain.cdMax || 35) * 0.025);
        }
        if (hits.length) {
          const hp = P.eye.clone().addScaledVector(P.forward, 2.0);
          ctx.effects.strokeBurst(hp, INK.RED, 18, 12, { life: 0.28, size: 0.046 });
          if (ctx.effects.flashLight) ctx.effects.flashLight(hp, [1.0, 0.16, 0.26], 11, 4.2, 0.18);
          audio.reaperSwing ? audio.reaperSwing(P.eye) : audio.katanaHit();
          ctx.game.hitstop(0.06, 0.2); ctx.effects.shakeAmt += 0.16;
        }
      }
    } else if ((st.firePressed || st.fire) && !st.blockFire && this.cd <= 0) {
      this.swingT = this.swingDur; this.hitDone = false; this.cd = 0.44;
      audio.katanaSwing();
    }
  }
}

// 11. MORTAR — Alchemist Arcane Cannon (Bouncing Grenades + Cluster Barrage)
export class ArcaneMortar extends ExtraBase {
  constructor(ctx) {
    super(ctx, { name: 'Arcane Cannon', short: 'MORTAR', kind: 'mortar', hint: 'Hold for dotted arc preview · secondary 5-bomblet Cluster', isSpell: true, isGun: true, maxMana: 100, regenRate: 20, regenDelay: 0.7, minCost: 22 });
    this.basePos.set(0.24, -0.22, -0.38);
    this.cd = 0; this.clustCd = 0; this.aiming = false;
    this.dots = [];
    this.build();
  }
  build() {
    const g = this.root, dark = makeInkMaterial({ ink: INK.BLACK }), green = makeInkMaterial({ ink: INK.GREEN, fill: true });
    cyl(0.088, 0.62, 0, 0, -0.3, dark, g, 'z', 10);
    cyl(0.098, 0.055, 0, 0, -0.58, this.gold, g, 'z', 10);
    cyl(0.098, 0.055, 0, 0, -0.1, this.gold, g, 'z', 10);
    sph(0.068, 0, 0.08, -0.25, green, g, 8);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0, -0.64); g.add(this.muzzle);
    hand(this.glove, 0.03, -0.09, 0.14, g, [0.45, -0.6, 1]);
    // Dotted ballistic preview pool
    const dm = makeInkMaterial({ ink: INK.GREEN, fill: true });
    const dg = new THREE.SphereGeometry(0.08, 6, 6);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(dg, dm); m.visible = false; this.ctx.scene.add(m); this.dots.push(m);
    }
  }
  _hideDots() { for (const d of this.dots) d.visible = false; }
  _updateDots() {
    const P = this.ctx.player;
    this.muzzle.getWorldPosition(_w);
    const v = P.forward.clone().multiplyScalar(21).add(_w2.set(0, 5.5, 0));
    for (let i = 0; i < this.dots.length; i++) {
      const t = (i + 1) * 0.09;
      this.dots[i].position.set(_w.x + v.x * t, _w.y + v.y * t - 0.5 * 22 * t * t, _w.z + v.z * t);
      this.dots[i].visible = true;
    }
  }
  _launch(cluster, ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this._hideDots();
    if (cluster) this.clustCd = ult ? 1.8 : 4.2; else this.cd = ult ? 0.35 : 0.72;
    if (!ult) { this.mana = Math.max(0, this.mana - (cluster ? 32 : 22)); this.regenT = this.regenDelay; }
    audio.mortarLob ? audio.mortarLob(P.eye) : audio.explosion(P.eye);
    this.muzzle.getWorldPosition(_w);
    const m = new THREE.Mesh(new THREE.SphereGeometry(cluster ? 0.22 : 0.16, 10, 8), makeInkMaterial({ ink: cluster ? INK.ORANGE : INK.GREEN, fill: true }));
    m.position.copy(_w); ctx.scene.add(m);
    const v = P.forward.clone().multiplyScalar(21).add(_w2.set(0, 5.5, 0));
    let t = 0, split = false;
    const explode = (pos, dmg = 165, r = 5.6) => {
      ctx.effects.explosion(pos, r * 0.68, cluster ? INK.ORANGE : INK.GREEN);
      fx.ring(pos.clone(), r * 1.18, 0.38);
      if (fx.smoke) fx.smoke.burst(pos, 7, { hot: 0.55, size: 0.36, rise: 3.0, life: 1.3, radius: r * 0.25 });
      if (ctx.effects.flashLight) ctx.effects.flashLight(pos, cluster ? [1.0, 0.55, 0.18] : [0.38, 1.0, 0.48], 14, 4.8, 0.26);
      audio.explosion(pos);
      ctx.enemies.blastEnemies(pos, r, dmg, null, 'mortar');
    };
    fx.add({
      update: (dt) => {
        t += dt; v.y -= 22 * dt;
        const step = v.length() * dt;
        _w3.copy(v).normalize();
        const hw = ctx.world.raycast(m.position, _w3, step + 0.16, SEE_THROUGH);
        if (hw) {
          m.position.copy(hw.point).addScaledVector(hw.normal, 0.18);
          v.reflect(hw.normal).multiplyScalar(0.55);
          if (hw.normal.y > 0.5 && v.length() < 4) { explode(m.position); return false; }
        } else {
          m.position.addScaledVector(v, dt);
        }
        if (cluster && !split && t >= 0.42) {
          split = true;
          for (let i = 0; i < 5; i++) {
            const bm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), makeInkMaterial({ ink: [INK.FIRE, INK.BOLT, INK.ARCANE, INK.GREEN, INK.ORANGE][i], fill: true }));
            bm.position.copy(m.position); ctx.scene.add(bm);
            const bv = v.clone().multiplyScalar(0.6).add(new THREE.Vector3(rand(-7, 7), rand(2, 6), rand(-7, 7)));
            let bt = 0;
            fx.add({
              update: (bdt) => {
                bt += bdt; bv.y -= 22 * bdt; bm.position.addScaledVector(bv, bdt);
                const bh = ctx.world.raycast(bm.position, _up.clone().negate(), 0.25, SEE_THROUGH);
                if (bh || bt > 1.2) { explode(bm.position, 82, 3.8); return false; }
                return true;
              },
              dispose: () => { ctx.scene.remove(bm); bm.geometry.dispose(); bm.material.dispose(); },
            });
          }
          return false;
        }
        if (t >= 1.5) { explode(m.position); return false; }
        return true;
      },
      dispose: () => { ctx.scene.remove(m); m.geometry.dispose(); m.material.dispose(); },
    });
  }
  update(dt, st) {
    const ult = ultOnCheck(this.ctx);
    this.cd = Math.max(0, this.cd - dt); this.clustCd = Math.max(0, this.clustCd - dt);
    if (!ult) this.regen(dt); else this.mana = this.maxMana;
    if (st.aim && !st.blockFire && this.clustCd <= 0 && (ult || this.mana >= 32)) this._launch(true, ult);
    const fire = st.fire && !st.blockFire;
    if (fire && this.cd <= 0 && (ult || this.mana >= 22)) {
      this.aiming = true; this._updateDots();
    } else if (this.aiming && !fire) {
      this.aiming = false; this._launch(false, ult);
    } else if (!fire) this._hideDots();
  }
  unequip() { this.aiming = false; this._hideDots(); super.unequip(); }
}

// 12. JERICHO — Iron Man 1 Opening Cluster Missile Launcher (Massive Area-of-Effect Siege Weapon)
// Stage 1: Fires a sleek titanium-gold main warhead with roaring contrail smoke.
// Stage 2: Mid-air separation splits it into 18 micro-munitions fanning radially in an umbrella arc.
// Stage 3: Delayed cascading shockwave blanketing a 22m AoE zone with fiery craters, rubble & knockback.
// Secondary (SALVO): Fires a quick 3-warhead spread (6 mini-missiles each = 18 rapid carpet hits).
let _missileAssets = null;
export function getMissileAssets() {
  if (_missileAssets) return _missileAssets;
  const T = getTextures();
  _missileAssets = {
    mGeo: new THREE.CylinderGeometry(0.068, 0.095, 0.78, 8).rotateX(Math.PI / 2),
    tipGeo: new THREE.ConeGeometry(0.07, 0.28, 8).rotateX(-Math.PI / 2),
    finGeo: new THREE.BoxGeometry(0.32, 0.014, 0.19),
    flameGeo: new THREE.ConeGeometry(0.07, 0.34, 6).rotateX(Math.PI / 2),
    subGeo: new THREE.CylinderGeometry(0.032, 0.042, 0.34, 6).rotateX(Math.PI / 2),
    subTipGeo: new THREE.ConeGeometry(0.034, 0.13, 6).rotateX(-Math.PI / 2),
    subFinGeo: new THREE.BoxGeometry(0.14, 0.008, 0.085),
    subFlameGeo: new THREE.ConeGeometry(0.034, 0.16, 6).rotateX(Math.PI / 2),
    bodyMat: makeInkMaterial({ ink: INK.STEEL, ...(T ? { albedo: T.titaniumPod.albedo, normalMap: T.titaniumPod.normal } : {}) }),
    goldMat: makeInkMaterial({ ink: INK.GOLD }),
    glowMat: makeInkMaterial({ ink: INK.FIRE, fill: true }),
    crimsonMat: makeInkMaterial({ ink: INK.RED, fill: true }),
  };
  return _missileAssets;
}
export function buildSharedMissileMesh(isSub = false, crimson = false) {
  const A = getMissileAssets();
  const scale = isSub ? 0.44 : 1.0;
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(isSub ? A.subGeo : A.mGeo, A.bodyMat));
  const tip = new THREE.Mesh(isSub ? A.subTipGeo : A.tipGeo, crimson ? A.crimsonMat : A.goldMat);
  tip.position.z = -0.46 * scale; grp.add(tip);
  const fGeo = isSub ? A.subFinGeo : A.finGeo;
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(fGeo, A.goldMat);
    f.position.z = 0.28 * scale;
    f.rotation.z = (i * Math.PI) / 2;
    grp.add(f);
  }
  const ex = new THREE.Mesh(isSub ? A.subFlameGeo : A.flameGeo, crimson ? A.crimsonMat : A.glowMat);
  ex.position.z = 0.44 * scale;
  grp.add(ex);
  grp.userData.noShadow = true;
  grp.userData.exhaust = ex;
  return grp;
}

export class JerichoMissile extends ExtraBase {
  constructor(ctx) {
    super(ctx, {
      name: 'Jericho Missile',
      short: 'JERICHO',
      icon: 'jericho',
      kind: 'jericho',
      hint: 'Primary: Iron Man Jericho (18-missile split & 22m blast) · Secondary: 3-Warhead Salvo',
      isSpell: true,
      maxMana: 100,
      regenRate: 18,
      regenDelay: 0.75,
      minCost: 34,
    });
    this.basePos.set(0.28, -0.22, -0.44);
    this.cd = 0;
    this.salvoCd = 0;
    this.build();
  }
  build() {
    const g = this.root;
    const T = getTextures();
    const podMat = makeInkMaterial({ ink: INK.STEEL, view: true, ...(T ? { albedo: T.titaniumPod.albedo, normalMap: T.titaniumPod.normal } : {}) });
    const dark = makeInkMaterial({ ink: INK.BLACK, view: true, ...(T ? { albedo: T.forgedSteel.albedo, normalMap: T.forgedSteel.normal } : {}) });
    const glow = makeInkMaterial({ ink: INK.FIRE, fill: true, view: true });
    const tip = makeInkMaterial({ ink: INK.GOLD, view: true });
    const glass = makeInkMaterial({ ink: INK.BOLT, fill: true, view: true });

    // 1. Main brushed-titanium missile housing with beveled gold top rail & dark undercarriage
    bx(0.16, 0.145, 0.58, 0, 0.0, -0.18, podMat, g);
    bx(0.175, 0.024, 0.48, 0, 0.078, -0.19, this.gold, g);
    bx(0.172, 0.028, 0.46, 0, -0.078, -0.18, dark, g);
    // Hinged angled launch-bay doors splayed slightly open at muzzle
    for (const sx of [-1, 1]) {
      const door = bx(0.016, 0.125, 0.22, sx * 0.094, 0.01, -0.37, podMat, g);
      door.rotation.y = sx * -0.28;
      // Twin side cylindrical thruster/battery tubes with riveted dark clamp collars
      cyl(0.032, 0.36, sx * 0.102, -0.026, -0.12, dark, g, 'z', 10);
      for (const cz of [-0.24, -0.02]) cyl(0.038, 0.026, sx * 0.102, -0.026, cz, this.gold, g, 'z', 10);
      // Cooling louvre fins along side chassis
      for (let k = 0; k < 4; k++) bx(0.014, 0.048, 0.024, sx * 0.088, 0.038, -0.06 - k * 0.042, dark, g);
    }
    // 2. Three detailed finned micro-warheads nested in the launch bay
    for (const [ox, oy] of [[-0.042, 0.026], [0.042, 0.026], [0, -0.028]]) {
      cyl(0.022, 0.16, ox, oy, -0.45, podMat, g, 'z', 8);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.023, 0.09, 8), tip);
      cone.rotation.x = -Math.PI / 2; cone.position.set(ox, oy, -0.57); g.add(cone);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), glow);
      core.position.set(ox, oy, -0.605); g.add(core);
    }
    // 3. Recessed black muzzle blast collar + top amber target-designator optic scope
    cyl(0.092, 0.045, 0, 0, -0.47, dark, g, 'z', 12);
    bx(0.048, 0.056, 0.19, 0.046, 0.112, -0.26, dark, g);
    cyl(0.026, 0.08, 0.046, 0.116, -0.35, this.gold, g, 'z', 10);
    sph(0.018, 0.046, 0.116, -0.39, glass, g, 8);
    // Side laser rangefinder lens
    sph(0.016, 0.088, 0.068, -0.36, glow, g, 8);
    // Ergonomic trigger grip & stitched-leather gloved hands
    bx(0.046, 0.14, 0.075, -0.01, -0.13, 0.06, dark, g).rotation.x = 0.25;
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.0, -0.62);
    g.add(this.muzzle);
    hand(this.glove, -0.02, -0.11, 0.14, g, [0.35, -0.6, 1]);
    hand(this.glove, 0.045, -0.09, -0.2, g, [-0.25, -0.8, 0.9]);
  }
  _detonateSub(pos, dmg, rad, heavy) {
    const ctx = this.ctx, fx = ctx.spellfx;
    if (heavy && ctx.effects.boom) ctx.effects.boom(pos, rad * 0.92);
    else ctx.effects.explosion(pos, rad * 0.62, INK.FIRE);
    if (ctx.effects.flashLight) ctx.effects.flashLight(pos, [1.0, 0.58, 0.16], heavy ? 22 : 12, heavy ? 6.5 : 3.6, heavy ? 0.36 : 0.22);
    if (fx) {
      fx.ring(pos.clone(), rad * 1.18, heavy ? 0.68 : 0.38);
      fx.smoke.burst(pos, heavy ? 10 : 4, { hot: 0.78, size: heavy ? 0.48 : 0.28, rise: 4.0, life: heavy ? 2.1 : 1.1, radius: rad * 0.28 });
    }
    if (ctx.destroy && ctx.level && ctx.level.vox && (heavy || Math.random() < 0.45)) {
      ctx.destroy(pos.clone(), heavy ? 2.5 : 1.35, { push: heavy ? 20 : 12, debris: 0.45, maxDebris: heavy ? 46 : 18, chunky: heavy, hot: 0.72, quiet: true });
    }
    if (ctx.level && ctx.level.breakables && ctx.breakHit) {
      for (const br of ctx.level.breakables) {
        if (br.alive && br.pos.distanceTo(pos) <= rad * 0.85) ctx.breakHit(br, 99999, br.pos.clone(), _up.clone());
      }
    }
    ctx.enemies.blastEnemies(pos, rad, dmg, null, 'jericho');
    for (const e of ctx.enemies.enemies) {
      if (!e.alive) continue;
      const d = e.center.distanceTo(pos);
      if (d <= rad) {
        ctx.enemies.ignite(e, 3.8, 24);
        if (!e.T.boss) {
          _w2.subVectors(e.center, pos).normalize();
          e.body.vel.addScaledVector(_w2, 14 * (1 - d / (rad + 1)));
          e.body.vel.y = Math.max(e.body.vel.y, 7.2);
          e.body.onGround = false;
        }
      }
    }
  }
  _spawnJericho(salvo, ult, yawOffset = 0, pitchBoost = 0) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    if (P) P.cleaveSafeT = Math.max(P.cleaveSafeT || 0, 7.0); // Never crushed by own Jericho debris
    const warhead = buildSharedMissileMesh(false, false);

    const start = new THREE.Vector3();
    this.muzzle.getWorldPosition(start);
    const dir = P.forward.clone();
    if (yawOffset !== 0) dir.applyAxisAngle(_up, yawOffset);
    dir.y = clamp(dir.y + (salvo ? 0.16 : 0.26) + pitchBoost, -0.35, 0.75);
    dir.normalize();
    warhead.position.copy(start);
    warhead.lookAt(_w.copy(start).add(dir));
    ctx.scene.add(warhead);
    if (ctx.effects.flashLight) ctx.effects.flashLight(start, [1.0, 0.65, 0.25], 10, 4.2, 0.16);
    if (ctx.realVfx) {
      ctx.realVfx.flash(start, 1.45, 0.1, [3.0, 2.0, 0.9]);
      ctx.realVfx.smokePlume(start, 1.25, 0.85, { vy: 1.5, shade: 0.45, a: 0.62 });
    }

    const speed = salvo ? 32 : 34;
    const vel = dir.clone().multiplyScalar(speed);
    const splitAt = salvo ? 0.36 : 0.52;
    const subCount = salvo ? 6 : 18;
    let t = 0, smokeT = 0;

    const doSplit = (origin) => {
      audio.jerichoSplit(origin);
      ctx.effects.strokeBurst(origin, INK.GOLD, salvo ? 14 : 32, 13, { life: 0.38, size: 0.06 });
      if (ctx.effects.flashLight) ctx.effects.flashLight(origin, [1.0, 0.72, 0.3], 18, 5.2, 0.28);
      if (ctx.realVfx) {
        ctx.realVfx.flash(origin, salvo ? 2.4 : 4.2, 0.14, [3.2, 2.2, 1.0]);
        ctx.realVfx.shockRing(origin, salvo ? 6.5 : 12.5, 0.5);
        ctx.realVfx.smokePlume(origin, salvo ? 2.2 : 3.6, 1.4, { vy: 2.2, shade: 0.38, a: 0.72 });
      }
      if (fx) {
        fx.ring(origin.clone(), salvo ? 5.0 : 9.5, 0.44);
        fx.smoke.burst(origin, salvo ? 5 : 11, { hot: 0.55, size: 0.34, rise: 1.8, life: 1.8, radius: 0.9 });
      }
      // Stage 2 -> Stage 3: Iconic radial umbrella fan of finned micro-munitions across a 22m AoE carpet!
      const flatFwd = new THREE.Vector3(P.forward.x, 0, P.forward.z).normalize();
      if (flatFwd.lengthSq() < 1e-4) flatFwd.set(0, 0, -1);
      const flatRight = new THREE.Vector3().crossVectors(flatFwd, _up).normalize();
      const targets = ctx.enemies.enemies.filter((e) => e.alive && e.center.distanceTo(origin) < 38);
      const impacts = [];
      let boomTriggered = false, boomFired = false;

      for (let i = 0; i < subCount; i++) {
        const sub = buildSharedMissileMesh(true, i % 2 === 0);
        sub.position.copy(origin);
        ctx.scene.add(sub);

        const ang = (i / subCount) * Math.PI * 2 + rand(-0.18, 0.18);
        const spreadR = salvo ? rand(2.5, 7.5) : rand(3.0, 12.5);
        const goal = targets.length && i < targets.length * 2
          ? targets[i % targets.length].center.clone().add(new THREE.Vector3(rand(-1.8, 1.8), 0, rand(-1.8, 1.8)))
          : origin.clone().addScaledVector(flatFwd, salvo ? rand(4, 14) : rand(5, 22)).addScaledVector(flatRight, Math.cos(ang) * spreadR);
        goal.y = ctx.world.groundBelow(goal.x, origin.y + 8, goal.z, 55);
        if (goal.y < -4) goal.y = 0;

        // Umbrella arc launch velocity: flares wide upward before slamming down
        const sv = new THREE.Vector3(
          Math.cos(ang) * rand(8, 15) + flatFwd.x * rand(2, 8),
          rand(9, 17),
          Math.sin(ang) * rand(8, 15) + flatFwd.z * rand(2, 8)
        );
        let st = 0, sSmoke = 0;
        const dur = salvo ? rand(0.45, 0.65) : rand(0.55, 0.85);
        fx.add({
          update: (sdt) => {
            st += sdt;
            const k = clamp(st / dur, 0, 1);
            // Smooth homing curve downward to target carpet point
            _w.subVectors(goal, sub.position);
            const steer = (8 + k * 28) * sdt;
            sv.lerp(_w.clone().normalize().multiplyScalar(28 + k * 14), Math.min(1, steer * 0.22));
            sv.y -= (14 + k * 18) * sdt;
            sub.position.addScaledVector(sv, sdt);
            sub.lookAt(_w2.copy(sub.position).add(sv));
            if (sub.userData.exhaust) sub.userData.exhaust.scale.setScalar(0.75 + Math.random() * 0.65);
            sSmoke -= sdt;
            if (sSmoke <= 0) {
              sSmoke = 0.04;
              ctx.effects._spawn('drop', sub.position, _w3.set(rand(-0.5, 0.5), rand(0.2, 0.8), rand(-0.5, 0.5)), {
                size: 0.065, life: 0.65, ink: Math.random() < 0.38 ? INK.FIRE : INK.SMOKE, fill: Math.random() < 0.38, gravity: -0.35, drag: 1.4, collide: null, grow: 2.0, shrink: true,
              });
            }
            const ground = st > 0.2 && (sub.position.y <= goal.y + 0.35 || st >= dur);
            if (ground) {
              const pImpact = sub.position.clone();
              pImpact.y = Math.max(0.15, goal.y + 0.2);
              ctx.effects.strokeBurst(pImpact, INK.ORANGE, 7, 9, { life: 0.24, size: 0.04 });
              if (!boomFired) {
                impacts.push(pImpact);
                // Wait briefly on the initial cluster for the iconic Iron Man 1 delayed shockwave!
                if (!boomTriggered && (salvo || impacts.length >= Math.min(4, subCount))) {
                  boomTriggered = true;
                  const center = pImpact.clone();
                  let waitT = salvo ? 0.06 : 0.28;
                  fx.add({
                    update: (wdt) => {
                      waitT -= wdt;
                      if (waitT > 0) return true;
                      boomFired = true;
                      // Stage 3: Iconic Jericho Rolling Concussion Wave!
                      audio.jerichoBlast(center);
                      ctx.effects.shakeAmt += salvo ? 0.6 : 1.95;
                      if (ctx.input && ctx.input.haptic) ctx.input.haptic('kill');
                      P.flashFx = Math.max(P.flashFx, salvo ? 0.12 : 0.24);
                      P.kickFov(salvo ? 1.8 : 3.6);
                      if (fx) {
                        fx.ring(center.clone().add(_w.set(0, 0.6, 0)), salvo ? 12 : 26, salvo ? 0.5 : 0.95);
                        if (!salvo) fx.ring(center.clone().add(_w.set(0, 3.2, 0)), 18, 0.72);
                      }
                      const pts = impacts.length ? impacts.splice(0, impacts.length) : [center];
                      for (let j = 0; j < pts.length; j++) {
                        this._detonateSub(pts[j], salvo ? 220 : 380, salvo ? 5.5 : 7.8, !salvo && j < 4);
                      }
                      if (!salvo && ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('JERICHO DETONATION!', 'combo');
                      return false;
                    },
                    dispose: () => {},
                  });
                }
              } else {
                // Late arriving sub-munitions detonate once into the inferno
                this._detonateSub(pImpact, salvo ? 160 : 280, salvo ? 4.8 : 6.4, false);
              }
              return false;
            }
            return true;
          },
          dispose: () => { ctx.scene.remove(sub); },
        });
      }
    };

    fx.add({
      update: (dt) => {
        t += dt;
        const step = vel.length() * dt;
        _w3.copy(vel).normalize();
        const hw = ctx.world.raycast(warhead.position, _w3, step + 0.3, SEE_THROUGH);
        const he = ctx.enemies.raycast(warhead.position, _w3, step + 0.4);
        if (hw || he || t >= splitAt) {
          doSplit(hw ? hw.point.clone().addScaledVector(hw.normal, 0.6) : warhead.position.clone());
          return false;
        }
        warhead.position.addScaledVector(vel, dt);
        vel.y -= 6 * dt;
        warhead.lookAt(_w.copy(warhead.position).add(vel));
        if (warhead.userData.exhaust) warhead.userData.exhaust.scale.setScalar(0.85 + Math.random() * 0.55);
        smokeT -= dt;
        if (smokeT <= 0) {
          smokeT = 0.024;
          ctx.effects._spawn('drop', warhead.position, _w2.set(rand(-0.8, 0.8), rand(-0.4, 0.6), rand(-0.8, 0.8)), {
            size: 0.16, life: 0.85, ink: Math.random() < 0.4 ? INK.FIRE : INK.SMOKE, fill: Math.random() < 0.4, gravity: -0.65, drag: 1.35, collide: null, grow: 2.5, shrink: true,
          });
        }
        return true;
      },
      dispose: () => { ctx.scene.remove(warhead); },
    });
  }
  _fire(salvo, ult) {
    const ctx = this.ctx, P = ctx.player;
    this.cd = ult ? 0.55 : salvo ? 1.55 : 2.1;
    this.salvoCd = this.cd;
    if (!ult) {
      const cost = salvo ? 40 : 34;
      this.mana = Math.max(0, this.mana - cost);
      this.regenT = this.regenDelay;
    }
    audio.jerichoLaunch(P.eye);
    ctx.effects.shakeAmt += salvo ? 0.24 : 0.32;
    this.recoil.kick(0, 0, 0.35);
    this.recoilRot.kick(-5, 0, 0);
    P.kickFov(salvo ? 1.6 : 2.2);
    if (salvo) {
      this._spawnJericho(true, ult, -0.18, 0);
      this._spawnJericho(true, ult, 0, 0.06);
      this._spawnJericho(true, ult, 0.18, 0);
    } else {
      this._spawnJericho(false, ult, 0, 0);
    }
  }
  update(dt, st) {
    const ult = ultOnCheck(this.ctx);
    this.cd = Math.max(0, this.cd - dt);
    this.salvoCd = Math.max(0, this.salvoCd - dt);
    if (!ult) this.regen(dt); else this.mana = this.maxMana;
    if (st.aim && !st.blockFire && this.salvoCd <= 0 && (ult || this.mana >= 40)) {
      this._fire(true, ult);
    } else if ((st.firePressed || st.fire) && !st.blockFire && this.cd <= 0 && (ult || this.mana >= 34)) {
      this._fire(false, ult);
    }
  }
  stopCast() {}
}

function ultOnCheck(ctx) { return !!(ctx && ctx.domain && ctx.domain.active); }

// 13. THOR — Mjölnir (First-Person Storm Hammer + Homing Odin-Force Lightning Missiles)
export class MjolnirHammer extends ExtraBase {
  constructor(ctx) {
    super(ctx, {
      name: 'Mjölnir',
      short: 'THOR',
      kind: 'mjolnir',
      icon: 'quake',
      hint: 'Primary: 3 homing Odin missiles · Alt: 10-missile Odin Barrage',
      isSpell: false,
    });
    this.basePos.set(0.30, -0.25, -0.45);
    this.swingT = 0; this.swingDur = 0.34; this.hitDone = false;
    this.cd = 0; this.barrageCd = 0; this.auraT = 0;
    this.build();
  }
  build() {
    const g = this.root;
    const pivot = this.hammerPivot = new THREE.Group();
    g.add(pivot);
    const boltMat = makeInkMaterial({ ink: INK.BOLT, fill: true });
    const goldMat = makeInkMaterial({ ink: INK.GOLD, fill: true });
    const steelMat = makeInkMaterial({ ink: INK.STEEL, noCut: true });
    const raw = [];
    raw.push(cyl(0.032, 0.92, 0, -0.02, -0.22, this.wood, pivot, 'z', 8));
    raw.push(bx(0.38, 0.24, 0.22, 0, 0.04, -0.62, steelMat, pivot));
    attachWeaponGlb('war_hammer', pivot, {
      targetLen: 1.18,
      pos: [0.0, 0.03, -0.20],
      rot: [-Math.PI / 2, 0, 0],
      hide: raw,
    });
    // Crackling Odin-Force rune halo framing outside the hammer head + orbiting lightning orbs
    this.runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.011, 6, 24), boltMat);
    this.runeRing.position.set(0, 0.03, -0.58);
    this.runeRing.rotation.set(Math.PI * 0.45, 0, 0);
    pivot.add(this.runeRing);
    this.orbs = [];
    for (let i = 0; i < 3; i++) {
      const o = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), i === 0 ? goldMat : boltMat);
      pivot.add(o);
      this.orbs.push(o);
    }
    hand(this.glove, 0.02, -0.03, 0.08, g, [0.45, -0.45, 1]);
  }
  _fireOdin(count, dmg, range, spread = 0.45, arcLift = 0.34) {
    const ctx = this.ctx, P = ctx.player, m = ctx.mjolnir;
    if (!m || !m.fireOdinMissiles) return;
    const muzzle = P.eye.clone().addScaledVector(P.forward, 1.0).addScaledVector(P.right, 0.26).addScaledVector(_up, -0.1);
    m.fireOdinMissiles(muzzle, P.forward, count, { damage: dmg, range, spread, arcLift });
    if (ctx.spellfx && ctx.spellfx.bolt) {
      const tip = muzzle.clone().addScaledVector(P.forward, 3.2);
      ctx.spellfx.bolt(muzzle, tip, 0.08, 0.12, 0.18, 2);
    }
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player, ult = ultOnCheck(ctx);
    const wcfg = MJOLNIR_CFG.weapon;
    this.cd = Math.max(0, this.cd - dt);
    this.barrageCd = Math.max(0, this.barrageCd - dt);
    this.auraT += dt;
    // Hide held hammer briefly while physically thrown via Throw (H)
    if (this.hammerPivot) this.hammerPivot.visible = !(ctx.mjolnir && ctx.mjolnir.thrown);
    if (this.runeRing) {
      this.runeRing.rotation.z = this.auraT * 3.2;
      const pulse = 0.94 + Math.sin(this.auraT * 9.0) * 0.1;
      this.runeRing.scale.setScalar(pulse);
    }
    if (this.orbs) {
      this.orbs.forEach((o, i) => {
        const a = this.auraT * 5.2 + (i * TAU) / 3;
        o.position.set(Math.cos(a) * 0.27, 0.03 + Math.sin(a * 1.7) * 0.12, -0.58 + Math.sin(a) * 0.2);
      });
    }

    // Secondary (Alt-Fire): Odin-Force 10-Missile Homing Lightning Barrage (16 in Domain!)
    if (st.aim && !st.blockFire && this.barrageCd <= 0) {
      this.barrageCd = ult ? 0.72 : wcfg.barrageCd;
      const cnt = ult ? 16 : wcfg.barrageCount;
      this._fireOdin(cnt, wcfg.barrageDamage, wcfg.barrageRange * WEAPON_BOOST.rangeMult * 0.7, 0.85, 0.56);
      audio.mjolnirBolt ? audio.mjolnirBolt(P.eye) : audio.thunder(P.eye);
      ctx.effects.shakeAmt += 0.34; ctx.input.haptic('crit'); P.kickFov(3.5);
      this.recoilRot.kick(-11, 0, 2); this.recoil.kick(0, 0.14, 0.6);
      if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('ODIN BARRAGE!', 'combo');
    }

    // Primary: Thunder Hammer cleave + 3 homing Odin-Force lightning missiles (6 in Domain!)
    if (this.swingT > 0) {
      this.swingT -= dt;
      const t = clamp(1 - this.swingT / this.swingDur, 0, 1);
      this.root.rotation.z += 1.3 - 2.6 * t;
      this.root.rotation.x += 0.5 - 1.2 * t;
      this.root.position.x += 0.2 - 0.45 * t;
      if (!this.hitDone && t > 0.24) {
        this.hitDone = true;
        const reach = wcfg.meleeRange * (ult ? 1.45 : 1.0);
        const hits = ctx.enemies.inArc(P.eye, P.forward, reach, Math.cos(1.15));
        for (const h of hits) {
          const e = h.enemy;
          const d = e.center.clone().sub(P.center).normalize();
          e.body.vel.addScaledVector(d, 13); e.body.vel.y = Math.max(e.body.vel.y, 4.5);
          ctx.enemies.damage(e, scaleAbilityDamage(wcfg.meleeDamage, e, 1), { point: e.center.clone(), dir: d, part: 'torso', source: 'mjolnir_hammer', crit: ult });
          ctx.enemies.shock(e, 0.35);
        }
        this._fireOdin(ult ? 6 : wcfg.missileCount, wcfg.missileDamage, wcfg.missileRange, 0.44, 0.30);
        // Carve wall/ground crater + fracture crack decal whenever Mjölnir strikes stone/earth
        let struckWorld = false;
        const hw = ctx.world && ctx.world.raycast(P.eye, P.forward, reach + 0.6, SEE_THROUGH);
        if (hw && ctx.destroy) {
          struckWorld = true;
          const cr = ult ? wcfg.meleeCarveR * 1.45 : wcfg.meleeCarveR;
          ctx.destroy(hw.point.clone(), cr, { push: 16, debris: 0.46, maxDebris: 42, chunky: true, hot: 0.25 });
          if (ctx.effects && ctx.effects.crack) {
            const cSize = ult ? wcfg.meleeCrackR * 1.15 : wcfg.meleeCrackR * 0.9;
            ctx.effects.crack(hw.point, hw.normal, cSize);
            // Also try a hairline fracture on the rim just beside the carved hole
            const side = new THREE.Vector3().crossVectors(hw.normal, Math.abs(hw.normal.y) > 0.8 ? new THREE.Vector3(1, 0, 0) : _up).normalize();
            ctx.effects.crack(hw.point.clone().addScaledVector(side, cr + 0.55), hw.normal, cSize * 0.72);
          }
          if (ctx.realVfx) {
            ctx.realVfx.dustBurst(hw.point, cr * 1.4, 7, { size: 1.5 });
            ctx.realVfx.sparkBurst(hw.point, hw.normal, 14, [1.4, 2.7, 4.0], 14);
          }
          if (ctx.effects && ctx.effects.flashLight) ctx.effects.flashLight(hw.point, [0.45, 0.88, 1.0], 14, 5.2, 0.22);
          if (ctx.spellfx && ctx.spellfx.ring) ctx.spellfx.ring(hw.point.clone().addScaledVector(hw.normal, 0.14), cr * 1.6, 0.32);
        }
        if (hits.length || struckWorld) {
          audio.mjolnirSlam ? audio.mjolnirSlam(hw ? hw.point : P.eye) : audio.thunder(P.eye);
          ctx.effects.shakeAmt += struckWorld ? 0.34 : 0.22; ctx.input.haptic('crit');
        } else {
          audio.mjolnirThrow ? audio.mjolnirThrow() : audio.katanaSwing();
        }
      }
    } else if ((st.firePressed || st.fire) && !st.blockFire && this.cd <= 0 && !(ctx.mjolnir && ctx.mjolnir.thrown)) {
      this.swingT = this.swingDur; this.hitDone = false; this.cd = ult ? 0.24 : wcfg.meleeCd;
      audio.katanaSwing(); this.recoil.kick(0, 0.08, 1.1);
    }
  }
  stopCast() {}
}
