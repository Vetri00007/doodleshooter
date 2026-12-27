// Domain Expansion: Left Alt + Right Alt (both sticks on a pad, or DOMAIN button on mobile).
// Three selectable aspects (Shrine / Void / Solar), Kill-to-Extend (+2s per kill inside dome, max 42s),
// and early Domain Collapse finisher blast (tap DOMAIN again after 3s).
import * as THREE from 'three';
import { makeInkMaterial, makeFlameMaterial, INK } from './render.js';
import { buildHumanoid } from './enemies.js';
import { rand, clamp } from './util.js';
import { audio } from './audio.js';

export const DOMAIN_R = 50, DOMAIN_TIME = 30, DOMAIN_MAX_TIME = 42, DOMAIN_COOLDOWN = 45;
export const DOMAIN_STYLES = {
  shrine: { name: 'Malevolent Shrine', sub: 'Crimson Cleave · Relentless Slashes', theme: 0, slow: 0.6, critMul: 1.0, moteInk: INK.RED, ringInk: INK.FIRE, casterInk: INK.RED },
  void: { name: 'Infinite Void', sub: 'Time Freeze · Crit Surge', theme: 1, slow: 0.22, critMul: 1.45, moteInk: INK.BOLT, ringInk: INK.ARCANE, casterInk: INK.ARCANE },
  solar: { name: 'Solar Citadel', sub: 'Regen · Fast Castle Repair', theme: 2, slow: 0.5, critMul: 1.1, moteInk: INK.GOLD, ringInk: INK.GOLD, casterInk: INK.GOLD },
};
const CUT = 4.8;                       // cutscene length (real seconds)
const OPEN_AT = 1.0, OPEN_DUR = 1.7;   // when the dome starts to blast out, and how long it takes
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const ease = (t) => t * t * (3 - 2 * t), easeOut = (t) => 1 - Math.pow(1 - t, 3);

export class Domain {
  constructor(ctx) {
    this.ctx = ctx; this.state = 'idle'; this.t = 0; this.cd = 0; this.center = new THREE.Vector3(); this.r = 0; this.k = 0; this.flash = 0; this.age = 0;
    this.remote = false; this.timeScaleEnemies = 1;
    this.style = 'shrine';
    this.critMul = 1.0;
    this._perkT = 0;
    this._repairT = 0;
  }
  get meta() { return DOMAIN_STYLES[this.style] || DOMAIN_STYLES.shrine; }
  get active() { return this.state === 'active'; }
  get cutscene() { return this.state === 'cutscene'; }
  get canCollapse() { return this.state === 'active' && !this.remote && this.age > 3; }
  setStyle(style) { this.style = DOMAIN_STYLES[style] ? style : 'shrine'; }
  inside(p) { return (this.state === 'active' || this.state === 'cutscene') && p.distanceTo(this.center) < this.r; }
  pulse(f = 1) { this.flash = Math.max(this.flash, f); }
  canOpen() { return this.state === 'idle' && this.cd <= 0; }
  onKillInside(pos) {
    if (!this.active || this.remote) return false;
    if (pos && !this.inside(pos)) return false;
    const before = this.left;
    this.left = Math.min(DOMAIN_MAX_TIME, this.left + 2.0);
    if (this.left > before + 0.05) {
      this.pulse(0.65);
      if (this.ctx.hud) this.ctx.hud.tip(`<b>${this.meta.name}</b> · +2s extended`, 1.0);
      return true;
    }
    return false;
  }
  collapse() {
    if (!this.canCollapse) return false;
    const ctx = this.ctx, fx = ctx.spellfx;
    this.state = 'closing'; this.t = 0;
    this.pulse(1.6);
    audio.domainBlast(); audio.voidDetonate();
    ctx.effects.shakeAmt += 1.6;
    if (ctx.input && ctx.input.haptic) ctx.input.haptic('kill');
    if (ctx.game && ctx.game.hitstop) ctx.game.hitstop(0.12, 0.2);
    fx.ring(this.center.clone().add(_v.set(0, 0.4, 0)), DOMAIN_R * 1.15, 0.8);
    fx.ring(this.center.clone().add(_v.set(0, 2.5, 0)), DOMAIN_R * 0.75, 0.65);
    ctx.effects.strokeBurst(this.center.clone().add(_v.set(0, 1.5, 0)), this.meta.moteInk, 48, 28, { life: 0.65, size: 0.06 });
    if (ctx.enemies) {
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || !this.inside(e.center)) continue;
        const d = Math.max(0.1, e.center.distanceTo(this.center));
        const dmg = Math.round(220 * (1 - 0.35 * clamp(d / DOMAIN_R, 0, 1)));
        ctx.enemies.damage(e, dmg, { point: e.center.clone(), dir: _v.subVectors(e.center, this.center).normalize(), part: 'torso', source: 'cleave', crit: false });
        if (!e.T.boss) e.body.vel.addScaledVector(_v, 14);
      }
    }
    if (ctx.destroy) ctx.destroy(this.center.clone().add(_v.set(0, 1.5, 0)), 3.2, { push: 14, quiet: true });
    if (ctx.hud) ctx.hud.title('Domain Collapse', this.meta.name + ' · Finisher', 1.8);
    return true;
  }
  trigger() {
    if (this.canCollapse) return this.collapse();
    const ctx = this.ctx, P = ctx.player;
    if (!this.canOpen() || !P.alive) { if (this.cd > 0 && this.state === 'idle') ctx.hud.tip(`Domain recharging · ${Math.ceil(this.cd)}s`, 1.2); return false; }
    this.remote = false; this.state = 'cutscene'; this.t = 0; this.age = 0; this.r = 0; this.k = 0; this._perkT = 0.6; this._repairT = 0.5;
    this.center.copy(P.body.pos);
    this.eye0 = P.eye.clone(); this.yaw0 = P.yaw; this.pitch0 = P.pitch;
    const F = this.F = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), Rt = this.Rt = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); const B = P.body.pos.clone();
    this.path = new THREE.CatmullRomCurve3([
      this.eye0.clone(),
      B.clone().addScaledVector(F, 2.6).addScaledVector(Rt, 0.6).add(_v.set(0, 1.55, 0)),
      B.clone().addScaledVector(Rt, 9).addScaledVector(F, 6).add(_v.set(0, 4, 0)),
      B.clone().addScaledVector(Rt, 6).addScaledVector(F, -14).add(_v.set(0, 24, 0)),
      B.clone().addScaledVector(F, -26).add(_v.set(0, 38, 0)),
      this.eye0.clone().addScaledVector(F, -1.5).add(_v.set(0, 1.2, 0)),
      this.eye0.clone(),
    ], false, 'centripetal');
    this.look = new THREE.CatmullRomCurve3([
      this.eye0.clone().addScaledVector(F, 5), B.clone().add(_v.set(0, 1.45, 0)), B.clone().add(_v.set(0, 1.7, 0)), B.clone().add(_v.set(0, 3, 0)),
      B.clone().addScaledVector(F, 6), this.eye0.clone().addScaledVector(F, 6), this.eye0.clone().addScaledVector(new THREE.Vector3(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)), 6),
    ], false, 'centripetal');
    this._buildCaster(B, P.yaw);
    P.rig.visible = false; if (P.weapon.stopCast) P.weapon.stopCast();
    ctx.hud.cinema(true); audio.domainOpen();
    if (ctx.onSpell) ctx.onSpell('domain', { c: this.center.toArray().map((v) => +v.toFixed(2)), s: this.style });
    return true;
  }
  openRemote(c, style = 'shrine') { if (this.state !== 'idle') return; this.setStyle(style); this.remote = true; this.center.copy(c); this.state = 'active'; this.t = OPEN_AT; this.age = 0; this.r = 0; this.k = 1; this.left = DOMAIN_TIME; audio.domainOpen(); }
  _buildCaster(pos, yaw) {
    const M = this.meta;
    const T = { weapon: 'sword', scale: 1.05, hat: 'knight', cape: true, capeInk: M.casterInk, gear: INK.GOLD, build: { bodyW: 1.1, headS: 1.0, limbR: 0.036 } };
    const m = buildHumanoid(makeInkMaterial({ ink: INK.STEEL }), makeInkMaterial({ ink: M.ringInk, fill: true, side: THREE.DoubleSide }), T);
    m.root.position.copy(pos); m.root.rotation.y = yaw + Math.PI; this.ctx.scene.add(m.root);
    const J = m.J; J.armL.rotation.x = -0.7; J.foreL.rotation.x = -1.2; J.armR.rotation.x = 0.2; J.armR.rotation.z = -0.25;
    const ringMat = makeFlameMaterial({ core: INK.BOLT, mid: M.ringInk, tip: M.moteInk, scroll: 4, erode: 0.45 });
    const rings = [0.25, 1.0, 1.75].map((y, i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.9 + i * 0.25, 0.035, 6, 48), ringMat); r.position.set(0, y, 0); r.rotation.x = Math.PI / 2; m.root.add(r); return r; });
    this.caster = { m, J, rings, ringMat, cape: J.cape };
  }
  _dropCaster() { if (!this.caster) return; this.ctx.scene.remove(this.caster.m.root); this.caster.ringMat.dispose(); this.caster = null; }
  _tickAspectPerks(rdt) {
    const ctx = this.ctx, fx = ctx.spellfx, P = ctx.player;
    this._perkT -= rdt;
    if (this.style === 'solar') {
      if (P && P.alive && P.hp < P.maxHp) P.hp = Math.min(P.maxHp, P.hp + 5 * rdt);
      this._repairT -= rdt;
      if (this._repairT <= 0 && ctx.level && ctx.level.vox && ctx.level.vox.repairNow) {
        this._repairT = 1.0;
        ctx.level.vox.repairNow(this.center, DOMAIN_R, 0.08);
      }
      if (this._perkT <= 0) {
        this._perkT = 1.6;
        const tgs = ctx.enemies ? ctx.enemies.enemies.filter((e) => e.alive && this.inside(e.center)) : [];
        if (tgs.length) {
          const e = tgs[Math.floor(Math.random() * tgs.length)];
          ctx.effects.tracer(e.center.clone().add(_v.set(0, 32, 0)), e.center.clone(), INK.GOLD, 0.22, 0.4);
          fx.ring(e.body.pos.clone().add(_v.set(0, 0.2, 0)), 4.0, 0.35);
          ctx.enemies.damage(e, 95, { point: e.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'flame', crit: false });
          this.pulse(0.35);
        }
      }
    } else if (this.style === 'shrine' && this._perkT <= 0) {
      this._perkT = 1.1;
      const tgs = ctx.enemies ? ctx.enemies.enemies.filter((e) => e.alive && this.inside(e.center)) : [];
      if (tgs.length) {
        const e = tgs[Math.floor(Math.random() * tgs.length)];
        const a = rand(0, Math.PI * 2);
        _v.set(e.center.x + Math.cos(a) * 2.4, e.center.y + rand(-0.6, 0.9), e.center.z + Math.sin(a) * 2.4);
        _v2.set(e.center.x - Math.cos(a) * 2.4, e.center.y + rand(-0.6, 0.9), e.center.z - Math.sin(a) * 2.4);
        ctx.effects.tracer(_v, _v2, INK.RED, 0.06, 0.22);
        ctx.effects.strokeBurst(e.center, INK.FIRE, 8, 6, { life: 0.22, size: 0.035 });
        ctx.enemies.damage(e, 80, { point: e.center.clone(), dir: _v2.sub(_v).normalize(), part: 'torso', source: 'katana', crit: false });
        this.pulse(0.28);
      }
    }
  }
  update(rdt) {
    const ctx = this.ctx, R = ctx.renderer, fx = ctx.spellfx, M = this.meta;
    if (this.cd > 0 && this.state === 'idle') this.cd -= rdt;
    this.flash = Math.max(0, this.flash - rdt * 3.5);
    if (this.state === 'idle') { this.timeScaleEnemies = 1; this.critMul = 1; R.setDomain(0, null, 0, 0, 0, M.theme); return; }
    this.t += rdt; this.age += rdt;
    if (this.state === 'cutscene') this._cutscene(rdt);
    else if (this.state === 'active') {
      this.left -= rdt;
      if (this.left <= 0) {
        this.state = 'closing'; this.t = 0;
        if (!this.remote) { audio.domainClose(); fx.ring(this.center.clone().add(_v.set(0, 0.3, 0)), DOMAIN_R * 1.1, 0.9); }
      } else if (!this.remote) {
        this._tickAspectPerks(rdt);
      }
      // ambient motes drifting up inside the domain
      for (let i = 0; i < 3; i++) {
        const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * this.r;
        _v.set(this.center.x + Math.cos(a) * r, this.center.y + rand(0, 2), this.center.z + Math.sin(a) * r);
        ctx.effects._spawn('drop', _v, _v2.set(0, rand(0.5, 1.6), 0), { size: rand(0.02, 0.05), life: rand(1.5, 3), ink: Math.random() < 0.6 ? M.moteInk : M.ringInk, fill: true, gravity: -0.2, drag: 0.5, collide: null });
      }
      ctx.hud.setDomain(this.left / DOMAIN_TIME, Math.ceil(this.left));
    } else if (this.state === 'closing') {
      const k = Math.min(1, this.t / 1.2); this.r = DOMAIN_R * (1 - easeOut(k)); this.k = 1 - k * k;
      if (k >= 1) { this.state = 'idle'; this.cd = this.remote ? 0 : DOMAIN_COOLDOWN; this.r = 0; this.k = 0; ctx.hud.setDomain(null); audio.domainHum(false); }
    }
    this.timeScaleEnemies = this.state === 'active' ? M.slow : 1;
    this.critMul = this.state === 'active' ? M.critMul : 1;
    R.setDomain(this.k, this.center, this.r, this.flash, this.age, M.theme);
  }
  _cutscene(rdt) {
    const ctx = this.ctx, cam = ctx.camera, fx = ctx.spellfx, hud = ctx.hud, P = ctx.player, t = this.t, M = this.meta;
    const u = ease(clamp(t / CUT, 0, 1));
    this.path.getPoint(u, _v); cam.position.copy(_v); this.look.getPoint(Math.min(1, u * 1.02), _v2); cam.up.set(0, 1, 0); cam.lookAt(_v2);
    const fov = 70 + Math.sin(Math.min(1, t / CUT) * Math.PI) * 14; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    P.eye.copy(cam.position);
    const C = this.caster;
    if (C) {
      const raise = clamp((t - 0.35) / 0.5, 0, 1);
      C.J.armR.rotation.x = 0.2 - raise * 3.1; C.J.armR.rotation.z = -0.25 + raise * 0.15; C.J.foreR.rotation.x = -0.2 * raise; C.J.headG.rotation.x = -0.25 * raise;
      C.rings.forEach((r, i) => { r.rotation.z += rdt * (i % 2 ? -3 : 4); r.scale.setScalar(0.4 + raise * 0.6 + Math.sin(t * 6 + i) * 0.04); });
      if (C.cape) C.cape.rotation.x = 0.12 + Math.sin(t * 7) * 0.08 + raise * 0.3;
      C.J.foreR.updateWorldMatrix(true, false); _v.setFromMatrixPosition(C.J.foreR.matrixWorld);
      for (let i = 0; i < 4 * raise; i++) ctx.effects._spawn('drop', _v, _v2.set(rand(-0.6, 0.6), rand(4, 9), rand(-0.6, 0.6)), { size: rand(0.03, 0.07), life: rand(0.4, 0.8), ink: Math.random() < 0.5 ? M.moteInk : M.ringInk, fill: true, gravity: 0, drag: 1, collide: null });
    }
    if (t >= OPEN_AT && !this.blasted) {
      this.blasted = true; this.pulse(1.0); ctx.effects.shakeAmt += 1.2; ctx.input.rumble(1, 1, 700); audio.domainBlast(); audio.domainHum(true);
      fx.ring(this.center.clone().add(_v.set(0, 0.2, 0)), DOMAIN_R * 1.15, OPEN_DUR); fx.ring(this.center.clone().add(_v.set(0, 1.5, 0)), DOMAIN_R * 0.6, OPEN_DUR * 0.7);
      for (let i = 0; i < 70; i++) { const a = rand(0, Math.PI * 2); _v.set(Math.cos(a), rand(0.05, 0.6), Math.sin(a)); fx.smoke.spawn(this.center.clone().addScaledVector(_v, rand(4, 7)), { arcane: Math.random() < 0.7, vel: _v.multiplyScalar(rand(12, 30)), size: rand(0.25, 0.5), grow: 2.2, rise: 0.6, life: rand(1.4, 2.4), spread: 0.3 }); }
      ctx.effects.strokeBurst(this.center.clone().add(_v.set(0, 1.5, 0)), M.moteInk, 40, 30, { life: 0.6, size: 0.04 });
    }
    if (t >= OPEN_AT) { const k = clamp((t - OPEN_AT) / OPEN_DUR, 0, 1); this.r = DOMAIN_R * easeOut(k); this.k = Math.min(1, k * 3); }
    if (t >= 1.7 && !this.title1) { this.title1 = true; hud.title('Domain Expansion', '', 2.4); }
    if (t >= 2.6 && !this.title2) { this.title2 = true; hud.title('Domain Expansion', `${M.name} · ${M.sub}`, 2.1); }
    if (t >= CUT) {
      this.state = 'active'; this.t = 0; this.left = DOMAIN_TIME; this.blasted = false; this.title1 = this.title2 = false;
      this._dropCaster(); P.rig.visible = true; hud.cinema(false);
      hud.tip(`<b>${M.name}</b> · kills extend +2s · tap <b>DOMAIN</b> again after 3s to Collapse`, 3.6);
    }
  }
  reset() { this._dropCaster(); this.state = 'idle'; this.cd = 0; this.r = 0; this.k = 0; this.blasted = false; this.title1 = this.title2 = false; this.timeScaleEnemies = 1; this.critMul = 1; this.ctx.renderer.setDomain(0, null, 0, 0, 0, this.meta.theme); this.ctx.hud.cinema(false); this.ctx.hud.setDomain(null); audio.domainHum(false); if (this.ctx.player) this.ctx.player.rig.visible = true; }
}
