// Procedural offline CanvasTexture PBR-style kit (albedo + tangent-space normal maps)
// for weapons, player hands/sleeves, characters, armor, and Malevolent Shrine architecture.
// Generated once on demand and cached in memory with zero network dependencies.
import * as THREE from 'three';

function hash(x, y, s = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function makeNormalFromHeight(height, size, strength = 2.2) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      d[o] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      d[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      d[o + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeCanvasTex(cv, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildPair(size, drawFn, strength = 2.0, rx = 1, ry = 1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const height = new Float32Array(size * size);
  height.fill(0.5);
  drawFn(ctx, height, size);
  return {
    albedo: makeCanvasTex(cv, rx, ry),
    normal: makeNormalFromHeight(height, size, strength),
  };
}

function addH(h, size, x, y, val) {
  const ix = ((x | 0) + size) % size;
  const iy = ((y | 0) + size) % size;
  h[iy * size + ix] = Math.max(0, Math.min(1, h[iy * size + ix] + val));
}

function stampRivet(ctx, h, size, cx, cy, r = 3.2) {
  const g = ctx.createRadialGradient(cx - 1, cy - 1, 0.4, cx, cy, r);
  g.addColorStop(0, '#cfd6df');
  g.addColorStop(0.55, '#6a727e');
  g.addColorStop(1, '#262b33');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const dist = Math.hypot(dx, dy);
    if (dist <= r) addH(h, size, cx + dx, cy + dy, (1 - dist / r) * 0.35);
    else if (dist <= r + 1.2) addH(h, size, cx + dx, cy + dy, -0.22);
  }
}

const _cache = {};

export function getTextures() {
  if (_cache.ready) return _cache;
  if (typeof document === 'undefined') return null;

  // 1. Brushed Titanium Pod (Stark Jericho Missile Launcher & Warheads)
  _cache.titaniumPod = buildPair(256, (ctx, h, S) => {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#626973'); bg.addColorStop(0.5, '#7c848f'); bg.addColorStop(1, '#4c525b');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
    // Brushed directional grain + subtle oil/scorch streaks
    for (let y = 0; y < S; y++) {
      const a = 0.04 + hash(y, 1, 11) * 0.08;
      ctx.fillStyle = hash(y, 2, 13) > 0.5 ? `rgba(220,230,240,${a})` : `rgba(30,34,40,${a})`;
      ctx.fillRect(0, y, S, 1);
      for (let x = 0; x < S; x += 2) addH(h, S, x, y, (hash(y, x >> 3, 21) - 0.5) * 0.04);
    }
    // Panel seams (hatch grid)
    ctx.strokeStyle = '#1f2329'; ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, S - 16, S - 16);
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(S, 128); ctx.moveTo(128, 0); ctx.lineTo(128, S); ctx.stroke();
    ctx.strokeStyle = 'rgba(215,222,232,0.32)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 131); ctx.lineTo(S, 131); ctx.moveTo(131, 0); ctx.lineTo(131, S); ctx.stroke();
    for (let i = 0; i < S; i++) {
      addH(h, S, i, 128, -0.35); addH(h, S, i, 129, -0.35);
      addH(h, S, 128, i, -0.35); addH(h, S, 129, i, -0.35);
    }
    // Stark-gold / amber tactical accent band + black hazard chevrons
    ctx.fillStyle = '#c89b3b'; ctx.fillRect(0, 198, S, 24);
    ctx.fillStyle = '#1d1f24';
    for (let x = -32; x < S + 32; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 222); ctx.lineTo(x + 12, 222); ctx.lineTo(x + 22, 198); ctx.lineTo(x + 10, 198); ctx.closePath(); ctx.fill();
    }
    // Heat-vent louvres
    for (let i = 0; i < 6; i++) {
      const vx = 28 + i * 14;
      ctx.fillStyle = '#15181c'; ctx.fillRect(vx, 34, 8, 36);
      ctx.fillStyle = '#9aa3af'; ctx.fillRect(vx + 1, 34, 2, 36);
      for (let yy = 34; yy < 70; yy++) for (let xx = vx; xx < vx + 8; xx++) addH(h, S, xx, yy, -0.28);
    }
    // Fine edge scratches
    ctx.strokeStyle = 'rgba(235,240,248,0.45)'; ctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const sx = hash(i, 1, 7) * S, sy = hash(i, 2, 9) * S, len = 8 + hash(i, 3, 5) * 26, ang = hash(i, 4, 2) * Math.PI;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); ctx.stroke();
    }
    // Corner rivets
    for (const [rx, ry] of [[20, 20], [116, 20], [140, 20], [236, 20], [20, 116], [116, 116], [140, 116], [236, 116], [20, 140], [116, 140], [140, 140], [236, 140], [20, 184], [236, 184]]) {
      stampRivet(ctx, h, S, rx, ry, 3.0);
    }
    // Crisp stenciled markings (tiny minimal lines simulating military ID)
    ctx.fillStyle = 'rgba(235,212,150,0.85)'; ctx.fillRect(156, 44, 58, 4); ctx.fillRect(156, 54, 34, 3);
    ctx.fillStyle = '#a8221e'; ctx.fillRect(156, 64, 24, 6);
  }, 2.4);

  // 2. Forged Carbon Steel (Armor, Helmets, Shields, Runeblade, Crossbow)
  _cache.forgedSteel = buildPair(256, (ctx, h, S) => {
    ctx.fillStyle = '#6f7782'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 650; i++) {
      const x = hash(i, 1, 31) * S, y = hash(i, 2, 37) * S, r = 6 + hash(i, 3, 41) * 16;
      const bright = hash(i, 4, 43) > 0.5;
      ctx.fillStyle = bright ? 'rgba(210,220,235,0.06)' : 'rgba(28,32,38,0.08)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      addH(h, S, x, y, bright ? 0.08 : -0.08);
    }
    // Oxidized grime & micro-scratches
    for (let i = 0; i < 90; i++) {
      const x = hash(i, 5, 51) * S, y = hash(i, 6, 53) * S, l = 10 + hash(i, 7, 57) * 34, a = hash(i, 8, 59) * Math.PI;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(238,244,252,0.28)' : 'rgba(42,36,30,0.22)';
      ctx.lineWidth = i % 5 === 0 ? 1.4 : 0.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    // Subtle plate border & rivets
    ctx.strokeStyle = 'rgba(22,25,30,0.5)'; ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, S - 8, S - 8);
    for (let i = 24; i < S; i += 52) {
      stampRivet(ctx, h, S, i, 16, 2.8);
      stampRivet(ctx, h, S, i, S - 16, 2.8);
    }
  }, 2.1);

  // 3. Weathered Stitched Leather (Gloves, Forearms, Belts, Weapon Grips, Straps)
  _cache.tacticalLeather = buildPair(256, (ctx, h, S) => {
    ctx.fillStyle = '#5a3a26'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1600; i++) {
      const x = hash(i, 1, 71) * S, y = hash(i, 2, 73) * S, r = 2 + hash(i, 3, 79) * 5;
      const v = hash(i, 4, 83);
      ctx.fillStyle = v > 0.55 ? 'rgba(130,86,52,0.14)' : 'rgba(34,20,12,0.18)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      addH(h, S, x, y, (v - 0.5) * 0.14);
    }
    // Crease lines & scuffed edges
    for (let i = 0; i < 24; i++) {
      const y = hash(i, 5, 89) * S;
      ctx.strokeStyle = 'rgba(28,15,9,0.28)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(S * 0.5, y + (hash(i, 6, 97) - 0.5) * 18, S, y + (hash(i, 7, 101) - 0.5) * 8); ctx.stroke();
    }
    // Seam stitching
    ctx.strokeStyle = '#c9a676'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(14, S); ctx.moveTo(S - 14, 0); ctx.lineTo(S - 14, S); ctx.stroke();
    ctx.setLineDash([]);
    // Brass strap studs
    for (let y = 32; y < S; y += 64) {
      ctx.fillStyle = '#c99b42'; ctx.beginPath(); ctx.arc(28, y, 3, 0, Math.PI * 2); ctx.fill();
    }
  }, 2.4);

  // 4. Woven Gambeson / Character Cloth (Enemies, Cloaks, Caster Robes)
  _cache.characterCloth = buildPair(256, (ctx, h, S) => {
    ctx.fillStyle = '#7e2a28'; ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 6) {
      for (let x = 0; x < S; x += 6) {
        const flip = ((x / 6 + y / 6) & 1) === 0;
        ctx.fillStyle = flip ? 'rgba(255,225,210,0.08)' : 'rgba(20,6,8,0.12)';
        ctx.fillRect(x, y, 5, 5);
        addH(h, S, x + 2, y + 2, flip ? 0.14 : -0.14);
      }
    }
    // Dirt/soot hem weathering & creases
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, 'rgba(255,240,220,0.06)'); g.addColorStop(0.75, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(18,10,8,0.34)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(24,14,12,0.08)';
      ctx.fillRect(hash(i, 1, 107) * S, 0, 4 + hash(i, 2, 109) * 10, S);
    }
  }, 1.8);

  // 5. Malevolent Shrine Crimson Lacquer Roof Tiles
  _cache.crimsonLacquer = buildPair(256, (ctx, h, S) => {
    ctx.fillStyle = '#47080e'; ctx.fillRect(0, 0, S, S);
    // Scalloped Japanese roof tiles (kawara)
    const cols = 8, rows = 8, cw = S / cols, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw, y = r * rh, shade = 0.8 + hash(c, r, 131) * 0.35;
        ctx.fillStyle = `rgb(${Math.round(92 * shade)},${Math.round(12 * shade)},${Math.round(18 * shade)})`;
        ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        ctx.fillStyle = `rgba(210,48,54,${0.18 * shade})`;
        ctx.fillRect(x + 3, y + 3, cw * 0.25, rh - 5);
        ctx.fillStyle = 'rgba(12,2,4,0.65)';
        ctx.fillRect(x, y + rh - 4, cw, 4);
        ctx.fillRect(x + cw - 3, y, 3, rh);
        for (let yy = y; yy < y + rh; yy++) {
          for (let xx = x; xx < x + cw; xx++) {
            const u = (xx - x) / cw;
            addH(h, S, xx, yy, Math.sin(u * Math.PI) * 0.28 - (yy > y + rh - 4 ? 0.3 : 0));
          }
        }
      }
    }
    // Tarnished gold ridge hairline accents
    ctx.fillStyle = 'rgba(198,154,68,0.22)';
    ctx.fillRect(0, 0, S, 5);
  }, 2.8, 3, 2);

  // 6. Malevolent Shrine Blackened Charred Timber
  _cache.charredTimber = buildPair(256, (ctx, h, S) => {
    ctx.fillStyle = '#241a1a'; ctx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 32) {
      const s = 0.8 + hash(x, 1, 149) * 0.45;
      ctx.fillStyle = `rgb(${Math.round(38 * s)},${Math.round(25 * s)},${Math.round(26 * s)})`;
      ctx.fillRect(x + 1, 0, 30, S);
      ctx.fillStyle = '#0d0809'; ctx.fillRect(x, 0, 2, S);
      for (let i = 0; i < 36; i++) {
        const gx = x + 3 + hash(i, x, 151) * 26;
        ctx.fillStyle = i % 7 === 0 ? 'rgba(155,32,34,0.16)' : 'rgba(12,6,8,0.35)';
        ctx.fillRect(gx, 0, 1.5, S);
      }
      for (let y = 0; y < S; y++) { addH(h, S, x, y, -0.35); addH(h, S, x + 1, y, -0.25); }
    }
  }, 2.5, 2, 1);

  // 7. Demon Bone / Aged Ivory Skulls & Fangs
  _cache.demonBone = buildPair(256, (ctx, h, S) => {
    ctx.fillStyle = '#d4c8b4'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 700; i++) {
      const x = hash(i, 1, 163) * S, y = hash(i, 2, 167) * S, r = 3 + hash(i, 3, 173) * 12;
      const v = hash(i, 4, 179);
      ctx.fillStyle = v > 0.5 ? 'rgba(245,238,224,0.15)' : 'rgba(96,74,56,0.13)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      addH(h, S, x, y, (v - 0.5) * 0.14);
    }
    // Hairline age fissures & crimson grime speckles
    for (let i = 0; i < 16; i++) {
      let cx = hash(i, 5, 181) * S, cy = hash(i, 6, 191) * S;
      ctx.strokeStyle = 'rgba(54,32,26,0.42)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (let k = 0; k < 5; k++) { cx += (hash(i, k, 193) - 0.5) * 28; cy += hash(i, k, 197) * 20; ctx.lineTo(cx, cy); }
      ctx.stroke();
    }
  }, 1.9);

  _cache.ready = true;
  return _cache;
}
