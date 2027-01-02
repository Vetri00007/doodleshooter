// Phase 2: Isra, Frost Sorceress AI ally — casts 8 frost abilities autonomously.
// All tuning values live in src/abilities_config.js (ISRA_CFG).
// CC0 1.0 assets: assets/models/isra/isra.glb & ice_golem.glb (see CREDITS.txt).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ISRA_CFG, scaleAbilityDamage } from './abilities_config.js';
import { makeInkMaterial, INK } from './render.js';
import { rand, clamp, TAU } from './util.js';
import { audio } from './audio.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export const israAssets = {
  ready: false,
  promise: null,
  isra: null,
  golem: null,
};

function prepGlb(gltf, normStr = 0.72) {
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
    : makeInkMaterial({ ink: INK.BOLT, noCut: true });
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

export function loadIsraAssets() {
  if (israAssets.promise) return israAssets.promise;
  const loader = new GLTFLoader();
  const A = ISRA_CFG.assets;
  israAssets.promise = Promise.all([
    loader.loadAsync(A.israUrl).then((g) => { israAssets.isra = prepGlb(g, 0.72); }).catch((e) => console.warn('isra.glb load failed', e)),
    loader.loadAsync(A.golemUrl).then((g) => { israAssets.golem = prepGlb(g, 0.9); }).catch((e) => console.warn('ice_golem.glb load failed', e)),
  ]).then(() => {
    israAssets.ready = !!(israAssets.isra && israAssets.golem);
  });
  return israAssets.promise;
}

function makeGroundedClone(entry, targetH) {
  const g = new THREE.Group();
  const clone = entry.scene.clone(true);
  const s = targetH / Math.max(entry.size.y, 1e-4);
  clone.scale.setScalar(s);
  clone.position.set(-entry.center.x * s, -entry.minY * s, -entry.center.z * s);
  g.add(clone);
  return g;
}

export class IsraAlly {
  constructor(ctx) {
    this.ctx = ctx;
    this.root = null;
    this.braid = null;
    this.staffOrb = null;
    this.pos = new THREE.Vector3(3.2, 0, 35.5);
    this.yaw = Math.PI;
    this.bobT = 0;
    this.castT = 0;
    this.lastCast = '';
    this.aiTick = 0.8;

    this.cd = {
      shards: 0, freezeBurst: 0, iceWall: 0, blizzard: 0,
      frostArmor: 0, iceGolem: 0, healingSnow: 0,
    };
    this.winterKills = 0;
    this.winterT = 0;
    this.frostArmorT = 0;
    this.healSnowT = 0;

    this.shards = [];
    this.walls = [];
    this.blizzards = [];
    this.golems = [];
    this.frostRing = null;
    this._snow = null;
    this._snowPos = null;
    this._snowSeeds = null;
    this._hud = null;
    this._hudT = 0;

    this._buildCrystalMaterials();
    this._buildSnowPool(ISRA_CFG.deepWinter.snowCount.high);
    this._buildFrostArmorRing();
    this._buildHud();
  }

  get winterReady() { return this.winterKills >= ISRA_CFG.deepWinter.killsRequired && this.winterT <= 0; }
  get alive() { return !!(this.root && this.root.visible); }

  _buildCrystalMaterials() {
    this._iceMat = makeInkMaterial({ ink: INK.BOLT, noCut: true, side: THREE.DoubleSide });
    this._iceGlowMat = makeInkMaterial({ ink: INK.BOLT, fill: true, side: THREE.DoubleSide });
    this._snowMat = makeInkMaterial({ ink: INK.CLOUD, fill: true });
    this._shardGeo = new THREE.ConeGeometry(0.085, 0.82, 5);
    this._shardGeo.rotateX(Math.PI / 2); // +Z tip
  }

  ensureBuilt() {
    if (this.root || !israAssets.isra) return;
    const g = new THREE.Group();
    g.name = 'isra_ally';
    const body = makeGroundedClone(israAssets.isra, ISRA_CFG.height);
    g.add(body);

    // Long sculpted silver braid draped down Isra's back (-Z side, faces +Z)
    const silverMat = makeInkMaterial({ ink: INK.CLOUD, noCut: true });
    const braid = new THREE.Group();
    braid.position.set(0.06, ISRA_CFG.height * 0.78, -0.17);
    for (let i = 0; i < 6; i++) {
      const r = 0.056 - i * 0.0065;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), silverMat);
      bead.scale.set(1.0, 1.35, 0.85);
      bead.position.set(Math.sin(i * 0.8) * 0.015, -i * 0.115, -i * 0.022);
      braid.add(bead);
    }
    const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), makeInkMaterial({ ink: INK.GOLD, noCut: true }));
    clasp.position.set(0, -0.62, -0.12);
    clasp.rotation.x = Math.PI / 2;
    braid.add(clasp);
    g.add(braid);
    this.braid = braid;

    // Pale ice-blue crystal aura hovering at her raised wooden staff tip
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), this._iceGlowMat);
    orb.position.set(-0.46, ISRA_CFG.height * 0.86, 0.18);
    g.add(orb);
    this.staffOrb = orb;

    // Subtle ground frost halo beneath her robes
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.56, 24), this._iceGlowMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.05;
    g.add(halo);

    g.position.copy(this.pos);
    g.rotation.y = this.yaw;
    this.ctx.scene.add(g);
    this.root = g;
  }

  _buildFrostArmorRing() {
    const grp = new THREE.Group();
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.035, 6, 24), this._iceGlowMat);
    r1.rotation.x = Math.PI / 2;
    grp.add(r1);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.025, 6, 20), this._iceGlowMat);
    r2.rotation.set(Math.PI * 0.35, 0.5, 0);
    grp.add(r2);
    grp.visible = false;
    grp.userData.noShadow = true;
    this.ctx.scene.add(grp);
    this.frostRing = grp;
  }

  _buildSnowPool(maxCount) {
    const pos = new Float32Array(maxCount * 6);
    const seeds = new Float32Array(maxCount * 3);
    for (let i = 0; i < maxCount; i++) {
      seeds[i * 3] = rand(-1, 1);
      seeds[i * 3 + 1] = rand(0, 1);
      seeds[i * 3 + 2] = rand(-1, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.78, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.visible = false;
    lines.userData.noShadow = true;
    this.ctx.scene.add(lines);
    this._snow = lines;
    this._snowPos = pos;
    this._snowSeeds = seeds;
    this._snowMax = maxCount;
  }

  _buildHud() {
    if (typeof document === 'undefined' || document.getElementById('israHud')) return;
    const style = document.createElement('style');
    style.textContent = `
      #israHud {
        position: fixed; left: 16px; top: 58px; z-index: 26;
        display: none; flex-direction: column; gap: 3px;
        min-width: 132px; padding: 6px 9px; border-radius: 10px;
        background: rgba(10, 26, 36, 0.66); border: 1px solid rgba(130, 224, 255, 0.35);
        color: #dff6ff; font: 700 10px/1.15 system-ui, sans-serif;
        pointer-events: none; backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px);
      }
      body.touch-fs #israHud { left: 98px; top: 38px; min-width: 112px; padding: 4px 7px; font-size: 9px; }
      .isra-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .isra-bar { height: 4px; width: 100%; border-radius: 4px; background: rgba(255,255,255,0.16); overflow: hidden; }
      .isra-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #56cfff, #c9f2ff); transition: width 0.12s linear; }
      .isra-tag { font-size: 9px; color: #9ee8ff; letter-spacing: 0.02em; }
    `;
    document.head.appendChild(style);
    const el = document.createElement('div');
    el.id = 'israHud';
    el.setAttribute('aria-label', 'Isra Frost Ally Status');
    el.innerHTML = `
      <div class="isra-row"><span>ISRA · FROST</span><span class="isra-ult">0/${ISRA_CFG.deepWinter.killsRequired}</span></div>
      <div class="isra-bar"><div class="isra-fill"></div></div>
      <div class="isra-tag">READY</div>
    `;
    document.body.appendChild(el);
    this._hud = {
      el,
      ult: el.querySelector('.isra-ult'),
      fill: el.querySelector('.isra-fill'),
      tag: el.querySelector('.isra-tag'),
    };
  }

  syncHud() {
    if (!this._hud) return;
    const g = this.ctx.game, dom = this.ctx.domain;
    const show = !!(g && g.state === 'play' && !g.menu && !g.wheelOpen && !(dom && dom.cutscene));
    this._hud.el.style.display = show ? 'flex' : 'none';
    if (!show) return;
    const req = ISRA_CFG.deepWinter.killsRequired;
    const pct = this.winterT > 0 ? Math.round((this.winterT / ISRA_CFG.deepWinter.freezeDur) * 100) : Math.min(100, Math.round((this.winterKills / req) * 100));
    this._hud.fill.style.width = `${pct}%`;
    this._hud.ult.textContent = this.winterT > 0 ? `WINTER ${Math.ceil(this.winterT)}s` : `${this.winterKills}/${req}`;
    const tags = [];
    if (this.frostArmorT > 0) tags.push(`ARMOR ${Math.ceil(this.frostArmorT)}s`);
    if (this.golems.length) tags.push(`GOLEM ${Math.ceil(this.golems[0].life)}s`);
    if (this.blizzards.length) tags.push(`BLIZZ ${Math.ceil(this.blizzards[0].life)}s`);
    if (!tags.length) tags.push(this.lastCast || 'SUPPORTING');
    this._hud.tag.textContent = tags.join(' · ');
  }

  reset() {
    for (const k of Object.keys(this.cd)) this.cd[k] = 0;
    this.winterKills = 0; this.winterT = 0; this.frostArmorT = 0; this.healSnowT = 0;
    this.lastCast = ''; this.aiTick = 0.6;
    for (const s of this.shards) this.ctx.scene.remove(s.mesh);
    this.shards.length = 0;
    for (const w of this.walls) this.ctx.scene.remove(w.group);
    this.walls.length = 0;
    for (const b of this.blizzards) this.ctx.scene.remove(b.group);
    this.blizzards.length = 0;
    for (const gm of this.golems) this.ctx.scene.remove(gm.group);
    this.golems.length = 0;
    if (this.frostRing) this.frostRing.visible = false;
    if (this._snow) this._snow.visible = false;
    if (this.ctx.player && this.ctx.player.body) {
      const p = this.ctx.player.body.pos;
      this.pos.set(p.x + 2.8, p.y, p.z + 1.5);
      if (this.root) this.root.position.copy(this.pos);
    }
    this.syncHud();
  }

  onKill() {
    if (this.winterT <= 0) {
      this.winterKills = Math.min(ISRA_CFG.deepWinter.killsRequired, this.winterKills + 1);
    }
  }

  _dmg(e, baseDmg, dir, source, crit = false) {
    if (!e || !e.alive) return;
    const dmg = scaleAbilityDamage(baseDmg, e, 1);
    this.ctx.enemies.damage(e, dmg, {
      point: e.center.clone(),
      dir: (dir || _up).clone(),
      part: 'torso',
      source: 'isra_' + source,
      crit,
    });
  }

  _freezeEnemy(e, dur) {
    if (!e || !e.alive) return;
    const d = e.T.boss ? dur * 0.5 : dur;
    e.chillStacks = 3;
    e.frostT = Math.max(e.frostT || 0, d);
    if (!e.T.boss) {
      e.state = 'stunned';
      e.t = 0;
      e.stunDur = Math.max(e.stunDur || 0, d);
    }
    this.ctx.effects.strokeBurst(e.center, INK.BOLT, 10, 6, { life: 0.35, size: 0.036 });
  }

  _nearestEnemy(from, maxDist) {
    let best = null, bd = maxDist;
    for (const e of this.ctx.enemies.enemies) {
      if (!e.alive) continue;
      const d = e.center.distanceTo(from);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ---- 8 Frost Abilities ----

  // 1. Ice Shards: 5 shards × 15 scaled dmg, 2s CD
  castShards(target = null) {
    const cfg = ISRA_CFG.shards, ctx = this.ctx;
    const tgt = target || this._nearestEnemy(this.pos, ISRA_CFG.engageRange);
    if (!tgt) return false;
    this.cd.shards = cfg.cooldown;
    this.castT = 0.35; this.lastCast = 'ICE SHARDS';
    const origin = this.pos.clone().add(_v.set(0, 1.38, 0));
    const fwd = tgt.center.clone().sub(origin).normalize();
    this.yaw = Math.atan2(fwd.x, fwd.z);
    const right = new THREE.Vector3().crossVectors(fwd, _up).normalize();
    for (let i = 0; i < cfg.count; i++) {
      const fan = (i - (cfg.count - 1) * 0.5) * cfg.spread;
      const dir = fwd.clone().addScaledVector(right, fan).normalize();
      const mesh = new THREE.Mesh(this._shardGeo, this._iceGlowMat);
      mesh.position.copy(origin).addScaledVector(dir, 0.45);
      mesh.lookAt(mesh.position.clone().add(dir));
      mesh.userData.noShadow = true;
      ctx.scene.add(mesh);
      this.shards.push({ mesh, dir, speed: cfg.speed, life: 1.4, hit: false });
    }
    if (ctx.realVfx) ctx.realVfx.sparkBurst(origin, fwd, 8, [0.9, 2.2, 3.6], 10);
    audio.israShards(origin);
    return true;
  }

  // 2. Freeze Burst: 5m radius, 3s freeze, 12s CD
  castFreezeBurst(center = null) {
    const cfg = ISRA_CFG.freezeBurst, ctx = this.ctx;
    const p = (center || this.pos).clone();
    this.cd.freezeBurst = cfg.cooldown;
    this.castT = 0.4; this.lastCast = 'FREEZE BURST';
    if (ctx.spellfx) ctx.spellfx.ring(p.clone().setY(Math.max(0.18, p.y + 0.15)), cfg.radius * 1.15, 0.42);
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(p, cfg.radius * 1.25, 0.45, null, [1.0, 2.4, 3.8]);
      ctx.realVfx.sparkBurst(p.clone().add(_v.set(0, 0.8, 0)), null, 18, [1.1, 2.5, 3.9], 13);
    }
    if (ctx.effects.flashLight) ctx.effects.flashLight(p, [0.48, 0.88, 1.0], 14, 4.6, 0.25);
    if (ctx.effects.frostDecal) ctx.effects.frostDecal(p.clone().setY(Math.max(0.05, p.y)), _up, cfg.radius * 0.92);
    audio.israFreezeBurst(p);
    let n = 0;
    for (const e of ctx.enemies.enemies) {
      if (!e.alive || e.center.distanceTo(p) > cfg.radius) continue;
      n++;
      this._freezeEnemy(e, cfg.freezeDur);
      this._dmg(e, cfg.damage, e.center.clone().sub(p).normalize(), 'freeze_burst');
    }
    if (ctx.hud && ctx.hud.spawnDmgPop && n) ctx.hud.spawnDmgPop(`FROZEN ×${n}!`, 'combo');
    return true;
  }

  // 3. Ice Wall: blocks an enemy path for 5s, 15s CD
  castIceWall(target = null) {
    const cfg = ISRA_CFG.iceWall, ctx = this.ctx;
    const tgt = target || this._nearestEnemy(this.pos, ISRA_CFG.engageRange);
    const dir = tgt
      ? new THREE.Vector3(tgt.body.pos.x - this.pos.x, 0, tgt.body.pos.z - this.pos.z).normalize()
      : new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const wallPos = tgt
      ? this.pos.clone().lerp(tgt.body.pos, 0.48)
      : this.pos.clone().addScaledVector(dir, 5.2);
    const gy = ctx.world ? ctx.world.groundBelow(wallPos.x, wallPos.y + 4, wallPos.z, 20) : 0;
    wallPos.y = gy > -4 ? gy : 0;
    this.cd.iceWall = cfg.cooldown;
    this.castT = 0.45; this.lastCast = 'ICE WALL';

    const grp = new THREE.Group();
    grp.position.copy(wallPos);
    const wallYaw = Math.atan2(dir.x, dir.z);
    grp.rotation.y = wallYaw;
    const mat = this._iceMat;
    const tipMat = this._iceGlowMat;
    const spikes = 7;
    for (let i = 0; i < spikes; i++) {
      const fx = (i / (spikes - 1) - 0.5) * (cfg.width - 0.7);
      const h = cfg.height * (0.76 + (i % 2) * 0.24 + (i === 3 ? 0.16 : 0));
      const spire = new THREE.Mesh(new THREE.BoxGeometry(0.92, h, cfg.depth), mat);
      spire.position.set(fx, h * 0.5, (i % 2) * 0.12 - 0.06);
      spire.rotation.z = (i - 3) * -0.04;
      grp.add(spire);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 4), tipMat);
      tip.position.set(fx, h + 0.35, spire.position.z);
      tip.rotation.y = Math.PI / 4;
      grp.add(tip);
    }
    ctx.scene.add(grp);
    this.walls.push({ group: grp, pos: wallPos.clone(), yaw: wallYaw, normal: dir.clone(), halfW: cfg.width * 0.5, halfD: cfg.depth * 0.55, life: cfg.duration });
    if (ctx.effects.flashLight) ctx.effects.flashLight(wallPos.clone().add(_v.set(0, 1.5, 0)), [0.55, 0.9, 1.0], 14, 4.2, 0.36);
    if (ctx.effects.frostDecal) ctx.effects.frostDecal(wallPos, _up, cfg.width * 0.75);
    if (ctx.realVfx) {
      ctx.realVfx.dustBurst(wallPos, 3.0, 6, { size: 1.3 });
      ctx.realVfx.sparkBurst(wallPos.clone().add(_v.set(0, 1.2, 0)), _up, 12, [1.2, 2.5, 3.8], 10);
    }
    audio.israIceWall(wallPos);
    return true;
  }

  // 4. Blizzard: 8m area, 6s, 50% slow, 10 scaled dmg/s, 25s CD
  castBlizzard(center = null) {
    const cfg = ISRA_CFG.blizzard, ctx = this.ctx;
    const tgt = center ? null : this._nearestEnemy(this.pos, ISRA_CFG.engageRange);
    const p = (center || (tgt ? tgt.body.pos : this.pos.clone().add(new THREE.Vector3(0, 0, -8)))).clone();
    const gy = ctx.world ? ctx.world.groundBelow(p.x, p.y + 4, p.z, 20) : 0;
    p.y = gy > -4 ? gy : 0;
    this.cd.blizzard = cfg.cooldown;
    this.castT = 0.5; this.lastCast = 'BLIZZARD';

    const grp = new THREE.Group();
    grp.position.copy(p);
    const ring = new THREE.Mesh(new THREE.RingGeometry(cfg.radius - 0.35, cfg.radius, 40), this._iceGlowMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1;
    grp.add(ring);
    const inner = new THREE.Mesh(new THREE.RingGeometry(cfg.radius * 0.42, cfg.radius * 0.46, 32), this._iceGlowMat);
    inner.rotation.x = -Math.PI / 2; inner.position.y = 0.08;
    grp.add(inner);
    ctx.scene.add(grp);
    this.blizzards.push({ group: grp, ring, pos: p, radius: cfg.radius, life: cfg.duration, tickT: 0.25 });
    if (ctx.effects.flashLight) ctx.effects.flashLight(p.clone().add(_v.set(0, 1.8, 0)), [0.55, 0.9, 1.0], cfg.radius * 1.8, 4.4, 0.45);
    if (ctx.effects.frostDecal) {
      ctx.effects.frostDecal(p, _up, cfg.radius * 0.78);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + rand(-0.3, 0.3);
        ctx.effects.frostDecal(p.clone().add(_v.set(Math.cos(a) * cfg.radius * 0.42, 0, Math.sin(a) * cfg.radius * 0.42)), _up, 2.8);
      }
    }
    audio.israBlizzard(p);
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('BLIZZARD!', 'combo');
    return true;
  }

  // 5. Frost Armor: hero takes 50% less damage for 6s, 20s CD
  castFrostArmor() {
    const cfg = ISRA_CFG.frostArmor, ctx = this.ctx, P = ctx.player;
    this.cd.frostArmor = cfg.cooldown;
    this.frostArmorT = cfg.duration;
    this.castT = 0.38; this.lastCast = 'FROST ARMOR';
    if (P && ctx.effects.flashLight) ctx.effects.flashLight(P.center, [0.5, 0.9, 1.0], 12, 3.8, 0.32);
    if (P && ctx.realVfx) ctx.realVfx.shockRing(P.body.pos, 3.4, 0.38, null, [1.0, 2.4, 3.9]);
    audio.israFrostArmor();
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('FROST ARMOR 50%!', 'combo');
    return true;
  }

  // 6. Ice Golem: tanks enemies for 15s, 40s CD
  castIceGolem() {
    const cfg = ISRA_CFG.iceGolem, ctx = this.ctx;
    this.cd.iceGolem = cfg.cooldown;
    this.castT = 0.55; this.lastCast = 'ICE GOLEM';
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const spawnPos = this.pos.clone().addScaledVector(fwd, 3.2);
    const gy = ctx.world ? ctx.world.groundBelow(spawnPos.x, spawnPos.y + 4, spawnPos.z, 20) : 0;
    spawnPos.y = gy > -4 ? gy : 0;

    const grp = new THREE.Group();
    const model = israAssets.golem
      ? makeGroundedClone(israAssets.golem, ISRA_CFG.golemHeight)
      : new THREE.Mesh(new THREE.BoxGeometry(1.3, ISRA_CFG.golemHeight, 1.0), this._iceMat);
    grp.add(model);
    const aura = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 24), this._iceGlowMat);
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.06;
    grp.add(aura);
    grp.position.copy(spawnPos);
    ctx.scene.add(grp);
    this.golems.push({ group: grp, pos: spawnPos, hp: cfg.hp, maxHp: cfg.hp, life: cfg.duration, atkCd: 0.4, bobT: 0 });
    if (ctx.effects.flashLight) ctx.effects.flashLight(spawnPos.clone().add(_v.set(0, 1.4, 0)), [0.48, 0.88, 1.0], 14, 4.5, 0.35);
    if (ctx.effects.frostDecal) ctx.effects.frostDecal(spawnPos, _up, 3.6);
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(spawnPos, 4.8, 0.45, null, [1.0, 2.4, 3.9]);
      ctx.realVfx.dustBurst(spawnPos, 2.8, 8, { size: 1.5 });
    }
    audio.israGolem(spawnPos);
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop('ICE GOLEM!', 'combo');
    return true;
  }

  // 7. Healing Snow: restores 30% of hero HP, 30s CD
  castHealingSnow() {
    const cfg = ISRA_CFG.healingSnow, ctx = this.ctx, P = ctx.player;
    if (!P || !P.alive) return false;
    this.cd.healingSnow = cfg.cooldown;
    this.healSnowT = cfg.duration;
    this.castT = 0.42; this.lastCast = 'HEALING SNOW';
    const heal = Math.round(P.maxHp * cfg.healFrac);
    P.hp = Math.min(P.maxHp, P.hp + heal);
    if (ctx.effects.flashLight) ctx.effects.flashLight(P.center, [0.7, 0.96, 1.0], 14, 4.2, 0.42);
    if (ctx.effects.frostDecal) ctx.effects.frostDecal(P.body.pos, _up, cfg.radius * 0.72);
    if (ctx.realVfx) {
      ctx.realVfx.shockRing(P.body.pos, cfg.radius, 0.55, null, [1.4, 2.8, 3.6]);
      ctx.realVfx.sparkBurst(P.center, _up, 14, [1.3, 2.7, 3.8], 8);
    }
    audio.israHealSnow();
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop(`+${heal} HP SNOW`, 'combo');
    return true;
  }

  // 8. Ultimate — Deep Winter: freezes ALL alive enemies on screen for 4s (charged by kills)
  castDeepWinter() {
    if (!this.winterReady) return false;
    const cfg = ISRA_CFG.deepWinter, ctx = this.ctx;
    this.winterKills = 0;
    this.winterT = cfg.freezeDur;
    this.castT = 0.7; this.lastCast = 'DEEP WINTER!';
    audio.israDeepWinter();
    if (ctx.effects.flashLight) ctx.effects.flashLight(this.pos, [0.55, 0.9, 1.0], 30, 5.2, 0.45);
    if (ctx.effects.frostDecal) ctx.effects.frostDecal(this.pos, _up, 5.2);
    if (ctx.realVfx) ctx.realVfx.shockRing(this.ctx.player.body.pos, 22, 0.75, null, [1.3, 2.7, 4.0]);
    let cnt = 0;
    for (const e of ctx.enemies.enemies) {
      if (!e.alive) continue;
      cnt++;
      this._freezeEnemy(e, cfg.freezeDur);
      if (ctx.effects.frostDecal && cnt <= 8) ctx.effects.frostDecal(e.body.pos, _up, 2.4);
    }
    if (ctx.hud && ctx.hud.spawnDmgPop) ctx.hud.spawnDmgPop(`DEEP WINTER ×${cnt}!`, 'combo');
    return true;
  }

  // Physics helper invoked by enemies.js so Ice Walls block enemy movement paths
  resolveWall(e) {
    for (const w of this.walls) {
      const dx = e.body.pos.x - w.pos.x, dz = e.body.pos.z - w.pos.z;
      const cosY = Math.cos(-w.yaw), sinY = Math.sin(-w.yaw);
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;
      if (Math.abs(lx) < w.halfW + 0.45 && Math.abs(lz) < w.halfD + 0.55) {
        const pushZ = lz >= 0 ? (w.halfD + 0.55 - lz) : -(w.halfD + 0.55 + lz);
        const wCos = Math.cos(w.yaw), wSin = Math.sin(w.yaw);
        e.body.pos.x += pushZ * wSin;
        e.body.pos.z += pushZ * wCos;
        e.body.vel.x *= 0.25; e.body.vel.z *= 0.25;
      }
    }
  }

  // Returns nearest active Ice Golem within tauntRadius so enemies target the tank
  getTauntTarget(pos) {
    let best = null, bd = ISRA_CFG.iceGolem.tauntRadius;
    for (const gm of this.golems) {
      const d = pos.distanceTo(gm.pos);
      if (d < bd) { bd = d; best = gm; }
    }
    return best;
  }

  _decideAI() {
    const P = this.ctx.player;
    if (!P || !P.alive) return;
    const enemies = this.ctx.enemies.enemies.filter((e) => e.alive);
    if (!enemies.length) {
      if (this.cd.healingSnow <= 0 && P.hp < P.maxHp * 0.72) this.castHealingSnow();
      return;
    }
    if (this.winterReady && enemies.length >= 2) { this.castDeepWinter(); return; }
    if (this.cd.healingSnow <= 0 && P.hp < P.maxHp * 0.65) { this.castHealingSnow(); return; }
    if (this.cd.frostArmor <= 0 && P.hp < P.maxHp * 0.92) { this.castFrostArmor(); return; }

    const nearPlayer = this._nearestEnemy(P.body.pos, 7.0);
    const nearIsra = this._nearestEnemy(this.pos, ISRA_CFG.engageRange);
    if (this.cd.freezeBurst <= 0 && nearPlayer && nearPlayer.center.distanceTo(this.pos) <= ISRA_CFG.freezeBurst.radius + 1.5) {
      this.castFreezeBurst(this.pos); return;
    }
    if (this.cd.iceGolem <= 0 && enemies.length >= 2) { this.castIceGolem(); return; }
    if (this.cd.blizzard <= 0 && nearIsra) { this.castBlizzard(nearIsra.body.pos); return; }
    if (this.cd.iceWall <= 0 && nearIsra && nearIsra.center.distanceTo(P.body.pos) < 16) { this.castIceWall(nearIsra); return; }
    if (this.cd.shards <= 0 && nearIsra) { this.castShards(nearIsra); }
  }

  _updateSnow(dt) {
    if (!this._snow) return;
    const q = (this.ctx.renderer && this.ctx.renderer.qualityPreset) || 'balanced';
    const center = this.winterT > 0 ? this.ctx.player.body.pos
      : this.healSnowT > 0 ? this.ctx.player.body.pos
      : this.blizzards.length ? this.blizzards[0].pos : null;
    if (!center) { this._snow.visible = false; return; }

    const rad = this.winterT > 0 ? 22 : this.blizzards.length ? ISRA_CFG.blizzard.radius : ISRA_CFG.healingSnow.radius;
    const cnt = Math.min(this._snowMax, (this.winterT > 0 ? ISRA_CFG.deepWinter.snowCount : ISRA_CFG.blizzard.snowCount)[q] || 200);
    const pos = this._snowPos, sd = this._snowSeeds;
    for (let i = 0; i < cnt; i++) {
      const i3 = i * 3, i6 = i * 6;
      sd[i3 + 1] -= dt * (this.winterT > 0 ? 0.55 : 0.42);
      if (sd[i3 + 1] < 0) sd[i3 + 1] += 1;
      const sx = Math.cos(this.bobT * 1.4 + i) * 0.45;
      const x = center.x + sd[i3] * rad + sx;
      const y = center.y + 0.3 + sd[i3 + 1] * 9.5;
      const z = center.z + sd[i3 + 2] * rad;
      pos[i6] = x; pos[i6 + 1] = y; pos[i6 + 2] = z;
      pos[i6 + 3] = x + 0.14; pos[i6 + 4] = y - 0.32; pos[i6 + 5] = z + 0.08;
    }
    this._snow.geometry.attributes.position.needsUpdate = true;
    this._snow.geometry.setDrawRange(0, cnt * 2);
    this._snow.visible = true;
  }

  update(dt) {
    this.ensureBuilt();
    const ctx = this.ctx, P = ctx.player;
    for (const k of Object.keys(this.cd)) if (this.cd[k] > 0) this.cd[k] = Math.max(0, this.cd[k] - dt);
    if (this.frostArmorT > 0) this.frostArmorT = Math.max(0, this.frostArmorT - dt);
    if (this.healSnowT > 0) this.healSnowT = Math.max(0, this.healSnowT - dt);
    if (this.winterT > 0) this.winterT = Math.max(0, this.winterT - dt);
    if (this.castT > 0) this.castT = Math.max(0, this.castT - dt);
    this.bobT += dt;

    // Follow hero smoothly at followDist beside/behind left shoulder
    if (this.root && P) {
      const desired = _v.copy(P.body.pos).addScaledVector(P.right, 3.0).addScaledVector(P.forward, -2.2);
      const dx = desired.x - this.pos.x, dz = desired.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.6) {
        const sp = Math.min(dist * 2.2, 6.2) * dt;
        this.pos.x += (dx / dist) * sp;
        this.pos.z += (dz / dist) * sp;
        this.yaw = Math.atan2(dx, dz);
      } else {
        const tgt = this._nearestEnemy(this.pos, ISRA_CFG.engageRange);
        if (tgt) this.yaw = Math.atan2(tgt.body.pos.x - this.pos.x, tgt.body.pos.z - this.pos.z);
      }
      const gy = ctx.world ? ctx.world.groundBelow(this.pos.x, P.body.pos.y + 4, this.pos.z, 20) : 0;
      this.pos.y = gy > -4 ? gy : 0;
      this.root.position.set(this.pos.x, this.pos.y + Math.sin(this.bobT * 2.2) * 0.04, this.pos.z);
      this.root.rotation.y = this.yaw;
      this.root.rotation.x = this.castT > 0 ? 0.14 * Math.sin(this.castT * 10) : 0;
      if (this.braid) this.braid.rotation.x = 0.08 + Math.sin(this.bobT * 2.8) * 0.06 + (dist > 0.8 ? 0.25 : 0);
      if (this.staffOrb) {
        this.staffOrb.rotation.y += dt * 3.0;
        const sc = 0.88 + Math.sin(this.bobT * 5.0) * 0.18 + (this.castT > 0 ? 0.55 : 0);
        this.staffOrb.scale.setScalar(sc);
      }
    }

    // Autonomous AI casting tick
    if (ctx.game && ctx.game.state === 'play' && !ctx.game.menu && !ctx.game.wheelOpen) {
      this.aiTick -= dt;
      if (this.aiTick <= 0) { this.aiTick = 0.85; this._decideAI(); }
    }

    // Update Frost Armor ring around hero
    if (this.frostRing && P) {
      this.frostRing.visible = this.frostArmorT > 0;
      if (this.frostRing.visible) {
        this.frostRing.position.copy(P.center).add(_v.set(0, -0.15, 0));
        this.frostRing.rotation.y += dt * 2.2;
      }
    }

    // Update Ice Shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      s.mesh.position.addScaledVector(s.dir, s.speed * dt);
      let hit = s.life <= 0;
      if (!hit) {
        for (const e of ctx.enemies.enemies) {
          if (!e.alive) continue;
          if (e.center.distanceTo(s.mesh.position) <= ISRA_CFG.shards.hitRadius + 0.35 * (e.T.scale || 1)) {
            this._dmg(e, ISRA_CFG.shards.damage, s.dir, 'shards');
            ctx.enemies.chill(e, 2.0, 1);
            if (ctx.realVfx) ctx.realVfx.sparkBurst(s.mesh.position, null, 5, [1.0, 2.4, 3.8], 8);
            hit = true; break;
          }
        }
      }
      if (hit) { ctx.scene.remove(s.mesh); this.shards.splice(i, 1); }
    }

    // Update Ice Walls
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      w.life -= dt;
      if (w.life < 0.6) w.group.scale.y = Math.max(0.05, w.life / 0.6);
      if (w.life <= 0) { ctx.scene.remove(w.group); this.walls.splice(i, 1); }
    }

    // Update Blizzards (50% slow + 10 scaled dmg/s)
    for (let i = this.blizzards.length - 1; i >= 0; i--) {
      const b = this.blizzards[i];
      b.life -= dt;
      b.ring.rotation.z += dt * 1.4;
      b.tickT -= dt;
      if (b.tickT <= 0) {
        b.tickT = 0.5;
        for (const e of ctx.enemies.enemies) {
          if (!e.alive || Math.hypot(e.center.x - b.pos.x, e.center.z - b.pos.z) > b.radius) continue;
          e.frostT = Math.max(e.frostT || 0, 1.0);
          this._dmg(e, ISRA_CFG.blizzard.dps * 0.5, _up, 'blizzard');
        }
      }
      if (b.life <= 0) { ctx.scene.remove(b.group); this.blizzards.splice(i, 1); }
    }

    // Update Ice Golems (tank & melee slam enemies)
    const gcfg = ISRA_CFG.iceGolem;
    for (let i = this.golems.length - 1; i >= 0; i--) {
      const gm = this.golems[i];
      gm.life -= dt; gm.atkCd = Math.max(0, gm.atkCd - dt); gm.bobT += dt;
      const tgt = this._nearestEnemy(gm.pos, gcfg.tauntRadius * 1.5);
      if (tgt) {
        const dx = tgt.body.pos.x - gm.pos.x, dz = tgt.body.pos.z - gm.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.1) gm.group.rotation.y = Math.atan2(dx, dz);
        if (d > gcfg.attackRange) {
          gm.pos.x += (dx / d) * gcfg.speed * dt;
          gm.pos.z += (dz / d) * gcfg.speed * dt;
          const gy = ctx.world ? ctx.world.groundBelow(gm.pos.x, gm.pos.y + 4, gm.pos.z, 20) : 0;
          if (gy > -4) gm.pos.y = gy;
        } else if (gm.atkCd <= 0) {
          gm.atkCd = gcfg.attackCd;
          this._dmg(tgt, gcfg.damage, _v2.set(dx / (d || 1), 0.25, dz / (d || 1)), 'golem', true);
          ctx.enemies.chill(tgt, 2.0, 1);
          if (ctx.realVfx) ctx.realVfx.sparkBurst(tgt.center, null, 7, [1.0, 2.4, 3.8], 9);
        }
      }
      gm.group.position.set(gm.pos.x, gm.pos.y + Math.abs(Math.sin(gm.bobT * 3.5)) * 0.08, gm.pos.z);
      if (gm.life <= 0 || gm.hp <= 0) {
        if (ctx.realVfx) ctx.realVfx.dustBurst(gm.pos, 2.5, 6, { size: 1.4 });
        ctx.scene.remove(gm.group); this.golems.splice(i, 1);
      }
    }

    this._updateSnow(dt);
    this._hudT -= dt;
    if (this._hudT <= 0) { this._hudT = 0.1; this.syncHud(); }
  }
}
