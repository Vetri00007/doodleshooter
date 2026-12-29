// Domain Expansion: G key, Left Alt + Right Alt, L3 + R3 on pad, or DOMAIN button on mobile.
// Features Sukuna's exact Malevolent Shrine (Fukuma Mizushi): open-barrier 35m crimson eclipse domain,
// monumental procedural Buddhist shrine (dark stone steps, roaring fanged maw, 4 bull-skull obsidian pillars,
// upturned multi-tiered pagoda roofs), 160-instance dual-layer Cleave & Dismantle slash storm, and 0.15s ticks.
// Also preserves Infinite Void and Solar Citadel aspects, Kill-to-Extend (+2s), and early Collapse blast.
import * as THREE from 'three';
import { makeInkMaterial, makeFlameMaterial, INK } from './render.js';
import { getTextures } from './textures.js';
import { buildHumanoid } from './enemies.js';
import { buildSharedMissileMesh } from './weapons_extra.js';
import { rand, clamp } from './util.js';
import { audio } from './audio.js';

export const DOMAIN_R = 35, DOMAIN_TIME = 30, DOMAIN_MAX_TIME = 42, DOMAIN_COOLDOWN = 40;
export const DOMAIN_STYLES = {
  shrine: { name: 'Malevolent Shrine', sub: 'Fukuma Mizushi · Cleave & Missile Rain', theme: 0, duration: 10, maxTime: 18, slow: 0.65, critMul: 1.0, moteInk: INK.RED, ringInk: INK.RED, casterInk: INK.RED },
  void: { name: 'Infinite Void', sub: 'Time Freeze · Crit Surge', theme: 1, duration: 30, maxTime: 42, slow: 0.22, critMul: 1.45, moteInk: INK.BOLT, ringInk: INK.ARCANE, casterInk: INK.ARCANE },
  solar: { name: 'Solar Citadel', sub: 'Regen · Fast Castle Repair', theme: 2, duration: 30, maxTime: 42, slow: 0.5, critMul: 1.1, moteInk: INK.GOLD, ringInk: INK.GOLD, casterInk: INK.GOLD },
};
const CUT = 2.6;                        // fast cinematic Enmaten seal + Shrine rise sequence
const OPEN_AT = 0.8, OPEN_DUR = 1.0;    // Stage 1 (0-0.8s) seal -> Stage 2 (0.8-1.8s) Shrine rises & 35m expands
const SLASH_COUNT = 180;
const RAIN_POOL = 20;

// Deterministic boustrophedon (lawnmower) sweep covering the 35m Domain circle inch by inch
export function buildRainGrid(maxR = DOMAIN_R - 2.5, step = 4.6) {
  const pts = [];
  const lim = Math.floor(maxR / step) * step;
  let row = 0;
  for (let z = -lim; z <= lim + 0.01; z += step) {
    const xs = [];
    for (let x = -lim; x <= lim + 0.01; x += step) {
      if (x * x + z * z <= maxR * maxR) xs.push(x);
    }
    if (row % 2 === 1) xs.reverse();
    for (const x of xs) pts.push([x, z]);
    row++;
  }
  return pts;
}
const RAIN_GRID = buildRainGrid(DOMAIN_R - 2.5, 4.6);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _dummy = new THREE.Object3D();
const ease = (t) => t * t * (3 - 2 * t), easeOut = (t) => 1 - Math.pow(1 - t, 3);

function crescentGeo(w, h) {
  const s = new THREE.Shape();
  s.moveTo(-w * 0.5, 0);
  s.quadraticCurveTo(0, h * 0.9, w * 0.5, 0);
  s.quadraticCurveTo(0, -h * 0.35, -w * 0.5, 0);
  return new THREE.ShapeGeometry(s, 8);
}

// Curved swept Japanese pagoda roof tier (concave sweeping eaves, NOT a flat cone)
function curvedRoofGeo(bottomR, topR, h) {
  const pts = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const r = bottomR + (topR - bottomR) * Math.pow(t, 0.58);
    const y = Math.pow(t, 1.35) * h + Math.pow(1 - t, 3.0) * 0.58;
    pts.push(new THREE.Vector2(r, y));
  }
  const g = new THREE.LatheGeometry(pts, 4);
  g.rotateY(Math.PI / 4);
  g.computeVertexNormals();
  return g;
}

export class Domain {
  constructor(ctx) {
    this.ctx = ctx; this.state = 'idle'; this.t = 0; this.cd = 0; this.center = new THREE.Vector3(); this.r = 0; this.k = 0; this.flash = 0; this.age = 0;
    this.remote = false; this.timeScaleEnemies = 1;
    this.style = 'shrine';
    this.critMul = 1.0;
    this.left = 0;
    this._perkT = 0;
    this._repairT = 0;
    this._scarT = 0;
    this._shrineYaw = 0;
    this._shrineLight = null;
    this._rainT = 0;
    this._rainIdx = 0;
    this._rainHits = 0;
    this._buildShrine();
    this._initSlashPool(SLASH_COUNT);
    this._initRainPool(RAIN_POOL);
  }
  _initRainPool(count) {
    this._rainPool = Array.from({ length: count }, () => {
      const mesh = buildSharedMissileMesh(false, true);
      mesh.scale.setScalar(1.35);
      mesh.visible = false;
      this.ctx.scene.add(mesh);
      return { mesh, active: false, start: new THREE.Vector3(), target: new THREE.Vector3(), t: 0, dur: 0.72, trailT: 0 };
    });
  }
  _clearRain() {
    if (!this._rainPool) return;
    for (const r of this._rainPool) { r.active = false; r.mesh.visible = false; }
    this._rainT = 0;
  }
  _launchRainMissile() {
    if (!this._rainPool || !RAIN_GRID.length) return;
    const slot = this._rainPool.find((r) => !r.active);
    if (!slot) return;
    let gx = 0, gz = 0, wx = 0, wz = 0;
    const camP = this.ctx.camera ? this.ctx.camera.position : this.center;
    for (let tries = 0; tries < 6; tries++) {
      [gx, gz] = RAIN_GRID[this._rainIdx % RAIN_GRID.length];
      this._rainIdx++;
      const cosY = Math.cos(this._shrineYaw), sinY = Math.sin(this._shrineYaw);
      wx = this.center.x + gx * cosY - gz * sinY;
      wz = this.center.z + gx * sinY + gz * cosY;
      const dx = wx - camP.x, dz = wz - camP.z;
      if (dx * dx + dz * dz >= 20.25) break;
    }
    const gy = this.ctx.world ? this.ctx.world.groundBelow(wx, this.center.y + 18, wz, 50) : this.center.y;
    slot.target.set(wx, gy < -4 ? this.center.y : gy + 0.25, wz);
    slot.start.set(wx + rand(-4.5, 4.5), slot.target.y + 42, wz + rand(-4.5, 4.5));
    slot.t = 0;
    slot.dur = 0.56;
    slot.trailT = 0;
    slot.active = true;
    slot.mesh.position.copy(slot.start);
    slot.mesh.lookAt(slot.target);
    slot.mesh.visible = true;
  }
  _updateRain(dt) {
    if (!this._rainPool) return;
    const ctx = this.ctx, fx = ctx.spellfx, P = ctx.player;
    if (this.state === 'active' && !this.remote) {
      if (P) P.cleaveSafeT = Math.max(P.cleaveSafeT || 0, 2.0);
      this._rainT -= dt;
      if (this._rainT <= 0) {
        this._rainT = 0.085;
        this._launchRainMissile();
        this._launchRainMissile();
      }
    }
    for (const r of this._rainPool) {
      if (!r.active) continue;
      r.t += dt;
      const k = clamp(r.t / r.dur, 0, 1);
      r.mesh.position.lerpVectors(r.start, r.target, k * k);
      if (r.mesh.userData.exhaust) r.mesh.userData.exhaust.scale.setScalar(0.9 + Math.random() * 0.6);
      r.trailT -= dt;
      if (r.trailT <= 0) {
        r.trailT = 0.045;
        ctx.effects._spawn('drop', r.mesh.position, _v2.set(rand(-0.5, 0.5), rand(0.4, 1.2), rand(-0.5, 0.5)), {
          size: 0.14, life: 0.45, ink: Math.random() < 0.5 ? INK.FIRE : INK.RED, fill: true, gravity: -0.6, drag: 1.5, collide: null, grow: 1.9, shrink: true,
        });
      }
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        this._rainHits++;
        const p = r.target;
        const heavy = this._rainHits % 4 === 0;
        if (heavy && ctx.effects.boom) ctx.effects.boom(p, 4.4);
        else ctx.effects.blast(p, 3.6);
        if (heavy) audio.jerichoBlast ? audio.jerichoBlast(p) : audio.explosion(p);
        else if (this._rainHits % 2 === 0) audio.explosion(p);
        if (fx) {
          fx.ring(p.clone(), heavy ? 7.2 : 4.8, heavy ? 0.45 : 0.3);
          if (heavy) fx.smoke.burst(p, 5, { hot: 0.7, size: 0.36, rise: 3.4, life: 1.2, radius: 1.2 });
        }
        if (ctx.effects.flashLight && this._rainHits % 2 === 0) {
          ctx.effects.flashLight(p, [1.0, 0.36, 0.14], heavy ? 20 : 12, heavy ? 5.2 : 3.2, 0.24);
        }
        ctx.effects.decal(p, _up, INK.BLACK, rand(1.1, 1.85), 'splat');
        if (ctx.destroy && ctx.level && ctx.level.vox && this._rainHits % 2 === 0) {
          ctx.destroy(p.clone(), 1.55, { push: 13, debris: 0.28, maxDebris: 12, chunky: false, hot: 0.65, quiet: true });
        }
        if (ctx.blastBreakables) ctx.blastBreakables(p, 4.6);
        if (ctx.enemies) {
          ctx.enemies.blastEnemies(p, 5.8, heavy ? 260 : 190, null, 'jericho');
        }
        ctx.effects.shakeAmt = Math.min(0.9, ctx.effects.shakeAmt + (heavy ? 0.2 : 0.08));
      }
    }
  }
  get meta() { return DOMAIN_STYLES[this.style] || DOMAIN_STYLES.shrine; }
  get active() { return this.state === 'active'; }
  get cutscene() { return this.state === 'cutscene'; }
  get canCollapse() { return this.state === 'active' && !this.remote && this.age > 3; }
  setStyle(style) { this.style = DOMAIN_STYLES[style] ? style : 'shrine'; }
  inside(p) { return (this.state === 'active' || this.state === 'cutscene') && p.distanceTo(this.center) < this.r; }
  pulse(f = 1) { this.flash = Math.max(this.flash, f); }
  canOpen() { return this.state === 'idle' && this.cd <= 0; }

  _addMaw(parent, bone, mawDark, mawGlow, ember, gumMat, rotY, zOff) {
    const m = new THREE.Group();
    m.rotation.y = rotY;
    const arch = new THREE.Mesh(new THREE.BoxGeometry(3.55, 2.7, 0.95), gumMat);
    arch.position.set(0, 3.15, -zOff); m.add(arch);
    const cavern = new THREE.Mesh(new THREE.BoxGeometry(2.75, 2.1, 0.9), mawDark);
    cavern.position.set(0, 3.05, -zOff - 0.36); m.add(cavern);
    const innerMaw = new THREE.Mesh(new THREE.SphereGeometry(0.66, 12, 10), mawGlow);
    innerMaw.position.set(0, 3.0, -zOff - 0.45); m.add(innerMaw);
    const emberCore = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), ember);
    emberCore.position.set(0, 2.95, -zOff - 0.68); m.add(emberCore);
    // Razor upper & lower jagged teeth + outer curved boar-like tusks
    const fangGeo = new THREE.ConeGeometry(0.135, 0.78, 5);
    for (let i = 0; i < 7; i++) {
      const fx = -1.14 + i * 0.38;
      const topF = new THREE.Mesh(fangGeo, bone);
      topF.position.set(fx, 3.74, -zOff - 0.78);
      topF.rotation.x = Math.PI; topF.rotation.z = (i - 3) * 0.08;
      m.add(topF);
      const botF = new THREE.Mesh(fangGeo, bone);
      botF.position.set(fx, 2.34, -zOff - 0.78);
      botF.rotation.z = (i - 3) * -0.08;
      m.add(botF);
    }
    for (const sx of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.085, 6, 10, Math.PI * 0.72), bone);
      tusk.position.set(sx * 1.48, 2.45, -zOff - 0.62);
      tusk.rotation.set(0.18, sx * 0.55, sx < 0 ? Math.PI * 0.2 : Math.PI * 0.8);
      m.add(tusk);
    }
    parent.add(m);
  }

  _buildShrine() {
    const T = getTextures();
    const stone = makeInkMaterial({ ink: INK.BLACK, ...(T ? { albedo: T.charredTimber.albedo, normalMap: T.charredTimber.normal } : {}) });
    const darkTrim = makeInkMaterial({ ink: INK.BLACK });
    const roof = makeInkMaterial({ ink: INK.RED, ...(T ? { albedo: T.crimsonLacquer.albedo, normalMap: T.crimsonLacquer.normal } : {}), side: THREE.DoubleSide });
    const gumMat = makeInkMaterial({ ink: INK.GORE });
    const bone = makeInkMaterial({ ink: INK.BONE, ...(T ? { albedo: T.demonBone.albedo, normalMap: T.demonBone.normal } : {}) });
    const gold = makeInkMaterial({ ink: INK.GOLD });
    const mawDark = makeInkMaterial({ ink: INK.BLACK, fill: true });
    const mawGlow = makeInkMaterial({ ink: INK.RED, fill: true });
    const ember = makeInkMaterial({ ink: INK.FIRE, fill: true });
    const whiteGlow = makeInkMaterial({ ink: INK.CLOUD, fill: true });
    const ringMat = makeInkMaterial({ ink: INK.RED, fill: true, side: THREE.DoubleSide });

    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.userData.noShadow = true;

    const shrine = this.shrine = new THREE.Group();
    // 1. Dark weathered foundation, obsidian plinth & massive mound of bleached skulls
    const base = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.9, 6.6), stone);
    base.position.y = 0.95; shrine.add(base);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.52, 8.0), darkTrim);
    plinth.position.y = 0.26; shrine.add(plinth);
    // Bleached skull pile encircling the base plinth like the anime shrine mound
    const miniSkullGeo = new THREE.SphereGeometry(0.32, 7, 6);
    const miniSockGeo = new THREE.SphereGeometry(0.08, 5, 4);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + Math.sin(i * 7.3) * 0.14;
      const rad = 4.6 + (i % 3) * 0.65 + Math.cos(i * 4.1) * 0.35;
      const sx = Math.cos(a) * rad, sz = Math.sin(a) * rad * 0.9;
      if (Math.abs(sx) < 1.9 && sz < -3.6) continue; // Keep front stairs clear
      const sk = new THREE.Mesh(miniSkullGeo, bone);
      const sc = 0.78 + (i % 4) * 0.16;
      sk.scale.set(sc, sc * 0.92, sc * 1.05);
      sk.position.set(sx, 0.22 + (i % 3) * 0.28, sz);
      sk.rotation.set((i % 5) * 0.15 - 0.3, a + Math.PI * 0.5, (i % 3) * 0.12 - 0.12);
      shrine.add(sk);
      const s1 = new THREE.Mesh(miniSockGeo, mawDark);
      s1.position.set(sx + Math.sin(a + Math.PI * 0.5) * 0.24 * sc, sk.position.y + 0.04, sz + Math.cos(a + Math.PI * 0.5) * 0.24 * sc);
      shrine.add(s1);
    }
    // Steep twin ritual stone staircases + crimson-lit tōrō stone lanterns flanking the front
    for (let i = 0; i < 5; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.34, 0.62), stone);
      step.position.set(0, 0.17 + i * 0.34, -3.75 - (4 - i) * 0.5);
      shrine.add(step);
    }
    for (const sx of [-1, 1]) {
      const lx = sx * 3.85, lz = -5.4;
      const lPost = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.1, 0.42), stone); lPost.position.set(lx, 1.05, lz); shrine.add(lPost);
      const lBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.54, 0.56), mawGlow); lBox.position.set(lx, 2.35, lz); shrine.add(lBox);
      const lCap = new THREE.Mesh(curvedRoofGeo(0.85, 0.14, 0.42), roof); lCap.position.set(lx, 2.6, lz); shrine.add(lCap);
    }

    // 2. Central monstrous shrine core + roaring fanged demon maws on FRONT and BOTH SIDES
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.4, 4.1, 8), stone);
    core.position.y = 3.7; shrine.add(core);
    this._addMaw(shrine, bone, mawDark, mawGlow, ember, gumMat, 0, 1.88);
    this._addMaw(shrine, bone, mawDark, mawGlow, ember, gumMat, Math.PI * 0.5, 1.92);
    this._addMaw(shrine, bone, mawDark, mawGlow, ember, gumMat, -Math.PI * 0.5, 1.92);

    // 3. Four thick twisted obsidian pillars + horned bovine/ox skulls + prayer beads (juzu) + shide talismans
    const pillarGeo = new THREE.CylinderGeometry(0.44, 0.54, 4.6, 8);
    const skullGeo = new THREE.BoxGeometry(0.96, 0.82, 0.86);
    const snoutGeo = new THREE.BoxGeometry(0.58, 0.46, 0.56);
    const eyeGeo = new THREE.SphereGeometry(0.14, 6, 6);
    const talGeo = new THREE.BoxGeometry(0.19, 0.96, 0.05);
    const beadGeo = new THREE.SphereGeometry(0.14, 6, 5);
    const corners = [[-3.25, -2.65], [3.25, -2.65], [-3.25, 2.65], [3.25, 2.65]];
    for (const [cx, cz] of corners) {
      const pillar = new THREE.Mesh(pillarGeo, stone);
      pillar.position.set(cx, 3.9, cz); shrine.add(pillar);
      const pRing = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.08, 6, 12), gold);
      pRing.position.set(cx, 1.95, cz); pRing.rotation.x = Math.PI / 2; shrine.add(pRing);

      // Sculpted horned bull/demon skull with glowing red ember eyes & sweeping curved horns
      const skG = new THREE.Group();
      skG.position.set(cx * 1.12, 4.88, cz * 1.12);
      if (cz < 0) skG.rotation.y = Math.PI;
      skG.add(new THREE.Mesh(skullGeo, bone));
      const snout = new THREE.Mesh(snoutGeo, bone); snout.position.set(0, -0.24, 0.46); skG.add(snout);
      for (const side of [-1, 1]) {
        const sock = new THREE.Mesh(eyeGeo, mawDark); sock.position.set(side * 0.27, 0.09, 0.39); skG.add(sock);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), mawGlow); glint.position.set(side * 0.27, 0.09, 0.46); skG.add(glint);
        const horn = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.11, 6, 12, Math.PI * 0.85), bone);
        horn.position.set(side * 0.86, 0.44, 0.02);
        horn.rotation.set(0.22, side * 0.35, side < 0 ? Math.PI * 0.18 : Math.PI * 0.82);
        skG.add(horn);
      }
      shrine.add(skG);
      // Hanging bone/crimson prayer bead necklace (juzu) + white shide paper talismans
      for (let b = 0; b < 5; b++) {
        const bead = new THREE.Mesh(beadGeo, b % 2 === 0 ? bone : gumMat);
        bead.position.set(cx * 0.94 + Math.sin(b * 0.65) * 0.16, 4.15 - b * 0.32, cz * 1.12);
        shrine.add(bead);
      }
      const tal = new THREE.Mesh(talGeo, whiteGlow);
      tal.position.set(cx * 1.02, 3.65, cz * 1.14);
      shrine.add(tal);
    }

    // 4. Swept upturned multi-tiered crimson lacquer pagoda roofs + shibi horn finials + rafters
    const lowerRoof = new THREE.Mesh(curvedRoofGeo(7.6, 2.25, 2.55), roof);
    lowerRoof.position.y = 5.45; shrine.add(lowerRoof);
    const lowerTrim = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.26, 10.8), gold);
    lowerTrim.position.y = 5.48; shrine.add(lowerTrim);
    const upperNeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.15, 4.2), stone);
    upperNeck.position.y = 7.8; shrine.add(upperNeck);
    const upperRoof = new THREE.Mesh(curvedRoofGeo(5.6, 1.25, 2.45), roof);
    upperRoof.position.y = 8.15; shrine.add(upperRoof);
    const upperTrim = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.22, 7.8), gold);
    upperTrim.position.y = 8.18; shrine.add(upperTrim);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.42, 0.56), gold);
    ridge.position.y = 10.6; shrine.add(ridge);
    // Upturned gilded shibi devil-horn finials at ridge ends & all 4 upturned eaves
    for (const sx of [-1, 1]) {
      const shibi = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.12, 6, 10, Math.PI * 0.9), gold);
      shibi.position.set(sx * 2.8, 11.0, 0); shibi.rotation.z = sx * -0.45; shrine.add(shibi);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const eave = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.65, 4), gold);
      eave.position.set(sx * 5.6, 6.25, sz * 5.6); eave.rotation.set(sz * 0.58, 0, -sx * 0.58);
      shrine.add(eave);
      const eaveTop = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 4), gold);
      eaveTop.position.set(sx * 4.05, 8.85, sz * 4.05); eaveTop.rotation.set(sz * 0.58, 0, -sx * 0.58);
      shrine.add(eaveTop);
    }
    this.shrineBaseY = -11.4;
    shrine.position.set(0, this.shrineBaseY, 9.2);
    this.root.add(shrine);

    // 5. Open-barrier crimson boundary ring on the ground at exact 35m radius
    const ring = new THREE.Mesh(new THREE.RingGeometry(DOMAIN_R - 0.5, DOMAIN_R, 72), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
    this.boundaryRing = ring;
    this.root.add(ring);

    this.ctx.scene.add(this.root);
  }

  _initSlashPool(count) {
    // Exact anime 3-layer razor-thin Cleave & Dismantle ribbons: blazing white-hot core + vivid crimson edge + crisp black outline
    const whiteGeo = crescentGeo(6.8, 0.09);
    const coreGeo = crescentGeo(7.3, 0.21);
    const outGeo = crescentGeo(7.9, 0.36);
    const whiteMat = makeInkMaterial({ ink: INK.BOLT, fill: true, side: THREE.DoubleSide });
    const coreMat = makeInkMaterial({ ink: INK.RED, fill: true, side: THREE.DoubleSide });
    const outMat = makeInkMaterial({ ink: INK.BLACK, fill: true, side: THREE.DoubleSide });

    this.slashWhiteMesh = new THREE.InstancedMesh(whiteGeo, whiteMat, count);
    this.slashMesh = new THREE.InstancedMesh(coreGeo, coreMat, count);
    this.slashOutlineMesh = new THREE.InstancedMesh(outGeo, outMat, count);
    for (const m of [this.slashWhiteMesh, this.slashMesh, this.slashOutlineMesh]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.visible = false;
      m.userData.noShadow = true;
    }
    this.ctx.scene.add(this.slashOutlineMesh);
    this.ctx.scene.add(this.slashMesh);
    this.ctx.scene.add(this.slashWhiteMesh);

    this.slashes = Array.from({ length: count }, () => ({
      pos: new THREE.Vector3(),
      rot: new THREE.Euler(),
      scale: 0,
      life: 0,
    }));
  }

  _updateSlashes(dt, visible) {
    this.slashMesh.visible = visible;
    this.slashOutlineMesh.visible = visible;
    this.slashWhiteMesh.visible = visible;
    if (!visible) return;
    const cx = this.center.x, cy = this.center.y, cz = this.center.z, rad = Math.max(4, this.r);
    const camP = this.ctx.camera ? this.ctx.camera.position : this.center;
    for (let i = 0; i < this.slashes.length; i++) {
      const s = this.slashes[i];
      if (s.life <= 0) {
        for (let tries = 0; tries < 6; tries++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * rad;
          s.pos.set(cx + Math.cos(a) * d, cy + 0.5 + Math.random() * 9.0, cz + Math.sin(a) * d);
          if (s.pos.distanceToSquared(camP) >= 50.0) break;
        }
        // Tight anime diagonal/horizontal/vertical crisscross slashes
        const snap = Math.random() < 0.5;
        s.rot.set(snap ? 0 : (Math.random() - 0.5) * Math.PI, Math.random() * Math.PI * 2, snap ? (Math.floor(Math.random() * 4) * Math.PI) / 4 : (Math.random() - 0.5) * Math.PI);
        s.scale = 0.85 + Math.random() * 1.15;
        s.life = 0.08 + Math.random() * 0.09;
      } else {
        s.life -= dt;
      }
      const nearCam = s.pos.distanceToSquared(camP) < 46.0;
      _dummy.position.copy(s.pos);
      _dummy.rotation.copy(s.rot);
      const sc = (s.life > 0 && !nearCam) ? s.scale : 0;
      _dummy.scale.set(sc, sc, 1); _dummy.updateMatrix();
      this.slashMesh.setMatrixAt(i, _dummy.matrix);
      _dummy.scale.set(sc * 0.98, sc * 0.92, 1); _dummy.updateMatrix();
      this.slashWhiteMesh.setMatrixAt(i, _dummy.matrix);
      _dummy.scale.set(sc * 1.05, sc * 1.08, 1); _dummy.updateMatrix();
      this.slashOutlineMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.slashMesh.instanceMatrix.needsUpdate = true;
    this.slashWhiteMesh.instanceMatrix.needsUpdate = true;
    this.slashOutlineMesh.instanceMatrix.needsUpdate = true;
  }

  _placeShrine(pos, yaw) {
    this.center.copy(pos);
    this.root.position.copy(pos);
    this.root.rotation.set(0, yaw, 0);
    this.shrine.position.set(0, this.shrineBaseY, 9.2);
    const isShrine = this.style === 'shrine';
    this.root.visible = isShrine;
    if (isShrine && this.ctx.renderer && this.ctx.renderer.addLight) {
      if (this._shrineLight) this._shrineLight.dead = true;
      const lp = new THREE.Vector3(0, 3.4, -2.5).applyAxisAngle(_up, yaw).add(pos);
      this._shrineLight = this.ctx.renderer.addLight({ pos: lp, color: [1.0, 0.08, 0.14], radius: 22, intensity: 4.2, flicker: true });
    }
  }

  onKillInside(pos) {
    if (!this.active || this.remote) return false;
    if (pos && !this.inside(pos)) return false;
    const before = this.left;
    this.left = Math.min(this.meta.maxTime, this.left + 2.0);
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
    this.pulse(2.2);
    audio.domainBlast(); audio.voidDetonate();
    ctx.effects.shakeAmt += 2.4;
    if (ctx.input && ctx.input.haptic) ctx.input.haptic('kill');
    if (ctx.game && ctx.game.hitstop) ctx.game.hitstop(0.14, 0.18);
    fx.ring(this.center.clone().add(_v.set(0, 0.4, 0)), DOMAIN_R * 1.25, 0.9);
    fx.ring(this.center.clone().add(_v.set(0, 2.5, 0)), DOMAIN_R * 0.85, 0.72);
    fx.ring(this.center.clone().add(_v.set(0, 5.2, 0)), DOMAIN_R * 0.48, 0.55);
    if (this.style === 'shrine') {
      // Fuga (Divine Flame) soaring thermobaric pillar of gold-crimson fire & billowing ash
      ctx.effects.tracer(this.center.clone().add(_v.set(0, 0.5, 0)), this.center.clone().add(_v.set(0, 38, 0)), INK.FIRE, 2.8, 1.05);
      ctx.effects.tracer(this.center.clone().add(_v.set(0, 0.5, 0)), this.center.clone().add(_v.set(0, 38, 0)), INK.RED, 4.4, 0.85);
      fx.smoke.burst(this.center.clone().add(_v.set(0, 1.8, 0)), 18, { hot: 0.85, size: 1.15, rise: 7.5, life: 2.2, radius: 5.5 });
      if (ctx.effects.flashLight) ctx.effects.flashLight(this.center, [1.0, 0.52, 0.14], 42, 7.5, 0.65);
    }
    ctx.effects.strokeBurst(this.center.clone().add(_v.set(0, 1.5, 0)), this.meta.moteInk, 72, 36, { life: 0.75, size: 0.075 });
    // Deal massive Collapse finisher damage while state is still 'active' so inside() & 2.5x Domain buff apply!
    if (ctx.enemies) {
      for (const e of ctx.enemies.enemies) {
        if (!e.alive || !this.inside(e.center)) continue;
        const d = Math.max(0.1, e.center.distanceTo(this.center));
        const dmg = Math.round(950 * (1 - 0.25 * clamp(d / DOMAIN_R, 0, 1)));
        ctx.enemies.damage(e, dmg, { point: e.center.clone(), dir: _v.subVectors(e.center, this.center).normalize(), part: 'torso', source: 'cleave', crit: true });
        if (!e.T.boss) e.body.vel.addScaledVector(_v, 26);
      }
    }
    this.state = 'closing'; this.t = 0;
    if (ctx.destroy) ctx.destroy(this.center.clone().add(_v.set(0, 1.5, 0)), 4.6, { push: 18, quiet: true });
    if (ctx.hud) ctx.hud.title('Domain Collapse', this.meta.name + ' · Finisher', 1.8);
    return true;
  }

  trigger() {
    if (this.canCollapse) return this.collapse();
    const ctx = this.ctx, P = ctx.player;
    if (!this.canOpen() || !P.alive) { if (this.cd > 0 && this.state === 'idle') ctx.hud.tip(`Domain recharging · ${Math.ceil(this.cd)}s`, 1.2); return false; }
    this.remote = false; this.state = 'cutscene'; this.t = 0; this.age = 0; this.r = 0; this.k = 0; this._perkT = 0.15; this._repairT = 0.5; this._scarT = 0.3; this._rainT = 0.05; this._rainIdx = 0; this._rainHits = 0;
    this.center.copy(P.body.pos);
    this._shrineYaw = P.yaw;
    this.eye0 = P.eye.clone(); this.yaw0 = P.yaw; this.pitch0 = P.pitch;
    const F = this.F = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), Rt = this.Rt = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    const B = P.body.pos.clone();
    this.path = new THREE.CatmullRomCurve3([
      this.eye0.clone(),
      B.clone().addScaledVector(F, 3.0).addScaledVector(Rt, 0.9).add(_v.set(0, 1.65, 0)),
      B.clone().addScaledVector(F, 7.2).addScaledVector(Rt, 2.2).add(_v.set(0, 2.8, 0)),
      B.clone().addScaledVector(F, 12.5).add(_v.set(0, 5.2, 0)),
      this.eye0.clone(),
    ], false, 'centripetal');
    this.look = new THREE.CatmullRomCurve3([
      B.clone().add(_v.set(0, 1.5, 0)),
      B.clone().add(_v.set(0, 1.8, 0)),
      B.clone().addScaledVector(F, -4.5).add(_v.set(0, 4.2, 0)),
      B.clone().addScaledVector(F, -5.5).add(_v.set(0, 5.0, 0)),
      this.eye0.clone().addScaledVector(F, 6),
    ], false, 'centripetal');
    this._buildCaster(B, P.yaw);
    this._placeShrine(B, P.yaw);
    P.rig.visible = false; if (P.rope) P.rope.visible = false; if (P.rope2) P.rope2.visible = false; if (P.hookMesh) P.hookMesh.visible = false; if (P.weapon.stopCast) P.weapon.stopCast();
    ctx.hud.cinema(true); audio.domainOpen();
    if (ctx.onSpell) ctx.onSpell('domain', { c: this.center.toArray().map((v) => +v.toFixed(2)), s: this.style });
    return true;
  }

  openRemote(c, style = 'shrine') {
    if (this.state !== 'idle') return;
    this.setStyle(style);
    this.remote = true;
    this.center.copy(c);
    this.state = 'active';
    this.t = OPEN_AT;
    this.age = 0;
    this.r = DOMAIN_R;
    this.k = 1;
    this.left = this.meta.duration;
    this._perkT = 0.15;
    this._placeShrine(c, this.ctx.player ? this.ctx.player.yaw : 0);
    this.shrine.position.y = 0;
    audio.domainOpen();
  }

  _buildCaster(pos, yaw) {
    const M = this.meta;
    const T = { weapon: 'sword', scale: 1.05, hat: 'knight', cape: true, capeInk: M.casterInk, gear: INK.GOLD, build: { bodyW: 1.1, headS: 1.0, limbR: 0.036 } };
    const m = buildHumanoid(makeInkMaterial({ ink: INK.STEEL }), makeInkMaterial({ ink: M.ringInk, fill: true, side: THREE.DoubleSide }), T);
    m.root.position.copy(pos); m.root.rotation.y = yaw + Math.PI; this.ctx.scene.add(m.root);
    // Enmaten mudra seal pose: both arms clasped together in front of chest
    const J = m.J;
    J.armL.rotation.set(-0.95, 0, -0.32); J.foreL.rotation.set(-1.35, 0, 0.25);
    J.armR.rotation.set(-0.95, 0, 0.32); J.foreR.rotation.set(-1.35, 0, -0.25);
    const ringMat = makeFlameMaterial({ core: INK.BOLT, mid: M.ringInk, tip: M.moteInk, scroll: 4, erode: 0.45 });
    const rings = [0.25, 1.0, 1.75].map((y, i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.9 + i * 0.25, 0.035, 6, 48), ringMat); r.position.set(0, y, 0); r.rotation.x = Math.PI / 2; m.root.add(r); return r; });
    this.caster = { m, J, rings, ringMat, cape: J.cape };
  }

  _dropCaster() { if (!this.caster) return; this.ctx.scene.remove(this.caster.m.root); this.caster.ringMat.dispose(); this.caster = null; }

  _tickAspectPerks(rdt) {
    const ctx = this.ctx, fx = ctx.spellfx, P = ctx.player;
    this._perkT -= rdt;
    if (this.style === 'solar') {
      if (P && P.alive) P.hp = P.maxHp;
      this._repairT -= rdt;
      if (this._repairT <= 0 && ctx.level && ctx.level.vox && ctx.level.vox.repairNow) {
        this._repairT = 1.0;
        ctx.level.vox.repairNow(this.center, DOMAIN_R, 0.08);
      }
      if (this._perkT <= 0) {
        this._perkT = 1.3;
        const tgs = ctx.enemies ? ctx.enemies.enemies.filter((e) => e.alive && this.inside(e.center)) : [];
        if (tgs.length) {
          const e = tgs[Math.floor(Math.random() * tgs.length)];
          ctx.effects.tracer(e.center.clone().add(_v.set(0, 34, 0)), e.center.clone(), INK.GOLD, 0.62, 0.45);
          fx.ring(e.body.pos.clone().add(_v.set(0, 0.2, 0)), 8.5, 0.48);
          ctx.effects.strokeBurst(e.center, INK.GOLD, 28, 16, { life: 0.42, size: 0.055 });
          ctx.enemies.damage(e, 420, { point: e.center.clone(), dir: _up.clone().negate(), part: 'torso', source: 'flame', crit: true });
          ctx.effects.shakeAmt += 0.22;
          this.pulse(0.45);
        }
      }
    } else if (this.style === 'shrine') {
      // MASSIVE Cleave & Dismantle Storm: every 0.15s, obliterate every enemy within 35m!
      if (this._perkT <= 0) {
        this._perkT = 0.15;
        const rSq = DOMAIN_R * DOMAIN_R;
        let hitAny = false, ringCount = 0;
        if (ctx.enemies) {
          for (const e of ctx.enemies.enemies) {
            if (!e.alive || e.center.distanceToSquared(this.center) > rSq) continue;
            hitAny = true;
            const isTough = e.maxHp > 150 || !!e.T.boss;
            const dmg = isTough ? Math.max(140, Math.round(e.maxHp * 0.20)) : 95;
            const a = rand(0, Math.PI * 2);
            _v.set(e.center.x + Math.cos(a) * 3.4, e.center.y + rand(-0.9, 1.1), e.center.z + Math.sin(a) * 3.4);
            _v2.set(e.center.x - Math.cos(a) * 3.4, e.center.y + rand(-0.9, 1.1), e.center.z - Math.sin(a) * 3.4);
            ctx.effects.tracer(_v, _v2, INK.RED, 0.14, 0.16);
            // Cross-slash gold edge for dramatic anime Cleave impact
            _v.set(e.center.x - Math.sin(a) * 2.8, e.center.y + rand(-0.8, 0.8), e.center.z + Math.cos(a) * 2.8);
            _v2.set(e.center.x + Math.sin(a) * 2.8, e.center.y + rand(-0.8, 0.8), e.center.z - Math.cos(a) * 2.8);
            ctx.effects.tracer(_v, _v2, INK.GOLD, 0.09, 0.14);
            ctx.effects.strokeBurst(e.center, INK.RED, 12, 12, { life: 0.24, size: 0.048 });
            if (fx && ringCount < 4 && (isTough || Math.random() < 0.35)) {
              ringCount++;
              fx.ring(e.center.clone(), isTough ? 4.4 : 2.8, 0.26);
            }
            ctx.enemies.damage(e, dmg, { point: e.center.clone(), dir: _v2.sub(_v).normalize(), part: 'torso', source: 'katana', crit: isTough });
          }
        }
        // Shred nearby destructible crates/barrels and crack the ground into blackened scars
        this._scarT -= 0.15;
        if (this._scarT <= 0) {
          this._scarT = 0.35;
          const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * (DOMAIN_R * 0.82);
          _v.set(this.center.x + Math.cos(a) * d, this.center.y + 0.06, this.center.z + Math.sin(a) * d);
          ctx.effects.decal(_v, _up, INK.BLACK, rand(1.1, 2.0), 'splat');
          if (ctx.level && ctx.level.breakables && ctx.breakHit) {
            for (const br of ctx.level.breakables) {
              if (br.alive && br.pos.distanceToSquared(this.center) <= rSq && Math.random() < 0.35) {
                ctx.breakHit(br, 99999, br.pos.clone(), _up.clone());
                break;
              }
            }
          }
        }
        if (hitAny) { this.pulse(0.32); ctx.effects.shakeAmt = Math.min(0.6, ctx.effects.shakeAmt + 0.12); }
      }
    }
  }

  update(rdt) {
    const ctx = this.ctx, R = ctx.renderer, fx = ctx.spellfx, M = this.meta;
    if (this.cd > 0 && this.state === 'idle') this.cd -= rdt;
    this.flash = Math.max(0, this.flash - rdt * 3.5);
    if (this.state === 'idle') {
      this.timeScaleEnemies = 1; this.critMul = 1;
      this.root.visible = false;
      this._updateSlashes(rdt, false);
      R.setDomain(0, null, 0, 0, 0, M.theme);
      return;
    }
    this.t += rdt; this.age += rdt;
    const isShrine = this.style === 'shrine';
    if (this.state === 'cutscene') {
      this._cutscene(rdt);
      this._updateSlashes(rdt, isShrine && this.t >= OPEN_AT + 0.35);
    } else if (this.state === 'active') {
      this.left -= rdt;
      if (isShrine && this.shrine.position.y < 0) this.shrine.position.y = Math.min(0, this.shrine.position.y + 8.5 * rdt);
      if (this.left <= 0) {
        this.state = 'closing'; this.t = 0;
        if (!this.remote) { audio.domainClose(); fx.ring(this.center.clone().add(_v.set(0, 0.3, 0)), DOMAIN_R * 1.1, 0.9); }
      } else if (!this.remote) {
        this._tickAspectPerks(rdt);
      }
      this._updateRain(rdt);
      this._updateSlashes(rdt, isShrine);
      for (let i = 0; i < 3; i++) {
        const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * this.r;
        _v.set(this.center.x + Math.cos(a) * r, this.center.y + rand(0, 2), this.center.z + Math.sin(a) * r);
        ctx.effects._spawn('drop', _v, _v2.set(0, rand(0.5, 1.6), 0), { size: rand(0.02, 0.05), life: rand(1.5, 3), ink: Math.random() < 0.6 ? M.moteInk : M.ringInk, fill: true, gravity: -0.2, drag: 0.5, collide: null });
      }
      ctx.hud.setDomain(this.left / M.duration, Math.ceil(this.left));
    } else if (this.state === 'closing') {
      const k = Math.min(1, this.t / 1.2);
      this.r = DOMAIN_R * (1 - easeOut(k));
      this.k = 1 - k * k;
      if (isShrine) this.shrine.position.y = this.shrineBaseY * ease(k);
      this._updateRain(rdt);
      this._updateSlashes(rdt, isShrine && k < 0.6);
      if (k >= 1) {
        this.state = 'idle';
        this.cd = this.remote ? 0 : DOMAIN_COOLDOWN;
        this.r = 0; this.k = 0;
        this.root.visible = false;
        this._clearRain();
        if (this._shrineLight) { this._shrineLight.dead = true; this._shrineLight = null; }
        ctx.hud.setDomain(null);
        audio.domainHum(false);
      }
    }
    this.timeScaleEnemies = this.state === 'active' ? M.slow : 1;
    this.critMul = this.state === 'active' ? M.critMul : 1;
    R.setDomain(this.k, this.center, this.r, this.flash, this.age, M.theme);
  }

  _cutscene(rdt) {
    const ctx = this.ctx, cam = ctx.camera, fx = ctx.spellfx, hud = ctx.hud, P = ctx.player, t = this.t, M = this.meta;
    const u = ease(clamp(t / CUT, 0, 1));
    this.path.getPoint(u, _v); cam.position.copy(_v); this.look.getPoint(Math.min(1, u * 1.02), _v2); cam.up.set(0, 1, 0); cam.lookAt(_v2);
    // Stage 1 FOV pull 75° -> 85° during hand seal
    const fov = 75 + Math.sin(Math.min(1, t / CUT) * Math.PI) * 10;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    P.eye.copy(cam.position);
    const C = this.caster;
    if (C) {
      const raise = clamp((t - 0.1) / 0.5, 0, 1);
      C.rings.forEach((r, i) => { r.rotation.z += rdt * (i % 2 ? -3 : 4); r.scale.setScalar(0.5 + raise * 0.6 + Math.sin(t * 7 + i) * 0.05); });
      if (C.cape) C.cape.rotation.x = 0.14 + Math.sin(t * 8) * 0.1 + raise * 0.35;
      for (let i = 0; i < 3 * raise; i++) {
        _v.set(this.center.x + rand(-0.6, 0.6), this.center.y + 1.3, this.center.z + rand(-0.6, 0.6));
        ctx.effects._spawn('drop', _v, _v2.set(rand(-0.8, 0.8), rand(3, 8), rand(-0.8, 0.8)), { size: rand(0.03, 0.065), life: rand(0.35, 0.7), ink: Math.random() < 0.5 ? M.moteInk : M.ringInk, fill: true, gravity: 0, drag: 1, collide: null });
      }
    }
    if (t >= OPEN_AT && !this.blasted) {
      this.blasted = true; this.pulse(1.1); ctx.effects.shakeAmt += 1.0; ctx.input.rumble(1, 1, 600); audio.domainBlast(); audio.domainHum(true);
      fx.ring(this.center.clone().add(_v.set(0, 0.2, 0)), DOMAIN_R * 1.1, OPEN_DUR);
      fx.ring(this.center.clone().add(_v.set(0, 1.5, 0)), DOMAIN_R * 0.6, OPEN_DUR * 0.7);
      ctx.effects.strokeBurst(this.center.clone().add(_v.set(0, 1.5, 0)), M.moteInk, 36, 26, { life: 0.55, size: 0.045 });
    }
    if (t >= OPEN_AT) {
      const k = clamp((t - OPEN_AT) / OPEN_DUR, 0, 1);
      this.r = DOMAIN_R * easeOut(k);
      this.k = Math.min(1, k * 3);
      if (this.style === 'shrine') this.shrine.position.y = this.shrineBaseY * (1 - easeOut(k));
    }
    if (t >= 0.45 && !this.title1) { this.title1 = true; hud.title('Domain Expansion', '', 1.6); }
    if (t >= 1.15 && !this.title2) { this.title2 = true; hud.title('Domain Expansion', `${M.name} · ${M.sub}`, 1.9); }
    if (t >= CUT) {
      this.state = 'active'; this.t = 0; this.left = M.duration; this.blasted = false; this.title1 = this.title2 = false;
      this.shrine.position.y = 0;
      this._dropCaster(); P.rig.visible = true; hud.cinema(false);
      hud.tip(`<b>${M.name}</b> · kills extend +2s · press <b>G / DOMAIN</b> after 3s to Collapse`, 3.4);
    }
  }

  reset() {
    this._dropCaster();
    this.state = 'idle'; this.cd = 0; this.r = 0; this.k = 0; this.left = 0;
    this.blasted = false; this.title1 = this.title2 = false;
    this.timeScaleEnemies = 1; this.critMul = 1;
    this.root.visible = false;
    this._clearRain();
    this.slashMesh.visible = false;
    this.slashOutlineMesh.visible = false;
    if (this.slashWhiteMesh) this.slashWhiteMesh.visible = false;
    if (this._shrineLight) { this._shrineLight.dead = true; this._shrineLight = null; }
    this.ctx.renderer.setDomain(0, null, 0, 0, 0, this.meta.theme);
    this.ctx.hud.cinema(false); this.ctx.hud.setDomain(null);
    audio.domainHum(false);
    if (this.ctx.player) this.ctx.player.rig.visible = true;
  }
}
