// Particles (ink droplets/strokes), decals (blood splats, bullet holes), rigid gibs, tracers.
import * as THREE from 'three';
import { makeInkMaterial, INK } from './render.js';
import { rand, randInt, clamp, lerp, TAU, uploadRange } from './util.js';
import { SEE_THROUGH } from './physics.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3(), _prev = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _dt1 = new THREE.Vector3(), _dt2 = new THREE.Vector3(), _off = new THREE.Vector3(), _pc = new THREE.Vector3(), _ps = new THREE.Vector3(), _pd = new THREE.Vector3(), _mtx = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1), _down = new THREE.Vector3(0, -1, 0);
// blood, flesh and gore are lit, glossy surfaces; every other effect colour is drawn as a glow
const WET = new Set([INK.BLOOD, INK.FLESH, INK.BONE, INK.GORE]);
const glows = (ink) => !WET.has(ink);

const easeOut3 = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const smoothstep01 = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

function splatGeometry(seed) {
  const pts = []; const n = 28;
  const r0 = 0.42 + 0.09 * ((seed * 7) % 3) / 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    // organic high-velocity arterial fingers & scalloped edge tension
    const finger = Math.pow(Math.abs(Math.sin(a * (1.5 + seed * 0.5) + seed * 2.1)), 3) * 0.62;
    const fine = Math.sin(a * 5 + seed * 1.7) * 0.07;
    const wob = 0.80 + 0.34 * (((i * 13 + seed * 5) % 7) / 7);
    pts.push(new THREE.Vector2(Math.cos(a) * r0 * (1 + finger + fine) * wob, Math.sin(a) * r0 * (1 + finger * 0.72 + fine) * wob));
  }
  const shapes = [new THREE.Shape(pts)];
  const sat = 5 + (seed % 3);
  for (let k = 0; k < sat; k++) {
    const a = seed * 2.3 + k * (TAU / sat) + (((k * 5 + seed) % 7) - 3) * 0.12;
    const d = 0.62 + 0.34 * (((k * 3 + seed) % 5) / 5);
    const sr = 0.028 + 0.048 * ((k + seed) % 4) / 4;
    shapes.push(new THREE.Shape().absarc(Math.cos(a) * d, Math.sin(a) * d, sr, 0, TAU, false));
  }
  return new THREE.ShapeGeometry(shapes, 6);
}

function crackGeometry(seed = 0) {
  const shapes = [];
  const arms = 6 + (seed % 3);
  for (let k = 0; k < arms; k++) {
    const a0 = (k / arms) * TAU + ((seed * 1.37 + k * 2.13) % 0.45) - 0.22;
    const len = 0.36 + (((k * 7 + seed * 3) % 5) / 5) * 0.22;
    const w0 = 0.011 + ((k + seed) % 3) * 0.0025;
    const s = new THREE.Shape();
    const nx = -Math.sin(a0), ny = Math.cos(a0);
    const fx = Math.cos(a0), fy = Math.sin(a0);
    const mx = fx * len * 0.48 + nx * ((k % 2 ? 1 : -1) * 0.038);
    const my = fy * len * 0.48 + ny * ((k % 2 ? 1 : -1) * 0.038);
    const ex = fx * len, ey = fy * len;
    s.moveTo(-nx * w0 * 0.8, -ny * w0 * 0.8);
    s.lineTo(mx - nx * w0 * 0.48, my - ny * w0 * 0.48);
    s.lineTo(ex, ey);
    s.lineTo(mx + nx * w0 * 0.48, my + ny * w0 * 0.48);
    s.lineTo(nx * w0 * 0.8, ny * w0 * 0.8);
    s.closePath();
    shapes.push(s);
    // Secondary branching hairline fissure
    const ba = a0 + (k % 2 ? 0.58 : -0.6);
    const blen = len * 0.44;
    const bnx = -Math.sin(ba), bny = Math.cos(ba);
    const bw = w0 * 0.5;
    const b = new THREE.Shape();
    b.moveTo(mx - bnx * bw, my - bny * bw);
    b.lineTo(mx + Math.cos(ba) * blen, my + Math.sin(ba) * blen);
    b.lineTo(mx + bnx * bw, my + bny * bw);
    b.closePath();
    shapes.push(b);
  }
  const hub = new THREE.Shape().absarc(0, 0, 0.034, 0, TAU, false);
  shapes.push(hub);
  return new THREE.ShapeGeometry(shapes, 2);
}

function frostGeometry(seed = 0) {
  const shapes = [];
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const r = i % 2 === 0 ? 0.48 + (((i + seed * 3) % 4) / 4) * 0.08 : 0.22;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  shapes.push(new THREE.Shape(pts));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + 0.18;
    const r = 0.54 + ((k + seed) % 3) * 0.08;
    shapes.push(new THREE.Shape().absarc(Math.cos(a) * r, Math.sin(a) * r, 0.04 + ((k + seed) % 2) * 0.025, 0, TAU, false));
  }
  return new THREE.ShapeGeometry(shapes, 3);
}

export class Effects {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.drops = this._pool(new THREE.IcosahedronGeometry(0.5, 1), 1600);
    this.strokes = this._pool(new THREE.BoxGeometry(1, 1, 1), 900);
    this.splats = [0, 1, 2, 3, 4].map((i) => this._pool(splatGeometry(i), 650, true));
    this.cracks = [0, 1, 2].map((i) => this._pool(crackGeometry(i), 90, true));
    this.frosts = [0, 1].map((i) => this._pool(frostGeometry(i), 80, true));
    // raised puddles: flattened domes of blood that give pools and big splashes some body
    this.blobs = this._pool(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2), 520);
    // shared looks for gibs: chunks of meat, darker offal and splinters of bone
    this.gibMat = { flesh: makeInkMaterial({ ink: INK.FLESH }), gore: makeInkMaterial({ ink: INK.GORE }), bone: makeInkMaterial({ ink: INK.BONE }), blood: makeInkMaterial({ ink: INK.BLOOD }) };
    this.gibGeo = { chunk: new THREE.IcosahedronGeometry(1, 0), lump: new THREE.DodecahedronGeometry(1, 0), bone: new THREE.CylinderGeometry(0.22, 0.3, 1, 5), knob: new THREE.SphereGeometry(1, 6, 4) };
    this.holes = this._pool(new THREE.CircleGeometry(0.5, 8), 260, true);
    this.particles = []; this.debrisList = []; this.growing = []; this.shakeAmt = 0;
    this.gibsAlive = 0;
  }
  _pool(geo, max, double = false) {
    const mat = makeInkMaterial({ ink: INK.RED, fill: true, side: double ? THREE.DoubleSide : THREE.FrontSide });
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.count = 0; this.scene.add(mesh);
    return { mesh, max, next: 0, used: 0 };
  }
  _write(pool, i, pos, quat, scale, ink, fill) {
    _m.compose(pos, quat, scale); pool.mesh.setMatrixAt(i, _m);
    const c = pool.mesh.instanceColor.array; c[i * 3] = ink; c[i * 3 + 1] = fill ? 1 : 0; c[i * 3 + 2] = 0;
  }
  _alloc(pool) { const i = pool.next; pool.next = (pool.next + 1) % pool.max; pool.used = Math.min(pool.used + 1, pool.max); pool.mesh.count = pool.used; return i; }
  clear() {
    this.particles.length = 0; this.growing.length = 0;
    for (const d of this.debrisList) this.scene.remove(d.mesh); this.debrisList.length = 0;
    if (this._lights) { for (const fl of this._lights) if (fl.l) fl.l.dead = true; this._lights.length = 0; }
    for (const p of [this.drops, this.strokes, this.holes, this.blobs, ...this.splats, ...this.cracks, ...this.frosts]) { p.next = 0; p.used = 0; p.mesh.count = 0; }
  }

  // ---------- decals ----------
  decal(point, normal, ink = INK.BLOOD, size = 0.3, kind = 'splat', dir = null, stretch = 1) {
    const pool = kind === 'hole' ? this.holes : this.splats[randInt(0, this.splats.length - 1)];
    const i = this._alloc(pool);
    _v.copy(point).addScaledVector(normal, rand(0.012, 0.03));
    // if the blood had a direction, lay the mark along it so it reads as a streak
    const along = dir && _dt1.copy(dir).addScaledVector(normal, -dir.dot(normal)).lengthSq() > 1e-5;
    if (along) {
      _dt1.normalize(); _dt2.crossVectors(_dt1, normal).normalize();
      _mtx.makeBasis(_dt2, _dt1, normal); _q.setFromRotationMatrix(_mtx);
      _s.set(size * rand(0.6, 0.85), size * stretch * rand(0.9, 1.5), 1);
    } else {
      _q.setFromUnitVectors(_z, normal); _q2.setFromAxisAngle(normal, rand(0, TAU)); _q.premultiply(_q2);
      _s.set(size, size * rand(0.7, 1.3), 1);
    }
    this._write(pool, i, _v, _q, _s, ink, glows(ink));
    uploadRange(pool.mesh.instanceMatrix, i, 1); uploadRange(pool.mesh.instanceColor, i, 1);
    return { pool, i };
  }
  // Radial jagged impact fracture decal (ground/wall) — snaps to intact surface, auto-fades after ~14s
  crack(point, normal = _up, size = 2.6, ink = INK.BLACK) {
    const nrm = normal && normal.lengthSq() > 1e-4 ? normal : _up;
    let pHit = point, nHit = nrm;
    if (this.world && this.world.raycast) {
      _ps.copy(point).addScaledVector(nrm, 0.45);
      _pd.copy(nrm).negate();
      const h = this.world.raycast(_ps, _pd, 1.35, SEE_THROUGH);
      if (!h) return null; // surface was carved away — never float a crack in mid-air
      pHit = h.point; nHit = h.normal;
    }
    const pool = this.cracks[randInt(0, this.cracks.length - 1)];
    const i = this._alloc(pool);
    const quat = new THREE.Quaternion().setFromUnitVectors(_z, nHit);
    _q2.setFromAxisAngle(nHit, rand(0, TAU)); quat.premultiply(_q2);
    const p = pHit.clone().addScaledVector(nHit, rand(0.022, 0.036));
    this.growing.push({ pool, i, pos: p, quat, size, t: 0, dur: 0.14, ink, hold: 12.0, fadeDur: 2.5, fill: false });
    return { pool, i };
  }
  // Crystalline frost star decal for Isra's ice spells — auto-fades smoothly after ~9s
  frostDecal(point, normal = _up, size = 2.2) {
    const pool = this.frosts[randInt(0, this.frosts.length - 1)];
    const i = this._alloc(pool);
    const nrm = normal && normal.lengthSq() > 1e-4 ? normal : _up;
    const quat = new THREE.Quaternion().setFromUnitVectors(_z, nrm);
    _q2.setFromAxisAngle(nrm, rand(0, TAU)); quat.premultiply(_q2);
    const p = point.clone().addScaledVector(nrm, rand(0.024, 0.04));
    this.growing.push({ pool, i, pos: p, quat, size, t: 0, dur: 0.28, ink: INK.BOLT, hold: 7.5, fadeDur: 2.0, fill: false });
    return { pool, i };
  }
  // Find the surface a mark should actually sit on. Casting back along the normal catches the
  // face we hit and, past an edge, whatever is below it; the second cast catches the side face
  // we just spilled over. This is what stops splats hanging in mid air off the corner of a box.
  _surfaceAt(point, normal, offset) {
    _pc.copy(point).add(offset);
    _ps.copy(_pc).addScaledVector(normal, 0.35);
    _pd.copy(normal).negate();
    let hit = this.world.raycast(_ps, _pd, 2.2, SEE_THROUGH);
    if (hit) return hit;
    const len = offset.length();
    if (len > 1e-4) {
      _ps.copy(_pc).addScaledVector(normal, 0.05);
      _pd.copy(offset).divideScalar(-len);
      hit = this.world.raycast(_ps, _pd, len + 0.3, SEE_THROUGH);
    }
    return hit;
  }
  // A splat is a cluster of smaller marks, each projected separately, so it wraps over edges.
  splat(point, normal, ink = INK.BLOOD, size = 0.5, dir = null, cluster = 3) {
    this.decal(point, normal, ink, size * rand(0.55, 0.8), 'splat', dir);
    _t1.set(normal.y, normal.z, normal.x).cross(normal);
    if (_t1.lengthSq() < 1e-6) _t1.set(1, 0, 0);
    _t1.normalize(); _t2.crossVectors(normal, _t1);
    for (let i = 0; i < cluster; i++) {
      const a = rand(0, TAU), r = size * rand(0.3, 1.15);
      _off.copy(_t1).multiplyScalar(Math.cos(a) * r).addScaledVector(_t2, Math.sin(a) * r);
      if (dir) _off.addScaledVector(dir, size * rand(0, 0.7));
      const h = this._surfaceAt(point, normal, _off);
      if (h) this.decal(h.point, h.normal, ink, size * rand(0.2, 0.5), 'splat', dir);
    }
    // on a wall, let 2-3 tapering rivulets run downwards at varied lengths
    if (Math.abs(normal.y) < 0.55 && Math.random() < 0.85) {
      const drips = 2 + (Math.random() < 0.45 ? 1 : 0);
      for (let d = 0; d < drips; d++) {
        _off.copy(_t1).multiplyScalar(rand(-size * 0.4, size * 0.4)).add(_v2.set(0, -size * rand(0.45, 1.45), 0));
        const h = this._surfaceAt(point, normal, _off);
        if (h) this.decal(h.point, h.normal, d === 0 && ink === INK.BLOOD ? INK.GORE : ink, size * rand(0.11, 0.24), 'splat', _down, rand(2.6, 5.8));
      }
    }
  }
  bloodPool(pos, size = 1.3, ink = INK.BLOOD) {
    _v.copy(pos); _v.y += 0.5;
    const base = this.world.raycast(_v, _down, 5, SEE_THROUGH); if (!base) return;
    const isBlood = ink === INK.BLOOD;
    const n = WET.has(ink) ? 8 : 4;
    for (let k = 0; k < n; k++) {
      const a = rand(0, TAU), r = k === 0 ? 0 : size * rand(0.14, 0.56);
      _off.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      const hit = k === 0 ? base : this._surfaceAt(base.point, base.normal, _off);
      if (!hit) continue;
      const pool = this.splats[randInt(0, this.splats.length - 1)]; const i = this._alloc(pool);
      const quat = new THREE.Quaternion().setFromUnitVectors(_z, hit.normal); _q2.setFromAxisAngle(hit.normal, rand(0, TAU)); quat.premultiply(_q2);
      // stagger heights slightly so dark venous core sits cleanly inside damp crimson rim
      const layerInk = isBlood && k > 0 && k <= 2 ? INK.GORE : ink;
      const p = hit.point.clone().addScaledVector(hit.normal, (layerInk === INK.GORE ? 0.028 : 0.018) + k * 0.0018);
      const sc = k === 0 ? rand(0.76, 0.96) : k <= 2 ? rand(0.4, 0.62) : rand(0.22, 0.44);
      this.growing.push({ pool, i, pos: p, quat, size: size * sc, t: 0, dur: WET.has(ink) ? rand(2.2, 4.8) : rand(0.45, 1.0), ink: layerInk });
      // subtle low meniscus domes for wet pools
      if (WET.has(ink) && hit.normal.y > 0.6 && k < 3) {
        this.puddle(hit.point, hit.normal, size * (k === 0 ? rand(0.46, 0.62) : rand(0.16, 0.32)), (k === 0 ? 0.024 : 0.014) + size * 0.006, rand(2.8, 5.5), k === 1 && isBlood ? INK.GORE : ink);
      }
    }
  }
  // a raised dome of liquid sitting on a surface; grows to size over dur seconds
  puddle(point, normal, size, height, dur = 2, ink = INK.BLOOD) {
    const i = this._alloc(this.blobs);
    const quat = new THREE.Quaternion().setFromUnitVectors(_up, normal); _q2.setFromAxisAngle(normal, rand(0, TAU)); quat.premultiply(_q2);
    const p = point.clone().addScaledVector(normal, 0.004);
    this.growing.push({ pool: this.blobs, i, pos: p, quat, size, h: height, sx: rand(0.75, 1.15), t: 0, dur, ink, blob: true });
  }
  bulletImpact(point, normal, ink = INK.BLUE) {
    this.decal(point, normal, ink, rand(0.06, 0.1), 'hole');
    this.sparks(point, normal, ink, 5);
    if (this.realVfx) this.realVfx.dustBurst(point, 0.85, 2, { size: 0.55, a: 0.42 });
  }
  sparks(point, normal, ink = INK.BLUE, n = 6, speed = 7) {
    if (this.realVfx) {
      const col = ink === INK.BOLT ? [1.2, 2.5, 3.4] : ink === INK.ARCANE ? [2.2, 0.9, 3.2] : [3.2, 2.1, 0.85];
      this.realVfx.sparkBurst(point, normal, Math.max(3, Math.round(n * 0.9)), col, speed * 1.15);
    }
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); if (_v.dot(normal) < 0) _v.negate();
      _v.addScaledVector(normal, 0.6).normalize().multiplyScalar(rand(speed * 0.4, speed));
      this._spawn('stroke', point, _v, { size: rand(0.012, 0.025), life: rand(0.15, 0.35), ink, gravity: 14, stretch: 0.035, collide: null });
    }
  }
  strokeBurst(pos, ink, n = 16, speed = 6, opts = {}) {
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(speed * 0.3, speed));
      this._spawn('stroke', pos, _v, { size: opts.size ?? rand(0.02, 0.04), life: opts.life ?? rand(0.25, 0.5), ink, gravity: opts.gravity ?? 0, stretch: opts.stretch ?? 0.05, drag: opts.drag ?? 3, collide: null });
    }
  }
  tracer(from, to, ink = INK.BLUE, thick = 0.022, life = 0.06) {
    _d.subVectors(to, from); const len = _d.length(); if (len < 0.05) return; _d.divideScalar(len);
    _v.copy(from).addScaledVector(_d, len / 2);
    this._spawn('stroke', _v, null, { life, size: thick, ink, axis: _d.clone(), len, gravity: 0, shrink: false });
  }
  // ---------- blood ----------
  blood(pos, dir, amount = 1, opts = {}) {
    const ink = opts.ink ?? INK.BLOOD;
    const isBlood = ink === INK.BLOOD;
    amount *= 1.35;
    // focused arterial droplets (mix deep venous INK.GORE with damp crimson INK.BLOOD)
    const n = Math.round(13 * amount);
    for (let i = 0; i < n; i++) {
      _v.copy(dir).multiplyScalar(rand(1.2, 6.4)).add(_v2.set(rand(-1, 1), rand(-0.4, 1.2), rand(-1, 1)).multiplyScalar(rand(0.75, 3.8)));
      const dropInk = isBlood && i % 3 === 0 ? INK.GORE : ink;
      this._spawn('drop', pos, _v, { size: rand(0.018, 0.056), life: rand(0.95, 2.1), ink: dropInk, collide: 'decal', gravity: 29, decalSize: rand(3.0, 5.4), drag: 0.45, shrink: false });
    }
    // high-velocity directional slash ribbons
    const m = Math.round(7 * amount);
    for (let i = 0; i < m; i++) {
      _v.copy(dir).multiplyScalar(rand(5.0, 13.0)).add(_v2.set(rand(-1, 1), rand(-0.25, 0.95), rand(-1, 1)).multiplyScalar(rand(0.75, 3.2)));
      const strInk = isBlood && i % 3 === 0 ? INK.GORE : ink;
      this._spawn('stroke', pos, _v, { size: rand(0.02, 0.044), life: rand(0.36, 0.8), ink: strInk, collide: 'decal', gravity: 27, drag: 0.75, stretch: 0.075, decalSize: 4.8, shrink: false });
    }
    // secondary fine spray droplets
    const k = Math.round(8 * amount);
    for (let i = 0; i < k; i++) {
      _v.set(rand(-1, 1), rand(-0.2, 1.0), rand(-1, 1)).multiplyScalar(rand(0.5, 2.6)).addScaledVector(dir, rand(0.2, 2.5));
      this._spawn('drop', pos, _v, { size: rand(0.008, 0.02), life: rand(0.28, 0.65), ink, collide: null, gravity: 7.5, drag: 2.8 });
    }
    // subtle dark crimson aerosol mist cloud
    const mist = Math.round(5 * amount);
    for (let i = 0; i < mist; i++) {
      _v.copy(dir).multiplyScalar(rand(0.4, 2.0)).add(_v2.set(rand(-1, 1), rand(-0.2, 0.7), rand(-1, 1)));
      this._spawn('drop', pos, _v, { size: rand(0.024, 0.052), life: rand(0.32, 0.62), ink: isBlood ? INK.GORE : ink, collide: null, gravity: 1.1, drag: 4.8, grow: 1.6, shrink: true });
    }
  }
  // Chunks of meat, offal and bone thrown from a point; each one bleeds as it flies and splats where
  // it lands. power scales how far and how many.
  gibs(pos, dir, n = 8, power = 1, scale = 1) {
    const G = this.gibGeo, M = this.gibMat;
    for (let i = 0; i < n; i++) {
      const r = Math.random(); let mesh;
      if (r < 0.2) { mesh = new THREE.Mesh(G.bone, M.bone); mesh.scale.set(0.09, rand(0.18, 0.34), 0.09).multiplyScalar(scale); const k = new THREE.Mesh(G.knob, M.bone); k.scale.set(1.6, 0.25, 1.6); k.position.y = 0.5; mesh.add(k); }
      else { mesh = new THREE.Mesh(r < 0.6 ? G.chunk : G.lump, r < 0.45 ? M.flesh : r < 0.8 ? M.gore : M.blood); const s = rand(0.08, 0.2) * scale; mesh.scale.set(s * rand(0.8, 1.4), s * rand(0.7, 1.2), s * rand(0.8, 1.4)); }
      mesh.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
      _v.copy(dir).multiplyScalar(rand(2, 7) * power).add(_v2.set(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1)).multiplyScalar(rand(2, 5.5) * power));
      this.debris(mesh, pos.clone().add(_v2.set(rand(-0.2, 0.2), rand(-0.2, 0.2), rand(-0.2, 0.2))), _v, new THREE.Vector3(rand(-14, 14), rand(-14, 14), rand(-14, 14)), { radius: 0.06 * scale + 0.04, blood: true, life: rand(45, 70) });
    }
  }
  // a fat bead of ink running off a blade
  drip(pos, amount = 1) {
    this._spawn('drop', pos, _v.set(rand(-0.3, 0.3), rand(-0.4, 0.2), rand(-0.3, 0.3)), { size: rand(0.025, 0.04) + 0.03 * amount, life: rand(1, 1.8), ink: INK.BLOOD, collide: 'decal', gravity: 28, decalSize: 5, shrink: false });
  }
  setRealVfx(rv) { this.realVfx = rv; }
  impulse(pos, radius = 8, strength = 18) {
    const rSq = radius * radius;
    for (const d of this.debrisList) {
      if (d.rest) {
        if (d.mesh.position.distanceToSquared(pos) > rSq) continue;
        d.rest = false;
      }
      _d.subVectors(d.mesh.position, pos);
      const distSq = _d.lengthSq();
      if (distSq > rSq || distSq < 1e-4) continue;
      const dist = Math.sqrt(distSq);
      const fall = 1 - dist / radius;
      _d.divideScalar(dist);
      d.vel.addScaledVector(_d, strength * fall * fall);
      d.vel.y += strength * 0.48 * fall;
      d.ang.x += rand(-8, 8) * fall; d.ang.y += rand(-8, 8) * fall; d.ang.z += rand(-8, 8) * fall;
    }
  }
  // Grenade / missile blast: photographic fireball & billowing smoke plume (RealVFX) + sparks, soot & physical impulse
  boom(pos, radius = 5) {
    const k = radius / 5;
    if (this.realVfx) {
      this.realVfx.explosion(pos, radius, true);
    } else {
      for (let i = 0; i < 4; i++) {
        _v.set(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.3, 1.4));
        this._spawn('drop', pos, _v, { size: rand(0.85, 1.35) * k, life: rand(0.26, 0.4), ink: i === 0 ? INK.FIRE : INK.ORANGE, fill: true, gravity: -2.0, drag: 3.4, collide: null, grow: 1.9, shrink: true });
      }
    }
    this.impulse(pos, radius * 2.1, 16 * Math.min(1.6, k));
    if (this.R && this.R.triggerShock) this.R.triggerShock(pos, Math.min(1.0, 0.55 * k));
    // hot sparks & rising embers
    for (let i = 0; i < 24; i++) {
      _v.set(rand(-1, 1), rand(0.25, 1.25), rand(-1, 1)).normalize().multiplyScalar(rand(6, 17) * k);
      this._spawn('stroke', pos, _v, { size: rand(0.025, 0.05) * k, life: rand(0.55, 1.1), ink: i % 2 ? INK.FIRE : INK.GOLD, fill: true, gravity: -1.4, stretch: 0.048, drag: 2.0, collide: null });
    }
    // high-velocity directional shrapnel streaks
    for (let i = 0; i < 28; i++) {
      _v.set(rand(-1, 1), rand(-0.1, 0.95), rand(-1, 1)).normalize().multiplyScalar(rand(16, 36) * k);
      this._spawn('stroke', pos, _v, { size: rand(0.045, 0.095) * k, life: rand(0.24, 0.44), ink: i % 3 === 0 ? INK.BLACK : INK.ORANGE, gravity: 9, stretch: 0.09, drag: 2.2, collide: null });
    }
    // black soot that splatters onto whatever it lands on
    for (let i = 0; i < 14; i++) {
      _v.set(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 10) * k);
      this._spawn('drop', pos, _v, { size: rand(0.045, 0.1), life: rand(0.75, 1.35), ink: INK.BLACK, collide: 'decal', gravity: 16, decalSize: rand(3, 6.2) * k });
    }
    // hot flying shrapnel/rock embers bouncing off ground
    for (let i = 0; i < 10; i++) {
      _v.set(rand(-1, 1), rand(0.45, 1.35), rand(-1, 1)).normalize().multiplyScalar(rand(8, 22) * k);
      this._spawn('stroke', pos, _v, { size: rand(0.04, 0.08) * k, life: rand(0.65, 1.25), ink: i % 2 ? INK.FIRE : INK.BLACK, collide: 'decal', gravity: 24, stretch: 0.055, drag: 0.65, decalSize: rand(1.6, 3.2) * k });
    }
    this.flashLight(pos, [1.0, 0.56, 0.18], 20 * k, 5.8 * Math.min(1.8, k), 0.34);
    this.bloodPool(pos, radius * 0.85, INK.BLACK); this.shakeAmt = Math.min(1.8, this.shakeAmt + 0.78);
  }
  setRenderer(R) { this.R = R; }
  flashLight(pos, color, radius, intensity, dur = 0.25) {
    if (!this.R || !this.R.addLight) return;
    if (!this._lights) this._lights = [];
    if (this._lights.length >= 6) { const old = this._lights.shift(); if (old.l) old.l.dead = true; }
    const l = this.R.addLight({ pos: pos.clone().add(_v2.set(0, 0.6, 0)), color, radius, intensity, flicker: true });
    if (l) this._lights.push({ l, t: dur, max: dur, i0: intensity });
  }
  // Lighter chained blast with photographic RealVFX fireball + sparks
  blast(pos, radius = 4) {
    const k = radius / 5;
    if (this.realVfx) {
      this.realVfx.explosion(pos, radius, false);
    } else {
      for (let i = 0; i < 3; i++) { _v.set(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.3, 1.4)); this._spawn('drop', pos, _v, { size: rand(0.75, 1.2) * k, life: rand(0.24, 0.38), ink: i ? INK.ORANGE : INK.FIRE, fill: true, gravity: -2, drag: 3.2, collide: null, grow: 1.85, shrink: true }); }
    }
    this.impulse(pos, radius * 1.8, 12 * Math.min(1.4, k));
    for (let i = 0; i < 12; i++) { _v.set(rand(-1, 1), rand(-0.1, 0.9), rand(-1, 1)).normalize().multiplyScalar(rand(14, 30) * k); this._spawn('stroke', pos, _v, { size: rand(0.05, 0.1) * k, life: rand(0.24, 0.42), ink: i % 3 === 0 ? INK.BLACK : INK.ORANGE, gravity: 8, stretch: 0.085, drag: 2.2, collide: null }); }
  }
  fountain(pos, dir, dur = 0.8, ink = INK.BLOOD) { this._spawn('emitter', pos, dir, { life: dur, ink, rate: 40, size: 0.05 }); }
  // An arterial spurt that rides on a stump: it follows the object as the body falls or runs, sprays
  // along the stump's local axis and comes in pulses like a heartbeat, weakening as it goes.
  stumpSpurt(obj, axis, dur = 2.5, rate = 60, ink = INK.BLOOD) {
    const p = this._spawn('emitter', obj.getWorldPosition(new THREE.Vector3()), axis.clone(), { life: dur, ink, rate, size: 0.05 });
    p.follow = obj; p.axis = axis.clone(); p.pump = true; p.t0 = Math.random() * 6; return p;
  }
  // ejected casing: a small tumbling stroke
  shell(pos, vel, ink = INK.ORANGE, size = 0.02) { this._spawn('stroke', pos, vel, { size, life: rand(0.9, 1.4), ink, gravity: 22, stretch: 0.012, collide: null, shrink: false, len: 0, drag: 0.5 }); }
  // doodle smoke: outlined circles that rise and grow
  smoke(pos, dir, n = 3) {
    for (let i = 0; i < n; i++) { _v.copy(dir).multiplyScalar(rand(0.6, 1.8)).add(_v2.set(rand(-0.5, 0.5), rand(0.6, 1.4), rand(-0.5, 0.5))); this._spawn('drop', pos, _v, { size: rand(0.04, 0.07), life: rand(0.45, 0.8), ink: INK.BLUE, fill: false, gravity: -1.2, drag: 3, collide: null, grow: 3.2, shrink: false }); }
  }
  // explosion: photographic RealVFX fireball, billowing smoke, stone dust & stretched sparks (+ decal & shake)
  explosion(pos, radius = 4, ink = INK.BLACK) {
    if (this.realVfx) {
      this.realVfx.explosion(pos, Math.max(2.8, radius), radius >= 4.2);
      const col = ink === INK.GREEN ? [1.2, 3.0, 1.4] : ink === INK.ARCANE ? [2.4, 0.9, 3.2] : [3.2, 2.0, 0.75];
      this.realVfx.sparkBurst(pos, null, 10, col, 13);
    } else {
      for (let i = 0; i < 8; i++) { _v.set(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).multiplyScalar(rand(1, 3)); this._spawn('drop', pos, _v, { size: rand(0.12, 0.25), life: rand(0.7, 1.2), ink: INK.BLUE, fill: false, gravity: -1.5, drag: 2.5, collide: null, grow: 3, shrink: false }); }
    }
    const nDrop = this.realVfx ? 16 : 40;
    const nStr = this.realVfx ? 14 : 26;
    for (let i = 0; i < nDrop; i++) { _v.set(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(4, 14)); this._spawn('drop', pos, _v, { size: rand(0.03, 0.1), life: rand(1, 2), ink, collide: 'decal', gravity: 20, decalSize: rand(3, 6) }); }
    for (let i = 0; i < nStr; i++) { _v.set(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(10, 22)); this._spawn('stroke', pos, _v, { size: rand(0.03, 0.06), life: rand(0.2, 0.45), ink: i % 3 === 0 ? INK.ORANGE : ink, gravity: 6, stretch: 0.05, collide: null }); }
    this.bloodPool(pos, radius * 0.9, ink); this.shakeAmt += 0.5;
  }

  _spawn(kind, pos, vel, o = {}) {
    const ink = o.ink ?? INK.BLOOD;
    // past the budget, loose droplets are simply not made (emitters and big effects still are)
    if (this.particles.length > 1650 && kind !== 'emitter' && (o.size ?? 0.05) < 0.14) return { kind, life: 0 };
    if (this.particles.length > 1200 && kind !== 'emitter' && (o.size ?? 0.05) < 0.075) return { kind, life: 0 };
    const p = { kind, pos: pos.clone(), vel: vel ? vel.clone() : null, life: o.life ?? 1, maxLife: o.life ?? 1, size: o.size ?? 0.05, ink, fill: o.fill ?? glows(ink), gravity: o.gravity ?? 20, drag: o.drag ?? 0, collide: o.collide ?? null, stretch: o.stretch ?? 0.03, len: o.len ?? 0, axis: o.axis ?? null, decalSize: o.decalSize ?? 3, shrink: o.shrink ?? true, rate: o.rate ?? 0, acc: 0, grow: o.grow ?? 0 };
    this.particles.push(p); return p;
  }
  // ---------- rigid debris (gibs, dropped weapons) ----------
  debris(mesh, pos, vel, angVel, o = {}) {
    mesh.position.copy(pos); this.scene.add(mesh);
    const d = { mesh, vel: vel.clone(), ang: angVel.clone(), life: o.life ?? 10, radius: o.radius ?? 0.18, blood: o.blood ?? false, rest: false, bloodT: 0, bounces: 0, baseScale: mesh.scale.clone() };
    this.debrisList.push(d); if (d.blood) this.gibsAlive++;
    if (this.debrisList.length > 240) { const old = this.debrisList.shift(); this.scene.remove(old.mesh); if (old.blood) this.gibsAlive--; }
    return d;
  }

  update(dt) {
    // particles
    const ps = this.particles; let n = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p.life -= dt; if (p.life <= 0) continue;
      if (p.kind === 'emitter') {
        let rate = p.rate, speed = 1;
        if (p.follow) {
          // ride the stump; a stump whose body has been removed stops bleeding
          if (!p.follow.parent) continue;
          p.follow.getWorldPosition(p.pos); p.vel.copy(p.axis).transformDirection(p.follow.matrixWorld);
        }
        if (p.pump) { p.t0 += dt; const beat = Math.pow(Math.max(0, Math.sin(p.t0 * 7.5)), 3); const fade = p.life / p.maxLife; rate *= (0.15 + 1.6 * beat) * (0.3 + 0.7 * fade); speed = (0.6 + 0.9 * beat) * (0.4 + 0.6 * fade); }
        p.acc += dt * rate;
        while (p.acc >= 1) {
          p.acc -= 1; _v.copy(p.vel).multiplyScalar(rand(2.5, 6) * speed).add(_v2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.9));
          // a thick rope of blood, with fat drops breaking off it
          if (Math.random() < 0.55) this._spawn('stroke', p.pos, _v, { size: rand(0.04, 0.07), life: rand(1, 1.8), ink: p.ink, collide: 'decal', gravity: 28, stretch: 0.09, decalSize: 6, shrink: false });
          else this._spawn('drop', p.pos, _v, { size: rand(0.035, 0.075), life: rand(1, 2), ink: p.ink, collide: 'decal', gravity: 28, decalSize: 6, shrink: false });
        }
        ps[n++] = p; continue;
      }
      if (p.vel) {
        _prev.copy(p.pos);
        p.vel.y -= p.gravity * dt; if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
        p.pos.addScaledVector(p.vel, dt);
        if (p.collide) {
          _d.subVectors(p.pos, _prev); const len = _d.length();
          if (len > 1e-5) {
            _d.divideScalar(len); const hit = this.world.raycast(_prev, _d, len + p.size * 0.5, SEE_THROUGH);
            if (hit) { if (p.collide === 'decal') { this.splat(hit.point, hit.normal, p.ink, p.size * p.decalSize * 0.75, _d, p.size > 0.035 ? 2 : 1); if (WET.has(p.ink) && p.size > 0.045 && hit.normal.y > 0.6 && Math.random() < 0.45) this.puddle(hit.point, hit.normal, p.size * rand(2.5, 4.5), p.size * 0.5, rand(0.3, 0.8), p.ink); } continue; }
          }
        }
        if (p.pos.y < -10) continue;
      }
      ps[n++] = p;
    }
    ps.length = n;
    // growing pools (smooth cubic spread for wet blood, cracks, and frost decals, then fade out cleanly)
    for (let i = this.growing.length - 1; i >= 0; i--) {
      const g = this.growing[i]; g.t += dt;
      const isWet = g.ink === INK.BLOOD || g.ink === INK.GORE;
      const hold = g.hold != null ? g.hold : (isWet ? 7.5 : 0);
      const fadeDur = g.fadeDur != null ? g.fadeDur : (isWet ? 2.0 : 0);
      const autoFade = isWet || g.hold != null;
      if (autoFade && g.t > g.dur) {
        const age = g.t - g.dur;
        if (age > hold + fadeDur) {
          _s.set(0, 0, 0); this._write(g.pool, g.i, g.pos, g.quat, _s, g.ink, false);
          uploadRange(g.pool.mesh.instanceMatrix, g.i, 1);
          this.growing.splice(i, 1); continue;
        }
        const fade = age > hold ? 1 - smoothstep01((age - hold) / Math.max(0.01, fadeDur)) : 1;
        if (fade < 1) {
          if (g.blob) _s.set(g.size * fade * g.sx, g.h * fade, g.size * fade); else _s.set(g.size * fade, g.size * fade, 1);
          this._write(g.pool, g.i, g.pos, g.quat, _s, g.ink, g.fill ?? false);
          uploadRange(g.pool.mesh.instanceMatrix, g.i, 1);
        }
        continue;
      }
      const f = Math.min(1, g.t / g.dur); const e = easeOut3(f);
      if (g.blob) _s.set(g.size * e * g.sx, g.h * Math.pow(e, 0.42), g.size * e); else _s.set(g.size * e, g.size * e, 1);
      this._write(g.pool, g.i, g.pos, g.quat, _s, g.ink, g.fill ?? glows(g.ink));
      uploadRange(g.pool.mesh.instanceMatrix, g.i, 1); uploadRange(g.pool.mesh.instanceColor, g.i, 1);
      if (f >= 1 && !autoFade) this.growing.splice(i, 1);
    }
    // debris
    const ds = this.debrisList;
    for (let i = ds.length - 1; i >= 0; i--) {
      const d = ds[i]; const m = d.mesh;
      if (!d.rest) {
        d.vel.y -= 20 * dt;
        const drag = Math.max(0, 1 - 0.38 * dt);
        d.vel.x *= drag; d.vel.z *= drag;
        _prev.copy(m.position); m.position.addScaledVector(d.vel, dt);
        _d.subVectors(m.position, _prev); const len = _d.length();
        if (len > 1e-6) {
          _d.divideScalar(len); const hit = this.world.raycast(_prev, _d, len + d.radius);
          if (hit) {
            m.position.copy(hit.point).addScaledVector(hit.normal, d.radius);
            const vn = d.vel.dot(hit.normal);
            const restit = d.blood ? 1.24 : 1.42;
            if (vn < 0) { d.vel.addScaledVector(hit.normal, -restit * vn); d.vel.multiplyScalar(d.blood ? 0.52 : 0.62); d.ang.multiplyScalar(0.55); }
            d.bounces++;
            if (d.blood && d.bounces <= 4) this.splat(hit.point, hit.normal, INK.BLOOD, rand(0.45, 0.95), _d, 2);
            if (d.vel.length() < 1.0 && hit.normal.y > 0.5) { d.rest = true; d.vel.set(0, 0, 0); }
          }
        }
        m.rotation.x += d.ang.x * dt; m.rotation.y += d.ang.y * dt; m.rotation.z += d.ang.z * dt;
        if (d.blood && d.vel.lengthSq() > 3) {
          d.bloodT -= dt;
          if (d.bloodT <= 0) { d.bloodT = 0.032; _v.copy(d.vel).multiplyScalar(0.3).add(_v2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1))); this._spawn('drop', m.position, _v, { size: rand(0.02, 0.05), life: 1.5, ink: Math.random() < 0.3 ? INK.GORE : INK.BLOOD, collide: 'decal', gravity: 22, decalSize: 6 }); }
        }
        if (m.position.y < -8) d.life = 0;
      }
      d.life -= dt;
      if (d.life < 0.65) m.scale.copy(d.baseScale).multiplyScalar(Math.max(0.001, smoothstep01(d.life / 0.65)));
      if (d.life <= 0) { this.scene.remove(m); if (d.blood) this.gibsAlive--; ds.splice(i, 1); }
    }
    if (this._lights && this._lights.length) {
      for (let i = this._lights.length - 1; i >= 0; i--) {
        const fl = this._lights[i]; fl.t -= dt;
        if (fl.t <= 0 || !fl.l || fl.l.dead) { if (fl.l) fl.l.dead = true; this._lights.splice(i, 1); }
        else fl.l.intensity = fl.i0 * Math.pow(fl.t / fl.max, 1.8);
      }
    }
    this._flush();
  }
  _flush() {
    let di = 0, si = 0; const drops = this.drops, strokes = this.strokes;
    for (const p of this.particles) {
      const frac = clamp(p.life / p.maxLife, 0, 1);
      const age = 1 - frac;
      if (p.kind === 'drop') {
        if (di >= drops.max) continue;
        let mult = 1;
        if (p.grow) {
          mult = lerp(0.85, p.grow, easeOut3(age));
          if (p.shrink && frac < 0.35) mult *= smoothstep01(frac / 0.35);
        } else if (p.shrink) {
          mult = 0.12 + 0.88 * smoothstep01(frac);
        }
        const s = Math.max(0.003, p.size * mult); _s.set(s, s, s); _q.identity();
        this._write(drops, di++, p.pos, _q, _s, p.ink, p.fill);
      } else if (p.kind === 'stroke') {
        if (si >= strokes.max) continue;
        let len;
        if (p.len > 0) { _d.copy(p.axis); len = p.len; }
        else { const sp = p.vel.length(); if (sp < 1e-4) { _d.set(0, 1, 0); len = p.size; } else { _d.copy(p.vel).divideScalar(sp); len = clamp(sp * p.stretch, p.size * 2, 1.6); } }
        _q.setFromUnitVectors(_up, _d); const w = p.size * (p.shrink ? 0.2 + 0.8 * smoothstep01(frac) : 1); _s.set(w, len, w);
        this._write(strokes, si++, p.pos, _q, _s, p.ink, p.fill);
      }
    }
    drops.mesh.count = di; strokes.mesh.count = si;
    uploadRange(drops.mesh.instanceMatrix, 0, di); uploadRange(drops.mesh.instanceColor, 0, di);
    uploadRange(strokes.mesh.instanceMatrix, 0, si); uploadRange(strokes.mesh.instanceColor, 0, si);
  }
}
