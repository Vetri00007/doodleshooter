// Phase 2 realistic ground & nature layer:
//   - Rolling uneven perimeter terrain (keeps playable castle courtyard [-62,62] completely flat)
//     blending real CC0 Poly Haven grass, dirt, and mossy rock PBR trios (color + normal + roughness).
//   - Real CC0 Poly Haven GLTF mossy rocks (rock_moss_set_01), ferns (fern_02), and shrubs (shrub_02).
//   - Branching deciduous trees (tapered CatmullRom trunks with bark_brown_02 PBR + alpha-cutout
//     leaf-spray cards made from real photographed foliage), with near/far LOD instancing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeInkMaterial, INK, shared } from './render.js';

const TAU = Math.PI * 2;
const FLAT_R = 62;       // inner castle footprint stays 100% flat & untouched
const OUTER_R = 400;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm(x, z) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { v += a * vnoise(x * f, z * f); f *= 2.07; a *= 0.5; }
  return v;
}
function ridged(x, z) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < 3; i++) {
    const n = 1 - Math.abs(vnoise(x * f, z * f) * 2 - 1);
    v += a * n * n; f *= 2.13; a *= 0.5;
  }
  return v;
}

// Smooth heightfield for terrain outside the castle courtyard
export function terrainHeight(x, z) {
  // Rectangular moat channel right outside the voxel apron (keeps [-62,62] courtyard untouched)
  const mb = Math.max(Math.abs(x), Math.abs(z));
  if (mb >= 61.5 && mb <= 76.5) {
    const outerE = Math.min(1, Math.max(0, (mb - 61.5) / 2.2)) * Math.min(1, Math.max(0, (76.5 - mb) / 2.6));
    const sm = outerE * outerE * (3 - 2 * outerE);
    return -0.35 - 1.05 * sm;
  }
  const r = Math.hypot(x, z);
  if (r <= FLAT_R) return -0.35;
  const t = Math.min(1, (r - FLAT_R) / 36);
  const skirt = t * t * (3 - 2 * t);
  const hills = (fbm(x * 0.011 + 3.7, z * 0.011 - 2.1) - 0.35) * 26;
  const roll = Math.max(0, hills) * skirt;
  const mt = Math.min(1, Math.max(0, (r - 125) / 145));
  const mMask = mt * mt * (3 - 2 * mt);
  const ridge = Math.pow(ridged(x * 0.0052 - 1.4, z * 0.0052 + 4.3), 1.4) * 92 * mMask;
  // Slightly dip right behind the outer road/gate exit so sightlines stay natural
  const nearDip = (1 - mMask) * -0.35;
  // Raise the eastern-north hill gently for the distant castle silhouette at (120, -170)
  const dCastle = Math.hypot(x - 120, z + 170);
  const plat = Math.exp(-(dCastle * dCastle) / (34 * 34)) * 22;
  return -0.35 + nearDip + roll + ridge + plat;
}

// Tapered curved tube geometry along a 3D spline with proper cylindrical UVs
function taperedTube(points, r0, r1, segs = 7, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos = [], nrm = [], uv = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  const len = curve.getLength();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    curve.getTangent(t, T).normalize();
    const ref = Math.abs(T.dot(up)) > 0.92 ? new THREE.Vector3(1, 0, 0) : up;
    B.crossVectors(T, ref).normalize();
    N.crossVectors(B, T).normalize();
    const rad = r0 + (r1 - r0) * Math.pow(t, 0.85) * (1 + (t < 0.14 ? (0.14 - t) * 2.2 : 0));
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      tmp.set(0, 0, 0).addScaledVector(N, ca).addScaledVector(B, sa);
      pos.push(p.x + tmp.x * rad, p.y + tmp.y * rad, p.z + tmp.z * rad);
      nrm.push(tmp.x, tmp.y, tmp.z);
      uv.push(j / radial, t * len * 0.45);
    }
  }
  const stride = radial + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j, b = a + stride, c = b + 1, d = a + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Slightly cupped organic leaf-spray card (reads fuller from every viewing angle)
function leafCard(cx, cy, cz, w, h, yaw, pitch, roll) {
  const g = new THREE.PlaneGeometry(w, h, 2, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, -(x * x + y * y) * 0.12 / Math.max(w, 0.5));
  }
  g.computeVertexNormals();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  // Push card normals slightly outward from canopy center for softer lush sunlight wrap
  const n = g.attributes.normal;
  const v = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(n.getX(i), n.getY(i), n.getZ(i));
    out.set(p.getX(i), Math.max(0.2, p.getY(i) - 4.2), p.getZ(i)).normalize();
    v.lerp(out, 0.55).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g.index ? g.toNonIndexed() : g;
}

// Builds both detailed near oak geometry and lightweight far hillside LOD geometry
function buildTreeGeos(seed = 1) {
  const rng = mulberry32(seed);
  const trunks = [], cards = [];
  const h = 4.6 + rng() * 1.1;
  const leanX = (rng() - 0.5) * 0.55, leanZ = (rng() - 0.5) * 0.55;
  trunks.push(taperedTube([
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(leanX * 0.35, h * 0.35, leanZ * 0.35),
    new THREE.Vector3(leanX * 0.8, h * 0.72, leanZ * 0.8),
    new THREE.Vector3(leanX, h, leanZ),
  ], 0.42, 0.16, 7, 7));

  const tips = [new THREE.Vector3(leanX, h + 0.5, leanZ)];
  // 5 primary angled boughs + secondary forks
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + (rng() - 0.5) * 0.45;
    const by = h * (0.48 + (i % 3) * 0.14);
    const blen = 2.0 + rng() * 1.2;
    const sx = leanX * (by / h), sz = leanZ * (by / h);
    const ex = sx + Math.cos(a) * blen, ez = sz + Math.sin(a) * blen, ey = by + 1.4 + rng() * 1.1;
    trunks.push(taperedTube([
      new THREE.Vector3(sx, by, sz),
      new THREE.Vector3((sx + ex) * 0.5 + (rng() - 0.5) * 0.3, by + 0.9, (sz + ez) * 0.5 + (rng() - 0.5) * 0.3),
      new THREE.Vector3(ex, ey, ez),
    ], 0.18, 0.06, 5, 5));
    tips.push(new THREE.Vector3(ex, ey, ez));
    // Secondary branch twig
    const a2 = a + (rng() < 0.5 ? -0.65 : 0.65);
    const mx = (sx + ex) * 0.52, mz = (sz + ez) * 0.52, my = by + 0.85;
    const ex2 = mx + Math.cos(a2) * (1.2 + rng() * 0.5), ez2 = mz + Math.sin(a2) * (1.2 + rng() * 0.5), ey2 = my + 1.0 + rng() * 0.6;
    trunks.push(taperedTube([new THREE.Vector3(mx, my, mz), new THREE.Vector3(ex2, ey2, ez2)], 0.10, 0.04, 3, 4));
    tips.push(new THREE.Vector3(ex2, ey2, ez2));
  }
  // Layered alpha-cutout leaf-spray clusters at every branch tip + crown filler
  for (const tp of tips) {
    const baseYaw = rng() * TAU;
    for (let k = 0; k < 3; k++) {
      const sz = 2.4 + rng() * 1.1;
      cards.push(leafCard(
        tp.x + (rng() - 0.5) * 0.7,
        tp.y + (rng() - 0.35) * 0.7,
        tp.z + (rng() - 0.5) * 0.7,
        sz, sz * 0.94,
        baseYaw + k * 1.05 + (rng() - 0.5) * 0.4,
        (rng() - 0.5) * 1.1,
        (rng() - 0.5) * 0.6,
      ));
    }
  }
  // Crown apex spray
  for (let k = 0; k < 4; k++) {
    const sz = 2.8 + rng() * 0.8;
    cards.push(leafCard(leanX + (rng() - 0.5) * 1.2, h + 1.9 + rng() * 0.8, leanZ + (rng() - 0.5) * 1.2, sz, sz, k * 0.8, (rng() - 0.5) * 0.9, (rng() - 0.5) * 0.4));
  }

  // Lightweight far hillside tree LOD (1 simple trunk + 7 crossed leaf-spray cards)
  const farTrunk = taperedTube([
    new THREE.Vector3(0, -0.4, 0),
    new THREE.Vector3(leanX * 0.6, h * 0.55, leanZ * 0.6),
    new THREE.Vector3(leanX, h * 0.92, leanZ),
  ], 0.45, 0.14, 3, 5);
  const farCards = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU;
    const sz = k < 2 ? 4.6 : 3.9;
    farCards.push(leafCard(
      leanX + (k < 2 ? 0 : Math.cos(a) * 1.35),
      h * 0.95 + (k < 2 ? 1.2 : (k % 2) * 0.7),
      leanZ + (k < 2 ? 0 : Math.sin(a) * 1.35),
      sz, sz * 0.92,
      a + 0.5,
      (k < 2 ? 0.35 : (rng() - 0.5) * 0.9),
      (rng() - 0.5) * 0.35,
    ));
  }

  const normG = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  return {
    nearTrunk: normG(trunks),
    nearLeaves: normG(cards),
    farTrunk: farTrunk.index ? farTrunk.toNonIndexed() : farTrunk,
    farLeaves: normG(farCards),
  };
}

// Custom deferred G-buffer shader for uneven perimeter terrain blending Poly Haven grass, dirt & rock
const terrVert = /* glsl */`
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vNormalV;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const terrFrag = /* glsl */`
precision highp float;
uniform sampler2D tGrassC; uniform sampler2D tGrassN; uniform sampler2D tGrassR;
uniform sampler2D tDirtC;  uniform sampler2D tDirtN;  uniform sampler2D tDirtR;
uniform sampler2D tRockC;  uniform sampler2D tRockN;  uniform sampler2D tRockR;
varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vNormalV;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 nw = normalize(vNormalW);
  float dist = length(vWorld - cameraPosition);
  float slope = 1.0 - clamp(nw.y, 0.0, 1.0);
  float nMacro = vn(vWorld.xz * 0.018) * 0.65 + vn(vWorld.xz * 0.065 + 3.1) * 0.35;
  float nDetail = vn(vWorld.xz * 0.22 - 1.7);

  vec2 uvG = vWorld.xz * 0.14;
  vec2 uvD = vWorld.xz * 0.11;
  // Blend two rock projections on steep hillsides so cliffs don't stretch
  vec2 uvR = abs(nw.x) > abs(nw.z) ? vWorld.zy * 0.075 : vWorld.xy * 0.075;
  uvR = mix(vWorld.xz * 0.085, uvR, smoothstep(0.18, 0.45, slope));

  vec3 gC = texture2D(tGrassC, uvG).rgb * mix(vec3(0.50, 0.74, 0.36), vec3(0.72, 0.88, 0.48), nMacro);
  vec3 dC = texture2D(tDirtC, uvD).rgb * vec3(0.95, 0.89, 0.80);
  vec3 rC = texture2D(tRockC, uvR).rgb * mix(vec3(0.82, 0.80, 0.78), vec3(1.04, 1.00, 0.94), nDetail);

  float dirtW = smoothstep(0.46, 0.72, nMacro + (vWorld.y > 4.0 ? -0.18 : 0.10)) * (1.0 - smoothstep(0.18, 0.38, slope));
  float rockW = clamp(smoothstep(0.14, 0.34, slope) + smoothstep(28.0, 58.0, vWorld.y) * 0.65, 0.0, 1.0);

  vec3 c = mix(gC, dC, dirtW * 0.65);
  c = mix(c, rC, rockW);
  // Subtle meadow patch variation breaking up large hillside repetition
  c *= 0.88 + 0.24 * vn(vWorld.xz * 0.009 + 7.4);
  // Damp mud bank strictly around the moat waterline + crisp high-altitude snow-dusted mountain peaks
  float mb = max(abs(vWorld.x), abs(vWorld.z));
  float moatBand = smoothstep(59.8, 62.5, mb) * (1.0 - smoothstep(75.5, 79.0, mb));
  float bankWet = (1.0 - smoothstep(-0.35, 0.35, vWorld.y)) * moatBand;
  c = mix(c, dC * vec3(0.46, 0.42, 0.38), bankWet * 0.72);
  float snowW = smoothstep(42.0, 68.0, vWorld.y + nDetail * 10.0) * smoothstep(0.32, 0.78, nw.y);
  c = mix(c, vec3(0.86, 0.90, 0.96), snowW * 0.82);

  float rough = mix(texture2D(tGrassR, uvG).r, texture2D(tDirtR, uvD).r, dirtW * 0.65);
  rough = mix(rough, texture2D(tRockR, uvR).r, rockW);
  rough = mix(rough, 0.28, bankWet * 0.65);

  float nFade = 1.0 - smoothstep(60.0, 240.0, dist);
  vec3 gn = texture2D(tGrassN, uvG).xyz * 2.0 - 1.0;
  vec3 dn = texture2D(tDirtN, uvD).xyz * 2.0 - 1.0;
  vec3 rn = texture2D(tRockN, uvR).xyz * 2.0 - 1.0;
  vec3 tn = mix(mix(gn, dn, dirtW * 0.65), rn, rockW);
  vec3 wn2 = normalize(nw + vec3(tn.x, 0.0, tn.y) * 0.55 * nFade);
  vec3 n = normalize((viewMatrix * vec4(wn2, 0.0)).xyz);
  if (!gl_FrontFacing) n = -n;
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  vec3 b = floor(clamp(c, 0.0, 1.0) * 255.0 + 0.5);
  float ink = -(1.0 + b.r * 65536.0 + b.g * 256.0 + b.b);
  gl_FragColor = vec4(1.0 + clamp(rough, 0.08, 0.99) * 0.45, ink, e.x, e.y);
}`;

function prepareGltfTex(tex, isColor = false) {
  if (!tex) return null;
  tex.colorSpace = THREE.NoColorSpace; // InkRenderer expects raw sRGB bytes in ink channel
  tex.anisotropy = isColor ? 4 : 2;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function centerBottom(geo) {
  const g = geo.clone();
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const cx = (bb.min.x + bb.max.x) * 0.5, cz = (bb.min.z + bb.max.z) * 0.5;
  g.translate(-cx, -bb.min.y, -cz);
  g.computeVertexNormals();
  return g;
}

const COUNTS = {
  low:      { rocks: 14, trees: 32, ferns: 24, shrubs: 0  },
  balanced: { rocks: 28, trees: 58, ferns: 48, shrubs: 14 },
  high:     { rocks: 44, trees: 86, ferns: 76, shrubs: 24 },
};

export class Nature {
  constructor(scene, level, preset = 'balanced') {
    this.scene = scene;
    this.level = level;
    this.preset = COUNTS[preset] ? preset : 'balanced';
    this.ready = false;
    this.group = new THREE.Group();
    this.group.name = 'nature_p2';
    this.scene.add(this.group);
    this._pools = {};
    this._max = {};
    this.stats = { terrainTris: 0, rocks: 0, trees: 0, ferns: 0, shrubs: 0, gltfLoaded: [] };
    this._isCastle = !level?.arena && level?.name !== 'The Desk';
    if (this._isCastle) this._loadAll().catch((e) => console.warn('Nature load error', e));
  }

  async _loadTex(url, rep = true) {
    const t = await new THREE.TextureLoader().loadAsync(url);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }

  async _loadAll() {
    const tl = new GLTFLoader();
    const [
      grassC, grassN, grassR,
      dirtC, dirtN, dirtR,
      rockC, rockN, rockR,
      barkC, barkN, barkR,
      leafTex,
      rockGltf, fernGltf, shrubGltf,
    ] = await Promise.all([
      this._loadTex('./assets/mat_p2/grass_color.jpg'),
      this._loadTex('./assets/mat_p2/grass_normal.jpg'),
      this._loadTex('./assets/mat_p2/grass_rough.jpg'),
      this._loadTex('./assets/mat_p2/dirt_color.jpg'),
      this._loadTex('./assets/mat_p2/dirt_normal.jpg'),
      this._loadTex('./assets/mat_p2/dirt_rough.jpg'),
      this._loadTex('./assets/mat_p2/rock_terrain_color.jpg'),
      this._loadTex('./assets/mat_p2/rock_terrain_normal.jpg'),
      this._loadTex('./assets/mat_p2/rock_terrain_rough.jpg'),
      this._loadTex('./assets/mat_p2/bark_color.jpg'),
      this._loadTex('./assets/mat_p2/bark_normal.jpg'),
      this._loadTex('./assets/mat_p2/bark_rough.jpg'),
      this._loadTex('./assets/mat_p2/tree_leaves_rgba.webp', false),
      tl.loadAsync('./assets/models/rock_moss_set_01/rock_moss_set_01.gltf').catch((e) => { console.warn('rock GLTF failed', e); return null; }),
      tl.loadAsync('./assets/models/fern_02/fern_02.gltf').catch((e) => { console.warn('fern GLTF failed', e); return null; }),
      tl.loadAsync('./assets/models/shrub_02/shrub_02.gltf').catch((e) => { console.warn('shrub GLTF failed', e); return null; }),
    ]);

    this._buildTerrain({ grassC, grassN, grassR, dirtC, dirtN, dirtR, rockC, rockN, rockR });
    this._buildTrees(barkC, barkN, barkR, leafTex);
    if (rockGltf) { this.stats.gltfLoaded.push('rock_moss_set_01'); this._buildRocks(rockGltf); }
    if (fernGltf) { this.stats.gltfLoaded.push('fern_02'); this._buildFerns(fernGltf); }
    if (shrubGltf) { this.stats.gltfLoaded.push('shrub_02'); this._buildShrubs(shrubGltf); }

    this.setQuality(this.preset);
    this.ready = true;
  }

  _buildTerrain(tx) {
    const segA = 112, segR = 40;
    const pos = [], idx = [];
    for (let ir = 0; ir <= segR; ir++) {
      const fr = ir / segR;
      const r = FLAT_R + (OUTER_R - FLAT_R) * Math.pow(fr, 1.38);
      for (let ia = 0; ia <= segA; ia++) {
        const a = (ia / segA) * TAU;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        pos.push(x, terrainHeight(x, z), z);
      }
    }
    const stride = segA + 1;
    for (let ir = 0; ir < segR; ir++) {
      for (let ia = 0; ia < segA; ia++) {
        const a = ir * stride + ia, b = a + stride, c = b + 1, d = a + 1;
        idx.push(a, d, b, d, c, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.stats.terrainTris = idx.length / 3;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tGrassC: { value: tx.grassC }, tGrassN: { value: tx.grassN }, tGrassR: { value: tx.grassR },
        tDirtC: { value: tx.dirtC },   tDirtN: { value: tx.dirtN },   tDirtR: { value: tx.dirtR },
        tRockC: { value: tx.rockC },   tRockN: { value: tx.rockN },   tRockR: { value: tx.rockR },
      },
      vertexShader: terrVert,
      fragmentShader: terrFrag,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.noShadow = true; // outer hillside ring stays crisp & avoids shadow frustum waste
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);

    // Seat a far castle keep silhouette cleanly on the raised north-east ridge
    const ky = terrainHeight(120, -170) - 2.0;
    const stoneMat = makeInkMaterial({ ink: INK.BLUE, noCut: true });
    const roofMat = makeInkMaterial({ ink: INK.RED, noCut: true });
    const keepG = new THREE.Group();
    keepG.position.set(120, ky, -170);
    for (const dx of [-12, 0, 12]) {
      const h = dx ? 24 : 32;
      const t = new THREE.Mesh(new THREE.BoxGeometry(6.5, h, 6.5), stoneMat);
      t.position.set(dx, h * 0.5, 0);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(5.0, 9.0, 8), roofMat);
      rf.position.set(dx, h + 4.5, 0);
      t.userData.noShadow = true; rf.userData.noShadow = true;
      keepG.add(t, rf);
    }
    keepG.userData.noShadow = true;
    this.group.add(keepG);
  }

  _buildTrees(barkC, barkN, barkR, leafTex) {
    const barkMat = makeInkMaterial({ albedo: barkC, normalMap: barkN, roughnessMap: barkR, shirtTint: false, noCut: true, normStr: 0.95 });
    const leafMat = makeInkMaterial({ albedo: leafTex, shirtTint: false, noCut: true, alphaCut: 0.36, side: THREE.DoubleSide });
    const varA = buildTreeGeos(101);
    const varB = buildTreeGeos(207);

    // 4 near courtyard hero trees replacing the old blocky voxel sphere blobs
    const nearSpots = [[-46, 46, 1.05], [46, 30, 0.98], [-22, -6, 0.92], [28, 46, 0.88]];
    nearSpots.forEach(([x, z, s], i) => {
      const g = i % 2 === 0 ? varA : varB;
      const tr = new THREE.Mesh(g.nearTrunk, barkMat);
      const lf = new THREE.Mesh(g.nearLeaves, leafMat);
      tr.position.set(x, 0, z); tr.rotation.y = i * 1.65; tr.scale.setScalar(s);
      lf.position.set(x, 0, z); lf.rotation.y = i * 1.65; lf.scale.setScalar(s);
      tr.userData.staticShadow = true;
      lf.userData.noShadow = true;
      tr.updateMatrix(); lf.updateMatrix();
      tr.matrixAutoUpdate = false; lf.matrixAutoUpdate = false;
      this.group.add(tr, lf);
    });

    // Instanced forest copses on the rolling perimeter hills (far LOD)
    const maxTrees = COUNTS.high.trees;
    const trInst = new THREE.InstancedMesh(varA.farTrunk, barkMat, maxTrees);
    const lfInst = new THREE.InstancedMesh(varA.farLeaves, leafMat, maxTrees);
    const rng = mulberry32(31337), d = new THREE.Object3D();
    for (let i = 0; i < maxTrees; i++) {
      const a = i * 2.39996 + (rng() - 0.5) * 0.25;
      const r = 74 + Math.sqrt(rng()) * 175;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - 120, z + 170) < 28) { d.scale.setScalar(0); } // clear far castle ridge
      else {
        const y = terrainHeight(x, z);
        const sc = 1.6 + rng() * 1.45;
        d.position.set(x, y - 0.2, z);
        d.rotation.set((rng() - 0.5) * 0.08, rng() * TAU, (rng() - 0.5) * 0.08);
        d.scale.set(sc, sc * (0.9 + rng() * 0.3), sc);
      }
      d.updateMatrix();
      trInst.setMatrixAt(i, d.matrix);
      lfInst.setMatrixAt(i, d.matrix);
    }
    trInst.instanceMatrix.needsUpdate = true;
    lfInst.instanceMatrix.needsUpdate = true;
    trInst.userData.noShadow = true; lfInst.userData.noShadow = true;
    trInst.frustumCulled = false; lfInst.frustumCulled = false;
    this.group.add(trInst, lfInst);
    this._pools.trees = [trInst, lfInst];
    this._max.trees = maxTrees;
  }

  _extractPart(gltf, nameSub) {
    let found = null;
    gltf.scene.traverse((o) => { if (!found && o.isMesh && (!nameSub || o.name.includes(nameSub))) found = o; });
    if (!found) return null;
    const m = found.material;
    const mat = makeInkMaterial({
      albedo: prepareGltfTex(m.map, true),
      normalMap: prepareGltfTex(m.normalMap, false),
      roughnessMap: prepareGltfTex(m.roughnessMap, false),
      shirtTint: false,
      noCut: true,
      alphaCut: m.alphaMode === 'MASK' || (m.alphaTest && m.alphaTest > 0) ? 0.42 : 0,
      normStr: 0.9,
      side: THREE.DoubleSide,
    });
    return { geo: centerBottom(found.geometry), mat };
  }

  _buildRocks(gltf) {
    const rA = this._extractPart(gltf, 'rock03'); // 5,000 tris mossy boulder
    const rB = this._extractPart(gltf, 'rock06'); // 8,994 tris flat mossy rock
    if (!rA) return;
    const maxR = COUNTS.high.rocks;
    const nA = Math.ceil(maxR * 0.65), nB = maxR - nA;
    const imA = new THREE.InstancedMesh(rA.geo, rA.mat, nA);
    const imB = rB ? new THREE.InstancedMesh(rB.geo, rB.mat, nB) : null;
    const rng = mulberry32(4242), d = new THREE.Object3D();

    // Subtle non-blocking mossy accent boulders tucked along outer courtyard walls & perimeter slopes
    const courtyardAccents = [
      [-24.6, -4.4, 0.95], [-19.8, -8.2, 0.68],
      [-54, -22, 1.35], [52, -30, 1.2], [-50, 38, 1.4], [52, 34, 1.15],
      [-34, 52, 0.95], [34, 52, 1.0], [-14, 50, 0.85], [16, 51, 0.9],
    ];
    let iA = 0, iB = 0;
    const place = (x, y, z, s, sink = 0.25) => {
      const useB = imB && iB < nB && ((iA + iB) % 3 === 1);
      d.position.set(x, y - sink * s, z);
      d.rotation.set((rng() - 0.5) * 0.22, rng() * TAU, (rng() - 0.5) * 0.22);
      d.scale.set(s * (0.9 + rng() * 0.28), s * (0.72 + rng() * 0.35), s * (0.9 + rng() * 0.28));
      d.updateMatrix();
      if (useB) imB.setMatrixAt(iB++, d.matrix);
      else if (iA < nA) imA.setMatrixAt(iA++, d.matrix);
    };
    for (const [x, z, s] of courtyardAccents) place(x, 0, z, s, 0.14);
    while (iA + iB < maxR) {
      const a = rng() * TAU, r = 68 + Math.sqrt(rng()) * 140;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      place(x, terrainHeight(x, z), z, 2.2 + rng() * 4.5, 0.32);
    }
    for (const im of imB ? [imA, imB] : [imA]) {
      im.instanceMatrix.needsUpdate = true;
      im.userData.noShadow = true; // perimeter boulders receive full shadows; saves static shadow redraw cost
      im.frustumCulled = false;
      this.group.add(im);
    }
    this._pools.rocks = imB ? [imA, imB] : [imA];
    this._max.rocks = maxR;
  }

  _buildFerns(gltf) {
    const f = this._extractPart(gltf, 'fern_02_a'); // 784 tris real photoscanned fern
    if (!f) return;
    // Enable alpha cutout explicitly since our WebP merged the Poly Haven alpha channel
    f.mat.uniforms.uAlphaCut.value = 0.42;
    const maxF = COUNTS.high.ferns;
    const im = new THREE.InstancedMesh(f.geo, f.mat, maxF);
    const rng = mulberry32(9001), d = new THREE.Object3D();
    const anchors = [
      [-46, 46], [46, 30], [-22, -6], [28, 46],   // around the 4 courtyard trees
      [-50, -18], [50, -24], [-42, 16], [42, 16], // hugging side courtyard walls
      [-26, 48], [26, 48], [-12, 34], [12, 34],   // flanking edges away from center path
    ];
    for (let i = 0; i < maxF; i++) {
      const [ax, az] = anchors[i % anchors.length];
      const a = rng() * TAU, rr = 1.4 + rng() * 4.2;
      const x = ax + Math.cos(a) * rr, z = az + Math.sin(a) * rr;
      const sc = 1.35 + rng() * 0.85;
      d.position.set(x, -0.04, z);
      d.rotation.set((rng() - 0.5) * 0.14, rng() * TAU, (rng() - 0.5) * 0.14);
      d.scale.setScalar(sc);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.userData.noShadow = true;
    im.frustumCulled = false;
    this.group.add(im);
    this._pools.ferns = [im];
    this._max.ferns = maxF;
  }

  _buildShrubs(gltf) {
    const s = this._extractPart(gltf, 'shrub_02_b'); // 5,242 tris real photoscanned shrub
    if (!s) return;
    s.mat.uniforms.uAlphaCut.value = 0.42;
    const maxS = COUNTS.high.shrubs;
    const im = new THREE.InstancedMesh(s.geo, s.mat, maxS);
    const rng = mulberry32(7331), d = new THREE.Object3D();
    const spots = [
      [-48, 42], [-42, 48], [43, 28], [49, 32], [-25, -9], [31, 44],
      [-54, 14], [54, 10], [-52, -32], [52, -34], [-36, 52], [36, 52],
    ];
    for (let i = 0; i < maxS; i++) {
      let x, z, y = 0;
      if (i < spots.length) {
        [x, z] = spots[i];
      } else {
        const a = rng() * TAU, r = 67 + rng() * 24;
        x = Math.cos(a) * r; z = Math.sin(a) * r; y = terrainHeight(x, z);
      }
      const sc = 0.9 + rng() * 0.65;
      d.position.set(x, y - 0.08, z);
      d.rotation.set(0, rng() * TAU, 0);
      d.scale.setScalar(sc);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.userData.noShadow = true;
    im.frustumCulled = false;
    this.group.add(im);
    this._pools.shrubs = [im];
    this._max.shrubs = maxS;
  }

  setQuality(preset = 'balanced') {
    const p = COUNTS[preset] ? preset : 'balanced';
    this.preset = p;
    const c = COUNTS[p];
    for (const k of ['trees', 'rocks', 'ferns', 'shrubs']) {
      const pool = this._pools[k];
      if (!pool) continue;
      if (k === 'rocks' && pool.length === 2) {
        const nA = Math.min(pool[0].instanceMatrix.count, Math.ceil(c.rocks * 0.65));
        const nB = Math.min(pool[1].instanceMatrix.count, c.rocks - nA);
        pool[0].count = nA; pool[1].count = nB;
        pool[0].visible = nA > 0; pool[1].visible = nB > 0;
        this.stats.rocks = nA + nB;
      } else {
        for (const im of pool) {
          const cnt = Math.min(im.instanceMatrix.count, c[k]);
          im.count = cnt;
          im.visible = cnt > 0;
        }
        this.stats[k] = c[k];
      }
    }
  }
}
