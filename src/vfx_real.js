// Forward photographic soft-particle VFX & shockwave renderer.
// Draws AFTER InkRenderer's deferred composite pass directly onto rtColor using the G-buffer
// depth texture for real depth-occlusion testing and soft wall/ground intersection fading.
// Supports up to 2,200+ instanced billboards in just 3 GPU draw calls for locked mobile FPS:
//   1. Additive photographic fireballs, muzzle flares, sparks & plasma blooms (explosion.webp / muzzle.webp)
//   2. Lit billowing volumetric smoke & dust plumes (smoke.webp) with explosion under-lighting & Shrine glow
//   3. Expanding ground/oriented supersonic shockwave condensation rings (shockwave.webp)
import * as THREE from 'three';
import { rand, clamp } from './util.js';

const MAX_FIRE = 1400;
const MAX_SMOKE = 900;
const MAX_RING = 180;

const softVert = /* glsl */`
attribute vec3 aPos;
attribute vec4 aData;   // x: size, y: rot, z: lifeK (0..1), w: stretch (0 = billboard, >0 = velocity aspect)
attribute vec4 aCol;    // rgb: HDR tint, a: opacity
attribute vec3 aDir;    // axis direction when stretched, or normal when ring
uniform float uMode;    // 0: camera billboard, 1: oriented ground/normal ring
varying vec2 vUv;
varying vec4 vCol;
varying float vK;
varying float vLinZ;
void main() {
  vUv = uv;
  vCol = aCol;
  vK = aData.z;
  vec3 worldPos;
  if (uMode < 0.5) {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float cs = cos(aData.y), sn = sin(aData.y);
    vec2 lp = position.xy * aData.x;
    if (aData.w > 0.01) {
      vec3 ax = normalize(aDir);
      vec3 camDir = normalize(cameraPosition - aPos);
      vec3 side = cross(camDir, ax);
      float sl = length(side);
      side = sl > 1e-4 ? side / sl : right;
      worldPos = aPos + side * lp.x + ax * (lp.y * (1.0 + aData.w));
    } else {
      vec3 rx = right * cs - up * sn;
      vec3 uy = right * sn + up * cs;
      worldPos = aPos + rx * lp.x + uy * lp.y;
    }
  } else {
    vec3 n = normalize(aDir);
    vec3 ref = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 t = normalize(cross(ref, n));
    vec3 b = cross(n, t);
    float cs = cos(aData.y), sn = sin(aData.y);
    vec2 lp = position.xy * aData.x;
    worldPos = aPos + (t * cs - b * sn) * lp.x + (t * sn + b * cs) * lp.y;
  }
  vec4 mv = viewMatrix * vec4(worldPos, 1.0);
  vLinZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const softFrag = /* glsl */`
precision highp float;
uniform sampler2D tTex;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uNear;
uniform float uFar;
uniform float uSoft;
uniform float uSmoke;
uniform float uAdditive;
uniform float uDom;
varying vec2 vUv;
varying vec4 vCol;
varying float vK;
varying float vLinZ;
float linDepth(float z) {
  float zn = z * 2.0 - 1.0;
  return 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear));
}
void main() {
  vec2 suv = gl_FragCoord.xy / uRes;
  float sd = linDepth(texture2D(tDepth, suv).x);
  if (vLinZ > sd + 0.08) discard;
  float soft = smoothstep(0.0, uSoft, sd - vLinZ);
  vec4 tex = texture2D(tTex, vUv);
  if (uAdditive > 0.5) {
    float lum = max(tex.r, max(tex.g, tex.b));
    if (lum < 0.015) discard;
    // Blackbody heat ramp: hot white-yellow core early -> roaring orange -> deep crimson ember
    vec3 blackbody = mix(vec3(1.25, 1.12, 0.92), vec3(1.0, 0.52, 0.16), smoothstep(0.0, 0.55, vK));
    blackbody = mix(blackbody, vec3(0.55, 0.12, 0.06), smoothstep(0.55, 1.0, vK));
    vec3 col = tex.rgb * vCol.rgb * mix(vec3(1.0), blackbody, 0.55 * step(0.1, uSmoke < 0.5 ? 1.0 : 0.0));
    float a = tex.a * vCol.a * soft;
    gl_FragColor = vec4(col, a);
  } else {
    float a = tex.a * vCol.a * soft;
    if (a < 0.012) discard;
    vec3 col = tex.rgb * vCol.rgb;
    if (uSmoke > 0.5) {
      // Warm sun bounce + crimson Shrine sky under-illumination on smoke plumes
      vec3 domUnder = vec3(0.42, 0.04, 0.06) * uDom;
      col += domUnder * (1.0 - vUv.y) * 0.85;
    }
    gl_FragColor = vec4(col, a);
  }
}`;

function makeInstancedPool(scene, tex, max, opts = {}) {
  const base = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.attributes.position = base.attributes.position;
  g.attributes.uv = base.attributes.uv;
  const aPos = new Float32Array(max * 3);
  const aData = new Float32Array(max * 4);
  const aCol = new Float32Array(max * 4);
  const aDir = new Float32Array(max * 3);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aData', new THREE.InstancedBufferAttribute(aData, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(aCol, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aDir', new THREE.InstancedBufferAttribute(aDir, 3).setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tTex: { value: tex },
      tDepth: { value: null },
      uRes: { value: new THREE.Vector2(2, 2) },
      uNear: { value: 0.15 },
      uFar: { value: 420 },
      uSoft: { value: opts.soft ?? 1.2 },
      uSmoke: { value: opts.smoke ? 1.0 : 0.0 },
      uAdditive: { value: opts.additive ? 1.0 : 0.0 },
      uMode: { value: opts.mode ?? 0.0 },
      uDom: { value: 0.0 },
    },
    vertexShader: softVert,
    fragmentShader: softFrag,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = opts.order ?? 10;
  scene.add(mesh);
  return { mesh, g, mat, max, aPos, aData, aCol, aDir, items: [] };
}

function makeFallbackTex(kind) {
  if (typeof document === 'undefined') return new THREE.DataTexture(new Uint8Array([255, 180, 80, 255]), 1, 1);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  if (kind === 'smoke') {
    g.addColorStop(0, 'rgba(180,180,180,0.8)');
    g.addColorStop(0.55, 'rgba(110,110,110,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (kind === 'ring') {
    g.addColorStop(0.5, 'rgba(0,0,0,0)');
    g.addColorStop(0.75, 'rgba(255,210,140,0.9)');
    g.addColorStop(0.95, 'rgba(0,0,0,0)');
  } else {
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.35, 'rgba(255,140,40,0.85)');
    g.addColorStop(0.75, 'rgba(180,30,10,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RealVFX {
  constructor(renderer) {
    this.R = renderer;
    this.scene = new THREE.Scene();
    this.ready = false;
    this._fireTex = makeFallbackTex('fire');
    this._smokeTex = makeFallbackTex('smoke');
    this._muzzleTex = makeFallbackTex('fire');
    this._ringTex = makeFallbackTex('ring');

    this.fire = makeInstancedPool(this.scene, this._fireTex, MAX_FIRE, { additive: true, soft: 1.15, order: 12 });
    this.muzzles = makeInstancedPool(this.scene, this._muzzleTex, 260, { additive: true, soft: 0.45, order: 14 });
    this.smoke = makeInstancedPool(this.scene, this._smokeTex, MAX_SMOKE, { additive: false, smoke: true, soft: 1.85, order: 8 });
    this.rings = makeInstancedPool(this.scene, this._ringTex, MAX_RING, { additive: true, mode: 1.0, soft: 0.85, order: 11 });

    this._loadTextures();
  }

  _loadTextures() {
    if (typeof Image === 'undefined') return;
    const tl = new THREE.TextureLoader();
    const bind = (url, pool, fallbackKey) => {
      tl.load(url, (t) => {
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.anisotropy = 4;
        pool.mat.uniforms.tTex.value = t;
        this[fallbackKey] = t;
        this.ready = true;
      }, undefined, () => {});
    };
    bind('./assets/vfx/explosion.webp', this.fire, '_fireTex');
    bind('./assets/vfx/muzzle.webp', this.muzzles, '_muzzleTex');
    bind('./assets/vfx/smoke.webp', this.smoke, '_smokeTex');
    bind('./assets/vfx/shockwave.webp', this.rings, '_ringTex');
  }

  _push(pool, p) {
    if (pool.items.length >= pool.max) pool.items.shift();
    pool.items.push(p);
  }

  fireball(pos, size = 2.6, life = 0.55, opts = {}) {
    this._push(this.fire, {
      x: pos.x, y: pos.y, z: pos.z,
      vx: opts.vx ?? rand(-0.6, 0.6), vy: opts.vy ?? rand(1.1, 3.2), vz: opts.vz ?? rand(-0.6, 0.6),
      s0: size * (opts.s0 ?? 0.42), s1: size * (opts.s1 ?? 1.48),
      rot: rand(0, Math.PI * 2), spin: rand(-0.9, 0.9),
      r: opts.r ?? 2.0, g: opts.g ?? 1.35, b: opts.b ?? 0.72,
      a: opts.a ?? 1.0, t: 0, dur: life, drag: opts.drag ?? 1.8, stretch: opts.stretch ?? 0,
      dx: 0, dy: 1, dz: 0,
    });
  }

  smokePlume(pos, size = 2.8, life = 1.9, opts = {}) {
    const shade = opts.shade ?? rand(0.22, 0.42);
    this._push(this.smoke, {
      x: pos.x, y: pos.y, z: pos.z,
      vx: opts.vx ?? rand(-1.1, 1.1), vy: opts.vy ?? rand(1.8, 4.4), vz: opts.vz ?? rand(-1.1, 1.1),
      s0: size * (opts.s0 ?? 0.45), s1: size * (opts.s1 ?? 1.75),
      rot: rand(0, Math.PI * 2), spin: rand(-0.45, 0.45),
      r: (opts.r ?? shade), g: (opts.g ?? shade * 0.96), b: (opts.b ?? shade * 0.94),
      a: opts.a ?? 0.78, t: 0, dur: life, drag: opts.drag ?? 1.35, stretch: 0,
      dx: 0, dy: 1, dz: 0,
    });
  }

  flash(pos, size = 1.5, life = 0.08, col = [2.6, 1.9, 0.9], dir = null, stretch = 0) {
    this._push(this.muzzles, {
      x: pos.x, y: pos.y, z: pos.z,
      vx: 0, vy: 0, vz: 0,
      s0: size * 0.85, s1: size * 1.15,
      rot: rand(0, Math.PI * 2), spin: 0,
      r: col[0], g: col[1], b: col[2],
      a: 1.0, t: 0, dur: life, drag: 0, stretch,
      dx: dir ? dir.x : 0, dy: dir ? dir.y : 1, dz: dir ? dir.z : 0,
    });
  }

  shockRing(pos, size = 8.0, life = 0.48, normal = null, col = [1.85, 1.42, 0.88]) {
    this._push(this.rings, {
      x: pos.x, y: pos.y + 0.14, z: pos.z,
      vx: 0, vy: 0, vz: 0,
      s0: size * 0.12, s1: size,
      rot: rand(0, Math.PI * 2), spin: 0.35,
      r: col[0], g: col[1], b: col[2],
      a: 0.92, t: 0, dur: life, drag: 0, stretch: 0,
      dx: normal ? normal.x : 0, dy: normal ? normal.y : 1, dz: normal ? normal.z : 0,
    });
  }

  explosion(pos, radius = 4.5, heavy = true) {
    const k = radius / 4.5;
    // Blinding initial flash flare
    this.flash(pos, 2.5 * k, heavy ? 0.12 : 0.08, heavy ? [3.2, 2.2, 1.1] : [2.4, 1.6, 0.8]);
    // Core multi-layered photographic fireball plumes
    const nf = heavy ? 4 : 2;
    for (let i = 0; i < nf; i++) {
      const p = { x: pos.x + rand(-0.6, 0.6) * k, y: pos.y + rand(0.2, 1.2) * k, z: pos.z + rand(-0.6, 0.6) * k };
      this.fireball(p, (heavy ? 3.2 : 2.3) * k * rand(0.82, 1.2), heavy ? rand(0.42, 0.72) : rand(0.28, 0.48), {
        vy: rand(1.4, 4.2) * k,
        r: i === 0 ? 2.4 : 1.9, g: i === 0 ? 1.7 : 1.05, b: i === 0 ? 1.05 : 0.42,
      });
    }
    // Expanding volumetric smoke column
    const ns = heavy ? 5 : 2;
    for (let i = 0; i < ns; i++) {
      const p = { x: pos.x + rand(-1.0, 1.0) * k, y: pos.y + rand(0.4, 1.8) * k, z: pos.z + rand(-1.0, 1.0) * k };
      this.smokePlume(p, (heavy ? 3.6 : 2.6) * k * rand(0.85, 1.25), heavy ? rand(1.6, 2.7) : rand(0.95, 1.65), {
        vy: rand(2.2, 5.2) * k,
        shade: rand(0.18, 0.36),
        a: heavy ? 0.82 : 0.68,
      });
    }
    // Ground condensation shockwave ring
    this.shockRing(pos, (heavy ? 9.5 : 5.8) * k, heavy ? 0.56 : 0.36);
  }

  // Ultra-fast lightweight missile detonation for 100x Domain missile rain
  miniBlast(pos, scale = 1.0, smoke = false) {
    this.fireball(pos, 2.25 * scale, rand(0.26, 0.45), {
      vy: rand(1.1, 3.2) * scale,
      r: 2.35, g: rand(0.88, 1.48), b: rand(0.32, 0.65),
      s0: 0.36, s1: 1.42,
    });
    if (smoke) {
      this.smokePlume(pos, 2.7 * scale, rand(1.0, 1.65), {
        vy: rand(2.2, 4.5) * scale, shade: rand(0.09, 0.19), a: 0.72,
      });
    }
  }

  clear() {
    for (const p of [this.fire, this.muzzles, this.smoke, this.rings]) {
      p.items.length = 0;
      p.g.instanceCount = 0;
    }
  }

  _updatePool(pool, dt, isRing = false) {
    const items = pool.items;
    let n = 0;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      p.t += dt;
      if (p.t >= p.dur) continue;
      if (p.drag > 0) {
        const d = Math.max(0, 1 - p.drag * dt);
        p.vx *= d; p.vy *= d; p.vz *= d;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.spin * dt;
      items[n++] = p;
    }
    items.length = n;
    for (let i = 0; i < n; i++) {
      const p = items[i];
      const k = clamp(p.t / p.dur, 0, 1);
      const easeOut = 1 - Math.pow(1 - k, 3);
      const size = p.s0 + (p.s1 - p.s0) * easeOut;
      const alpha = isRing
        ? p.a * Math.pow(1 - k, 1.45)
        : (k < 0.14 ? k / 0.14 : 1) * Math.pow(1 - k, pool === this.smoke ? 1.15 : 1.55) * p.a;
      const i3 = i * 3, i4 = i * 4;
      pool.aPos[i3] = p.x; pool.aPos[i3 + 1] = p.y; pool.aPos[i3 + 2] = p.z;
      pool.aData[i4] = size; pool.aData[i4 + 1] = p.rot; pool.aData[i4 + 2] = k; pool.aData[i4 + 3] = p.stretch;
      pool.aCol[i4] = p.r; pool.aCol[i4 + 1] = p.g; pool.aCol[i4 + 2] = p.b; pool.aCol[i4 + 3] = alpha;
      pool.aDir[i3] = p.dx; pool.aDir[i3 + 1] = p.dy; pool.aDir[i3 + 2] = p.dz;
    }
    pool.g.instanceCount = n;
    if (n > 0) {
      pool.g.attributes.aPos.needsUpdate = true;
      pool.g.attributes.aData.needsUpdate = true;
      pool.g.attributes.aCol.needsUpdate = true;
      pool.g.attributes.aDir.needsUpdate = true;
    }
  }

  update(dt) {
    this._updatePool(this.smoke, dt, false);
    this._updatePool(this.fire, dt, false);
    this._updatePool(this.muzzles, dt, false);
    this._updatePool(this.rings, dt, true);
  }

  render(camera, target, depthTex, rw, rh, domAmt = 0) {
    const pools = [this.smoke, this.rings, this.fire, this.muzzles];
    let any = false;
    for (const p of pools) {
      if (p.g.instanceCount > 0) any = true;
      const u = p.mat.uniforms;
      u.tDepth.value = depthTex;
      u.uRes.value.set(rw, rh);
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;
      u.uDom.value = domAmt;
    }
    if (!any) return;
    this.R.renderer.setRenderTarget(target);
    this.R.renderer.render(this.scene, camera);
  }
}
