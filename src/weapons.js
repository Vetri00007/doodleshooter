// First-person weapons: three spells (Dragon's Breath, Storm Rod, Void Orb) and the Runeblade.
import * as THREE from 'three';
import { makeInkMaterial, makeFlameMaterial, INK, shared } from './render.js';
import { getTextures } from './textures.js';
import { FlameStream } from './spellfx.js';
import { SEE_THROUGH } from './physics.js';
import { rand, clamp, damp, lerp, choose, Spring3, TAU } from './util.js';
import { audio } from './audio.js';
import { attachWeaponGlb } from './weapon_models.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function bx(w, h, d, x, y, z, mat, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
function cyl(r, h, x, y, z, mat, parent, axis = 'z', seg = 8) { const g = new THREE.CylinderGeometry(r, r, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); parent.add(m); return m; }
function sph(r, x, y, z, mat, parent, seg = 8) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat); m.position.set(x, y, z); parent.add(m); return m; }
function star(n = 7, r1 = 0.16, r2 = 0.06) { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = i % 2 === 0 ? r1 : r2; if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return new THREE.ShapeGeometry(s); }
function frame(w, h, t, d, x, y, z, mat, parent) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); bx(w, t, d, 0, h / 2, 0, mat, g); bx(w, t, d, 0, -h / 2, 0, mat, g); bx(t, h, d, -w / 2, 0, 0, mat, g); bx(t, h, d, w / 2, 0, 0, mat, g); return g; }
// doodle fist + forearm heading back toward the shoulder
function hand(mat, x, y, z, parent, dir = [0.4, -0.5, 1], len = 0.42) {
  sph(0.062, x, y, z, mat, parent); const d = new THREE.Vector3(...dir).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, len, 7), mat); arm.position.set(x + d.x * len / 2, y + d.y * len / 2, z + d.z * len / 2);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); parent.add(arm); return arm;
}
function makeFlash(parent, x, y, z, scale, ink = INK.ORANGE) {
  const fm = makeInkMaterial({ ink, fill: true, side: THREE.DoubleSide }); const g = new THREE.Group();
  g.add(new THREE.Mesh(star(7, 0.16, 0.06), fm)); const s2 = new THREE.Mesh(star(5, 0.11, 0.04), fm); s2.rotation.y = Math.PI / 2; g.add(s2);
  const s3 = new THREE.Mesh(star(5, 0.1, 0.04), fm); s3.rotation.x = Math.PI / 2; g.add(s3);
  g.position.set(x, y, z); g.scale.setScalar(scale); g.visible = false; parent.add(g); return g;
}
let _muzzleLight = null;
function pulseMuzzleLight(ctx, pos, color, intensity = 4.0, radius = 8, life = 0.05) {
  if (ctx.realVfx) {
    ctx.realVfx.flash(pos, Math.min(2.2, Math.max(0.65, radius * 0.13)), Math.max(0.06, life * 1.1), [color[0] * 2.4, color[1] * 2.2, color[2] * 2.0]);
  }
  if (!ctx.renderer || !ctx.renderer.addLight) return;
  if (_muzzleLight && !_muzzleLight.dead) {
    _muzzleLight.pos.copy(pos); _muzzleLight.color = color; _muzzleLight.intensity = intensity; _muzzleLight.radius = radius; _muzzleLight.life = life; _muzzleLight.max = life;
  } else {
    _muzzleLight = ctx.renderer.addLight({ pos, color, radius, intensity, life });
  }
}

class ViewModel {
  constructor(ctx) {
    this.ctx = ctx; this.root = new THREE.Group(); this.scale = 0.46; this.root.scale.setScalar(this.scale); this.root.visible = false;
    this.basePos = new THREE.Vector3(0.2, -0.17, -0.36); this.baseRot = new THREE.Vector3(0, 0, 0);
    this.aimPos = new THREE.Vector3(0, -0.13, -0.3); this.adsFov = 60; this.isGun = false;
    this.recoil = new Spring3(260, 18); this.recoilRot = new Spring3(220, 16);
    this.swayPos = new THREE.Vector3(); this.swayRot = new THREE.Vector3();
    this.aimAmt = 0; this.sprintAmt = 0; this.equipT = 0;
    // shared PBR looks for all first-person models: stitched leather gloves, carved timber, forged steel and gold
    const T = getTextures();
    this.glove = makeInkMaterial({ ink: INK.LEATHER, view: true, ...(T ? { albedo: T.tacticalLeather.albedo, normalMap: T.tacticalLeather.normal } : {}) });
    this.wood = makeInkMaterial({ ink: INK.ORANGE, view: true, ...(T ? { albedo: T.tacticalLeather.albedo, normalMap: T.tacticalLeather.normal } : {}) });
    this.steel = makeInkMaterial({ ink: INK.STEEL, view: true, ...(T ? { albedo: T.forgedSteel.albedo, normalMap: T.forgedSteel.normal } : {}) });
    this.gold = makeInkMaterial({ ink: INK.GOLD, view: true, ...(T ? { albedo: T.titaniumPod.albedo, normalMap: T.titaniumPod.normal } : {}) });
  }
  setSight(x, y, z, dist) { this.aimPos.set(-x * this.scale, -y * this.scale, -z * this.scale - dist); }
  equip() { this.equipT = 0; this.root.visible = true; }
  unequip() { this.root.visible = false; }
  animate(dt, st) {
    const lx = clamp(st.lookDelta.x, -0.12, 0.12), ly = clamp(st.lookDelta.y, -0.12, 0.12);
    this.aimAmt = damp(this.aimAmt, st.aim ? 1 : 0, 14, dt); const ia = 1 - this.aimAmt;
    this.swayPos.x = damp(this.swayPos.x, lx * 0.5 * (0.3 + 0.7 * ia), 10, dt); this.swayPos.y = damp(this.swayPos.y, ly * 0.35 * (0.3 + 0.7 * ia), 10, dt);
    this.swayRot.y = damp(this.swayRot.y, lx * 1.4 * ia, 10, dt); this.swayRot.x = damp(this.swayRot.x, ly * 0.9 * ia, 10, dt);
    this.swayRot.z = damp(this.swayRot.z, (-lx * 1.8 - st.strafe * 0.06) * ia, 8, dt);
    const bobX = Math.sin(st.bobPhase) * 0.013 * st.bobAmt * (0.15 + 0.85 * ia), bobY = Math.abs(Math.cos(st.bobPhase)) * 0.013 * st.bobAmt * (0.15 + 0.85 * ia);
    this.sprintAmt = damp(this.sprintAmt, st.sprinting && !st.aim ? 1 : 0, 8, dt);
    this.recoil.update(dt); this.recoilRot.update(dt);
    this.equipT = Math.min(1, this.equipT + dt * 3.2); const eq = 1 - easeOut(this.equipT);
    const p = this.root.position, r = this.root.rotation; const rk = this.recoil.value, rr = this.recoilRot.value; const ads = this.aimAmt;
    p.copy(this.basePos).lerp(this.aimPos, ads);
    p.x += this.swayPos.x + bobX + rk.x * (0.3 + 0.7 * ia) + this.sprintAmt * 0.06;
    p.y += this.swayPos.y + bobY + rk.y * (0.3 + 0.7 * ia) - eq * 0.32 - st.landDip * 0.35 * ia - this.sprintAmt * 0.09;
    p.z += rk.z + this.sprintAmt * 0.05;
    r.set(this.baseRot.x * ia + this.swayRot.x + rr.x - eq * 0.9 + this.sprintAmt * 0.4 + st.landDip * 0.5 * ia,
      this.baseRot.y * ia + this.swayRot.y + rr.y * (0.4 + 0.6 * ia) - this.sprintAmt * 0.55,
      this.baseRot.z * ia + this.swayRot.z + rr.z * (0.3 + 0.7 * ia) + this.sprintAmt * 0.18 + st.slideTilt * 0.4 * ia);
    // once you are properly behind a scope, the gun itself would just block the sight picture
    if (this.scope) this.root.visible = this.aimAmt < 0.8;
    this.update(dt, st);
  }
}

// ============================== spells ==============================
// Three spells and a runeblade. None of them fire bullets: the Dragon's Breath throws a stream of
// spline fire that sets things alight, the Storm Rod channels lightning that jumps between enemies,
// and the Void Orb is charged in the palm and thrown to open a singularity. They run on mana that
// comes back on its own, so there is no reloading.
const _w = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3(), _w4 = new THREE.Vector3(), _w5 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

class Spell extends ViewModel {
  constructor(ctx, cfg) {
    super(ctx); Object.assign(this, cfg); this.isSpell = true; this.mana = this.maxMana; this.regenT = 0;
    this.dark = makeInkMaterial({ ink: INK.BLACK }); this.basePos.set(0.22, -0.2, -0.38);
  }
  get spreadPx() { return 1; }
  resetSpell() { this.mana = this.maxMana; this.regenT = 0; this.stopCast(); }
  refill(frac) { this.mana = Math.min(this.maxMana, this.mana + this.maxMana * frac); }
  regen(dt) { this.regenT -= dt; if (this.regenT <= 0) this.mana = Math.min(this.maxMana, this.mana + this.regenRate * dt); }
  stopCast() {}
  unequip() { this.stopCast(); super.unequip(); }
  // other players in a match that a test says are caught by the spell
  _hurtPlayers(test, dmg) {
    const ctx = this.ctx; if (!ctx.targets) return;
    for (const t of ctx.targets()) { if (t.isLocal || !t.alive || !(ctx.canHurt && ctx.canHurt(t))) continue; if (test(t)) ctx.hitPlayer(t, dmg, { point: t.center.clone(), dir: ctx.player.forward.clone(), part: 'torso', source: this.kind, crit: false }); }
  }
}

// ---------------- domain ultimates ----------------
// Inside your own domain every weapon awakens: mana is unlimited and each one calls down something
// the size of the world. These pick their targets among the enemies inside the domain, favouring
// what you are looking at, and fall back to the ground where you aim.
const ultOn = (ctx) => { const D = ctx.domain; return !!(D && D.active && !D.remote && D.inside(ctx.player.body.pos)); };
function ultTargets(ctx) { const D = ctx.domain; return ctx.enemies.enemies.filter((e) => e.alive && e.state !== 'spawn' && e.center.distanceTo(D.center) < D.r); }
function pickUltTarget(ctx) {
  const P = ctx.player, list = ultTargets(ctx);
  if (list.length) {
    let best = null, bs = -9;
    for (const e of list) { _w.subVectors(e.center, P.eye); const d = _w.length(); const sc = _w.divideScalar(d).dot(P.forward) * 1.5 - d / 60 + Math.random() * 0.9; if (sc > bs) { bs = sc; best = e; } }
    return { point: best.center.clone(), enemy: best };
  }
  const hit = ctx.world.raycast(P.eye, P.forward, 60); const p = hit ? hit.point.clone() : P.eye.clone().addScaledVector(P.forward, 25);
  p.x += rand(-6, 6); p.z += rand(-6, 6); p.y = Math.max(0, ctx.world.groundBelow(p.x, p.y + 20, p.z, 60)); return { point: p, enemy: null };
}
const _hurtNear = (ctx, p, r, dmg, kind) => { if (!ctx.targets) return; for (const t of ctx.targets()) { if (t.isLocal || !t.alive || !(ctx.canHurt && ctx.canHurt(t))) continue; if (t.center.distanceTo(p) < r) ctx.hitPlayer(t, dmg, { point: t.center.clone(), dir: _up.clone(), part: 'torso', source: kind, crit: false }); } };
// METEOR: a blazing rock streaks down from the sky and bursts into a pillar of fire
function spawnMeteor(ctx, tg) {
  const fx = ctx.spellfx, end = tg.point.clone(); end.y = Math.max(end.y - 0.8, ctx.world.groundBelow(end.x, end.y + 2, end.z, 10));
  const start = end.clone().add(new THREE.Vector3(rand(-16, 16), 75, rand(-16, 16)));
  const g = new THREE.Group(); g.userData.noShadow = true; const coreMat = makeInkMaterial({ ink: INK.FIRE, fill: true }), shellMat = makeFlameMaterial({ core: INK.FIRE, mid: INK.ORANGE, tip: INK.RED, scroll: 7, erode: 0.45 });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), coreMat), shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), shellMat); g.add(core, shell); g.position.copy(start); ctx.scene.add(g);
  let t = 0; const DUR = rand(0.5, 0.7); audio.meteorFall(end);
  fx.add({
    update: (dt) => {
      t += dt; const k = Math.min(1, t / DUR); g.position.lerpVectors(start, end, k * k); shell.rotation.x += dt * 9; shell.rotation.y += dt * 7; shell.scale.setScalar(1 + Math.sin(t * 40) * 0.08);
      for (let i = 0; i < 4; i++) ctx.effects._spawn('drop', g.position, _w2.set(rand(-2, 2), rand(1, 4), rand(-2, 2)), { size: rand(0.2, 0.45), life: rand(0.2, 0.4), ink: i % 2 ? INK.FIRE : INK.ORANGE, fill: true, gravity: -2, drag: 2, collide: null, grow: 2, shrink: false });
      if (Math.random() < 0.6) fx.smoke.spawn(g.position, { hot: 0.35, size: rand(0.3, 0.5), rise: 1.2, life: rand(1, 1.8), spread: 0.5 });
      if (k < 1) return true;
      // impact
      ctx.effects.boom(end, 5.5); ctx.effects.shakeAmt = Math.min(ctx.effects.shakeAmt, 1.0); if (ctx.destroy) ctx.destroy(end, 3.4, { push: 14, hot: 0.3 }); fx.ring(_w.copy(end).add(_w2.set(0, 0.3, 0)), 9, 0.45);
      for (let i = 0; i < 14; i++) { _w.set(rand(-1, 1), rand(0.3, 1), rand(-1, 1)).normalize(); fx.smoke.spawn(_w2.copy(end).addScaledVector(_w, rand(0.3, 1.5)), { hot: 0.4, vel: _w.multiplyScalar(rand(4, 10)), size: rand(0.3, 0.55), grow: 2.2, rise: 1.6, life: rand(1.2, 2.2), spread: 0.4 }); }
      spawnFirePillar(ctx, end);
      for (const e of ctx.enemies.enemies) { if (!e.alive) continue; const d = e.center.distanceTo(end); if (d < 6.5) { ctx.enemies.damage(e, 160 + 240 * (1 - d / 6.5), { point: e.center.clone(), dir: _w.subVectors(e.center, end).normalize(), part: 'torso', source: 'flame', crit: false }); ctx.enemies.ignite(e, 6, 50); } }
      if (ctx.blastBreakables) ctx.blastBreakables(end, 5); _hurtNear(ctx, end, 6, 120, 'flame');
      return false;
    },
    dispose: () => { ctx.scene.remove(g); core.geometry.dispose(); shell.geometry.dispose(); coreMat.dispose(); shellMat.dispose(); },
  });
}
function spawnFirePillar(ctx, p) {
  const geo = new THREE.CylinderGeometry(1.1, 2.0, 14, 18, 8, true); geo.translate(0, 7, 0);
  const mat = makeFlameMaterial({ core: INK.FIRE, mid: INK.ORANGE, tip: INK.RED, scroll: 9, erode: 0.8 }); mat.uniforms.uScroll.value = 9;
  const m = new THREE.Mesh(geo, mat); m.userData.noShadow = true; m.position.copy(p); m.scale.set(1, 0.01, 1); ctx.scene.add(m);
  let t = 0;
  ctx.spellfx.add({ update: (dt) => { t += dt; m.scale.y = Math.min(1, t / 0.15); m.rotation.y += dt * 2; m.scale.x = m.scale.z = 1 + t * 0.6; mat.uniforms.uAge.value = Math.max(0, (t - 0.15) / 0.8); return t < 1.0; }, dispose: () => { ctx.scene.remove(m); geo.dispose(); mat.dispose(); } });
}
// JUDGMENT: lightning as thick as a tower drops from the sky onto a target, then arcs to its neighbours
function skyStrike(ctx, tg) {
  const fx = ctx.spellfx, p = tg.point.clone(); const top = p.clone().add(new THREE.Vector3(rand(-7, 7), 85, rand(-7, 7)));
  if (ctx.destroy) ctx.destroy(p, 1.8, { push: 8 });
  fx.bolt(top, p, 0.34, 0.22, 0.12, 5); fx.bolt(top, p, 0.13, 0.18, 0.2, 2); fx.bolt(top.clone().add(_w.set(rand(-4, 4), 0, rand(-4, 4))), p, 0.06, 0.15, 0.3, 1);
  const gnd = p.clone(); gnd.y = Math.max(0, ctx.world.groundBelow(p.x, p.y + 1, p.z, 10)) + 0.2;
  fx.ring(gnd, 6.5, 0.35); ctx.effects.strokeBurst(p, INK.BOLT, 30, 16, { life: 0.4, size: 0.05 }); fx.smoke.burst(gnd, 8, { dark: 1, size: 0.3, rise: 2.4, life: 1.6, radius: 0.8 });
  const h = ctx.world.raycast(_w.copy(p).add(_w2.set(0, 2, 0)), _w2.set(0, -1, 0), 8); if (h) ctx.effects.decal(h.point, h.normal, INK.BLACK, rand(1.6, 2.4), 'splat');
  ctx.domain.pulse(0.9); ctx.effects.shakeAmt = Math.min(1.1, ctx.effects.shakeAmt + 0.25); audio.skyStrike(p);
  const hit = [];
  for (const e of ctx.enemies.enemies) { if (!e.alive) continue; if (e.center.distanceTo(p) < 3.6) { hit.push(e); ctx.enemies.damage(e, 190, { point: e.center.clone(), dir: _up.clone(), part: 'torso', source: 'storm', crit: false }); ctx.enemies.shock(e, 0.7); } }
  let from = p;
  for (const e of ctx.enemies.enemies.filter((x) => x.alive && !hit.includes(x) && x.center.distanceTo(p) < 11).slice(0, 3)) { fx.bolt(from, e.center, 0.07, 0.15, 0.4, 1); ctx.enemies.damage(e, 85, { point: e.center.clone(), dir: _up.clone(), part: 'torso', source: 'storm', crit: false }); ctx.enemies.shock(e, 0.5); from = e.center; }
  _hurtNear(ctx, p, 3.6, 130, 'storm');
}
// THOUSAND BLADES: spectral swords appear over every enemy in the domain and plunge into them
const bladeGeo = (() => { const parts = [new THREE.BoxGeometry(0.14, 2.6, 0.035).translate(0, -1.3, 0), new THREE.BoxGeometry(0.75, 0.1, 0.1), new THREE.BoxGeometry(0.07, 0.6, 0.07).translate(0, 0.35, 0), new THREE.ConeGeometry(0.07, 0.3, 4).rotateX(Math.PI).translate(0, -2.75, 0)]; return mergeBlades(parts); })();
function mergeBlades(parts) { const pos = [], nrm = [], idx = []; let base = 0; for (const g of parts) { const gi = g.index ? g : g; const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nrm.push(N.getX(i), N.getY(i), N.getZ(i)); } if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base); else for (let i = 0; i < P.count; i++) idx.push(i + base); base += P.count; } const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); out.setIndex(idx); return out; }
let bladeMat = null;
function spawnBladeRain(ctx) {
  const P = ctx.player, fx = ctx.spellfx; bladeMat = bladeMat || makeInkMaterial({ ink: INK.ARCANE, fill: true });
  const targets = ultTargets(ctx).sort((a, b) => a.center.distanceToSquared(P.body.pos) - b.center.distanceToSquared(P.body.pos)).slice(0, 14).map((e) => ({ e, p: e.center.clone() }));
  while (targets.length < 8) { const p = P.body.pos.clone().addScaledVector(P.forward, rand(6, 26)).add(_w.set(rand(-8, 8), 0, rand(-8, 8))); p.y = Math.max(0, ctx.world.groundBelow(p.x, 20, p.z, 40)) + 0.6; targets.push({ e: null, p }); }
  audio.bladeRain(P.eye);
  targets.forEach((tg, i) => {
    const m = new THREE.Mesh(bladeGeo, bladeMat); m.userData.noShadow = true;
    const start = tg.p.clone().add(_w.set(rand(-3.5, 3.5), rand(13, 19), rand(-3.5, 3.5))); m.position.copy(start); m.scale.setScalar(0.01); ctx.scene.add(m);
    const delay = 0.15 + i * 0.04 + rand(0, 0.12); let t = 0, phase = 0, stuck = 0; const v = new THREE.Vector3();
    fx.add({
      update: (dt) => {
        t += dt; const goal = tg.e && tg.e.alive ? tg.e.center : tg.p;
        _w.subVectors(goal, m.position); const dist = _w.length(); _w.divideScalar(Math.max(dist, 1e-3)); m.quaternion.setFromUnitVectors(_w2.set(0, -1, 0), _w);
        if (phase === 0) { m.scale.setScalar(Math.min(1, t / 0.15)); m.position.y += Math.sin(t * 10) * 0.01; if (t > delay) { phase = 1; v.copy(_w).multiplyScalar(10); } }
        else if (phase === 1) {
          v.addScaledVector(_w, 160 * dt); const step = v.length() * dt; m.position.addScaledVector(v, dt);
          ctx.effects._spawn('drop', m.position, _w2.set(rand(-0.5, 0.5), rand(0, 1), rand(-0.5, 0.5)), { size: rand(0.03, 0.06), life: 0.25, ink: Math.random() < 0.5 ? INK.ARCANE : INK.BOLT, fill: true, gravity: 0, drag: 2, collide: null });
          if (dist < step + 0.4) {
            phase = 2; m.position.copy(goal);
            if (tg.e && tg.e.alive) ctx.enemies.damage(tg.e, 520, { point: goal.clone(), dir: _w.clone(), part: choose(['torso', 'armL', 'armR', 'legL', 'legR']), source: 'katana', crit: true });
            ctx.effects.strokeBurst(goal, INK.RED, 28, 15, { life: 0.42, size: 0.055 }); fx.ring(_w2.copy(goal).setY(Math.max(0.2, goal.y - 0.8)), 4.8, 0.34); _hurtNear(ctx, goal, 2.8, 240, 'katana');
          }
        } else { stuck += dt; if (stuck > 1.0) m.scale.setScalar(Math.max(0.001, 1 - (stuck - 1.0) / 0.3)); if (stuck > 1.3) return false; }
        return true;
      },
      dispose: () => { ctx.scene.remove(m); },
    });
  });
}

// ---------------- DRAGON'S BREATH ----------------
// A staff topped with a dragon's head. Hold to breathe fire: three spline flame streams pour from the
// jaws, bend with your aim and splash against walls, throwing embers and rolling voxel smoke and
// leaving scorch marks. Anything caught in the flames catches fire and keeps burning.
export class DragonBreath extends Spell {
  constructor(ctx) {
    super(ctx, { name: "Dragon's Breath", hint: 'Hold to breathe dragon fire · secondary Flame Wave detonates burns', kind: 'flame', maxMana: 100, regenRate: 22, regenDelay: 0.5, drain: 26, minCost: 6 });
    this.firing = false; this.jaw = 0; this.tickT = 0; this.smokeAcc = 0; this.netT = 0; this.scorchT = 0; this.waveCd = 0;
    this.build();
    const sc = ctx.scene;
    this.streams = [
      new FlameStream(sc, { maxNodes: 40, life: 0.75, drag: 1.7, rise: 3.2, grow: 5.0 }),
      new FlameStream(sc, { maxNodes: 32, life: 0.55, drag: 2.2, rise: 5.0, grow: 3.6, radial: 7, samples: 44, core: INK.FIRE, mid: INK.FIRE, tip: INK.ORANGE, scroll: 4.5 }),
      new FlameStream(sc, { maxNodes: 32, life: 0.65, drag: 2.0, rise: 4.6, grow: 4.4, radial: 7, samples: 44, core: INK.ORANGE, mid: INK.RED, tip: INK.RED, scroll: 2.5, erode: 0.95 }),
    ];
    // the streams live in the world, so they keep burning out after you let go or switch away
    ctx.spellfx.add({ persistent: true, update: (dt) => { for (const s of this.streams) s.update(dt, ctx.world); return true; }, reset: () => { for (const s of this.streams) s.clear(); } });
  }
  build() {
    const g = this.root, wood = this.wood, gold = this.gold;
    const scale = makeInkMaterial({ ink: INK.RED }), bone = makeInkMaterial({ ink: INK.BONE }), eye = makeInkMaterial({ ink: INK.FIRE, fill: true });
    cyl(0.03, 1.0, 0, 0, -0.1, wood, g, 'z', 7);
    for (const z of [0.1, 0.18, -0.4]) cyl(0.037, 0.035, 0, 0, z, this.glove, g, 'z', 7);
    for (const z of [-0.52, -0.56]) cyl(0.036, 0.018, 0, 0, z, gold, g, 'z', 8);
    const head = new THREE.Group(); head.position.set(0, 0.03, -0.7); g.add(head); this.head = head;
    const rawHead = [];
    rawHead.push(bx(0.15, 0.12, 0.2, 0, 0.02, 0, scale, head));                       // skull
    rawHead.push(bx(0.11, 0.075, 0.18, 0, 0.0, -0.17, scale, head));                  // snout
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.2, 5), gold); horn.position.set(sx * 0.055, 0.1, 0.08); horn.rotation.set(1.9, 0, sx * -0.25); head.add(horn); rawHead.push(horn);
      const brow = bx(0.05, 0.02, 0.06, sx * 0.05, 0.085, -0.04, scale, head); brow.rotation.z = sx * 0.4; rawHead.push(brow);
      rawHead.push(sph(0.018, sx * 0.058, 0.055, -0.05, eye, head, 6));
      for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 4), bone); t.position.set(sx * 0.035, -0.045, -0.2 + k * 0.05); t.rotation.x = Math.PI; head.add(t); rawHead.push(t); }
    }
    for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 4), gold); sp.position.set(0, 0.1 - k * 0.01, 0.06 + k * 0.05); sp.rotation.x = -0.5; head.add(sp); rawHead.push(sp); }
    this.jawG = new THREE.Group(); this.jawG.position.set(0, -0.04, -0.05); head.add(this.jawG); rawHead.push(this.jawG);
    bx(0.1, 0.03, 0.2, 0, -0.015, -0.1, scale, this.jawG);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 4), bone); t.position.set(sx * 0.03, 0.01, -0.17 + k * 0.05); this.jawG.add(t); }
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, -0.03, -0.3); head.add(this.muzzle);
    attachWeaponGlb('dragon_head', head, {
      targetLen: 0.42,
      pos: [0, 0.02, -0.03],
      rot: [0.1, Math.PI, 0],
      hide: rawHead,
      onAttach: () => { this.muzzle.position.set(0, 0.0, -0.24); },
    });
    hand(this.glove, 0.02, -0.05, 0.16, g, [0.5, -0.5, 1]);
  }
  _flameWave(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.waveCd = ult ? 0.9 : 2.1;
    if (!ult) { this.mana = Math.max(0, this.mana - 22); this.regenT = this.regenDelay; }
    audio.fireBlast(P.eye); ctx.input.haptic('crit'); ctx.effects.shakeAmt += 0.35;
    this.muzzle.getWorldPosition(_w);
    pulseMuzzleLight(ctx, _w, [1.0, 0.48, 0.14], 5.5, 11, 0.12);
    const fwd = P.forward.clone();
    fx.ring(_w2.copy(P.eye).addScaledVector(fwd, 3.8), 6.2, 0.35);
    ctx.effects.strokeBurst(_w2, INK.ORANGE, 28, 16, { life: 0.4, size: 0.055 });
    for (const e of ctx.enemies.enemies) {
      if (!e.alive) continue;
      _w3.subVectors(e.center, P.eye);
      const d = _w3.length();
      if (d > 10.5 || d < 0.1) continue;
      if (_w3.divideScalar(d).dot(fwd) < 0.45) continue;
      const wasBurning = (e.burnT || 0) > 0;
      const dir = e.center.clone().sub(P.center).normalize();
      e.body.vel.addScaledVector(dir, 14); e.body.vel.y = Math.max(e.body.vel.y, 4.5);
      ctx.enemies.damage(e, wasBurning ? 95 : 58, { point: e.center.clone(), dir, part: 'torso', source: 'flame', crit: wasBurning });
      if (wasBurning) {
        fx.ring(e.center.clone(), 5.0, 0.3);
        ctx.enemies.blastEnemies(e.center, 4.5, 65, e);
        if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('IGNITE BURST!', 'combo');
      } else ctx.enemies.ignite(e, 4, 28);
    }
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player, ult = ultOn(ctx);
    this.waveCd = Math.max(0, this.waveCd - dt);
    if (st.aim && !st.blockFire && this.waveCd <= 0 && (ult || this.mana >= 22)) this._flameWave(ult);
    const want = st.fire && !st.blockFire && this.mana > 0;
    if (want) { this.mana = Math.max(0, this.mana - this.drain * dt); this.regenT = this.regenDelay; } else this.regen(dt);
    if (want !== this.firing) { this.firing = want; audio.flameLoop(want); }
    this.jaw = damp(this.jaw, want ? 1 : 0, 14, dt); this.jawG.rotation.x = this.jaw * 0.6; this.head.rotation.x = -this.jaw * 0.08;
    if (!want) return;
    if (ult) { this.mana = this.maxMana; this.meteorT = (this.meteorT || 0) - dt; if (this.meteorT <= 0) { this.meteorT = 0.13; spawnMeteor(ctx, pickUltTarget(ctx)); } }
    // the staff bucks and shudders while it breathes
    this.root.position.x += rand(-0.004, 0.004); this.root.position.y += rand(-0.004, 0.004) + 0.006; this.root.rotation.x += 0.05;
    const fwd = P.forward; this.muzzle.getWorldPosition(_w);
    if (Math.random() < dt * 16) pulseMuzzleLight(ctx, _w, [1.0, 0.48, 0.14], 4.8, 10, 0.08);
    this.streams.forEach((s, i) => {
      const j = i ? 1.7 : 0.7; _w2.copy(fwd).multiplyScalar(i ? rand(16, 20) : 21);
      _w2.x += rand(-j, j); _w2.y += rand(-j * 0.5, j); _w2.z += rand(-j, j); _w2.addScaledVector(P.body.vel, 0.7);
      s.emit(_w, _w2, i ? 0.07 : 0.11);
    });
    for (let i = 0; i < 3; i++) { _w2.copy(fwd).multiplyScalar(rand(8, 16)).add(_w3.set(rand(-2, 2), rand(-1, 2.5), rand(-2, 2))); ctx.effects._spawn('drop', _w, _w2, { size: rand(0.015, 0.035), life: rand(0.4, 0.9), ink: Math.random() < 0.5 ? INK.FIRE : INK.ORANGE, fill: true, gravity: -1.5, drag: 1.8, collide: null }); }
    const N = this.streams[0].nodes;
    // smoke rolls off the far end of the stream; walls it splashes on get scorched
    this.smokeAcc += dt * 24;
    while (this.smokeAcc >= 1 && N.length > 6) { this.smokeAcc -= 1; const n = N[Math.floor(rand(N.length * 0.45, N.length))]; ctx.spellfx.smoke.spawn(n.p, { hot: 0.32, size: rand(0.16, 0.3), rise: 2.4, vel: _w3.copy(n.v).multiplyScalar(0.3), life: rand(1.0, 1.9) }); }
    this.scorchT -= dt;
    this.grassT = (this.grassT || 0) - dt;
    if (this.grassT <= 0 && ctx.grassBurn) { this.grassT = 0.08; for (let k = 0; k < N.length; k += 3) { const nd = N[k]; if (nd.p.y < 1.0) ctx.grassBurn(nd.p, 0.9); } }
    if (this.scorchT <= 0) for (const n of N) if (n.hitWall) { if (ctx.grassBurn) ctx.grassBurn(n.hitWall.point, 1.3); if (ctx.destroy) ctx.destroy(n.hitWall.point, 0.95, { filter: ctx.WOOD_ONLY, debris: 0.15, hot: 0.5, push: 2 }); ctx.effects.decal(n.hitWall.point, n.hitWall.normal, INK.BLACK, rand(0.5, 0.9), 'splat'); ctx.spellfx.smoke.spawn(n.hitWall.point, { hot: 0.4, size: 0.26, rise: 2.8 }); n.hitWall = null; this.scorchT = 0.1; break; }
    // ten damage ticks a second to anything a flame node touches; it catches fire
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = 0.1;
      const touch = (p, r) => N.some((n) => n.p.distanceToSquared(p) < (n.r + r) * (n.r + r));
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || !touch(e.center, 0.45 * e.T.scale)) continue;
        ctx.enemies.damage(e, 11, { point: e.center.clone(), dir: fwd.clone(), part: 'torso', source: 'flame', dot: e.burnT > 0 }); ctx.enemies.ignite(e, 4, 26);
        ctx.effects.strokeBurst(e.center, INK.FIRE, 4, 7, { life: 0.2, size: 0.03 });
      }
      this._hurtPlayers((t) => touch(t.center, 0.5), 7);
      if (ctx.level.breakables) for (const br of ctx.level.breakables) if (br.alive && touch(br.pos, 0.6)) ctx.breakHit(br, br.kind === 'hay' || br.kind === 'dummy' ? 12 : 3, br.pos.clone(), fwd.clone());
    }
    this.netT -= dt; if (this.netT <= 0 && ctx.onSpell && N.length) { this.netT = 0.1; ctx.onSpell('flame', { a: _w.toArray().map((v) => +v.toFixed(1)), b: N[N.length - 1].p.toArray().map((v) => +v.toFixed(1)) }); }
  }
  stopCast() { if (this.firing) { this.firing = false; audio.flameLoop(false); } }
}

// ---------------- STORM ROD ----------------
// A forked rod with a ball of lightning held between the prongs, arcs crackling across it. Hold to
// channel: a forked bolt locks onto what you point at (with a little help), then leaps on to up to
// four more enemies nearby, stunning and frying all of them.
export class StormRod extends Spell {
  constructor(ctx) {
    super(ctx, { name: 'Storm Rod', hint: 'Hold to chain lightning · secondary Thunderclap calls a sky strike', kind: 'storm', maxMana: 100, regenRate: 24, regenDelay: 0.6, drain: 30, minCost: 6 });
    this.firing = false; this.tickT = 0; this.boltT = 0; this.retT = 0; this.arcT = 0; this.netT = 0; this.clapCd = 0;
    this.targets = []; this.victim = null; this.endPt = new THREE.Vector3(); this.endNormal = null;
    this.build();
  }
  build() {
    const g = this.root, wood = this.wood, steel = this.steel, gold = this.gold;
    const glow = makeInkMaterial({ ink: INK.BOLT, fill: true }), arc = makeInkMaterial({ ink: INK.ARCANE, fill: true });
    const copper = makeInkMaterial({ ink: INK.ORANGE });
    const raw = [];
    raw.push(cyl(0.026, 0.95, 0, 0, -0.08, wood, g, 'z', 7));
    for (const z of [0.12, 0.2]) raw.push(cyl(0.033, 0.035, 0, 0, z, this.glove, g, 'z', 7));
    for (const z of [-0.26, -0.34, -0.42, -0.5]) raw.push(cyl(0.038, 0.024, 0, 0, z, copper, g, 'z', 10));
    raw.push(bx(0.18, 0.045, 0.055, 0, 0, -0.58, steel, g));
    this.prongA = new THREE.Object3D(); this.prongB = new THREE.Object3D();
    for (const [sx, tip] of [[-1, this.prongA], [1, this.prongB]]) {
      const p = bx(0.028, 0.028, 0.28, sx * 0.075, 0, -0.71, steel, g); p.rotation.y = sx * 0.14; raw.push(p);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.08, 5), gold); c.rotation.x = -Math.PI / 2; c.position.set(sx * 0.095, 0, -0.87); g.add(c); raw.push(c);
      tip.position.set(sx * 0.095, 0, -0.9); g.add(tip);
    }
    this.orb = sph(0.046, 0, 0, -0.78, glow, g, 10);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.006, 4, 18), arc); this.halo.position.set(0, 0, -0.78); g.add(this.halo);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0, -0.8); g.add(this.muzzle);
    attachWeaponGlb('magic_staff', g, {
      targetLen: 1.38,
      pos: [0, 0, -0.22],
      rot: [-Math.PI / 2, 0, 0],
      hide: raw,
      onAttach: () => {
        this.orb.position.set(0, 0, -0.74);
        this.halo.position.set(0, 0, -0.74);
        this.muzzle.position.set(0, 0, -0.78);
        this.prongA.position.set(-0.08, 0.02, -0.74);
        this.prongB.position.set(0.08, -0.02, -0.74);
      },
    });
    hand(this.glove, 0.02, -0.04, 0.16, g, [0.5, -0.5, 1]);
  }
  _castThunderclap(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.clapCd = ult ? 1.4 : 3.6;
    if (!ult) { this.mana = Math.max(0, this.mana - 28); this.regenT = this.regenDelay; }
    const hitW = ctx.world.raycast(P.eye, P.forward, 48, SEE_THROUGH);
    const he = ctx.enemies.raycast(P.eye, P.forward, hitW ? hitW.dist : 48);
    const pt = he ? he.enemy.body.pos.clone() : (hitW ? hitW.point.clone() : P.eye.clone().addScaledVector(P.forward, 18));
    pt.y = Math.max(0.12, pt.y);
    const warn = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.1, 32), makeInkMaterial({ ink: INK.BOLT, fill: true, side: THREE.DoubleSide }));
    warn.rotation.x = -Math.PI / 2; warn.position.copy(pt).add(_w.set(0, 0.15, 0)); ctx.scene.add(warn);
    let t = 0, struck = false;
    fx.add({
      update: (dt) => {
        t += dt;
        warn.scale.setScalar(1 - Math.min(0.8, t * 0.6));
        if (!struck && t >= 0.5) {
          struck = true;
          audio.skyStrike(pt); ctx.effects.shakeAmt += 0.55; ctx.input.haptic('crit');
          const sky = pt.clone().add(_w2.set(rand(-2, 2), 34, rand(-2, 2)));
          fx.bolt(sky, pt, 0.24, 0.14, 0.45, 5);
          fx.ring(pt.clone().add(_w3.set(0, 0.3, 0)), 7.8, 0.42);
          fx.ring(pt.clone().add(_w3.set(0, 1.8, 0)), 5.0, 0.3);
          if (ctx.effects.flashLight) ctx.effects.flashLight(pt, [0.42, 0.85, 1.0], 18, 6.2, 0.28);
          ctx.effects.strokeBurst(pt, INK.BOLT, 34, 17, { life: 0.42, size: 0.052 });
          for (const e of ctx.enemies.enemies) {
            if (!e.alive || e.center.distanceTo(pt) > 6.2) continue;
            ctx.enemies.damage(e, 135, { point: e.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'storm', crit: false });
            ctx.enemies.shock(e, 1.4);
          }
          return false;
        }
        return true;
      },
      dispose: () => { ctx.scene.remove(warn); warn.geometry.dispose(); warn.material.dispose(); },
    });
  }
  _findTargets() {
    const ctx = this.ctx, P = ctx.player, o = P.eye, d = P.forward, R = 34;
    const hitW = ctx.world.raycast(o, d, R, SEE_THROUGH); const wallD = hitW ? hitW.dist : R;
    let first = null; const he = ctx.enemies.raycast(o, d, wallD); if (he) first = he.enemy;
    if (!first) {
      let best = null, bs = -1;
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || e.state === 'spawn') continue; _w.subVectors(e.center, o); const dist = _w.length(); if (dist > R) continue;
        const c = _w.divideScalar(dist).dot(d); if (c < 0.965 || !ctx.world.hasLineOfSight(o, e.center, SEE_THROUGH)) continue;
        const sc = c * 3 - dist / R; if (sc > bs) { bs = sc; best = e; }
      }
      first = best;
    }
    this.targets.length = 0; this.victim = null;
    if (first) {
      this.targets.push(first); let cur = first;
      for (let k = 0; k < 4; k++) {
        let nb = null, nd = 9;
        for (const e of ctx.enemies.enemies) { if (!e.alive || this.targets.includes(e)) continue; const dd = e.center.distanceTo(cur.center); if (dd < nd && ctx.world.hasLineOfSight(cur.center, e.center, SEE_THROUGH)) { nd = dd; nb = e; } }
        if (!nb) break; this.targets.push(nb); cur = nb;
      }
      return;
    }
    const hp = ctx.raycastPlayers ? ctx.raycastPlayers(o, d, wallD) : null; if (hp) { this.victim = hp.player; return; }
    this.endPt.copy(hitW ? hitW.point : _w.copy(o).addScaledVector(d, R)); this.endNormal = hitW ? hitW.normal.clone() : null;
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx, ult = ultOn(ctx);
    this.clapCd = Math.max(0, this.clapCd - dt);
    if (st.aim && !st.blockFire && this.clapCd <= 0 && (ult || this.mana >= 28)) this._castThunderclap(ult);
    const want = st.fire && !st.blockFire && this.mana > 0;
    if (want) { this.mana = Math.max(0, this.mana - this.drain * dt); this.regenT = this.regenDelay; } else this.regen(dt);
    if (want !== this.firing) { this.firing = want; audio.zapLoop(want); if (!want) this.targets.length = 0; }
    // arcs between the prongs: lazy when idle, wild when channelling
    this.arcT -= dt; this.prongA.getWorldPosition(_w); this.prongB.getWorldPosition(_w2);
    if (this.arcT <= 0) { this.arcT = want ? 0.03 : rand(0.12, 0.45); fx.bolt(_w, _w2, want ? 0.006 : 0.004, want ? 0.04 : 0.05, 0.9, 0); }
    this.orb.scale.setScalar(want ? rand(0.8, 1.7) : 0.9 + Math.sin(performance.now() * 0.008) * 0.1);
    this.halo.rotation.x += dt * (want ? 14 : 2); this.halo.rotation.y += dt * (want ? 9 : 1.3);
    if (!want) return;
    if (ult) { this.mana = this.maxMana; this.strikeT = (this.strikeT || 0) - dt; if (this.strikeT <= 0) { this.strikeT = 0.11; skyStrike(ctx, pickUltTarget(ctx)); } }
    this.root.position.x += rand(-0.003, 0.003); this.root.position.y += rand(-0.003, 0.003);
    this.retT -= dt; if (this.retT <= 0) { this.retT = 0.08; this._findTargets(); }
    this.muzzle.getWorldPosition(_w);
    this.boltT -= dt;
    if (this.boltT <= 0) {
      this.boltT = 0.035;
      pulseMuzzleLight(ctx, _w, [0.45, 0.82, 1.0], 3.8, 8, 0.055);
      const ends = this.targets.length ? this.targets.map((e) => e.center) : [this.victim ? this.victim.center : this.endPt];
      let from = _w4.copy(_w);
      ends.forEach((p, i) => {
        fx.bolt(from, p, i === 0 ? 0.05 : 0.035, 0.06, 0.26, i === 0 ? 3 : 1); fx.bolt(from, p, 0.018, 0.05, 0.4, 0);
        ctx.effects.sparks(p, _w3.subVectors(from, p).normalize(), INK.BOLT, 3, 8); from = _w4.copy(p);
      });
      if (!this.targets.length && !this.victim && this.endNormal) {
        this.drillT = (this.drillT || 0) - 0.035; if (this.drillT <= 0 && ctx.destroy) { this.drillT = 0.2; ctx.destroy(this.endPt, 0.75, { push: 6, debris: 0.5, hot: 0.6 }); if (ctx.grassBurn) ctx.grassBurn(this.endPt, 0.6); }
        if (Math.random() < 0.3) ctx.effects.decal(this.endPt, this.endNormal, INK.BLACK, rand(0.25, 0.5), 'splat');
        if (Math.random() < 0.4) fx.smoke.spawn(this.endPt, { dark: 1, size: rand(0.1, 0.18), rise: 2, life: 1 });
      }
      for (const e of this.targets) if (Math.random() < 0.25) fx.smoke.spawn(e.center, { dark: 1, size: rand(0.1, 0.16), rise: 2.2, life: 0.9 });
    }
    if (Math.random() < dt * 16) audio.zapCrackle(this.targets[0] ? this.targets[0].center : null);
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = 0.1;
      this.targets.forEach((e, i) => { if (!e.alive) return; ctx.enemies.damage(e, i === 0 ? 14 : 9.5, { point: e.center.clone(), dir: P.forward.clone(), part: 'torso', source: 'storm', dot: (e.shockT || 0) > 0.05 }); ctx.enemies.shock(e, 0.18); });
      if (this.victim) ctx.hitPlayer(this.victim, 8, { point: this.victim.center.clone(), dir: P.forward.clone(), part: 'torso', source: 'storm', crit: false });
    }
    this.netT -= dt;
    if (this.netT <= 0 && ctx.onSpell) { this.netT = 0.07; const ends = this.targets.length ? this.targets.map((e) => e.center) : [this.victim ? this.victim.center : this.endPt]; ctx.onSpell('storm', { a: _w.toArray().map((v) => +v.toFixed(1)), b: ends.map((p) => p.toArray().map((v) => +v.toFixed(1))) }); }
  }
  stopCast() { if (this.firing) { this.firing = false; audio.zapLoop(false); } this.targets.length = 0; }
}

// ---------------- VOID ORB ----------------
// An open hand with rune rings turning over the palm. Hold to draw power in (light streams into a
// growing orb), let go to throw it. Where it lands it becomes a singularity that drags everything
// nearby into it, then detonates.
export class VoidOrb extends Spell {
  constructor(ctx) {
    super(ctx, { name: 'Void Orb', hint: 'Tap for homing bolt · hold to charge · secondary Singularity well', kind: 'void', maxMana: 100, regenRate: 15, regenDelay: 0.8, minCost: 12 });
    this.charge = 0; this.charging = false; this.cd = 0; this.wellCd = 0;
    this.basePos.set(0.2, -0.24, -0.36); this.build();
  }
  build() {
    const g = this.root, glove = this.glove;
    const rune = makeInkMaterial({ ink: INK.ARCANE, fill: true }), core = makeInkMaterial({ ink: INK.BLACK, fill: true });
    // forearm and an open, upturned palm with curled fingers
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.45, 8), glove); arm.position.set(0.09, -0.14, 0.12); arm.quaternion.setFromUnitVectors(_up, new THREE.Vector3(0.4, -0.55, 1).normalize()); g.add(arm);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), glove); palm.scale.set(1, 0.42, 1.15); palm.position.set(0, -0.04, -0.08); g.add(palm);
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.075, 6), glove); f.position.set(-0.045 + i * 0.03, -0.01, -0.17); f.rotation.x = -0.9; g.add(f); }
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.07, 6), glove); th.position.set(-0.075, -0.02, -0.08); th.rotation.set(-0.4, 0, 0.9); g.add(th);
    // rune rings and the orb over the palm
    this.ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.005, 4, 32), rune); this.ring1.position.set(0, 0.02, -0.1); this.ring1.rotation.x = Math.PI / 2; g.add(this.ring1);
    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.004, 4, 6), rune); this.ring2.position.set(0, 0.03, -0.1); this.ring2.rotation.x = Math.PI / 2; g.add(this.ring2);
    this.orbG = new THREE.Group(); this.orbG.position.set(0, 0.12, -0.11); g.add(this.orbG);
    this.orbCore = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), core); this.orbG.add(this.orbCore);
    this.orbHalo = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), makeFlameMaterial({ core: INK.ARCANE, mid: INK.PINK, tip: INK.BLACK, scroll: 6, erode: 0.45 })); this.orbG.add(this.orbHalo);
    this.muzzle = this.orbG;
  }
  _fireHomingBolt(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.cd = 0.24;
    if (!ult) { this.mana = Math.max(0, this.mana - 12); this.regenT = this.regenDelay; }
    this.orbG.getWorldPosition(_w);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), makeInkMaterial({ ink: INK.ARCANE, fill: true }));
    m.position.copy(_w); ctx.scene.add(m);
    const v = P.forward.clone().multiplyScalar(28);
    let t = 0;
    audio.voidLaunch();
    fx.add({
      update: (dt) => {
        t += dt;
        // curve gently toward nearest live enemy in front
        let tgt = null, bd = 22;
        for (const e of ctx.enemies.enemies) {
          if (!e.alive) continue;
          const d = e.center.distanceTo(m.position);
          if (d < bd) { bd = d; tgt = e; }
        }
        if (tgt) {
          _w2.subVectors(tgt.center, m.position).normalize().multiplyScalar(28);
          v.lerp(_w2, Math.min(1, dt * 6.5));
        }
        const step = v.length() * dt;
        _w3.copy(v).normalize();
        const hitW = ctx.world.raycast(m.position, _w3, step + 0.12, SEE_THROUGH);
        m.position.addScaledVector(v, dt);
        if (Math.random() < 0.7) ctx.effects._spawn('drop', m.position, _w2.set(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5)), { size: 0.03, life: 0.22, ink: INK.ARCANE, fill: true, gravity: 0, drag: 1, collide: null });
        if (tgt && tgt.center.distanceTo(m.position) < 0.85 * tgt.T.scale + 0.2) {
          ctx.enemies.damage(tgt, 52, { point: m.position.clone(), dir: _w3.clone(), part: 'torso', source: 'void', crit: false });
          ctx.effects.strokeBurst(m.position, INK.ARCANE, 16, 10, { life: 0.28, size: 0.044 });
          fx.ring(m.position.clone(), 2.6, 0.24);
          if (ctx.effects.flashLight) ctx.effects.flashLight(m.position, [0.68, 0.28, 1.0], 10, 4.0, 0.18);
          return false;
        }
        return !hitW && t < 1.8;
      },
      dispose: () => { ctx.scene.remove(m); m.geometry.dispose(); m.material.dispose(); },
    });
  }
  _castSingularity(ult) {
    const ctx = this.ctx, P = ctx.player;
    this.wellCd = ult ? 1.8 : 3.6;
    if (!ult) { this.mana = Math.max(0, this.mana - 30); this.regenT = this.regenDelay; }
    this.orbG.getWorldPosition(_w); _w2.copy(P.forward).multiplyScalar(14).addScaledVector(P.body.vel, 0.4); _w2.y += 1.0;
    spawnVoidOrb(ctx, _w, _w2, 0.65, false, ult ? 1.8 : 1.1, 2.5);
    audio.voidLaunch(); ctx.input.haptic('crit');
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player, ult = ultOn(ctx); this.cd -= dt; this.wellCd = Math.max(0, this.wellCd - dt);
    if (st.aim && !st.blockFire && this.wellCd <= 0 && (ult || this.mana >= 30)) this._castSingularity(ult);
    const fire = st.fire && !st.blockFire;
    if (fire && !this.charging && this.cd <= 0 && (ult || this.mana >= this.minCost)) { this.charging = true; this.charge = 0; audio.voidCharge(true); }
    const t = performance.now() * 0.001;
    this.ring1.rotation.z += dt * (this.charging ? 6 + this.charge * 10 : 1); this.ring2.rotation.z -= dt * (this.charging ? 9 + this.charge * 14 : 1.6);
    this.orbHalo.rotation.y += dt * 3; this.orbHalo.rotation.x += dt * 1.7;
    if (this.charging) {
      this.charge = Math.min(1, this.charge + dt / (ult ? 0.6 : 1.1));
      const s = 0.025 + 0.07 * this.charge; this.orbCore.scale.setScalar(s * 0.55); this.orbHalo.scale.setScalar(s * (1 + Math.sin(t * 30) * 0.06));
      // light streaming in from all around into the orb
      this.orbG.getWorldPosition(_w);
      for (let i = 0; i < 3; i++) {
        _w2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.5, 1.0)); _w3.copy(_w2).multiplyScalar(-1 / 0.22);
        ctx.effects._spawn('drop', _w2.add(_w), _w3, { size: rand(0.012, 0.026), life: 0.22, ink: Math.random() < 0.5 ? INK.ARCANE : INK.PINK, fill: true, gravity: 0, drag: 0, collide: null });
      }
      if (this.charge >= 1) { this.root.position.x += rand(-0.003, 0.003); this.root.position.y += rand(-0.003, 0.003); }
      audio.voidChargeLevel(this.charge);
      if (!fire) {
        if (this.charge < 0.22) { this.charging = false; audio.voidCharge(false); this._fireHomingBolt(ult); }
        else this._release();
      }
    } else { const s = 0.018 + Math.sin(t * 3) * 0.003; this.orbCore.scale.setScalar(s * 0.55); this.orbHalo.scale.setScalar(s); this.regen(dt); }
  }
  _release() {
    const ctx = this.ctx, P = ctx.player, c = this.charge;
    this.charging = false; audio.voidCharge(false); const ult = ultOn(ctx);
    if (!ult) { this.mana = Math.max(0, this.mana - (20 + 20 * c)); this.regenT = this.regenDelay; } this.cd = 0.35;
    this.orbG.getWorldPosition(_w); _w2.copy(P.forward).multiplyScalar(15 + 10 * c).addScaledVector(P.body.vel, 0.5); _w2.y += 1.2;
    spawnVoidOrb(ctx, _w, _w2, c, false, ult ? 2.6 : 1);
    this.recoil.kick(0, 0.2, 2.5); this.recoilRot.kick(-6, 0, 2); P.kickFov(2 + c * 3); audio.voidLaunch();
    if (ctx.onSpell) ctx.onSpell('void', { p: _w.toArray().map((v) => +v.toFixed(2)), v: _w2.toArray().map((v) => +v.toFixed(2)), c: +c.toFixed(2), u: ult ? 2.6 : 1 });
  }
  stopCast() { if (this.charging) { this.charging = false; audio.voidCharge(false); } }
}

// A thrown void orb. It flies (dragging a trail of violet light), and where it stops it opens a
// singularity that pulls enemies in and lifts them off their feet, then collapses in a blast that
// tears whatever it caught apart. A remote copy (someone else's orb in a match) only draws.
export function spawnVoidOrb(ctx, pos, vel, c, remote, power = 1, wellDur = null) {
  const fx = ctx.spellfx; const g = new THREE.Group(); g.position.copy(pos); g.userData.noShadow = true;
  const coreMat = makeInkMaterial({ ink: INK.BLACK, fill: true }), haloMat = makeFlameMaterial({ core: INK.ARCANE, mid: INK.PINK, tip: INK.BLACK, scroll: 6, erode: 0.5 }), ringMat = makeInkMaterial({ ink: INK.ARCANE, fill: true });
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), coreMat), halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), haloMat), ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 40), ringMat);
  g.add(core, halo, ring); ctx.scene.add(g);
  const R = (5 + 3 * c) * power, v = vel.clone(); let phase = 'fly', t = 0, tick = 0; const big = power > 1;
  const sz = big ? power * 1.6 : 1;
  const size = (k) => { core.scale.setScalar((0.14 + 0.1 * c) * k * sz); halo.scale.setScalar((0.3 + 0.2 * c) * k * sz); ring.scale.setScalar((0.45 + 0.25 * c) * k * sz); };
  // an Event Horizon gets an accretion disk: a tilted, spinning sheet of violet fire round it
  let disk = null, diskMat = null;
  if (big) { diskMat = makeFlameMaterial({ core: INK.BOLT, mid: INK.ARCANE, tip: INK.PINK, scroll: 5, erode: 0.55 }); disk = new THREE.Mesh(new THREE.RingGeometry(1.4, 4.2, 64, 3), diskMat); disk.rotation.x = -Math.PI / 2 + 0.35; disk.scale.setScalar(sz * 0.4); g.add(disk); }
  size(1);
  const detonate = () => {
    const p = g.position.clone(), P = ctx.player;
    if (!remote && ctx.destroy) ctx.destroy(p, R * (big ? 0.42 : 0.5), { push: 16, maxDebris: 260 });
    if (!remote) {
      ctx.enemies.blastEnemies(p, R * 0.85, (200 + 320 * c) * (big ? 2.4 : 1), null);
      if (ctx.blastBreakables) ctx.blastBreakables(p, R * 0.8);
      if (ctx.targets) for (const tg of ctx.targets()) { if (tg.isLocal || !tg.alive || !(ctx.canHurt && ctx.canHurt(tg))) continue; const d = tg.center.distanceTo(p); if (d < R * 0.85) ctx.hitPlayer(tg, 50 + 90 * c * (1 - d / R), { point: tg.center.clone(), dir: tg.center.clone().sub(p).normalize(), part: 'torso', source: 'void', crit: false }); }
    }
    const dP = P.center.distanceTo(p); if (P.alive && dP < R) P.knockback(_w.subVectors(P.center, p).normalize(), 10 * (1 - dP / R));
    fx.ring(p, R * 1.5, big ? 0.9 : 0.55); fx.ring(_w.copy(p).add(_w2.set(0, 0.3, 0)), R * 0.8, 0.35); if (big) { fx.ring(_w.copy(p).add(_w2.set(0, 4, 0)), R * 1.1, 0.7); if (ctx.domain) ctx.domain.pulse(1.4); for (let i = 0; i < 40; i++) { _w.set(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize(); fx.smoke.spawn(_w2.copy(p).addScaledVector(_w, rand(1, 4)), { arcane: true, vel: _w.multiplyScalar(rand(10, 22)), size: rand(0.4, 0.8), grow: 2.4, rise: 1, life: rand(1.6, 3), spread: 0.4 }); } }
    for (let i = 0; i < 55; i++) { _w.set(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize(); fx.smoke.spawn(_w2.copy(p).addScaledVector(_w, rand(0.2, 1.2)), { arcane: Math.random() < 0.6, vel: _w.multiplyScalar(rand(3, 10)), size: rand(0.18, 0.4), grow: 2.4, rise: 1.2, life: rand(1.2, 2.6), spread: 0.5 }); }
    ctx.effects.strokeBurst(p, INK.ARCANE, 60, 18, { life: 0.5, size: 0.06 }); ctx.effects.strokeBurst(p, INK.BOLT, 30, 24, { life: 0.35, size: 0.04 });
    if (ctx.effects.flashLight) ctx.effects.flashLight(p, [0.68, 0.25, 1.0], big ? 28 : 16, big ? 7.0 : 4.8, 0.36);
    const gnd = ctx.world.raycast(p, _w.set(0, -1, 0), R, SEE_THROUGH); if (gnd) ctx.effects.decal(gnd.point, gnd.normal, INK.BLACK, R * 0.55, 'splat');
    ctx.effects.shakeAmt += 0.9 * Math.max(0.2, 1 - dP / (R * 3)); ctx.input.rumble(0.9, 0.9, 260); audio.voidBlast(p);
  };
  fx.add({
    update: (dt) => {
      t += dt; halo.rotation.y += dt * 4; halo.rotation.x += dt * 2.3; ring.rotation.x = Math.PI / 2 + Math.sin(t * 3) * 0.5; ring.rotation.z += dt * 5; if (disk) disk.rotation.z += dt * 3;
      if (phase === 'fly') {
        v.y -= 3 * dt; const step = v.length() * dt; _w.copy(v).normalize();
        const hit = ctx.world.raycast(g.position, _w, step + 0.3, SEE_THROUGH);
        const near = !remote && ctx.enemies.enemies.some((e) => e.alive && e.center.distanceTo(g.position) < 0.9 * e.T.scale + 0.3);
        if (hit) g.position.copy(hit.point).addScaledVector(hit.normal, 0.9); else g.position.addScaledVector(v, dt);
        ctx.effects._spawn('drop', g.position, _w2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)), { size: rand(0.03, 0.06), life: 0.35, ink: Math.random() < 0.5 ? INK.ARCANE : INK.PINK, fill: true, gravity: 0, drag: 2, collide: null });
        if (Math.random() < dt * 30) fx.smoke.spawn(g.position, { arcane: true, size: rand(0.1, 0.16), rise: 0.4, life: 0.8, spread: 0.3 });
        if (hit || near || t > 1.6) { phase = 'well'; t = 0; audio.voidWell(g.position); }
      } else {
        const dur = wellDur != null ? wellDur : (1.0 + 0.5 * c + (big ? 1.4 : 0)), k = t / dur, p = g.position;
        size(1.2 + k * 0.8 + Math.sin(t * 40) * 0.05);
        if (!remote) {
          ctx.enemies.pull(p, R, (32 + 22 * c) * (big ? 1.8 : 1), dt);
          tick -= dt; if (tick <= 0) { tick = 0.2; for (const e of ctx.enemies.enemies) if (e.alive && e.center.distanceTo(p) < R) ctx.enemies.damage(e, 9, { point: e.center.clone(), dir: _up, part: 'torso', source: 'void', dot: true }); }
        }
        // matter spiralling in: sparks on a tightening orbit and voxel debris dragged off the ground
        for (let i = 0; i < (big ? 18 : 6); i++) {
          const a = rand(0, TAU), r = R * rand(0.4, 1); _w.set(Math.cos(a) * r, rand(-1, 1.5), Math.sin(a) * r);
          _w2.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(9).addScaledVector(_w, -2.6);
          ctx.effects._spawn('drop', _w.add(p), _w2, { size: rand(0.02, 0.05), life: 0.35, ink: [INK.ARCANE, INK.PINK, INK.BLACK][i % 3], fill: true, gravity: 0, drag: 0.5, collide: null });
        }
        if (Math.random() < dt * 22) { const a = rand(0, TAU), r = R * rand(0.5, 0.95); _w.set(p.x + Math.cos(a) * r, Math.max(p.y - 2, 0.1), p.z + Math.sin(a) * r); fx.smoke.spawn(_w, { arcane: Math.random() < 0.4, vel: _w2.subVectors(p, _w).multiplyScalar(1.4), size: rand(0.14, 0.24), rise: 0.3, life: 0.9, spread: 0.2 }); }
        if (Math.random() < dt * 12) { _w.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1, 2.2)).add(p); fx.bolt(p, _w.clone(), 0.02, 0.05, 0.8, 0); }
        if (k >= 1) { detonate(); return false; }
      }
      return true;
    },
    dispose: () => { ctx.scene.remove(g); for (const m of [core, halo, ring]) m.geometry.dispose(); coreMat.dispose(); haloMat.dispose(); ringMat.dispose(); if (disk) { disk.geometry.dispose(); diskMat.dispose(); } },
  });
}

// A crescent of rune light thrown by a Runeblade slash. It flies straight, widens and burns away,
// cutting through every enemy it passes (with the sword's chance to take limbs).
export function spawnWave(ctx, side, remote = false, origin = null, dir = null) {
  const P = ctx.player, fx = ctx.spellfx;
  const o = origin ? origin.clone() : P.eye.clone().addScaledVector(P.forward, 0.9); o.y -= 0.15;
  const d = (dir ? dir.clone() : P.forward.clone()).normalize();
  const sh = new THREE.Shape(); const N = 24;
  for (let i = 0; i <= N; i++) { const a = -1.2 + 2.4 * i / N; if (i === 0) sh.moveTo(Math.cos(a), Math.sin(a)); else sh.lineTo(Math.cos(a), Math.sin(a)); }
  for (let i = N; i >= 0; i--) { const a = -1.2 + 2.4 * i / N; const r = 1 - 0.24 * Math.sin(Math.PI * i / N); sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  const geo = new THREE.ShapeGeometry(sh, 2); geo.rotateX(-Math.PI / 2); geo.rotateY(-Math.PI / 2); geo.translate(0, 0, -0.85);
  const mat = makeFlameMaterial({ core: INK.BOLT, mid: INK.ARCANE, tip: INK.PINK, scroll: 9, erode: 0.8 });
  const m = new THREE.Mesh(geo, mat); m.userData.noShadow = true; m.position.copy(o); m.lookAt(_w.copy(o).add(d)); m.rotateZ(side * 0.55); ctx.scene.add(m);
  const hit = new Set(); let t = 0; const LIFE = 0.55, SPEED = 26;
  fx.add({
    update: (dt) => {
      t += dt; const step = SPEED * dt;
      const wall = ctx.world.raycast(m.position, d, step + 0.2, SEE_THROUGH);
      if (wall) {
        ctx.effects.sparks(wall.point, wall.normal, INK.ARCANE, 14, 10); fx.smoke.burst(wall.point, 8, { arcane: true, size: 0.16, rise: 1, life: 1 });
        // it cuts a slit across its width; through stone it can go on (three walls at most)
        let cut = 0;
        if (!remote && ctx.destroy) { m.updateMatrixWorld(); _w3.set(1, 0, 0).transformDirection(m.matrixWorld); for (let k = -2; k <= 2; k++) cut += ctx.destroy(_w2.copy(wall.point).addScaledVector(_w3, k * 0.7 * m.scale.x), 0.65, { push: 7, debris: 0.4 }); }
        if (cut > 0 && (m.userData.cuts = (m.userData.cuts || 0) + 1) <= 3) { m.position.addScaledVector(d, step); return t < LIFE; }
        ctx.effects.decal(wall.point, wall.normal, INK.BLACK, 0.5, 'splat', null, 2.5); return false;
      }
      const ultWave = !remote && ultOn(ctx);
      m.position.addScaledVector(d, step); const s = (ultWave ? 1.6 : 1) + t * (ultWave ? 2.6 : 1.6); m.scale.setScalar(s); mat.uniforms.uAge.value = Math.pow(t / LIFE, 1.5);
      if (Math.random() < 0.6) ctx.effects._spawn('drop', m.position, _w2.set(rand(-1, 1), rand(-0.5, 1), rand(-1, 1)), { size: rand(0.02, 0.04), life: 0.3, ink: Math.random() < 0.5 ? INK.ARCANE : INK.BOLT, fill: true, gravity: 0, drag: 2, collide: null });
      if (!remote) {
        for (const e of ctx.enemies.enemies) {
          if (!e.alive || hit.has(e)) continue; _w.subVectors(e.center, m.position);
          if (Math.abs(_w.dot(d)) < 0.9 && _w.length() < 1.15 * s + 0.35 * e.T.scale) {
            hit.add(e);
            ctx.enemies.damage(e, ultWave ? 220 : 90, { point: e.center.clone(), dir: d.clone(), part: 'torso', source: 'katana', crit: ultWave });
            if (P && P.alive) P.hp = Math.min(P.maxHp, P.hp + 4);
            ctx.game.hitstop(0.03, 0.3);
          }
        }
        if (ctx.targets) for (const tg of ctx.targets()) { if (tg.isLocal || !tg.alive || hit.has(tg) || !(ctx.canHurt && ctx.canHurt(tg))) continue; if (tg.center.distanceTo(m.position) < 1.1 * s) { hit.add(tg); ctx.hitPlayer(tg, 50, { point: tg.center.clone(), dir: d.clone(), part: 'torso', source: 'katana', crit: false }); } }
        if (ctx.level.breakables) for (const br of ctx.level.breakables) if (br.alive && br.pos.distanceTo(m.position) < 1.1 * s) ctx.breakHit(br, 40, br.pos.clone(), d.clone());
      }
      return t < LIFE;
    },
    dispose: () => { ctx.scene.remove(m); geo.dispose(); mat.dispose(); },
  });
}

// LONGSWORD: a straight double-edged blade with a cross guard and a round pommel.
export class Longsword extends ViewModel {
  constructor(ctx) {
    super(ctx); this.name = 'Longsword'; this.hint = 'Swing · hold aim to block and send arrows back'; this.kind = 'katana';
    this.basePos.set(0.27, -0.25, -0.4); this.baseRot.set(0.75, 0.15, -0.35); this.aimPos.copy(this.basePos);
    this.slashT = 0; this.slashDur = 0.27; this.combo = 0; this.comboT = 0; this.blocking = false; this.blockT = 0; this.blockAmt = 0; this.hitDone = false; this.cooldown = 0; this.damage = 75;
    // guard pose: the sword simply comes in close to the face, held upright
    this.blockPos = new THREE.Vector3(0.21, -0.31, -0.36); this.blockRot = new THREE.Vector3(1.40, 0.30, 1.24); this.deflectKick = 0;
    this.parrySwing = 0; this.parryDir = 1; this.bloodLevel = 0;
    this.build();
  }
  build() {
    const mat = makeInkMaterial({ ink: INK.BLUE }), dark = makeInkMaterial({ ink: INK.BLACK }); const g = this.root;
    const steel = this.steel, gold = this.gold;
    const raw = [];
    this.blade = bx(0.012, 0.06, 0.98, 0, 0, -0.56, steel, g); raw.push(this.blade);
    raw.push(bx(0.014, 0.008, 0.78, 0, 0, -0.48, dark, g));                                        // the fuller
    const point = bx(0.012, 0.0425, 0.0425, 0, 0, -1.05, steel, g); point.rotation.x = Math.PI / 4; raw.push(point);
    raw.push(bx(0.034, 0.3, 0.034, 0, 0, -0.05, gold, g));                                         // cross guard
    for (const sy of [-1, 1]) raw.push(sph(0.022, 0, sy * 0.15, -0.05, gold, g, 6));
    raw.push(bx(0.03, 0.036, 0.26, 0, 0, 0.1, dark, g));                                           // grip
    for (let i = 0; i < 5; i++) raw.push(bx(0.036, 0.04, 0.012, 0, 0, 0.0 + i * 0.05, this.glove, g));
    raw.push(sph(0.04, 0, 0, 0.26, gold, g, 7));                                                   // pommel
    this._rawSword = raw;
    hand(this.glove, 0.0, -0.005, 0.05, g, [0.5, -0.5, 1]); hand(this.glove, 0.0, -0.005, 0.19, g, [-0.4, -0.7, 1]);
    this.tip = new THREE.Object3D(); this.tip.position.set(0, 0, -1.05); g.add(this.tip);
    // Blood clings to the flat of the blade. Each streak is a ragged sliver built in the plane of
    // the steel and inset inside its silhouette, so nothing ever hangs off an edge.
    const blood = makeInkMaterial({ ink: INK.BLOOD, side: THREE.DoubleSide });
    const BH = 0.028, BX = 0.0067;                 // blade half height, and the face to sit on
    this.smears = [];
    const spec = [
      [-0.34, 0.30, 0.00, 1], [-0.70, 0.26, 0.18, -1], [-0.95, 0.17, 0.40, 1],
      [-0.52, 0.22, 0.58, -1], [-0.20, 0.20, 0.74, 1], [-0.84, 0.20, 0.88, -1],
    ];
    for (let i = 0; i < spec.length; i++) {
      const [zc, len, at, side] = spec[i];
      const sh = new THREE.Shape(); const n = 12;
      // top edge of the streak: ragged, always inside the blade
      sh.moveTo(-len / 2, -BH * 0.92);
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = -len / 2 + len * t;
        const taper = Math.sin(Math.PI * Math.min(1, t * 1.15));
        sh.lineTo(x, -BH * 0.92 + BH * 1.84 * (0.30 + 0.70 * taper * (0.55 + 0.45 * Math.abs(Math.sin(t * 7 + i * 2.1)))));
      }
      sh.lineTo(len / 2, -BH * 0.92); sh.closePath();
      const geo = new THREE.ShapeGeometry(sh, 2);
      geo.rotateY(Math.PI / 2);                     // lay it into the plane of the blade
      const m = new THREE.Mesh(geo, blood);
      m.position.set(side * BX, 0, zc); m.visible = false;
      g.add(m);
      this.smears.push({ mesh: m, at, base: len, side });
    }
  }
  get spreadPx() { return 4; }
  startSlash(st) {
    this.slashT = this.slashDur; this.hitDone = false; this.combo = (this.combo % 3) + 1; this.comboT = 0.95; this.cooldown = this.slashDur + (this.combo === 3 ? 0.1 : 0.05);
    audio.katanaSwing(); this.ctx.player.kickFov(this.combo === 3 ? 3.2 : 2);
    if (st.sprinting || !st.grounded || this.combo === 3) this.ctx.player.lunge(this.combo === 3 ? 6.5 : 5.5);
    const P = this.ctx.player, s = this.combo === 3 ? 0 : (this.combo % 2 === 0 ? -1 : 1); const up = _v2.set(0, 1, 0);
    for (let i = 0; i < 11; i++) {
      const a = this.combo === 3 ? (0.95 - 1.9 * i / 10) : (-1.15 + 2.3 * i / 10) * s; const b = a + (this.combo === 3 ? -0.14 : 0.13 * s);
      const pa = this.combo === 3
        ? P.eye.clone().addScaledVector(P.forward, 1.35).addScaledVector(up, Math.sin(a) * 0.95).addScaledVector(P.right, Math.cos(a) * 0.14)
        : P.eye.clone().addScaledVector(P.forward, 1.35).addScaledVector(P.right, Math.cos(a) * 0.95 * s).addScaledVector(up, Math.sin(a) * 0.55 - 0.1);
      const pb = this.combo === 3
        ? P.eye.clone().addScaledVector(P.forward, 1.35).addScaledVector(up, Math.sin(b) * 0.95).addScaledVector(P.right, Math.cos(b) * 0.14)
        : P.eye.clone().addScaledVector(P.forward, 1.35).addScaledVector(P.right, Math.cos(b) * 0.95 * s).addScaledVector(up, Math.sin(b) * 0.55 - 0.1);
      this.ctx.effects.tracer(pa, pb, this.ignitedT > 0 ? INK.ARCANE : INK.BLUE, 0.036 - 0.002 * i, 0.14 + i * 0.012);
    }
  }
  update(dt, st) {
    this.cooldown -= dt; this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; this.deflectKick = Math.max(0, this.deflectKick - dt * 6);
    this.parrySwing = Math.max(0, this.parrySwing - dt * 4.5);
    if (this.ignitedT > 0) this.ignitedT = Math.max(0, this.ignitedT - dt);
    this.updateBlood(dt, st);
    // guard is up only while the aim trigger is held and you are not swinging
    const wantBlock = st.aim && !st.fire && this.slashT <= 0 && this.cooldown <= 0;
    if (wantBlock && !this.blocking) this.blockT = 0;
    this.blocking = wantBlock; if (this.blocking) this.blockT += dt;
    this.blockAmt = damp(this.blockAmt, this.blocking ? 1 : 0, 16, dt);
    const p = this.root.position, r = this.root.rotation;
    // Blend the whole pose to an absolute target. Adding an offset instead does not work here:
    // the shared animator already scales the base rotation down by the aim amount, so the same
    // offset landed on a different rotation depending on how far into the guard you were.
    if (this.blockAmt > 0.001) {
      const t = this.blockAmt;
      p.lerp(this.blockPos, t);
      r.x = lerp(r.x, this.blockRot.x, t); r.y = lerp(r.y, this.blockRot.y, t); r.z = lerp(r.z, this.blockRot.z, t);
    }
    // a parry is a small flick of the wrist, nothing that throws the pose around
    if (this.parrySwing > 0) {
      const e = Math.sin(Math.min(1, this.parrySwing) * Math.PI);
      r.z += this.parryDir * e * 0.42; r.y += this.parryDir * e * 0.16;
      p.x += this.parryDir * e * 0.035;
    }
    if (this.slashT > 0) {
      this.slashT -= dt; const t = clamp(1 - this.slashT / this.slashDur, 0, 1); const e = easeInOut(t);
      if (this.combo === 3) {
        r.x += 1.6 - 2.9 * e; r.z += 0.05; p.y += 0.28 - 0.5 * e; p.z -= 0.18 * Math.sin(t * Math.PI);
      } else {
        const s = this.combo % 2 === 0 ? -1 : 1;
        r.z += s * (1.3 - 2.7 * e); r.x += 0.7 - 1.5 * e; r.y += s * (-0.35 + 0.8 * e);
        p.x += s * (0.2 - 0.45 * e); p.y += 0.14 - 0.24 * e; p.z -= 0.12 * Math.sin(t * Math.PI);
      }
      if (!this.hitDone && t > 0.32) { this.hitDone = true; this.doHit(st, this.combo === 3 ? 0 : (this.combo % 2 === 0 ? -1 : 1)); }
    } else if ((st.firePressed || (st.fire && this.combo > 0)) && this.cooldown <= 0 && !st.blockFire) this.startSlash(st);
    if (st.meleePressed && this.slashT <= 0 && this.cooldown <= 0) this.startSlash(st);
  }
  doHit(st, s) {
    const ctx = this.ctx, P = ctx.player;
    const isHeavy = this.combo === 3;
    const inUlt = ultOn(ctx);
    const dmg = Math.round(this.damage * (isHeavy ? 1.35 : 1) * (this.ignitedT > 0 ? 1.25 : 1) * (inUlt ? 1.6 : 1));
    const hits = ctx.enemies.inArc(P.eye, P.forward, isHeavy ? 6.0 : 5.2, Math.cos(isHeavy ? 1.05 : 0.95));
    _v2.copy(P.forward); _v.set(-P.forward.z, 0, P.forward.x).multiplyScalar(s * 0.7); _v2.add(_v).y -= 0.35; _v2.normalize();
    let any = false, heal = 0;
    for (const h of hits) {
      any = true;
      const point = h.enemy.center.clone(); point.y += rand(-0.2, 0.4);
      ctx.enemies.damage(h.enemy, dmg, { point, dir: _v2.clone(), part: 'torso', source: 'katana', crit: isHeavy || inUlt, slashDir: s });
      heal += (isHeavy || this.ignitedT > 0) ? 12 : 6;
    }
    if (ctx.playersInArc) for (const t of ctx.playersInArc(P.eye, P.forward, 3.0, Math.cos(0.95))) { any = true; ctx.hitPlayer(t, 55, { point: t.center.clone(), dir: _v2.clone(), part: 'torso', source: 'katana', crit: false }); }
    if (ctx.cutRopes && ctx.cutRopes(P.eye, P.forward, 3.4)) any = true;
    if (ctx.breakablesInArc) for (const br of ctx.breakablesInArc(P.eye, P.forward, 3.2, Math.cos(1.0))) { any = true; ctx.breakHit(br, dmg, br.pos.clone(), _v2.clone()); }
    // a swing only cuts; bullets are turned aside by the raised guard, never by a slash
    if (any) {
      if (heal > 0 && P.alive) P.hp = Math.min(P.maxHp, P.hp + Math.min(28, heal));
      if (this.addRuneCharge) this.addRuneCharge(0.28);
      if (ctx.effects.flashLight) ctx.effects.flashLight(P.eye.clone().addScaledVector(P.forward, 1.5), isHeavy || this.ignitedT > 0 ? [0.68, 0.34, 1.0] : [0.42, 0.8, 1.0], 9, 3.8, 0.14);
      ctx.effects.strokeBurst(P.eye.clone().addScaledVector(P.forward, 1.6), this.ignitedT > 0 ? INK.BOLT : INK.ARCANE, isHeavy ? 14 : 8, 9, { life: 0.24, size: 0.036 });
      audio.katanaHit(); ctx.game.hitstop(isHeavy ? 0.085 : 0.07, 0.12); ctx.effects.shakeAmt += isHeavy ? 0.18 : 0.12; ctx.input.rumble(0.7, 0.4, 90); this.recoil.kick(0, 0, 1.5);
    }
  }
  onDeflect(perfect) {
    this.parrySwing = 1; this.parryDir = -this.parryDir;
    if (this.addRuneCharge) this.addRuneCharge(perfect ? 0.38 : 0.18);
    this.recoilRot.kick(perfect ? -3.5 : -2, this.parryDir * 2, this.parryDir * 2.5); this.recoil.kick(this.parryDir * 0.15, 0.15, 1.2);
  }
  // The blade picks up ink as it kills and slowly sheds it again, so a good run shows on the steel.
  addBlood(amount) { this.bloodLevel = clamp(this.bloodLevel + amount, 0, 1); }
  updateBlood(dt, st) {
    this.bloodLevel = Math.max(0, this.bloodLevel - dt * 0.05);
    const lv = this.bloodLevel;
    for (let i = 0; i < this.smears.length; i++) {
      const sm = this.smears[i]; const on = lv > sm.at;
      sm.mesh.visible = on;
      // grow along the blade and fill out in height as it soaks, never past the steel
      if (on) { const f = clamp((lv - sm.at) / 0.28, 0.2, 1); sm.mesh.scale.set(1, 0.35 + 0.65 * f, 0.4 + 0.6 * f); }
    }
  }
}

// RUNEBLADE: the longsword with glowing runes down the fuller and light along both edges. It still
// blocks, parries and dashes, and every slash throws a crescent of rune light that cuts what it passes.
// Hold the attack for five seconds and it draws in the void for a Void Slash (spawnCleave).
const CLEAVE_CHARGE = 2.8;
export class Runeblade extends Longsword {
  constructor(ctx) {
    super(ctx); this.name = 'Runeblade'; this.hint = 'Heals on hit · armored while charging · hold 2.8s for Void Slash'; this.waveCd = 0;
    this.holdT = 0; this.charging = false; this.chargeT = 0; this.needRelease = false; this.tipT = 0;
    this.runeCharge = 0; this.ignitedT = 0;
    this.runeMat = makeInkMaterial({ ink: INK.ARCANE, fill: true }); const edge = makeInkMaterial({ ink: INK.BOLT, fill: true }); const g = this.root;
    // Sculpted greatsword upgrade: winged fantasy-sword GLB replaces raw box primitives, preserving runes & aura
    const rawRunes = [];
    for (const sy of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.14, 4), this.gold);
      wing.position.set(0, sy * 0.19, -0.06); wing.rotation.set(sy * -0.45, 0, sy < 0 ? Math.PI : 0); g.add(wing);
      rawRunes.push(wing);
    }
    rawRunes.push(sph(0.024, 0, 0, 0.295, this.runeMat, g, 6));
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 9; i++) { const z = -0.2 - i * 0.085; const r = bx(0.004, 0.018 + (i % 3) * 0.007, 0.032 + (i % 2) * 0.022, sx * 0.0078, (i % 2 ? 0.005 : -0.005), z, this.runeMat, g); r.rotation.x = (i % 3 - 1) * 0.5; rawRunes.push(r); }
      rawRunes.push(bx(0.005, 0.006, 0.94, 0, sx * 0.032, -0.56, edge, g));
    }
    attachWeaponGlb('runeblade', g, {
      targetLen: 1.38,
      pos: [0, 0, -0.36],
      rot: [0, 0, Math.PI / 2],
      hide: [...(this._rawSword || []), ...rawRunes],
      onAttach: () => { this.tip.position.set(0, 0, -1.04); },
    });
    // a sheath of void that wraps the blade while it charges or surges
    this.aura = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.024, 1.04, 10, 1, true).rotateX(Math.PI / 2), makeFlameMaterial({ core: INK.BOLT, mid: INK.ARCANE, tip: INK.BLACK, scroll: 7, erode: 0.55 }));
    this.aura.position.set(0, 0, -0.56); this.aura.visible = false; g.add(this.aura);
  }
  addRuneCharge(v) {
    if (this.ignitedT > 0) return;
    this.runeCharge = clamp(this.runeCharge + v, 0, 1);
    if (this.runeCharge >= 1) {
      this.runeCharge = 0;
      this.ignitedT = 6.0;
      audio.voidIn && audio.voidIn();
      if (this.ctx.hud && this.ctx.hud.spawnDmgPop) this.ctx.hud.spawnDmgPop('RUNEBLADE SURGE!', 'combo');
    }
  }
  startSlash(st) {
    super.startSlash(st);
    if (ultOn(this.ctx) && (this.rainCd || 0) <= 0) { this.rainCd = 0.45; spawnBladeRain(this.ctx); }
    if (this.waveCd <= 0) {
      this.waveCd = this.ignitedT > 0 ? 0.14 : 0.3;
      const side = this.combo % 2 === 0 ? -1 : 1;
      spawnWave(this.ctx, side);
      if (this.ignitedT > 0) spawnWave(this.ctx, -side);
      audio.runeWave();
      const P = this.ctx.player; if (this.ctx.onSpell) this.ctx.onSpell('wave', { o: P.eye.toArray().map((v) => +v.toFixed(2)), d: P.forward.toArray().map((v) => +v.toFixed(3)), s: side });
    }
  }
  _endCharge() { this.charging = false; this.chargeT = 0; this.aura.visible = this.ignitedT > 0; this.runeMat.uniforms.uInk.value = this.ignitedT > 0 ? INK.BOLT : INK.ARCANE; audio.voidCharge(false); }
  unequip() { if (this.charging) this._endCharge(); super.unequip(); }
  update(dt, st) {
    this.waveCd -= dt; this.rainCd = (this.rainCd || 0) - dt;
    if (!this.charging) {
      this.aura.visible = this.ignitedT > 0;
      if (this.ignitedT > 0) { this.aura.scale.set(1.25, 1.25, 1); this.runeMat.uniforms.uInk.value = INK.BOLT; }
      else this.runeMat.uniforms.uInk.value = INK.ARCANE;
    }
    const ctx = this.ctx, P = ctx.player; const need = ultOn(ctx) ? 1.0 : CLEAVE_CHARGE;
    const holding = st.fire && !st.blockFire && !st.aim;
    if (!st.fire) this.needRelease = false;
    if (holding && !this.needRelease) this.holdT += dt; else { this.holdT = 0; if (this.charging) this._endCharge(); }
    if (this.holdT > 0.45 && !this.charging) { this.charging = true; this.chargeT = 0; this.aura.visible = true; audio.voidCharge(true); }
    if (!this.charging) { super.update(dt, st); return; }
    // ---- drawing in the void ----
    this.chargeT += dt; const k = Math.min(1, this.chargeT / need);
    super.update(dt, Object.assign({}, st, { fire: false, firePressed: false, meleePressed: false, aim: false }));
    const r = this.root.rotation, p = this.root.position;                         // the blade comes up overhead
    r.x = lerp(r.x, 2.1, Math.min(1, k * 3)); r.z = lerp(r.z, -0.15, Math.min(1, k * 3)); p.y += 0.06 * Math.min(1, k * 3); p.x -= 0.08 * Math.min(1, k * 3);
    p.x += rand(-1, 1) * 0.004 * k; p.y += rand(-1, 1) * 0.004 * k;
    this.aura.scale.set(1 + k * 1.5, 1 + k * 1.5, 1); this.runeMat.uniforms.uInk.value = Math.random() < k ? INK.BOLT : INK.ARCANE;
    this.tip.getWorldPosition(_w);
    for (let i = 0; i < 2 + Math.floor(k * 5); i++) {
      _w2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1, 2.5)); _w3.copy(_w2).multiplyScalar(-1 / 0.3);
      ctx.effects._spawn('drop', _w2.add(_w), _w3, { size: rand(0.015, 0.035), life: 0.3, ink: [INK.ARCANE, INK.BLACK, INK.BOLT][i % 3], fill: true, gravity: 0, drag: 0, collide: null });
    }
    if (Math.random() < dt * (2 + k * 10)) { _w2.set(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.6, 1.4)).add(_w); ctx.spellfx.bolt(_w, _w2.clone(), 0.008, 0.05, 0.8, 0); }
    // the world trembles harder and harder as the void is drawn in, and the castle starts to shed stones
    ctx.effects.shakeAmt = Math.max(ctx.effects.shakeAmt, 0.15 + Math.pow(k, 1.6) * 2.2); P.kickFov(-0.02 * k);
    ctx.input.rumble(0.3 + k * 0.7, 0.2 + k * 0.8, 60);
    if (Math.random() < dt * k * 14) { _w2.copy(P.body.pos).add(_w3.set(rand(-14, 14), 0, rand(-14, 14))); _w2.y = 0.2; ctx.spellfx.smoke.spawn(_w2, { size: rand(0.2, 0.35), rise: 0.6, life: 1.4, vel: _w3.set(0, rand(1, 3), 0), spread: 0.8 }); ctx.effects.strokeBurst(_w2, INK.LEATHER, 3, 4, { life: 0.6, size: 0.04, gravity: 14 }); }
    if (k > 0.45 && ctx.destroy && ctx.level.vox && Math.random() < dt * (k - 0.4) * 6) {
      const vw = ctx.level.vox; _w2.copy(P.body.pos).add(_w3.set(rand(-25, 25), 0, rand(-25, 25))); _w2.y = rand(3, 16);
      // Keep falling charge rubble well clear of the player's own position
      if (Math.hypot(_w2.x - P.body.pos.x, _w2.z - P.body.pos.z) > 6.5 && vw.solidAtWorld(_w2.x, _w2.y, _w2.z)) ctx.destroy(_w2.clone(), rand(0.5, 0.9), { push: 1, debris: 0.8, quiet: true });
    }
    audio.voidChargeLevel(k);
    this.tipT -= dt; if (this.tipT <= 0) { this.tipT = 0.25; ctx.hud.tip(k < 1 ? `<b>Void Slash</b> charging ${Math.floor(k * 100)}% · SHIELDED` : '<b>Void Slash</b> · UNLEASH', 0.4); }
    if (this.chargeT >= need) {
      this._endCharge(); this.needRelease = true; this.holdT = 0;
      P.iframeT = Math.max(P.iframeT || 0, 2.5);
      P.cleaveSafeT = Math.max(P.cleaveSafeT || 0, 7.0);
      if (P.alive) P.hp = Math.min(P.maxHp, P.hp + 25);
      const F = _w.copy(P.forward); F.y = 0; if (F.lengthSq() < 1e-4) F.set(0, 0, -1); F.normalize();
      const roll = rand(-0.12, 0.12);
      spawnCleave(ctx, P.body.pos.clone(), F.clone(), roll, false);
      if (ctx.onSpell) ctx.onSpell('cleave', { o: P.body.pos.toArray().map((v) => +v.toFixed(2)), f: F.toArray().map((v) => +v.toFixed(3)), r: +roll.toFixed(2) });
      Longsword.prototype.startSlash.call(this, st);                              // the swing itself, without a crescent
      this.recoilRot.kick(-14, 0, 4); this.recoil.kick(0, -0.5, 4);
    }
  }
}

// VOID SLASH: the cut a Runeblade throws after a five second charge. A sheet of void light races
// from the caster to the edge of the world, and where it passed the world is gone: a chasm about
// five metres wide, from the caster's feet to the horizon, erased from every surface (render.js)
// and from collision (World.holes), so whatever stood there falls into the void. Everything within
// ~22 m is roasted by the void's radiation the instant it opens, the chasm keeps burning anything
// that comes near, and the buildings it passed through melt toward it and shed rubble into it.
// It stays for the rest of the run; three can be open at once (a fourth replaces the oldest).
const CHASM_W = 2.6, ROAST_R = 22, RAD_R = 7, CHASM_L = 260, TRENCH_W = 5.5, TRENCH_D = 6.5;
let cutSlot = 0; const cutActors = [null, null, null];
export function spawnCleave(ctx, origin, F, roll, remote) {
  const fx = ctx.spellfx, world = ctx.world, P = ctx.player;
  F = F.clone(); F.y = 0; F.normalize();
  const N = new THREE.Vector3().crossVectors(F, _up).normalize();
  const O = origin.clone(); O.y = 0;
  const slot = cutSlot; cutSlot = (cutSlot + 1) % 3;
  if (cutActors[slot]) { const old = cutActors[slot]; fx.actors = fx.actors.filter((a) => a !== old); old.dispose(); }
  // the strip itself: erased from the picture and from collision
  shared.uCutO.value[slot].copy(O); shared.uCutF.value[slot].copy(F); shared.uCutN.value[slot].copy(N); shared.uCutW.value[slot] = CHASM_W; shared.uCutMelt.value[slot] = 0;
  // with a voxel castle the cut is a real trench in the earth (carved below); otherwise a hole into the void
  const vw = ctx.level.vox;
  if (!vw) world.holes[slot] = { O: O.clone(), F: F.clone(), N: N.clone(), w: CHASM_W };
  ctx.renderer.invalidateStaticShadows();
  // the sheet that races out, and the void below (a black well the full length of the chasm)
  const basis = new THREE.Matrix4().makeBasis(F, _up, N);
  const rollQ = new THREE.Quaternion().setFromAxisAngle(F, roll);
  const sheetGeo = new THREE.PlaneGeometry(1, 1, 40, 8); sheetGeo.translate(0.5, 0.5, 0);
  const sheetMat = makeFlameMaterial({ core: INK.BOLT, mid: INK.ARCANE, tip: INK.BLACK, scroll: 10, erode: 0.7 });
  const sheet = new THREE.Mesh(sheetGeo, sheetMat); sheet.userData.noShadow = true; sheet.quaternion.setFromRotationMatrix(basis).premultiply(rollQ); sheet.position.copy(O).addScaledVector(_up, -2).addScaledVector(F, 3.5); ctx.scene.add(sheet);
  const voidGeo = new THREE.BoxGeometry(CHASM_L, 90, CHASM_W * 2 + 0.2); voidGeo.translate(CHASM_L / 2 + 0.5, -48.2, 0);   // below the three metres of earth the cut lays bare
  const voidMat = makeInkMaterial({ ink: INK.BLACK, fill: true, view: true });
  const voidM = new THREE.Mesh(voidGeo, voidMat); voidM.userData.noShadow = true; voidM.quaternion.setFromRotationMatrix(basis); voidM.position.copy(O); if (!vw) ctx.scene.add(voidM);
  const glowGeo = new THREE.PlaneGeometry(CHASM_L, CHASM_W * 2, 140, 3); glowGeo.rotateX(-Math.PI / 2); glowGeo.translate(CHASM_L / 2 + 0.5, -2.5, 0);
  const glowMat = makeFlameMaterial({ core: INK.ARCANE, mid: INK.PINK, tip: INK.BLACK, scroll: 1.2, erode: 0.35 });
  const glow = new THREE.Mesh(glowGeo, glowMat); glow.userData.noShadow = true; glow.quaternion.setFromRotationMatrix(basis); glow.position.copy(O); if (vw) glow.position.y -= TRENCH_D - 2.8; glow.scale.z = vw ? 0.45 : 1; ctx.scene.add(glow);
  const meshes = [sheet, voidM, glow];
  const inFront = (p) => { _w.subVectors(p, O); return _w.x * F.x + _w.z * F.z; };
  const offOf = (p) => { _w.subVectors(p, O); return _w.x * N.x + _w.z * N.z; };
  // ---- the moment it opens ----
  if (!remote) {
    for (const e of ctx.enemies.enemies) {
      if (!e.alive || inFront(e.center) < 0.3) continue; const off = offOf(e.center), ao = Math.abs(off);
      const away = N.clone().multiplyScalar(off >= 0 ? 1 : -1);
      if (ao < CHASM_W + 0.8) ctx.enemies.damage(e, e.T.boss ? 3000 : 99999, { point: e.center.clone(), dir: away, part: 'torso', source: 'cleave', crit: false });
      else if (ao < ROAST_R) {
        // roasted by the void: burnt black where they stand, the near ones thrown off their feet
        ctx.enemies.ignite(e, 8, 60);
        if (e.T.boss) ctx.enemies.damage(e, 1400 * (1 - ao / ROAST_R) + 300, { point: e.center.clone(), dir: away, part: 'torso', source: 'flame', crit: false });
        else { ctx.enemies.damage(e, 99999, { point: e.center.clone(), dir: away, part: 'torso', source: 'flame', crit: false }); }
        if (ao < 10) { e.body.vel.addScaledVector(away, 10 * (1 - ao / 10)); e.body.vel.y += 5; }
      }
    }
    if (ctx.targets) for (const t of ctx.targets()) { if (t.isLocal || !t.alive || !(ctx.canHurt && ctx.canHurt(t))) continue; if (inFront(t.center) > 0.3 && Math.abs(offOf(t.center)) < ROAST_R) ctx.hitPlayer(t, Math.abs(offOf(t.center)) < CHASM_W + 1 ? 999 : 300, { point: t.center.clone(), dir: N.clone(), part: 'torso', source: 'cleave', crit: false }); }
    if (ctx.level.breakables) for (const br of ctx.level.breakables) if (br.alive && inFront(br.pos) > 0.3 && Math.abs(offOf(br.pos)) < ROAST_R) ctx.breakHit(br, 99999, br.pos.clone(), N.clone());
    ctx.game.hitstop(0.7, 0.1);
  }
  P.flashFx = 0.6; ctx.effects.shakeAmt += 3.2; ctx.input.rumble(1, 1, 900); audio.voidCleave();
  // rubble: chunks of whatever stood on the line break off the cut faces and tumble into the void
  const stone = makeInkMaterial({ ink: INK.BLUE }), wood = makeInkMaterial({ ink: INK.ORANGE }), hot = makeInkMaterial({ ink: INK.ORANGE, fill: true }), cube = new THREE.BoxGeometry(1, 1, 1);
  const rubbleAt = (along, off, n) => {
    _w.copy(O).addScaledVector(F, along).addScaledVector(N, off); _w.y = 45;
    const h = world.raycast(_w, _w2.set(0, -1, 0), 60); const top = h ? h.point.y : 0; if (top < 0.6) return;
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(cube, Math.random() < 0.18 ? hot : Math.random() < 0.3 ? wood : stone); const sz = rand(0.25, 0.7); m.scale.set(sz, sz * rand(0.6, 1.3), sz);
      const p = _w3.copy(O).addScaledVector(F, along + rand(-0.8, 0.8)).addScaledVector(N, off * rand(0.6, 1)); p.y = rand(0.5, top);
      ctx.effects.debris(m, p.clone(), new THREE.Vector3(rand(-1, 1), rand(-1, 2), rand(-1, 1)).addScaledVector(N, -Math.sign(off) * rand(0.5, 3)), new THREE.Vector3(rand(-5, 5), rand(-5, 5), rand(-5, 5)), { radius: sz * 0.5, blood: false, life: rand(8, 14) });
    }
  };
  for (let a = 1.5; a < 110; a += 1.6) { rubbleAt(a, CHASM_W + 0.4, 2); rubbleAt(a, -(CHASM_W + 0.4), 2); }
  // smoke out of the chasm, sparks, and the ground either side seared black
  for (let a = 1; a < 130; a += 1.8) {
    _w.copy(O).addScaledVector(F, a); _w.y = 0.3;
    fx.smoke.spawn(_w, { arcane: Math.random() < 0.5, hot: Math.random() < 0.3 ? 0.3 : 0, size: rand(0.22, 0.42), rise: 2.6, life: rand(1.6, 3.4), vel: _w2.set(0, rand(3, 8), 0), spread: 1.6 });
    if (!vw) for (const sgn of [-1, 1]) { _w2.copy(_w).addScaledVector(N, sgn * (CHASM_W + rand(1, 6))); _w2.y = 3; const h = world.raycast(_w2, _w3.set(0, -1, 0), 8); if (h) ctx.effects.decal(h.point, h.normal, INK.BLACK, rand(1.4, 2.6), 'splat'); }
    if (a < 80) ctx.effects.strokeBurst(_w, INK.ARCANE, 3, 10, { life: 0.6, size: 0.05, gravity: 4 });
  }
  // ---- the ground and the castle torn apart ----
  // The cut is carved as the sheet races out (a slice a frame, so the work is spread too). Behind it
  // the ground is ploughed into furrows that fan out from the chasm, and wherever the cut goes through
  // a building the building erupts: its faces blow outward in a storm of stone, and every piece that
  // breaks loose in the next few seconds is flung away from the cut rather than just dropping.
  // Everything here uses a random sequence seeded from the cut itself, so every player in a match digs
  // the same furrows.
  let seed = (Math.floor(O.x * 73.1) * 92821 + Math.floor(O.z * 37.7) * 68917 + Math.floor(F.x * 1000) * 7919) >>> 0;
  const srand = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (b - a) * (seed / 4294967296); };
  const furrows = [];
  if (vw) {
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1, start = srand(2, 120), ang = srand(0.05, 0.45) * side;
      const dir = F.clone().multiplyScalar(Math.cos(ang)).addScaledVector(N, Math.sin(ang)).normalize();
      furrows.push({ start, side, dir, len: srand(14, 46), r: srand(1.5, 2.6), at: 0, from: O.clone().addScaledVector(F, start).addScaledVector(N, side * (TRENCH_W - srand(0.5, 1.5))), on: false });
    }
    // the lips of the chasm are torn up along its whole length too
    for (const side of [-1, 1]) furrows.push({ start: 1, side, dir: F.clone(), len: CHASM_L * 0.55, r: 1.6, at: 0, from: O.clone().addScaledVector(N, side * (TRENCH_W + 0.6)).addScaledVector(F, 1), on: false, lip: true });
    // pieces breaking loose are blasted off the cut for the next few seconds
    vw.impulse = (cm, v, spin, n) => {
      const a = inFront(cm), off = offOf(cm), ao = Math.abs(off); if (a < 0 || ao > 34) return;
      const k = (1 - ao / 34) * Math.min(1, 900 / Math.max(200, n));
      v.addScaledVector(N, Math.sign(off || 1) * srand(5, 14) * k).addScaledVector(F, srand(0, 5) * k); v.y += srand(4, 11) * k; spin.multiplyScalar(1 + 2.5 * k);
    };
  }
  // afterwards the scorched buildings along the cut keep crumbling for a few seconds: chunks of real
  // voxels break off their faces (and whatever they held comes down with them)
  const crumbles = [];
  if (vw) for (let i = 0; i < 90; i++) crumbles.push({ t: srand(0.5, 6), a: srand(2, 110), off: (i % 2 ? 1 : -1) * srand(CHASM_W + 0.4, CHASM_W + 9), y: srand(0.5, 16), r: srand(0.8, 1.7) });
  crumbles.sort((p, q) => p.t - q.t); let crumbleI = 0;
  // explosions: a chain that follows the sheet down the line, then a second rolling wave that keeps
  // going off along the trench for a few seconds, each one blowing a crater into its lips
  // The cut opens in an eerie hush with a climbing whine; at DETONATE the whole line goes up,
  // rippling outward from the caster, and blasts keep rolling along it for seconds after.
  const DETONATE = 1.1, blasts = [];
  for (let a = 2; a < 200; a += srand(1.2, 2.6)) {
    const side = srand(-1, 1), heavy = blasts.length % 3 === 0;
    blasts.push({ t: DETONATE + a / 420 + srand(0, 0.08), a, off: side * srand(0, TRENCH_W + 5), y: srand(-1.5, 2.5), R: heavy ? srand(5, 8) : srand(3.5, 5.5), r: heavy ? srand(2.4, 3.6) : srand(1.3, 2.2), heavy, hurt: true });
    if (srand(0, 1) < 0.35) blasts.push({ t: DETONATE + a / 420 + srand(0.5, 4.5), a: a + srand(-2, 2), off: side * srand(TRENCH_W - 2, TRENCH_W + 7), y: srand(-0.5, 3), R: srand(3, 5.5), r: srand(1.2, 2.4), heavy: srand(0, 1) < 0.25 });
  }
  if (P.center.distanceTo(O) < 150) audio.voidWhine(DETONATE);
  let detonated = false;
  blasts.sort((p, q) => p.t - q.t); let blastI = 0, blastSnd = 0;
  let carvedTo = 0, eruptAt = 0, booms = 0;
  const erupt = (along, side) => {
    // a building stands on the lip here: blow its face outward
    const base = _w4.copy(O).addScaledVector(F, along).addScaledVector(N, side * (CHASM_W + 1.4));
    let top = 0; for (let y = 1; y < 30; y += 1.5) if (vw.solidAtWorld(base.x, y, base.z)) top = y;
    if (top < 2) return false;
    const bias = new THREE.Vector3().copy(N).multiplyScalar(side * 16); bias.y = 9;
    for (let y = srand(0.5, 2); y <= top + 1; y += srand(2.6, 4)) {
      const c = base.clone(); c.y = y; c.addScaledVector(F, srand(-1.5, 1.5));
      if (ctx.destroy) ctx.destroy(c, srand(2.2, 3.4), { push: 14, bias, maxDebris: 160, chunky: true, hot: 0.4, quiet: true }, true);
      if (booms < 14) { booms++; ctx.effects.boom(c, 4.5); fx.ring(c, 7, 0.35); }
    }
    if (booms < 14) audio.explosion(base);
    return true;
  };
  const plough = (f, dt) => {
    // a furrow tears along at 70 m/s, deepest near the chasm, flinging clods of earth outward
    const step = 0.8, end = Math.min(f.len, f.at + 70 * dt);
    for (; f.at < end; f.at += step) {
      const k = 1 - f.at / f.len, r = f.r * (0.45 + 0.55 * Math.sqrt(k)) * (f.lip ? 1 : 1.15);
      const c = _w4.copy(f.from).addScaledVector(f.dir, f.at); c.y = -0.25 - r * 0.15;
      const bias = _w5.copy(N).multiplyScalar(f.side * (5 + 6 * k)); bias.y = 4 + 6 * k;
      ctx.destroy(c.clone(), r, { push: 6, bias, debris: 0.22, maxDebris: 26, dust: Math.random() < 0.35, chunky: true, quiet: true, wake: false }, true);
    }
    return f.at < f.len;
  };
  // ---- the chasm from then on ----
  let t = 0, tick = 0, disposed = false;
  const actor = {
    persistent: false,
    update: (dt) => {
      if (disposed) return false;
      t += dt;
      const ks = Math.min(1, t / 0.4); sheet.scale.set(CHASM_L * (1 - Math.pow(1 - ks, 3)) + 1, 50, 1);
      if (vw) {
        // carve the cut up to where the sheet has reached, erupting the buildings it passes through
        // (at most ~6 m of trench a frame, so the digging is spread out instead of one hitch)
        const front = Math.min(CHASM_L, CHASM_L * (1 - Math.pow(1 - ks, 3)) + 1, carvedTo + 360 * Math.min(dt, 1 / 30));
        if (front > carvedTo) {
          for (; eruptAt < front; eruptAt += 2.5) for (const side of [-1, 1]) if (erupt(eruptAt, side)) eruptAt += 1.5;
          if (ctx.destroyBand) ctx.destroyBand(O, F, N, CHASM_W, front, { from: carvedTo, maxDebris: 160, topW: TRENCH_W, depth: TRENCH_D });
          carvedTo = front;
        }
        for (const f of furrows) { if (!f.on && front > f.start) f.on = true; if (f.on && !f.done) f.done = !plough(f, dt); }
        blastSnd -= dt;
        while (blastI < blasts.length && blasts[blastI].t <= t) {
          const B = blasts[blastI++]; const p = _w5.copy(O).addScaledVector(F, B.a).addScaledVector(N, B.off); p.y = B.y;
          const pc = p.clone();
          if (!detonated) { detonated = true; audio.voidDetonate(); P.flashFx = Math.max(P.flashFx, 0.5); ctx.input.rumble(1, 1, 1200); ctx.game.hitstop(0.12, 0.25); }
          if (B.heavy) { ctx.effects.boom(pc, B.R); fx.ring(pc, B.R * 1.4, 0.35); fx.smoke.burst(pc, 5, { radius: 1.2, size: rand(0.4, 0.7), grow: 2, rise: 2.5, life: rand(2, 3.5), hot: 0.5, dark: 1 }); }
          else ctx.effects.blast(pc, B.R);
          ctx.destroy(pc, B.r, { push: 18, bias: _w4.copy(N).multiplyScalar(Math.sign(B.off || 1) * 6).setY(10), maxDebris: B.heavy ? 90 : 30, chunky: true, hot: 0.5, quiet: true, dust: B.heavy }, true);
          if (!remote && B.hurt) ctx.enemies.blastEnemies(pc, B.R, 260, null);
          const dP = P.center.distanceTo(pc); ctx.effects.shakeAmt += Math.max(0, (B.heavy ? 0.7 : 0.3) * (1 - dP / 80));
          if (blastSnd <= 0 && dP < 120) { blastSnd = 0.09; audio.explosion(pc); }
        }
        while (crumbleI < crumbles.length && crumbles[crumbleI].t <= t) {
          const c = crumbles[crumbleI++]; _w5.copy(O).addScaledVector(F, c.a).addScaledVector(N, c.off); _w5.y = c.y;
          if (vw.solidAtWorld(_w5.x, _w5.y, _w5.z) || vw.solidAtWorld(_w5.x, _w5.y - 1, _w5.z)) ctx.destroy(_w5.clone(), c.r, { push: 3, bias: _w4.copy(N).multiplyScalar(-Math.sign(c.off) * 3), debris: 0.5, chunky: true, quiet: true }, true);
        }
        if (t > 4 && vw.impulse) vw.impulse = null;
      } sheetMat.uniforms.uAge.value = Math.max(0, (t - 0.4) / 0.5); sheet.visible = t < 0.95;
      // the melt spreads over a few seconds, the rubble keeps coming for a while
      shared.uCutMelt.value[slot] = Math.min(1, t / 3.5);
      if (t < 3.7) ctx.renderer.invalidateStaticShadows();   // the level is still slumping: keep its shadows current
      if (t < 6 && Math.random() < dt * 10) { const a = rand(1, 100); rubbleAt(a, (Math.random() < 0.5 ? 1 : -1) * (CHASM_W + 0.4), 1); }
      // the void breathes: smoke, embers and arcs rising out of it the whole time
      const rate = t < 8 ? 26 : 9;
      if (Math.random() < dt * rate) { _w.copy(O).addScaledVector(F, rand(1, 90)).addScaledVector(N, rand(-CHASM_W, CHASM_W)); _w.y = vw ? rand(-TRENCH_D, -TRENCH_D + 2) : rand(-2, 0); fx.smoke.spawn(_w, { arcane: Math.random() < 0.6, dark: Math.random() < 0.4 ? 1 : 0, size: rand(0.16, 0.32), rise: 3.2, life: rand(1.4, 2.6), vel: _w2.set(0, rand(2, 5), 0), spread: 0.5 }); }
      if (Math.random() < dt * rate * 0.7) { _w.copy(O).addScaledVector(F, rand(1, 70)).addScaledVector(N, rand(-CHASM_W, CHASM_W)); _w.y = -0.5; ctx.effects._spawn('drop', _w, _w2.set(rand(-1, 1), rand(3, 7), rand(-1, 1)), { size: rand(0.03, 0.06), life: rand(0.6, 1.2), ink: Math.random() < 0.5 ? INK.ARCANE : INK.FIRE, fill: true, gravity: 2, drag: 1, collide: null }); }
      if (Math.random() < dt * (t < 4 ? 14 : 3)) { _w.copy(O).addScaledVector(F, rand(2, 80)).addScaledVector(N, rand(-CHASM_W, CHASM_W)); _w.y = rand(-3, 0); _w2.copy(_w).add(_w3.set(rand(-1.5, 1.5), rand(2, 6), rand(-1.5, 1.5))); fx.bolt(_w, _w2.clone(), 0.035, 0.07, 0.7, 1); }
      // radiation: anything that comes near the chasm catches fire and burns to death
      if (!remote) {
        tick -= dt;
        if (tick <= 0) {
          tick = 0.25;
          for (const e of ctx.enemies.enemies) {
            if (!e.alive || inFront(e.center) < 0.3) continue; const ao = Math.abs(offOf(e.center)); if (ao > CHASM_W + RAD_R) continue;
            const k = 1 - (ao - CHASM_W) / RAD_R; ctx.enemies.ignite(e, 4, 40 + 60 * k); ctx.enemies.damage(e, (e.T.boss ? 25 : 60) * k + 10, { point: e.center.clone(), dir: _up, part: 'torso', source: 'flame', dot: true });
          }
        }
      }
      return true;
    },
    dispose: () => {
      if (disposed) return; disposed = true;
      if (vw && vw.impulse) vw.impulse = null;
      shared.uCutW.value[slot] = 0; shared.uCutMelt.value[slot] = 0; world.holes[slot] = null; if (cutActors[slot] === actor) cutActors[slot] = null; ctx.renderer.invalidateStaticShadows();
      for (const m of meshes) { ctx.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    },
  };
  cutActors[slot] = actor; fx.add(actor);
}

// ============================== NEW WEAPONS ==============================
// Heavy Crossbow (slot 5): scoped precision arbalest with high-velocity piercing bolts.
// Frost Lance (slot 6): crystalline glaive that chills/slows foes and unleashes Glacial Spike Nova.

function spawnBoltVolley(ctx) {
  const fx = ctx.spellfx;
  const list = ultTargets(ctx).slice(0, 5);
  if (!list.length) list.push(...Array.from({ length: 3 }, () => null));
  for (const e of list) {
    const end = e ? e.center.clone() : pickUltTarget(ctx).point;
    const start = end.clone().add(_w2.set(rand(-6, 6), 44, rand(-6, 6)));
    ctx.effects.tracer(start, end, INK.GOLD, 0.08, 0.35);
    fx.ring(_w.copy(end).setY(Math.max(0.25, end.y - 0.5)), 4.2, 0.3);
    ctx.effects.strokeBurst(end, INK.GOLD, 16, 10, { life: 0.35, size: 0.045 });
    for (const tg of ctx.enemies.enemies) {
      if (!tg.alive || tg.center.distanceTo(end) > 4.2) continue;
      ctx.enemies.damage(tg, 185, { point: tg.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'sniper', crit: false });
    }
  }
}

export class HeavyCrossbow extends ViewModel {
  constructor(ctx) {
    super(ctx);
    this.name = 'Heavy Crossbow';
    this.hint = 'Zero mana · 8-bolt repeater · 2.5x headshot · secondary 3-bolt volley';
    this.kind = 'crossbow';
    this.isGun = true;
    this.scope = false;
    this.adsFov = 58;
    this.isSpell = false;
    this.isMag = true;
    this.magSize = 8;
    this.mag = 8;
    this.reloadDur = 1.05;
    this.reloadT = 0;
    this.cd = 0;
    this.volleyCd = 0;
    this.basePos.set(0.22, -0.2, -0.4);
    this.setSight(0, 0.095, -0.35, 0.25);
    this.build();
  }
  get spreadPx() { return 1; }
  resetSpell() { this.mag = this.magSize; this.reloadT = 0; this.cd = 0; this.volleyCd = 0; this._flashT = 0; if (this._flashG) this._flashG.visible = false; }
  refill() { this.mag = this.magSize; this.reloadT = 0; }
  build() {
    const g = this.root, wood = this.wood, steel = this.steel, gold = this.gold, dark = makeInkMaterial({ ink: INK.BLACK });
    bx(0.065, 0.09, 0.85, 0, -0.02, -0.1, wood, g);
    bx(0.04, 0.022, 0.68, 0, 0.03, -0.24, steel, g);
    for (const sx of [-1, 1]) {
      const arm = bx(0.36, 0.04, 0.045, sx * 0.19, 0.02, -0.5, steel, g);
      arm.rotation.y = sx * 0.34;
      const tip = bx(0.055, 0.055, 0.06, sx * 0.34, 0.02, -0.44, gold, g);
      tip.rotation.y = sx * 0.34;
    }
    this.stringG = new THREE.Group(); g.add(this.stringG);
    for (const sx of [-1, 1]) {
      const st = bx(0.008, 0.008, 0.42, sx * 0.17, 0.04, -0.32, dark, this.stringG);
      st.rotation.y = sx * -0.95;
    }
    cyl(0.032, 0.28, 0, 0.095, -0.18, dark, g, 'z', 10);
    cyl(0.036, 0.025, 0, 0.095, -0.32, gold, g, 'z', 10);
    cyl(0.036, 0.025, 0, 0.095, -0.04, gold, g, 'z', 10);
    this.boltMesh = cyl(0.011, 0.56, 0, 0.048, -0.36, steel, g, 'z', 6);
    const hd = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.09, 4), gold);
    hd.rotation.x = -Math.PI / 2; hd.position.set(0, 0.048, -0.66); g.add(hd);
    this.boltHead = hd;
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.048, -0.7); g.add(this.muzzle);
    this._flashG = makeFlash(g, 0, 0.048, -0.72, 1.35, INK.GOLD);
    this._flashT = 0;
    hand(this.glove, 0.03, -0.08, 0.18, g, [0.4, -0.6, 1]);
    hand(this.glove, -0.03, -0.07, -0.25, g, [-0.35, -0.9, 0.9]);
  }
  _startReload() {
    if (this.reloadT > 0 || this.mag >= this.magSize) return;
    this.reloadT = this.reloadDur;
    audio.boltLoad();
  }
  update(dt, st) {
    this.cd = Math.max(0, this.cd - dt);
    this.volleyCd = Math.max(0, this.volleyCd - dt);
    if (this._flashT > 0) {
      this._flashT = Math.max(0, this._flashT - dt);
      if (this._flashG) this._flashG.visible = this._flashT > 0;
    }
    const ult = ultOn(this.ctx);
    if (ult) { this.mag = this.magSize; this.reloadT = 0; }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      this.root.rotation.x += 0.28;
      if (this.reloadT <= 0) { this.reloadT = 0; this.mag = this.magSize; }
    } else if (st.reloadPressed && this.mag < this.magSize) {
      this._startReload();
    }
    const loaded = this.reloadT <= 0 && this.mag > 0 && this.cd < 0.16;
    this.boltMesh.visible = loaded;
    this.boltHead.visible = loaded;
    this.stringG.position.z = loaded ? 0 : -0.16;
    if (this.reloadT > 0) return;
    if (st.aim && !st.blockFire && this.volleyCd <= 0 && this.cd <= 0 && this.mag > 0) {
      this._fireVolley(ult);
    } else if ((st.firePressed || (st.fire && this.cd <= 0)) && !st.blockFire && this.cd <= 0) {
      if (this.mag > 0) this._fire(ult, 0);
      else this._startReload();
    }
  }
  _fireVolley(ult) {
    this.volleyCd = ult ? 0.35 : 0.65;
    const shots = ult ? 3 : Math.min(3, this.mag);
    for (let i = 0; i < shots; i++) {
      const yawOff = (i - (shots - 1) * 0.5) * 0.045;
      this._fire(ult, yawOff, i === 0);
    }
    if (!ult && this.mag <= 0) this._startReload();
  }
  _fire(ult, yawOffset = 0, fxMain = true) {
    const ctx = this.ctx, P = ctx.player;
    this.cd = ult ? 0.24 : 0.38;
    if (!ult) {
      this.mag = Math.max(0, this.mag - 1);
      if (this.mag === 0) this._startReload();
    }
    if (fxMain) {
      audio.crossbowFire(P.eye);
      this.recoil.kick(0, 0, 0.35);
      ctx.input.haptic('crit');
    }
    const o = P.eye, d = P.forward.clone();
    if (yawOffset) d.addScaledVector(P.right, yawOffset).normalize();
    const hitW = ctx.world.raycast(o, d, 160, SEE_THROUGH);
    const maxD = hitW ? hitW.dist : 160;
    this.muzzle.getWorldPosition(_w);
    if (fxMain && this._flashG) {
      this._flashG.visible = true;
      this._flashG.rotation.z = rand(0, TAU);
      this._flashG.scale.setScalar(rand(1.15, 1.6));
      this._flashT = 0.075;
      pulseMuzzleLight(ctx, _w, [1.0, 0.82, 0.36], 4.2, 8, 0.055);
    }
    const endPt = hitW ? hitW.point.clone() : o.clone().addScaledVector(d, maxD);
    // 1 enemy pierce (2 hits total) + 2.5x headshot multiplier
    let rem = maxD, start = o.clone(), ignore = null;
    for (let k = 0; k < 2; k++) {
      const he = ctx.enemies.raycast(start, d, rem, ignore);
      if (!he) break;
      const crit = he.part === 'head';
      const dmg = Math.round(115 * (crit ? 2.5 : 1));
      ctx.enemies.damage(he.enemy, dmg, { point: he.point.clone(), dir: d.clone(), part: he.part, source: 'sniper', crit });
      ctx.effects.strokeBurst(he.point, INK.GOLD, crit ? 18 : 10, 9, { life: 0.28, size: 0.04 });
      endPt.copy(he.point);
      ignore = he.enemy;
      rem -= he.dist;
      if (rem <= 0.5) break;
      start.copy(he.point).addScaledVector(d, 0.25);
    }
    const hp = ctx.raycastPlayers ? ctx.raycastPlayers(o, d, maxD) : null;
    if (hp) { const crit = hp.part === 'head'; ctx.hitPlayer(hp.player, crit ? 150 : 60, { point: hp.point.clone(), dir: d.clone(), part: hp.part, source: 'sniper', crit }); }
    ctx.effects.tracer(_w, endPt, ult ? INK.GOLD : INK.ORANGE, 0.036, 0.14);
    if (hitW) ctx.effects.bulletImpact(hitW.point, hitW.normal, INK.GOLD);
    if (ult && fxMain) spawnBoltVolley(ctx);
    if (ctx.onShot && fxMain) ctx.onShot(endPt);
  }
}

// ============================== SHANG-CHI TEN RINGS ==============================
// Replaces slot #5 (Crossbow/Archer) with 10 orbiting mystic forged-iron/gold rings
// (5 around each forearm). Zero-recoil pinpoint ring volleys ricochet across 3 foes
// (2.5x headshot crit), and Secondary unleashes a 10-Ring Mystic Whip/Slam shockwave!
let _tenRingAssets = null;
function getTenRingAssets() {
  if (_tenRingAssets) return _tenRingAssets;
  const ringGeo = new THREE.TorusGeometry(0.24, 0.042, 7, 20);
  const coreGeo = new THREE.TorusGeometry(0.24, 0.018, 5, 16);
  _tenRingAssets = {
    ringGeo,
    coreGeo,
    goldMat: makeInkMaterial({ ink: INK.GOLD, fill: true }),
    boltMat: makeInkMaterial({ ink: INK.BOLT, fill: true }),
    fireMat: makeInkMaterial({ ink: INK.FIRE, fill: true }),
  };
  return _tenRingAssets;
}
function spawnTenRingRain(ctx) {
  const fx = ctx.spellfx;
  const A = getTenRingAssets();
  const list = ultTargets(ctx).slice(0, 6);
  if (!list.length) list.push(null, null, null);
  for (const e of list) {
    const end = e ? e.center.clone() : pickUltTarget(ctx).point;
    const m = new THREE.Mesh(A.ringGeo, A.goldMat);
    m.scale.setScalar(2.8);
    m.userData.noShadow = true;
    m.position.set(end.x + rand(-4, 4), end.y + 32, end.z + rand(-4, 4));
    m.rotation.x = Math.PI * 0.5;
    ctx.scene.add(m);
    let t = 0;
    fx.add({
      update: (dt) => {
        t += dt;
        const k = clamp(t / 0.36, 0, 1);
        m.position.y = lerp(end.y + 32, end.y, k * k);
        m.rotation.z += dt * 18;
        if (k >= 1) {
          fx.ring(_w.copy(end).setY(Math.max(0.25, end.y - 0.5)), 5.8, 0.36);
          ctx.effects.strokeBurst(end, INK.GOLD, 16, 12, { life: 0.32, size: 0.048 });
          for (const tg of ctx.enemies.enemies) {
            if (!tg.alive || tg.center.distanceTo(end) > 5.0) continue;
            ctx.enemies.damage(tg, 210, { point: tg.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'tenrings', crit: true });
          }
          return false;
        }
        return true;
      },
      dispose: () => { ctx.scene.remove(m); },
    });
  }
}

export class TenRings extends ViewModel {
  constructor(ctx) {
    super(ctx);
    this.name = 'Ten Rings';
    this.short = 'RINGS';
    this.icon = 'tenrings';
    this.hint = 'Zero mana · 10 mystic rings ricochet x3 (2.5x HS) · Secondary Ring Whip Slam';
    this.kind = 'tenrings';
    this.isGun = false;
    this.isSpell = false;
    this.isMag = false;
    this.noAds = true;
    this.cd = 0;
    this.slamCd = 0;
    this._spin = 0;
    this._handIdx = 0;
    this._ringFlashT = 0;
    this.basePos.set(0.0, -0.22, -0.34);
    this.baseRot.set(0.05, 0, 0);
    this.aimPos.copy(this.basePos);
    this.build();
  }
  get spreadPx() { return 0; }
  resetSpell() { this.cd = 0; this.slamCd = 0; this._ringFlashT = 0; }
  refill() {}
  build() {
    const g = this.root;
    const T = getTextures();
    const bracerMat = makeInkMaterial({ ink: INK.LEATHER, view: true, ...(T ? { albedo: T.tacticalLeather.albedo, normalMap: T.tacticalLeather.normal } : {}) });
    const ringSteel = makeInkMaterial({ ink: INK.GOLD, view: true, ...(T ? { albedo: T.forgedSteel.albedo, normalMap: T.forgedSteel.normal } : {}) });
    const ringDark = makeInkMaterial({ ink: INK.BLACK, view: true, ...(T ? { albedo: T.forgedSteel.albedo, normalMap: T.forgedSteel.normal } : {}) });
    this._ringGlowMat = makeInkMaterial({ ink: INK.FIRE, fill: true, view: true });
    this._blueGlowMat = makeInkMaterial({ ink: INK.BOLT, fill: true, view: true });
    this.arms = [];
    this.rings = [];
    // Dual forearms (left + right martial-arts stance), 5 orbiting forged-gold mystic rings on each = 10 total!
    for (const sx of [-1, 1]) {
      const armG = new THREE.Group();
      armG.position.set(sx * 0.25, -0.02, -0.1);
      armG.rotation.set(0.18, sx * -0.16, sx * -0.12);
      g.add(armG);
      // Stitched leather forearm bracer + fist
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.42, 8), bracerMat);
      fore.rotation.x = Math.PI * 0.5; fore.position.set(0, 0, 0.05); armG.add(fore);
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 7), this.glove);
      fist.position.set(0, 0.006, -0.17); armG.add(fist);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.045, 8), this.gold);
      cuff.rotation.x = Math.PI * 0.5; cuff.position.set(0, 0, -0.09); armG.add(cuff);
      const armRings = [];
      for (let i = 0; i < 5; i++) {
        const rg = new THREE.Group();
        rg.position.set(0, 0, -0.05 + i * 0.062);
        const outer = new THREE.Mesh(new THREE.TorusGeometry(0.084 + (i % 2) * 0.007, 0.015, 7, 22), i % 2 === 0 ? ringSteel : ringDark);
        const inner = new THREE.Mesh(new THREE.TorusGeometry(0.072 + (i % 2) * 0.006, 0.0045, 5, 18), i % 2 === 0 ? this._ringGlowMat : this._blueGlowMat);
        rg.add(outer, inner);
        armG.add(rg);
        armRings.push({ g: rg, baseZ: -0.05 + i * 0.062, side: sx, idx: i });
        this.rings.push(armRings[armRings.length - 1]);
      }
      this.arms.push({ g: armG, side: sx, kick: 0 });
    }
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.02, -0.58); g.add(this.muzzle);
    this._flashG = makeFlash(g, 0, 0.02, -0.54, 1.35, INK.GOLD);
    this._flashT = 0;
  }
  _fireRing(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.cd = ult ? 0.14 : 0.21;
    const arm = this.arms[this._handIdx % 2];
    this._handIdx++;
    arm.kick = 1.0;
    this._ringFlashT = 0.08;
    audio.tenRingsFire(P.eye);
    ctx.input.haptic('tap');
    this.recoil.kick(arm.side * 0.08, 0.05, 0.24);
    const o = P.eye, d = P.forward.clone();
    this.muzzle.getWorldPosition(_w);
    const start = _w.clone().addScaledVector(P.right, arm.side * 0.18);
    if (this._flashG) {
      this._flashG.position.set(arm.side * 0.2, 0.02, -0.44);
      this._flashG.visible = true;
      this._flashG.rotation.z = rand(0, TAU);
      this._flashG.scale.setScalar(rand(0.95, 1.45));
      this._flashT = 0.065;
    }
    pulseMuzzleLight(ctx, start, [1.0, 0.72, 0.22], 4.8, 9.5, 0.08);

    const A = getTenRingAssets();
    const proj = new THREE.Group();
    const useGold = this._handIdx % 2 === 1;
    proj.add(new THREE.Mesh(A.ringGeo, useGold ? A.goldMat : A.boltMat));
    proj.add(new THREE.Mesh(A.coreGeo, useGold ? A.fireMat : A.goldMat));
    proj.position.copy(start);
    proj.lookAt(_w2.copy(start).add(d));
    proj.userData.noShadow = true;
    ctx.scene.add(proj);

    const vel = d.clone().multiplyScalar(68);
    const hitSet = new Set();
    let t = 0, bounces = 0, trailT = 0;
    fx.add({
      update: (dt) => {
        t += dt;
        const step = vel.length() * dt;
        _w3.copy(vel).normalize();
        const hw = ctx.world.raycast(proj.position, _w3, step + 0.28, SEE_THROUGH);
        const he = ctx.enemies.raycast(proj.position, _w3, step + 0.55);
        proj.position.addScaledVector(vel, dt);
        proj.rotateZ(dt * 24);
        proj.rotateX(dt * 6);
        trailT -= dt;
        if (trailT <= 0) {
          trailT = 0.022;
          ctx.effects._spawn('drop', proj.position, _w2.set(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6)), {
            size: 0.048, life: 0.22, ink: useGold ? INK.GOLD : INK.BOLT, fill: true, gravity: 0, drag: 2.2, collide: null,
          });
        }
        if (he && he.enemy && he.enemy.alive && !hitSet.has(he.enemy)) {
          hitSet.add(he.enemy); bounces++;
          const crit = he.part === 'head';
          const dmg = Math.round((ult ? 175 : 108) * (crit ? 2.5 : 1));
          ctx.enemies.damage(he.enemy, dmg, { point: he.point.clone(), dir: _w3.clone(), part: he.part, source: 'tenrings', crit });
          ctx.effects.strokeBurst(he.point, useGold ? INK.GOLD : INK.BOLT, crit ? 18 : 11, 12, { life: 0.28, size: 0.042 });
          fx.ring(he.point.clone(), crit ? 3.2 : 2.1, 0.22);
          if (ctx.effects.flashLight) ctx.effects.flashLight(he.point, [1.0, 0.72, 0.2], 9, 3.6, 0.14);
          // Ricochet to closest next enemy within 9.5m (up to 3 total hits!)
          let next = null, nd = 9.5;
          for (const e of ctx.enemies.enemies) {
            if (!e.alive || hitSet.has(e)) continue;
            const dd = e.center.distanceTo(he.point);
            if (dd < nd) { nd = dd; next = e; }
          }
          if (next && bounces < 3) {
            vel.subVectors(next.center, proj.position).normalize().multiplyScalar(68);
            ctx.effects.tracer(he.point, next.center, useGold ? INK.GOLD : INK.BOLT, 0.055, 0.14);
            return true;
          }
          return false;
        }
        if (hw) {
          ctx.effects.bulletImpact(hw.point, hw.normal, INK.GOLD);
          ctx.effects.strokeBurst(hw.point, INK.FIRE, 10, 9, { life: 0.25, size: 0.036 });
          fx.ring(hw.point.clone().addScaledVector(hw.normal, 0.12), 1.9, 0.22);
          if (ctx.destroy) ctx.destroy(hw.point, 0.65, { push: 6, debris: 0.35, hot: 0.35, quiet: true });
          return false;
        }
        return t < 1.35;
      },
      dispose: () => { ctx.scene.remove(proj); },
    });
    if (ult) spawnTenRingRain(ctx);
  }
  _ringWhipSlam(ult) {
    const ctx = this.ctx, P = ctx.player, fx = ctx.spellfx;
    this.slamCd = ult ? 0.95 : 1.85;
    for (const a of this.arms) a.kick = 1.6;
    audio.tenRingsSlam(P.eye);
    ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.55;
    P.kickFov(3.2);
    const o = P.eye.clone(), fwd = P.forward.clone();
    const A = getTenRingAssets();
    // Hurl all 10 mystic rings downrange in a chained sweeping arc!
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(A.ringGeo, i % 2 === 0 ? A.goldMat : A.boltMat);
      m.scale.setScalar(1.25 + (i / 10) * 0.9);
      m.userData.noShadow = true;
      const dist = 2.0 + i * 1.55;
      const pt = o.clone().addScaledVector(fwd, dist).addScaledVector(P.right, Math.sin(i * 0.8) * 0.95);
      m.position.copy(pt);
      m.lookAt(_w.copy(pt).add(fwd));
      ctx.scene.add(m);
      let life = 0.28 + i * 0.032;
      fx.add({
        update: (dt) => {
          life -= dt;
          m.rotation.z += dt * 20;
          m.scale.multiplyScalar(1 + dt * 1.4);
          return life > 0;
        },
        dispose: () => { ctx.scene.remove(m); },
      });
    }
    const impact = o.clone().addScaledVector(fwd, 9.5);
    const hitW = ctx.world.raycast(o, fwd, 18, SEE_THROUGH);
    const slamPt = hitW ? hitW.point.clone() : impact;
    fx.ring(slamPt.clone(), 8.8, 0.44);
    fx.ring(slamPt.clone().add(_w.set(0, 1.4, 0)), 6.2, 0.34);
    ctx.effects.strokeBurst(slamPt, INK.GOLD, 34, 18, { life: 0.42, size: 0.058 });
    ctx.effects.strokeBurst(slamPt, INK.BOLT, 22, 16, { life: 0.32, size: 0.044 });
    if (ctx.effects.flashLight) ctx.effects.flashLight(slamPt, [1.0, 0.68, 0.2], 20, 6.2, 0.32);
    if (ctx.destroy && ctx.level && ctx.level.vox) ctx.destroy(slamPt.clone(), 2.2, { push: 16, debris: 0.45, maxDebris: 32, hot: 0.4, quiet: true });
    if (ctx.blastBreakables) ctx.blastBreakables(slamPt, 7.2);
    let hits = 0;
    for (const e of ctx.enemies.enemies) {
      if (!e.alive) continue;
      _w2.subVectors(e.center, o);
      const d = _w2.length();
      if (d > 19) continue;
      const inCone = d < 6.5 || _w2.divideScalar(d).dot(fwd) > 0.62 || e.center.distanceTo(slamPt) < 7.2;
      if (!inCone) continue;
      hits++;
      const push = e.center.clone().sub(o).setY(0.32).normalize();
      if (!e.T.boss) { e.body.vel.addScaledVector(push, 15); e.body.vel.y = Math.max(e.body.vel.y, 7.5); e.body.onGround = false; }
      ctx.enemies.damage(e, ult ? 310 : 185, { point: e.center.clone(), dir: push, part: 'torso', source: 'tenrings', crit: true });
    }
    if (hits > 0 && ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop(`TEN RINGS ×${hits}!`, 'combo');
  }
  update(dt, st) {
    this.cd = Math.max(0, this.cd - dt);
    this.slamCd = Math.max(0, this.slamCd - dt);
    this._spin += dt * (st.fire || st.aim ? 12 : 4.2);
    if (this._ringFlashT > 0) this._ringFlashT = Math.max(0, this._ringFlashT - dt);
    if (this._flashT > 0) { this._flashT = Math.max(0, this._flashT - dt); if (this._flashG) this._flashG.visible = this._flashT > 0; }
    for (const r of this.rings) {
      const surge = this._ringFlashT > 0 ? 0.08 : 0;
      r.g.rotation.z = this._spin * r.side + r.idx * 0.9;
      r.g.rotation.x = Math.sin(this._spin * 0.7 + r.idx) * 0.24;
      r.g.position.z = r.baseZ - surge * (5 - r.idx) * 0.24;
    }
    for (const a of this.arms) {
      a.kick = damp(a.kick, 0, 14, dt);
      a.g.position.z = -0.1 - a.kick * 0.16;
      a.g.rotation.x = 0.18 - a.kick * 0.34;
    }
    const ult = ultOn(this.ctx);
    if (st.aim && !st.blockFire && this.slamCd <= 0) this._ringWhipSlam(ult);
    else if ((st.firePressed || st.fire) && !st.blockFire && this.cd <= 0) this._fireRing(ult);
  }
  stopCast() { if (this._flashG) this._flashG.visible = false; this._ringFlashT = 0; }
}

const _lStart = new THREE.Vector3(), _lEnd = new THREE.Vector3(), _lDir = new THREE.Vector3(), _lMid = new THREE.Vector3();
const _lQuat = new THREE.Quaternion(), _lHitPt = new THREE.Vector3(), _lSndVec = new THREE.Vector3();
const _lWallPt = new THREE.Vector3(), _lWallNrm = new THREE.Vector3(), _lTmp = new THREE.Vector3();
const _piercePool = [];
const _chainTargets = [null, null, null];
const _chainDists = [0, 0, 0];
const _primarySet = new Set();
const _solarColor = [1.0, 0.72, 0.24];
const _coolColor = [0.32, 0.88, 1.0];
const _warmColor = [1.0, 0.84, 0.34];
const _hotColor = [1.0, 0.32, 0.22];
const _scorchQ = []; // cooling molten decals: { pos, normal, t }

function spawnLaserVolley(ctx) {
  const fx = ctx.spellfx;
  const tgs = ultTargets(ctx).slice(0, 5);
  if (!tgs.length) tgs.push(null, null, null);
  for (const e of tgs) {
    const end = e ? e.center : pickUltTarget(ctx).point;
    _lStart.set(end.x + rand(-2.5, 2.5), end.y + 30, end.z + rand(-2.5, 2.5));
    ctx.effects.tracer(_lStart, end, INK.BOLT, 0.16, 0.28);
    fx.ring(_lMid.set(end.x, Math.max(0.25, end.y - 0.5), end.z), 5.2, 0.34);
    ctx.effects.strokeBurst(end, INK.FIRE, 16, 12, { life: 0.32, size: 0.048 });
    for (const tg of ctx.enemies.enemies) {
      if (!tg.alive || tg.center.distanceTo(end) > 5.4) continue;
      ctx.enemies.damage(tg, 165, { point: tg.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'laser', crit: false });
      ctx.enemies.ignite(tg, 2.5, 18);
    }
  }
}

function alignBeam(mesh, a, b, radius) {
  _lDir.subVectors(b, a);
  const len = _lDir.length();
  if (len < 0.01) { mesh.visible = false; return; }
  _lDir.multiplyScalar(1 / len);
  _lMid.addVectors(a, b).multiplyScalar(0.5);
  mesh.position.copy(_lMid);
  _lQuat.setFromUnitVectors(_up, _lDir);
  mesh.quaternion.copy(_lQuat);
  mesh.scale.set(radius, len, radius);
  mesh.visible = true;
}

// Measure box thickness along a ray normal axis so Quantum Piercing punches straight through thin cover.
function isLightCover(hit) {
  if (!hit || !hit.box) return false;
  const b = hit.box;
  if (!b.min || !b.max) return false;
  const ax = Math.abs(hit.normal.x) > 0.5 ? 'x' : Math.abs(hit.normal.y) > 0.5 ? 'y' : 'z';
  return (b.max[ax] - b.min[ax]) <= 1.8;
}

// Raycast through up to 2 thin walls/cover pieces without allocating arrays.
function raycastQuantum(world, o, d, maxDist) {
  let rem = maxDist, total = 0, lastHit = null;
  _lSndVec.copy(o);
  for (let p = 0; p < 3; p++) {
    const h = world.raycast(_lSndVec, d, rem, SEE_THROUGH);
    if (!h) return { hit: lastHit, endDist: maxDist, wallHit: null };
    total += h.dist;
    lastHit = h;
    if (p < 2 && isLightCover(h)) {
      const adv = 0.85;
      _lSndVec.copy(h.point).addScaledVector(d, adv);
      rem = maxDist - total - adv;
      if (rem <= 0.5) break;
      continue;
    }
    return { hit: h, endDist: total, wallHit: h };
  }
  return { hit: lastHit, endDist: Math.min(maxDist, total), wallHit: lastHit };
}

function makeLanceAuraGeo() {
  // Bottom (-0.5) sits at the rifle muzzle (narrow 0.12m so it never clips the camera);
  // Top (+0.5) flares outward downrange (wide 0.52m plasma beam while damage corridor is 2.5m!).
  const g = new THREE.CylinderGeometry(1.0, 0.24, 1, 10, 8, true);
  const pos = g.attributes.position;
  const life = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) life[i] = clamp(pos.getY(i) + 0.5, 0, 1);
  g.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  return g;
}

// LASER GUN (slot 6): OP endgame zero-recoil, zero-allocation pooled hitscan laser rifle.
// All primary, prismatic chain, flare, and Solar Lance meshes are pre-allocated once for locked 60 FPS.
// 1. Quantum Piercing: slices through light cover & hits every enemy in line with 100% full damage.
// 2. Thermal Escalation (1x -> 4x over 1.5s) + Plasma Detonation (6m AoE burst on superheated kill).
// 3. Prismatic Ricochet: fractures on impact into 3 auto-targeting chain beams within 10m.
// 4. Solar Lance (Alt-Fire): hold 1s to unleash a colossal 2.5m-radius annihilation beam for 1.5s.
export class LaserGun extends Spell {
  constructor(ctx) {
    super(ctx, {
      name: 'Laser Gun',
      hint: 'Quantum Piercing · Thermal Meltdown (1x-4x) · Prismatic Ricochet · Hold ALT for Solar Lance',
      kind: 'laser',
      isGun: true,
      maxMana: 100,
      regenRate: 36,
      regenDelay: 0.32,
      drain: 20,
      minCost: 4,
    });
    this.scope = false;
    this.noAds = true; // Right-click/secondary charges Solar Lance instead of slowing aim down
    this.adsFov = 85;
    this.fovOffset = 0;
    this.firing = false;
    this.heat = 0;       // 0..1 -> 1.0x..4.0x DPS over 1.5s continuous contact
    this.lanceCharge = 0;
    this.lanceActive = false;
    this.lanceT = 0;
    this.lanceCd = 0;
    this.tickT = 0;
    this.sparkT = 0;
    this.decalT = 0;
    this.lightT = 0;
    this.chargeSndT = 0;
    this.ultCd = 0;
    this._phase = 0;
    this._lastTint = -1;
    this._lastChainCount = 0;
    this._lastTarget = null;
    this.basePos.set(0.22, -0.21, -0.38);
    this.setSight(0, 0.088, -0.32, 0.25);
    this.build();
  }
  get spreadPx() { return 0; } // pinpoint zero-recoil precision
  get heatMul() { return 1 + 3 * this.heat; } // 1.0x -> 4.0x DPS
  _hideChains() {
    for (let i = 0; i < 3; i++) if (this._chainBeams && this._chainBeams[i]) this._chainBeams[i].visible = false;
    this._lastChainCount = 0;
  }
  _hideBeams() {
    if (this._beamCore) this._beamCore.visible = false;
    if (this._beamSheath) this._beamSheath.visible = false;
    if (this._lanceCore) this._lanceCore.visible = false;
    if (this._lanceAura) this._lanceAura.visible = false;
    if (this._impactFlare) this._impactFlare.visible = false;
    if (this._flashG) this._flashG.visible = false;
    if (this._chargeOrb) this._chargeOrb.visible = false;
    this._hideChains();
  }
  resetSpell() {
    super.resetSpell();
    this.firing = false; this.heat = 0; this.lanceCharge = 0; this.lanceActive = false; this.lanceT = 0; this.lanceCd = 0;
    this.fovOffset = 0; this._lastTarget = null; this._lastTint = -1;
    _scorchQ.length = 0;
    this._hideBeams();
    audio.laserLoop(false);
  }
  build() {
    const g = this.root, steel = this.steel, gold = this.gold;
    const T = getTextures();
    const body = makeInkMaterial({ ink: INK.STEEL, view: true, ...(T ? { albedo: T.titaniumPod.albedo, normalMap: T.titaniumPod.normal } : {}) });
    const dark = makeInkMaterial({ ink: INK.BLACK, view: true, ...(T ? { albedo: T.forgedSteel.albedo, normalMap: T.forgedSteel.normal } : {}) });
    // Dual-core native glowing materials (r=-1 in G-buffer -> crisp bloom, zero outline clutter!)
    this._whiteCoreMat = makeInkMaterial({ ink: INK.CLOUD, fill: true });
    this._sheathMat = makeInkMaterial({ ink: INK.BOLT, fill: true });
    this._chainMat = makeInkMaterial({ ink: INK.BOLT, fill: true });
    this._cellMat = makeInkMaterial({ ink: INK.BOLT, fill: true });
    this._lanceAuraMat = makeFlameMaterial({ core: INK.GOLD, mid: INK.FIRE, tip: INK.RED, scroll: 6.2, erode: 0.25 });

    // Sculpted PBR sci-fi railgun receiver, armored shrouds, rotary plasma drum & twin magnetic rails (fallback until GLB loads)
    const raw = [];
    raw.push(bx(0.088, 0.115, 0.68, 0, -0.012, -0.14, body, g));
    raw.push(bx(0.098, 0.036, 0.48, 0, 0.036, -0.34, dark, g));
    // Beveled angled side armor plates & vents
    for (const sx of [-1, 1]) {
      const sh = bx(0.018, 0.068, 0.44, sx * 0.048, -0.015, -0.26, steel, g);
      sh.rotation.z = sx * 0.18; raw.push(sh);
      raw.push(bx(0.018, 0.048, 0.42, sx * 0.042, 0.012, -0.60, body, g));
      raw.push(bx(0.011, 0.022, 0.36, sx * 0.047, 0.012, -0.58, this._cellMat, g));
      raw.push(bx(0.012, 0.026, 0.24, sx * 0.056, -0.012, -0.16, this._cellMat, g));
      for (let k = 0; k < 4; k++) raw.push(bx(0.016, 0.032, 0.022, sx * 0.052, 0.035, -0.18 - k * 0.075, gold, g));
    }
    // Glowing recessed plasma core strip along top rail & heatsink coils
    const topCell = bx(0.028, 0.012, 0.38, 0, 0.056, -0.52, this._cellMat, g); raw.push(topCell);
    for (let i = 0; i < 6; i++) {
      raw.push(cyl(0.046, 0.016, 0, 0.012, -0.46 - i * 0.056, i % 2 === 0 ? gold : dark, g, 'z', 10));
    }
    // Underslung cylindrical capacitor drum cell
    raw.push(cyl(0.048, 0.22, 0, -0.072, -0.26, dark, g, 'z', 12));
    raw.push(cyl(0.051, 0.04, 0, -0.072, -0.26, this._cellMat, g, 'z', 12));
    for (const cz of [-0.17, -0.35]) raw.push(cyl(0.054, 0.022, 0, -0.072, cz, gold, g, 'z', 12));
    // Heavy slotted muzzle crown
    raw.push(cyl(0.04, 0.16, 0, 0.012, -0.74, gold, g, 'z', 10));
    raw.push(cyl(0.028, 0.06, 0, 0.012, -0.81, this._cellMat, g, 'z', 10));
    // Elevated tactical holosight shroud
    raw.push(bx(0.064, 0.01, 0.11, 0, 0.06, -0.21, dark, g));
    for (const sx of [-1, 1]) raw.push(bx(0.01, 0.048, 0.06, sx * 0.028, 0.084, -0.21, steel, g));
    raw.push(bx(0.064, 0.01, 0.06, 0, 0.108, -0.21, dark, g));
    raw.push(sph(0.008, 0, 0.084, -0.21, this._cellMat, g, 6));
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.012, -0.85); g.add(this.muzzle);
    this._flashG = makeFlash(g, 0, 0.012, -0.85, 1.05, INK.BOLT);
    this._chargeOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 1), this._whiteCoreMat);
    this._chargeOrb.position.set(0, 0.012, -0.85);
    this._chargeOrb.visible = false;
    g.add(this._chargeOrb);
    attachWeaponGlb('laser_blaster', g, {
      targetLen: 0.72,
      pos: [0, -0.02, -0.22],
      rot: [0, Math.PI, 0],
      hide: raw,
      onAttach: () => {
        topCell.visible = true;
        topCell.scale.set(0.65, 0.8, 0.42);
        topCell.position.set(0, 0.125, -0.34);
        this.muzzle.position.set(0, 0.06, -0.58);
        this._flashG.position.set(0, 0.06, -0.58);
        this._chargeOrb.position.set(0, 0.06, -0.58);
      },
    });
    hand(this.glove, 0.03, -0.09, 0.16, g, [0.45, -0.5, 1]);

    // Pre-allocated pooled world meshes (ZERO per-frame geometry/mesh allocation!)
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    this._beamCore = new THREE.Mesh(beamGeo, this._whiteCoreMat);
    this._beamSheath = new THREE.Mesh(beamGeo, this._sheathMat);
    this._chainBeams = [
      new THREE.Mesh(beamGeo, this._chainMat),
      new THREE.Mesh(beamGeo, this._chainMat),
      new THREE.Mesh(beamGeo, this._chainMat),
    ];
    this._lanceCore = new THREE.Mesh(beamGeo, this._whiteCoreMat);
    this._lanceAura = new THREE.Mesh(makeLanceAuraGeo(), this._lanceAuraMat);
    this._impactFlare = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), this._sheathMat);
    for (const m of [this._beamCore, this._beamSheath, ...this._chainBeams, this._lanceCore, this._lanceAura, this._impactFlare]) {
      m.visible = false;
      m.userData.noShadow = true;
      m.frustumCulled = false;
      this.ctx.scene.add(m);
    }
  }
  _syncHeatColor() {
    const bucket = this.lanceActive ? 3 : this.heat >= 0.7 ? 2 : this.heat >= 0.33 ? 1 : 0;
    if (bucket === this._lastTint) return;
    this._lastTint = bucket;
    const ink = bucket >= 2 ? INK.FIRE : bucket === 1 ? INK.GOLD : INK.BOLT;
    this._sheathMat.uniforms.uInk.value = ink;
    this._chainMat.uniforms.uInk.value = bucket === 3 ? INK.GOLD : ink;
    this._cellMat.uniforms.uInk.value = ink;
  }
  _coolScorchDecals(dt) {
    for (let i = _scorchQ.length - 1; i >= 0; i--) {
      const s = _scorchQ[i];
      s.t -= dt;
      if (s.t <= 0) {
        this.ctx.effects.decal(s.pos, s.normal, INK.BLACK, s.size, 'splat');
        _scorchQ.splice(i, 1);
      }
    }
  }
  _updatePrismaticChains(origin, radiusCap, dmgTick, doDmg) {
    const enemies = this.ctx.enemies.enemies;
    let found = 0;
    _chainDists[0] = _chainDists[1] = _chainDists[2] = radiusCap * radiusCap;
    _chainTargets[0] = _chainTargets[1] = _chainTargets[2] = null;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || _primarySet.has(e)) continue;
      const d2 = e.center.distanceToSquared(origin);
      if (d2 >= radiusCap * radiusCap) continue;
      if (d2 < _chainDists[0]) {
        _chainDists[2] = _chainDists[1]; _chainTargets[2] = _chainTargets[1];
        _chainDists[1] = _chainDists[0]; _chainTargets[1] = _chainTargets[0];
        _chainDists[0] = d2; _chainTargets[0] = e;
      } else if (d2 < _chainDists[1]) {
        _chainDists[2] = _chainDists[1]; _chainTargets[2] = _chainTargets[1];
        _chainDists[1] = d2; _chainTargets[1] = e;
      } else if (d2 < _chainDists[2]) {
        _chainDists[2] = d2; _chainTargets[2] = e;
      }
    }
    const chainW = 0.022 + this.heat * 0.032;
    for (let i = 0; i < 3; i++) {
      const tg = _chainTargets[i];
      if (!tg) { this._chainBeams[i].visible = false; continue; }
      found++;
      alignBeam(this._chainBeams[i], origin, tg.center, chainW);
      if (doDmg) {
        if (this.heat >= 0.72) tg.laserHotT = 1.0;
        _lTmp.subVectors(tg.center, origin).normalize();
        this.ctx.enemies.damage(tg, dmgTick, { point: tg.center.clone(), dir: _lTmp.clone(), part: 'torso', source: 'laser', crit: false, dot: true });
        this.ctx.effects.strokeBurst(tg.center, this.heat >= 0.7 ? INK.FIRE : INK.BOLT, 3, 6, { life: 0.16, size: 0.024 });
      }
    }
    this._lastChainCount = found;
  }
  _startSolarLance(ult) {
    const ctx = this.ctx, P = ctx.player;
    this.lanceActive = true;
    this.lanceT = 1.5;
    this.lanceCharge = 0;
    this.lanceCd = ult ? 0.5 : 1.1;
    if (!ult) { this.mana = Math.max(0, this.mana - 30); this.regenT = this.regenDelay + 0.5; }
    this._chargeOrb.visible = false;
    this._beamCore.visible = false;
    this._beamSheath.visible = false;
    audio.laserLance(P.eye);
    audio.laserLoop(true);
    this.firing = true;
    ctx.input.haptic('crit');
    ctx.effects.shakeAmt += 0.36;
    P.kickFov(3.0);
    this.recoil.kick(0, 0, 0.24);
  }
  _carveAlongBeam(o, d, maxD, radius, maxCuts, hot) {
    const ctx = this.ctx;
    if (ctx.player) ctx.player.cleaveSafeT = Math.max(ctx.player.cleaveSafeT || 0, hot > 0.75 ? 5.0 : 2.5);
    // Slice every breakable prop within corridor radius
    if (ctx.level && ctx.level.breakables && ctx.breakHit) {
      const br2 = (radius + 0.65) * (radius + 0.65);
      for (let i = 0; i < ctx.level.breakables.length; i++) {
        const br = ctx.level.breakables[i];
        if (!br.alive) continue;
        _lTmp.subVectors(br.pos, o);
        const along = _lTmp.dot(d);
        if (along < 0.2 || along > maxD) continue;
        const px = _lTmp.x - d.x * along, py = _lTmp.y - d.y * along, pz = _lTmp.z - d.z * along;
        if (px * px + py * py + pz * pz <= br2) ctx.breakHit(br, 99999, br.pos.clone(), d.clone());
      }
    }
    // Slice straight through ALL destructible voxel castle walls/towers (throttled for locked 60 FPS)
    if (!ctx.destroy || !ctx.level || !ctx.level.vox) return null;
    let firstWall = null, cuts = 0, dist = 1.6;
    while (dist < maxD && cuts < maxCuts) {
      _lSndVec.copy(o).addScaledVector(d, dist);
      const h = ctx.world.raycast(_lSndVec, d, Math.min(28, maxD - dist), SEE_THROUGH);
      if (!h) break;
      if (!firstWall) firstWall = h;
      const n = ctx.destroy(h.point.clone().addScaledVector(d, 0.35), radius, { push: hot > 0.75 ? 16 : 9, debris: 0.48, maxDebris: hot > 0.75 ? 48 : 24, chunky: hot > 0.75, hot, quiet: true });
      if (n > 0) cuts++;
      dist += Math.max(1.2, h.dist + radius * 1.15);
    }
    return firstWall;
  }
  _stepSolarLance(dt, ult) {
    const ctx = this.ctx, P = ctx.player;
    this.lanceT -= dt;
    this.fovOffset = damp(this.fovOffset, 2.8, 12, dt);
    this._syncHeatColor();
    audio.laserRamp(1.4);
    ctx.effects.shakeAmt = Math.max(ctx.effects.shakeAmt, 0.16);

    const o = P.eye, d = P.forward;
    // Solar Lance slices straight through EVERYTHING for the full 95m corridor!
    const maxD = 95;
    const hitW = ctx.world.raycast(o, d, maxD, SEE_THROUGH);
    this.muzzle.getWorldPosition(_lStart);
    _lEnd.copy(o).addScaledVector(d, maxD);

    const fade = clamp(this.lanceT / 0.22, 0.15, 1);
    const pulse = 0.94 + Math.sin(this._phase * 72) * 0.1;
    // Slight forward offset keeps the blazing beam completely clear of the camera near-plane
    _lTmp.subVectors(_lEnd, _lStart).normalize();
    _lStart.addScaledVector(_lTmp, 0.15);
    alignBeam(this._lanceCore, _lStart, _lEnd, 0.16 * fade * pulse);
    alignBeam(this._lanceAura, _lStart, _lEnd, 0.48 * fade * pulse);
    this._flashG.visible = true;
    this._flashG.rotation.z = this._phase * 26;
    this._flashG.scale.setScalar(1.3 * fade * pulse);
    if (hitW) {
      this._impactFlare.position.copy(hitW.point);
      this._impactFlare.scale.setScalar(2.1 * fade * pulse);
      this._impactFlare.rotation.y += dt * 18;
      this._impactFlare.visible = true;
    } else this._impactFlare.visible = false;

    this.lightT -= dt;
    if (this.lightT <= 0) {
      this.lightT = 0.06;
      pulseMuzzleLight(ctx, _lStart, _solarColor, 5.5, 12, 0.075);
    }
    this.sparkT -= dt;
    if (hitW && this.sparkT <= 0) {
      this.sparkT = 0.04;
      ctx.effects.strokeBurst(hitW.point, INK.FIRE, 10, 15, { life: 0.26, size: 0.046 });
      if (ctx.realVfx) {
        ctx.realVfx.fireball(hitW.point, 2.6, 0.36, { r: 2.8, g: 1.5, b: 0.55 });
        ctx.realVfx.smokePlume(hitW.point, 2.4, 1.0, { vy: 3.2, shade: 0.32, a: 0.65 });
      }
      if (ctx.effects.flashLight) ctx.effects.flashLight(hitW.point, _solarColor, 16, 5.2, 0.12);
      ctx.spellfx && ctx.spellfx.smoke.spawn(hitW.point, { hot: 0.78, size: 0.3, rise: 3.4, life: 0.9 });
    }
    this.decalT -= dt;
    if (hitW && this.decalT <= 0) {
      this.decalT = 0.12;
      ctx.effects.decal(hitW.point, hitW.normal, INK.ORANGE, 0.65, 'splat');
      if (_scorchQ.length < 18) _scorchQ.push({ pos: hitW.point.clone(), normal: hitW.normal.clone(), t: 3.0, size: 0.68 });
    }

    // 2.5m-radius corridor obliteration + voxel tunnel carving + heavy knockback every 0.1s!
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = 0.1;
      this._carveAlongBeam(o, d, maxD, 2.2, 5, 0.85);
      const r2 = 2.5 * 2.5;
      _primarySet.clear();
      for (let i = 0; i < ctx.enemies.enemies.length; i++) {
        const e = ctx.enemies.enemies[i];
        if (!e.alive) continue;
        _lTmp.subVectors(e.center, o);
        const along = _lTmp.dot(d);
        if (along < -0.5 || along > maxD + 1.5) continue;
        const proj = clamp(along, 0, maxD);
        const dx = _lTmp.x - d.x * proj, dy = _lTmp.y - d.y * proj, dz = _lTmp.z - d.z * proj;
        const perp2 = dx * dx + dy * dy + dz * dz;
        if (perp2 > r2) continue;
        _primarySet.add(e);
        e.laserHotT = 1.4;
        const crit = perp2 < 0.25 && Math.abs(e.center.y - (o.y + d.y * proj)) < 0.45;
        ctx.enemies.damage(e, crit ? 115 : 68, { point: e.center.clone(), dir: d.clone(), part: crit ? 'head' : 'torso', source: 'laser', crit });
        ctx.enemies.ignite(e, 3.2, 22);
        // Heavy knockback on survivors
        if (e.alive && !e.T.boss) {
          e.body.vel.addScaledVector(d, 9.5);
          e.body.vel.y = Math.max(e.body.vel.y, 4.2);
          e.body.onGround = false;
        }
      }
      if (_primarySet.size > 0) this._updatePrismaticChains(hitW ? hitW.point : _lEnd, 10, 26, true);
      else this._hideChains();
    }
    if (ult && this.ultCd <= 0) { this.ultCd = 0.4; spawnLaserVolley(ctx); }

    if (this.lanceT <= 0) {
      this.lanceActive = false;
      this.fovOffset = 0;
      this._lanceCore.visible = false;
      this._lanceAura.visible = false;
      this._impactFlare.visible = false;
      this._flashG.visible = false;
      this._hideChains();
      this.firing = false;
      audio.laserLoop(false);
    }
  }
  update(dt, st) {
    const ctx = this.ctx, P = ctx.player, ult = ultOn(ctx);
    this._phase += dt;
    this.lanceCd = Math.max(0, this.lanceCd - dt);
    this.ultCd = Math.max(0, this.ultCd - dt);
    this._coolScorchDecals(dt);

    if (this.lanceActive) {
      this._stepSolarLance(dt, ult);
      return;
    }

    // Alt-fire Solar Lance charging (hold Right-Click / LANCE button for 1.0s)
    const wantCharge = st.aim && !st.blockFire && this.lanceCd <= 0 && (ult || this.mana >= 15);
    if (wantCharge) {
      this.lanceCharge = Math.min(1, this.lanceCharge + dt / 1.0);
      this.fovOffset = damp(this.fovOffset, -2.0 * this.lanceCharge, 10, dt);
      this._chargeOrb.visible = true;
      this._chargeOrb.scale.setScalar(0.35 + this.lanceCharge * 1.45);
      this._chargeOrb.rotation.y += dt * (8 + this.lanceCharge * 18);
      this.chargeSndT -= dt;
      if (this.chargeSndT <= 0) { this.chargeSndT = 0.1; audio.laserCharge(this.lanceCharge, P.eye); }
      if (this.lanceCharge >= 1.0) { this._startSolarLance(ult); return; }
    } else if (this.lanceCharge > 0) {
      this.lanceCharge = Math.max(0, this.lanceCharge - dt * 2.5);
      this._chargeOrb.visible = this.lanceCharge > 0.08;
      this._chargeOrb.scale.setScalar(0.35 + this.lanceCharge * 1.45);
      this.fovOffset = damp(this.fovOffset, 0, 10, dt);
    } else {
      this._chargeOrb.visible = false;
      this.fovOffset = damp(this.fovOffset, 0, 10, dt);
    }

    const want = st.fire && !st.blockFire && (ult || this.mana > 0.5);
    if (want) {
      if (ult) this.mana = this.maxMana;
      else { this.mana = Math.max(0, this.mana - this.drain * dt); this.regenT = this.regenDelay; }
    } else {
      this.heat = Math.max(0, this.heat - dt * 1.35);
      this._lastTarget = null;
      if (ult) this.mana = this.maxMana; else this.regen(dt);
    }
    this._syncHeatColor();

    if (want !== this.firing) {
      this.firing = want;
      audio.laserLoop(want);
      if (!want) {
        this._beamCore.visible = false;
        this._beamSheath.visible = false;
        this._impactFlare.visible = false;
        this._flashG.visible = false;
        this._hideChains();
      }
    }
    if (!want) return;

    audio.laserRamp(this.heat);
    const o = P.eye, d = P.forward;
    // Feature 1: Omni-Piercing — slices straight through ALL walls, cover, voxels, breakables & enemies for 95m!
    const maxD = 95;
    const hitW = ctx.world.raycast(o, d, maxD, SEE_THROUGH);
    if (hitW) { _lWallPt.copy(hitW.point); _lWallNrm.copy(hitW.normal); }
    _lHitPt.copy(o).addScaledVector(d, maxD);

    // Collect ALL enemies along the full 95m beam path (zero allocations via _piercePool!)
    const hits = ctx.enemies.raycastAll(o, d, maxD, _piercePool);
    const hasHit = hits.length > 0 || !!hitW;

    this.muzzle.getWorldPosition(_lStart);
    // Feature 2: Thermal Escalation widens beam from 0.05m -> 0.25m outer aura!
    const flicker = 0.92 + Math.sin(this._phase * 64) * 0.14;
    const coreW = (0.024 + this.heat * 0.096) * flicker;
    const sheathW = (0.05 + this.heat * 0.20) * flicker;
    alignBeam(this._beamCore, _lStart, _lHitPt, coreW);
    alignBeam(this._beamSheath, _lStart, _lHitPt, sheathW);

    this._flashG.visible = true;
    this._flashG.rotation.z = this._phase * 20;
    this._flashG.scale.setScalar(0.9 + this.heat * 0.65 + (flicker - 1) * 0.45);

    const anchorPt = hits.length > 0 ? hits[0].point : (hitW ? _lWallPt : _lHitPt);
    if (hasHit) {
      this._impactFlare.position.copy(anchorPt);
      this._impactFlare.rotation.y += dt * 14;
      this._impactFlare.scale.setScalar((0.75 + this.heat * 1.15) * flicker);
      this._impactFlare.visible = true;
    } else {
      this._impactFlare.visible = false;
    }

    // Feature 3: Visual Prismatic Ricochet arcs snapped continuously from primary impact (zero-alloc)
    _primarySet.clear();
    for (let i = 0; i < hits.length; i++) _primarySet.add(hits[i].enemy);
    const doTick = this.tickT - dt <= 0;
    const baseTick = 14 * this.heatMul; // 1.0x -> 4.0x DPS!
    if (hasHit) this._updatePrismaticChains(anchorPt, 10, Math.round(baseTick * 0.55), doTick);
    else this._hideChains();

    // Throttled point light (65ms) to keep mobile GPU load minimal
    this.lightT -= dt;
    if (this.lightT <= 0) {
      this.lightT = 0.065;
      pulseMuzzleLight(ctx, _lStart, this.heat >= 0.7 ? _hotColor : this.heat >= 0.33 ? _warmColor : _coolColor, 3.6 + this.heat * 1.8, 8.5, 0.075);
    }

    // Continuous molten impact sparks & cooling orange->black scorch decals
    this.sparkT -= dt;
    if (hasHit && this.sparkT <= 0) {
      this.sparkT = 0.04;
      ctx.effects.strokeBurst(anchorPt, this.heat >= 0.7 ? INK.FIRE : this.heat >= 0.33 ? INK.GOLD : INK.BOLT, 5, 9, { life: 0.22, size: 0.03 });
    }
    this.decalT -= dt;
    if (hitW && this.decalT <= 0) {
      this.decalT = 0.14;
      ctx.effects.decal(_lWallPt, _lWallNrm, INK.ORANGE, 0.26 + this.heat * 0.14, 'splat');
      if (_scorchQ.length < 18) _scorchQ.push({ pos: _lWallPt.clone(), normal: _lWallNrm.clone(), t: 3.0, size: 0.28 + this.heat * 0.14 });
    }

    // 10 damage ticks/s — cuts ALL walls, props & EVERY enemy in line with zero falloff!
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = 0.1;
      this._carveAlongBeam(o, d, maxD, 0.85 + this.heat * 0.45, 3, 0.65);
      if (hits.length > 0) {
        const primary = hits[0].enemy;
        // Ramp smoothly from 0 -> 1 (1x -> 4x DPS) over 1.5s continuous contact
        this.heat = primary === this._lastTarget ? Math.min(1, this.heat + 0.1 / 1.5) : Math.min(1, Math.max(0.18, this.heat + 0.03));
        this._lastTarget = primary;
        const mul = this.heatMul;
        for (let i = 0; i < hits.length; i++) {
          const he = hits[i];
          if (!he.enemy.alive) continue;
          const crit = he.part === 'head';
          const dmg = Math.round(14 * mul * (crit ? 2.0 : 1.0));
          if (this.heat >= 0.72) he.enemy.laserHotT = 1.0; // Triggers 6m Plasma Detonation on kill!
          ctx.enemies.damage(he.enemy, dmg, { point: he.point.clone(), dir: d.clone(), part: he.part, source: 'laser', crit, dot: this.heat > 0.2 && !crit && i > 0 });
        }
      } else {
        this.heat = Math.max(0, this.heat - 0.08);
        this._lastTarget = null;
      }
      const hp = ctx.raycastPlayers ? ctx.raycastPlayers(o, d, maxD) : null;
      if (hp) ctx.hitPlayer(hp.player, Math.round((hp.part === 'head' ? 20 : 12) * this.heatMul), { point: hp.point.clone(), dir: d.clone(), part: hp.part, source: 'laser', crit: hp.part === 'head' });
    }
    if (ult && this.ultCd <= 0) { this.ultCd = 0.45; spawnLaserVolley(ctx); }
  }
  stopCast() {
    if (this.firing) { this.firing = false; audio.laserLoop(false); }
    this.heat = 0; this.lanceCharge = 0; this.lanceActive = false; this.lanceT = 0; this.fovOffset = 0;
    this._lastTarget = null;
    this._hideBeams();
  }
  unequip() { this.stopCast(); super.unequip(); }
}
