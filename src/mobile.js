// Scenario-aware mobile touch controls for Kingdom of Dawn (COD Mobile / BGMI / Free Fire style).
// Features: game-icons/Lucide SVG logos (offline-safe local assets), velocity-adaptive look smoothing,
// 120Hz/240Hz pointer coalescing, and interactive drag-to-customize HUD layout editor.

export const BASE_GENERAL_SENS = 0.0092; // ~157 deg fast 200px flick at 100% CODM preset
export const BASE_BLOCK_SENS = 0.0068;   // Controlled turn speed while blocking or fine-aiming (scope ratio ~0.62-0.72x)
export const BASE_FIRE_SENS = 0.0085;    // ADS/Firing drag-to-aim & upward headshot drag while casting/slashing
export const BASE_FLIGHT_SENS = 0.0076;  // Smooth wingsuit bank/pitch steering
export const BASE_GYRO_SENS = 0.011;     // Calibrated so BGMI 200-400% gyro feels authentic (300% ≈ 0.033 rad/deg)

export const SENS_PRESETS = {
  codm: {
    label: 'COD Mobile — MP (Fixed)',
    sens: 100, blockSens: 70, fireSens: 90, flightSens: 100, gyroSens: 160, gyroAdsSens: 185,
    gyroMode: 'off', accelMode: 'fixed', accelVal: 0, accelMult: 1.0, vRatio: 0.78, verticalBoost: 1.0,
    smoothing: true, smoothStrength: 45,
  },
  codm_br: {
    label: 'COD Mobile — BR (Speed Accel)',
    sens: 110, blockSens: 70, fireSens: 95, flightSens: 105, gyroSens: 180, gyroAdsSens: 205,
    gyroMode: 'off', accelMode: 'accel', accelVal: 90, accelMult: 1.85, vRatio: 0.78, verticalBoost: 1.02,
    smoothing: true, smoothStrength: 50,
  },
  bgmi: {
    label: 'BGMI — Classic (No-Gyro)',
    sens: 125, blockSens: 60, fireSens: 105, flightSens: 110, gyroSens: 240, gyroAdsSens: 220,
    gyroMode: 'off', accelMode: 'fixed', accelVal: 0, accelMult: 1.0, vRatio: 0.76, verticalBoost: 1.0,
    smoothing: true, smoothStrength: 42,
  },
  bgmi_gyro: {
    label: 'BGMI — Pro Gyro (300%)',
    sens: 115, blockSens: 60, fireSens: 100, flightSens: 110, gyroSens: 300, gyroAdsSens: 265,
    gyroMode: 'always', accelMode: 'accel', accelVal: 60, accelMult: 1.57, vRatio: 0.76, verticalBoost: 1.0,
    smoothing: true, smoothStrength: 38,
  },
  freefire: {
    label: 'Free Fire (Ultra Drag)',
    sens: 165, blockSens: 95, fireSens: 150, flightSens: 125, gyroSens: 140, gyroAdsSens: 140,
    gyroMode: 'off', accelMode: 'accel', accelVal: 135, accelMult: 2.28, vRatio: 0.92, verticalBoost: 1.24,
    smoothing: true, smoothStrength: 35,
  },
};

export const TOUCH_DEFAULTS = {
  mode: 'auto',          // 'auto' | 'on' | 'off'
  preset: 'codm_br',     // 'codm' | 'codm_br' | 'bgmi' | 'bgmi_gyro' | 'freefire' | 'custom'
  sens: 110,             // Camera / General sensitivity (25 - 300%)
  blockSens: 70,         // Scope / Guard / Fine-aim sensitivity (25 - 300%)
  fireSens: 95,          // ADS / Firing drag sensitivity (25 - 300%)
  flightSens: 105,       // Wingsuit flight steering sensitivity (25 - 300%)
  accelMode: 'accel',    // 'fixed' | 'accel' (Speed Acceleration) | 'distance' (Distance Acceleration)
  accelVal: 90,          // CODM acceleration strength (0 - 200%)
  accelMult: 1.85,       // Derived/legacy multiplier (1 + accelVal/100 * 0.95)
  vRatio: 0.78,          // Vertical-to-horizontal camera look ratio (0.5 - 1.3)
  verticalBoost: 1.02,   // Upward drag lift while firing (1.24 in Free Fire preset)
  smoothing: true,       // Velocity-adaptive micro-jitter smoothing (bypasses fast flicks)
  smoothStrength: 50,    // 0 - 100% smoothing strength
  leftFire: true,        // Secondary upper-left claw cast/slash button
  fireAim: true,         // Drag on primary Fire button to steer/track targets
  autoSprint: true,      // Push joystick up to sprint/boost & lock
  joyMode: 'floating',   // 'floating' | 'fixed'
  aimAssist: 'light',    // 'off' | 'light' | 'standard' (rotational sticky slowdown only, no auto-snap)
  gyro: false,           // Backwards-compat flag synced with gyroMode !== 'off'
  gyroMode: 'off',       // 'off' | 'ads' (firing/guard only) | 'always'
  gyroSens: 180,         // Camera Gyroscope sensitivity (25 - 400%)
  gyroAdsSens: 205,      // ADS / Firing Gyroscope sensitivity (25 - 400%)
  hudScale: 100,         // Global mobile HUD button scale (75 - 130%)
  hudOpacity: 100,       // Global mobile HUD opacity (40 - 100%)
};

export const CUSTOMIZABLE_ITEMS = [
  { id: 'fire', label: 'Fire / Slash', sel: '#mobFire' },
  { id: 'fireL', label: 'Left Fire', sel: '#mobFireL' },
  { id: 'block', label: 'Block', sel: '#mobBlock' },
  { id: 'melee', label: 'Quick Cut', sel: '#mobMelee' },
  { id: 'jump', label: 'Jump / Up', sel: '#mobJump' },
  { id: 'crouch', label: 'Slide / Down', sel: '#mobCrouch' },
  { id: 'fly', label: 'Wingsuit', sel: '#mobFly' },
  { id: 'domain', label: 'Domain', sel: '#mobDomain' },
  { id: 'grapple', label: 'Grapple', sel: '#mobGrapple' },
  { id: 'grenade', label: 'Fireball', sel: '#mobGrenade' },
  { id: 'focus', label: 'Focus Exec', sel: '#mobFocus' },
  { id: 'weapons', label: 'Weapon Bar', sel: '#mobWeapons' },
  { id: 'joy', label: 'Joystick', sel: '#mobJoy' },
];

// Preset offsets (dx, dy in px relative to default CSS slot; scale multiplier; opacity multiplier)
export const HUD_LAYOUT_PRESETS = {
  default: { label: 'Default', items: {} },
  twothumb: {
    label: '2-Thumb',
    items: {
      fire: { dx: 0, dy: 0, scale: 1.08, opacity: 1 },
      fireL: { dx: 0, dy: 0, scale: 0.9, opacity: 0.72 },
      jump: { dx: 0, dy: 12, scale: 1.04, opacity: 1 },
      crouch: { dx: -8, dy: 0, scale: 1.04, opacity: 1 },
      domain: { dx: 4, dy: 10, scale: 0.96, opacity: 0.95 },
      fly: { dx: 4, dy: 10, scale: 0.96, opacity: 0.95 },
    },
  },
  claw3: {
    label: '3-Finger Claw',
    items: {
      fireL: { dx: 24, dy: -22, scale: 1.18, opacity: 0.95 },
      fire: { dx: -6, dy: 10, scale: 0.95, opacity: 0.92 },
      jump: { dx: -4, dy: -8, scale: 1.08, opacity: 1 },
      crouch: { dx: -14, dy: -4, scale: 1.05, opacity: 1 },
      block: { dx: -12, dy: -6, scale: 1.08, opacity: 1 },
      melee: { dx: -10, dy: -6, scale: 1.05, opacity: 1 },
    },
  },
  claw4: {
    label: '4-Finger Claw',
    items: {
      fireL: { dx: 20, dy: -26, scale: 1.2, opacity: 0.96 },
      jump: { dx: -14, dy: -86, scale: 1.12, opacity: 0.96 },
      domain: { dx: -20, dy: -76, scale: 1.02, opacity: 0.96 },
      fly: { dx: -28, dy: -72, scale: 1.0, opacity: 0.95 },
      crouch: { dx: -10, dy: -16, scale: 1.08, opacity: 1 },
      fire: { dx: -10, dy: -10, scale: 1.0, opacity: 0.92 },
      block: { dx: -10, dy: -12, scale: 1.1, opacity: 1 },
      grapple: { dx: -8, dy: -10, scale: 1.05, opacity: 1 },
    },
  },
};

export function clampLayoutItem(item = {}) {
  return {
    dx: Math.round(Math.max(-420, Math.min(420, Number(item.dx) || 0))),
    dy: Math.round(Math.max(-320, Math.min(320, Number(item.dy) || 0))),
    scale: Math.max(0.65, Math.min(1.5, Number.isFinite(Number(item.scale)) ? Number(item.scale) : 1)),
    opacity: Math.max(0.3, Math.min(1, Number.isFinite(Number(item.opacity)) ? Number(item.opacity) : 1)),
  };
}

export function mergeHudLayout(presetKey = 'default', overrides = {}) {
  const base = (HUD_LAYOUT_PRESETS[presetKey] && HUD_LAYOUT_PRESETS[presetKey].items) || {};
  const out = {};
  for (const c of CUSTOMIZABLE_ITEMS) {
    if (overrides[c.id]) out[c.id] = clampLayoutItem(overrides[c.id]);
    else if (base[c.id]) out[c.id] = clampLayoutItem(base[c.id]);
  }
  return out;
}

export function detectTouchDevice(env = {}) {
  const win = env.window ?? (typeof window !== 'undefined' ? window : null);
  const nav = env.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
  if (!win && !nav) return false;
  const maxTouch = (nav && nav.maxTouchPoints) || 0;
  const coarse = !!(win && win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
  const hasOntouch = !!(win && 'ontouchstart' in win);
  return maxTouch > 0 || coarse || hasOntouch;
}

export function resolveTouchEnabled(mode, env = {}) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return detectTouchDevice(env);
}

/**
 * Dynamic virtual joystick math with radial deadzone, smooth exponential response curve,
 * forward auto-sprint, and upward lock zone.
 * Screen space: dx > 0 is right, dy < 0 is forward (up on screen).
 */
export function computeJoystick(dx, dy, radius = 56, deadzone = 0.08, sprintThreshold = 0.86, autoSprint = true) {
  const r = Math.max(1, radius);
  const dist = Math.hypot(dx, dy);
  const rawMag = dist / r;
  const clampedDist = Math.min(dist, r);
  const angle = dist > 1e-6 ? Math.atan2(dy, dx) : 0;
  const knobX = Math.cos(angle) * clampedDist;
  const knobY = Math.sin(angle) * clampedDist;

  if (rawMag <= deadzone) {
    return { x: 0, y: 0, normX: 0, normY: 0, mag: 0, knobX, knobY, sprinting: false, inSprintZone: false, inLockZone: false, dead: true };
  }
  const linear = Math.min(1, (rawMag - deadzone) / (1 - deadzone));
  // Crisp linear-biased response gives instant CODM/BGMI strafe-peeking precision
  const scaled = Math.pow(linear, 1.08);
  const ux = dx / dist;
  const uy = -dy / dist;
  const x = ux * scaled;
  const y = uy * scaled;
  const inLockZone = autoSprint && uy > 0.65 && dy <= -r * 1.28;
  const inSprintZone = autoSprint && uy > 0.55 && rawMag >= sprintThreshold;
  return { x, y, normX: ux, normY: uy, mag: scaled, knobX, knobY, sprinting: inSprintZone || inLockZone, inSprintZone, inLockZone, dead: false };
}

/**
 * COD Mobile rotation mode acceleration curve:
 * - 'fixed': true 1:1 muscle memory (BGMI classic / CODM MP)
 * - 'accel' (or 'speed'): Speed Acceleration (1.0x for micro-drags <= 8px, ramps smoothly on fast flicks)
 * - 'distance': Distance Acceleration (ramps smoothly by cumulative drag distance since touchdown)
 */
export function computeAccelFactor(dx, dy, accelMode = 'accel', accelMult = 1.85, accelVal = null, dragDist = 0) {
  if (accelMode === 'fixed') return 1;
  const cap = accelVal != null ? Math.max(1, 1 + (Math.max(0, Math.min(200, accelVal)) / 100) * 0.95) : Math.max(1, accelMult);
  if (accelMode === 'distance') {
    const d = Math.max(0, dragDist);
    if (d <= 22) return 1;
    const t = Math.min(1, (d - 22) / 145);
    return 1 + (t * t * 0.35 + t * 0.65) * (cap - 1);
  }
  const speed = Math.hypot(dx, dy);
  if (speed <= 8) return 1;
  const t = Math.min(1, (speed - 8) / 48);
  return 1 + (t * t * 0.4 + t * 0.6) * (cap - 1);
}

/**
 * Subtle BGMI/CODM rotational aim-assist slowdown when dragging the crosshair near a live target.
 * Never auto-snaps or moves the camera by itself — purely scales user drag speed inside a tight cone.
 */
export function computeAimAssistFactor(angleRad, dist, mode = 'light') {
  if (mode === 'off' || !Number.isFinite(angleRad) || !Number.isFinite(dist)) return 1;
  if (dist > 36 || dist < 0.8) return 1;
  const cone = mode === 'standard' ? 0.13 : 0.105; // ~7.4 deg / ~6.0 deg
  if (angleRad >= cone) return 1;
  const t = 1 - Math.max(0, angleRad) / cone;
  const minScale = mode === 'standard' ? 0.56 : 0.72;
  return 1 - t * t * (1 - minScale);
}

/** Resolve exact per-scenario touch look delta in radians. */
export function resolveEffectiveLook(dx, dy, opts = TOUCH_DEFAULTS, ctx = {}) {
  if (Math.abs(dx) > 220 || Math.abs(dy) > 220) return { x: 0, y: 0 };
  const flying = !!ctx.flying;
  const blocking = !!ctx.blocking;
  const firing = !!ctx.firing || ctx.source === 'fire';
  const mode = opts.accelMode || 'accel';
  const accelMult = opts.accelMult ?? 1.85;
  const accelVal = opts.accelVal ?? null;

  let base;
  if (flying) base = BASE_FLIGHT_SENS * ((opts.flightSens ?? 108) / 100);
  else if (blocking) base = BASE_BLOCK_SENS * ((opts.blockSens ?? 72) / 100);
  else if (firing) base = BASE_FIRE_SENS * ((opts.fireSens ?? 96) / 100);
  else base = BASE_GENERAL_SENS * ((opts.sens ?? 112) / 100);

  const accel = computeAccelFactor(dx, dy, mode, accelMult, accelVal, ctx.dragDist || 0);
  const vRatio = flying ? 1 : Math.max(0.5, Math.min(1.3, opts.vRatio ?? 0.78));
  const vMul = firing && !flying && dy < 0 ? Math.max(1, opts.verticalBoost ?? 1.0) : 1;
  const assist = flying ? 1 : (ctx.assistFactor ?? 1);
  return { x: -dx * base * accel * assist, y: -dy * base * accel * vRatio * vMul * assist };
}

/**
 * Velocity-adaptive One-Euro-inspired look smoother.
 * Filters jagged finger micro-tremors tightly at low speeds while dynamically lowering latency
 * during medium tracking and flushing instantaneously on fast flicks (> 0.18 rad).
 */
export class LookSmoother {
  constructor(tau = 0.011) {
    this.tau = tau;
    this.px = 0;
    this.py = 0;
  }
  push(dx, dy) {
    this.px += dx;
    this.py += dy;
  }
  flush(dt, enabled = true, strength = 55) {
    const s = Math.max(0, Math.min(100, strength)) / 100;
    if (!enabled || s <= 0.01) {
      const ox = this.px, oy = this.py;
      this.px = 0; this.py = 0;
      return { x: ox, y: oy };
    }
    const mag = Math.hypot(this.px, this.py);
    if (mag < 1e-6) { this.px = 0; this.py = 0; return { x: 0, y: 0 }; }
    // Fast flicks flush immediately so 180° turns feel crisp with zero mushiness
    if (mag > 0.14) {
      const ox = this.px, oy = this.py;
      this.px = 0; this.py = 0;
      return { x: ox, y: oy };
    }
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const speed = mag / clampedDt; // rad/s
    // Adaptive cutoff: silk-smooth at < 0.8 rad/s, fast & responsive at > 3.5 rad/s
    const adapt = 1 / (1 + Math.max(0, speed - 0.5) * 0.48);
    const effTau = Math.max(0.0025, this.tau * (0.45 + 1.1 * s) * (0.35 + 0.65 * adapt));
    const alpha = 1 - Math.exp(-clampedDt / effTau);
    const ox = this.px * alpha;
    const oy = this.py * alpha;
    this.px -= ox;
    this.py -= oy;
    if (Math.hypot(this.px, this.py) < 1e-5) { this.px = 0; this.py = 0; }
    return { x: ox, y: oy };
  }
  reset() {
    this.px = 0;
    this.py = 0;
  }
}

export function angleDiffDeg(curr, prev) {
  let d = curr - prev;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export function computeGyroDelta(beta, gamma, prevBeta, prevGamma, orientationAngle = 0, sens = BASE_GYRO_SENS) {
  if (prevBeta == null || prevGamma == null || beta == null || gamma == null) return { x: 0, y: 0 };
  const db = angleDiffDeg(beta, prevBeta);
  const dg = angleDiffDeg(gamma, prevGamma);
  const ang = ((orientationAngle % 360) + 360) % 360;
  let yawDeg = 0, pitchDeg = 0;
  if (ang === 90) { yawDeg = db; pitchDeg = -dg; }
  else if (ang === 270) { yawDeg = -db; pitchDeg = dg; }
  else if (ang === 180) { yawDeg = dg; pitchDeg = -db; }
  else { yawDeg = -dg; pitchDeg = db; }
  if (Math.abs(yawDeg) > 45 || Math.abs(pitchDeg) > 45) return { x: 0, y: 0 };
  const dx = Math.abs(yawDeg) < 0.08 ? 0 : yawDeg;
  const dy = Math.abs(pitchDeg) < 0.08 ? 0 : pitchDeg;
  return { x: dx * sens, y: dy * sens };
}

export function shouldLatchSlide(onGround, hspeed, isSliding) {
  return !!onGround && hspeed > 6.3 && !isSliding;
}

export function isInCancelZone(px, py, rect, margin = 1.25) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const r = Math.max(rect.width, rect.height) * 0.5 * margin;
  return Math.hypot(px - cx, py - cy) <= r;
}

/** Pure scenario-adaptive control state derivation for Kingdom of Dawn. */
export function getScenarioLayout(s = {}) {
  const wk = s.weaponKind || 'flame';
  const isSword = wk === 'katana';
  const isTenRings = wk === 'tenrings';
  const isCrossbow = wk === 'crossbow';
  const isLaser = wk === 'laser';
  const isMelee = isSword || wk === 'quake' || wk === 'reaper';
  const flying = !!s.flying;
  const grappling = !!s.grappling;
  const domainActive = s.domainState === 'active';
  const domainCutscene = s.domainState === 'cutscene';
  const domainCd = Math.max(0, Math.ceil(s.domainCd || 0));
  const domainLeft = Math.max(0, Math.ceil(s.domainLeft || 0));
  const canCollapse = !!s.canCollapse && domainActive;

  let scenario = 'spell';
  if (domainCutscene) scenario = 'cutscene';
  else if (flying) scenario = 'flight';
  else if (grappling) scenario = 'grapple';
  else if (isSword) scenario = 'sword';
  else if (isTenRings || isCrossbow) scenario = 'crossbow';
  else if (isLaser) scenario = 'laser';
  else if (isMelee) scenario = 'sword';

  let fireLabel = 'CAST';
  if (isSword) fireLabel = domainActive ? '1000' : 'SLASH';
  else if (isTenRings) fireLabel = domainActive ? 'RAIN' : 'RING';
  else if (isCrossbow) fireLabel = domainActive ? 'RAIN' : 'BOLT';
  else if (isLaser) fireLabel = domainActive ? 'ORBIT' : 'BEAM';
  else if (wk === 'flame') fireLabel = domainActive ? 'METEOR' : 'FLAME';
  else if (wk === 'storm') fireLabel = domainActive ? 'JUDGE' : 'STORM';
  else if (wk === 'void') fireLabel = domainActive ? 'HORIZ' : 'ORB';
  else if (wk === 'quake') fireLabel = 'CRUSH';
  else if (wk === 'glaive') fireLabel = 'THROW';
  else if (wk === 'starbow') fireLabel = 'DRAW';
  else if (wk === 'reaper') fireLabel = 'REAP';
  else if (wk === 'mortar') fireLabel = 'LOB';
  else if (wk === 'jericho') fireLabel = 'LAUNCH';
  else if (wk === 'mjolnir') fireLabel = domainActive ? 'ODIN' : 'SMITE';

  const blockLabels = {
    flame: 'WAVE', storm: 'CLAP', void: 'WELL', katana: 'BLOCK',
    tenrings: 'SLAM', crossbow: 'VOLLEY', laser: 'LANCE', quake: 'SLAM', glaive: 'ORBIT',
    starbow: 'RAIN', reaper: 'PULL', mortar: 'CLUST', jericho: 'SALVO', mjolnir: 'BARRAGE',
  };
  const blockLabel = blockLabels[wk] || 'ALT';
  const chargeFrac = Math.max(0, Math.min(1, s.chargeFrac || 0));
  const chargeReady = chargeFrac >= 0.99;

  return {
    scenario,
    isSword,
    isCrossbow: isCrossbow || isTenRings,
    isLaser,
    flying,
    grappling,
    domainActive,
    domainCutscene,
    canCollapse,
    domainReady: s.domainState === 'idle' && (s.domainCd || 0) <= 0,
    domainLabel: canCollapse ? 'BLAST' : domainActive ? `${domainLeft}s` : domainCd > 0 ? `${domainCd}s` : 'DOMAIN',
    fireLabel,
    blockLabel,
    chargeFrac,
    chargeReady,
    chargeKind: isSword ? 'voidslash' : wk === 'void' ? 'orb' : wk === 'starbow' ? 'star' : wk === 'laser' ? 'lance' : 'none',
    showLeftFire: !!s.leftFire && !flying,
    showBlock: !flying,
    showMelee: false,
    showFocus: !!s.focusActive && !s.online && !flying,
    showScore: !!s.online,
    showNadeCancel: !!s.nadeHeld,
    showFlightHud: flying,
    showGrapple: !flying,
    showGrenade: !flying,
    sprintLabel: flying ? 'BOOST' : 'SPRINT',
    flyLabel: flying ? 'LAND' : 'FLY',
    jumpLabel: flying ? 'UP' : grappling ? 'ZIP!' : 'JUMP',
    crouchLabel: flying ? 'DOWN' : (s.onGround === false ? 'DASH' : (s.sliding ? 'SLIDE' : s.crouching ? 'STAND' : 'SLIDE')),
    grappleLabel: grappling ? 'SWING' : 'WEB',
    grappleState: grappling ? 'attached' : s.grappleTarget === 1 ? 'target' : 'idle',
    nadeEmpty: (s.grenades ?? 0) <= 0,
    nadeCount: Math.max(0, s.grenades ?? 0),
    stalled: !!s.stalled,
    airspeed: Math.round(s.airspeed || 0),
    altitude: Math.max(0, Math.round(s.altitude || 0)),
    manaLow: !isMelee && !isCrossbow && !isTenRings && !domainActive && !!s.manaLow,
  };
}

// Local offline-safe SVG logos sourced from game-icons.net (CC BY 3.0) & Lucide (ISC) via Iconify.
// Rendered through CSS mask-image so icons tint dynamically with button state (gold/cyan/violet/crimson).
const iconHtml = (name) => `<i class="mob-ico" aria-hidden="true" style="--ico:url('./assets/icons/${name}.svg')"></i>`;
const ICON_NAMES = ['flame', 'bolt', 'orb', 'slash', 'tenrings', 'crossbow', 'laser', 'quake', 'glaive', 'starbow', 'reaper', 'mortar', 'jericho', 'arsenal', 'block', 'jump', 'up', 'down', 'crouch', 'slide', 'dash', 'fly', 'domain', 'grapple', 'grenade', 'focus', 'cancel', 'pause', 'music', 'score', 'full', 'edit', 'lock'];
const ICONS = Object.fromEntries(ICON_NAMES.map((n) => [n, iconHtml(n)]));

const WEAPON_SHORT = { mjolnir: 'THOR', flame: 'FIRE', storm: 'STORM', void: 'VOID', katana: 'BLADE', tenrings: 'RINGS', crossbow: 'XBOW', laser: 'LASER', quake: 'QUAKE', glaive: 'GLAIVE', starbow: 'STAR', reaper: 'REAP', mortar: 'MORTAR', jericho: 'JERICHO' };
const RING_CIRC = 2 * Math.PI * 44; // r=44 in 100x100 viewBox
const LAYOUT_STORAGE_KEY = 'doodle_hud_layout';

export function encodeShareCode(payload) {
  const json = JSON.stringify(payload || {});
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'KOD-' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShareCode(code) {
  if (typeof code !== 'string') return null;
  const s = code.trim();
  if (!s.startsWith('KOD-')) return null;
  try {
    const b64 = s.slice(4).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    return obj && typeof obj === 'object' ? obj : null;
  } catch (_) {
    return null;
  }
}

export class MobileControls {
  constructor(hudRoot, input, callbacks = {}) {
    this.hudRoot = hudRoot;
    this.input = input;
    this.cb = callbacks; // { onPause, onToggleScore, onMusic, onSelectSlot, onCancelGrenade, onDomain, onFullscreen, onEditClose, getPlayerState }

    this.opts = { ...TOUCH_DEFAULTS };
    this.enabled = false;
    this.editing = false;
    this.portraitDismissed = false;
    this.joyRadius = 56;
    this.smoother = new LookSmoother(0.011);

    this.joyPtr = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.joyState = computeJoystick(0, 0, this.joyRadius);
    this.sprintLocked = false;

    this.lookPtr = null;
    this.lookLast = { x: 0, y: 0 };
    this.lookDragDist = 0;

    this.btnPtrs = new Map();
    this.fireLast = null;
    this.fireDragDist = 0;
    this.grappleLast = null;
    this.nadePtr = null;
    this.nadeLast = null;
    this.nadeCanceled = false;

    this.crouchToggled = false;
    this.slideLatchT = 0;
    this.slideStarted = false;
    this._dashPulse = 0;
    this._meleePulse = 0;
    this._flyPulse = 0;
    this._slotCache = '';
    this._layoutCache = {};

    // HUD Customization state
    this.hudPreset = 'default';
    this.hudLayout = this._loadLayout();
    this._editBackup = null;
    this._editSelected = 'fire';
    this._editDrag = null;

    this.gyroPrev = { beta: null, gamma: null };
    this._gyroBound = (e) => this._onGyro(e);

    this._buildDOM();
    this._bindEvents();
    this._applyHudLayout();
  }

  _loadLayout() {
    try {
      const raw = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (raw.preset && HUD_LAYOUT_PRESETS[raw.preset]) this.hudPreset = raw.preset;
        const items = raw.items && typeof raw.items === 'object' ? raw.items : {};
        return mergeHudLayout(this.hudPreset, items);
      }
    } catch (_) { /* ignore malformed storage */ }
    return mergeHudLayout('default', {});
  }

  _saveLayout() {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ preset: this.hudPreset, items: this.hudLayout }));
    } catch (_) { /* ignore quota */ }
  }

  _buildDOM() {
    const wrap = document.createElement('div');
    wrap.className = 'mobile-ui';
    wrap.id = 'mobileUi';
    wrap.innerHTML = `
      <div class="mob-top" id="mobTop">
        <div class="mob-fps" id="mobFps" hidden>60 FPS</div>
        <button type="button" class="mob-mini" id="mobScore" aria-label="Scoreboard" hidden>${ICONS.score}</button>
        <button type="button" class="mob-mini" id="mobEdit" aria-label="Customize Controls">${ICONS.edit}</button>
        <button type="button" class="mob-mini" id="mobMusic" aria-label="Music">${ICONS.music}</button>
        <button type="button" class="mob-mini" id="mobFull" aria-label="Fullscreen">${ICONS.full}</button>
        <button type="button" class="mob-mini" id="mobPause" aria-label="Pause">${ICONS.pause}</button>
      </div>

      <canvas class="mob-radar" id="mobRadar" width="96" height="96" aria-hidden="true"></canvas>

      <div class="mob-flight-hud" id="mobFlightHud" hidden>
        <span>SPD <b id="mobSpd">0</b></span>
        <span>ALT <b id="mobAlt">0</b>m</span>
        <em id="mobStall" hidden>STALL</em>
      </div>

      <div class="mob-move-zone" id="mobMoveZone">
        <div class="mob-joy" id="mobJoy" data-cust="joy">
          <div class="mob-sprint-lock" id="mobSprintLock">${ICONS.lock}<span id="mobSprintLbl">SPRINT</span></div>
          <div class="mob-joy-ring">
            <div class="mob-joy-knob" id="mobJoyKnob"></div>
          </div>
        </div>
      </div>

      <div class="mob-look-zone" id="mobLookZone"></div>

      <button type="button" class="mob-btn mob-fire-l" id="mobFireL" data-btn="fireL" data-cust="fireL" aria-label="Left Fire">
        <span class="ico">${ICONS.flame}</span>
      </button>

      <div class="mob-actions" id="mobActions">
        <button type="button" class="mob-btn mob-focus" id="mobFocus" data-btn="focus" data-cust="focus" aria-label="Dash Strike" hidden>
          ${ICONS.focus}<span>EXEC</span>
        </button>

        <button type="button" class="mob-btn mob-nade-cancel" id="mobNadeCancel" aria-label="Cancel Fireball" hidden>
          ${ICONS.cancel}<span>CANCEL</span>
        </button>

        <button type="button" class="mob-btn mob-fire" id="mobFire" data-btn="fire" data-cust="fire" aria-label="Cast or Slash">
          <svg class="charge-ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle class="cr-track" cx="50" cy="50" r="44"/>
            <circle class="cr-fill" id="mobChargeFill" cx="50" cy="50" r="44" stroke-dasharray="${RING_CIRC.toFixed(1)}" stroke-dashoffset="${RING_CIRC.toFixed(1)}"/>
          </svg>
          <span class="ico">${ICONS.flame}</span><span class="lbl">FLAME</span>
        </button>

        <button type="button" class="mob-btn mob-block" id="mobBlock" data-btn="aim" data-cust="block" aria-label="Block" hidden>
          <span class="ico">${ICONS.block}</span><span class="lbl">BLOCK</span>
        </button>

        <button type="button" class="mob-btn mob-jump" id="mobJump" data-btn="jump" data-cust="jump" aria-label="Jump">
          <span class="ico">${ICONS.jump}</span><span class="lbl">JUMP</span>
        </button>

        <button type="button" class="mob-btn mob-crouch" id="mobCrouch" data-btn="crouch" data-cust="crouch" aria-label="Slide or Crouch">
          <span class="ico">${ICONS.crouch}</span><span class="lbl">SLIDE</span>
        </button>

        <button type="button" class="mob-btn mob-fly" id="mobFly" data-btn="fly" data-cust="fly" aria-label="Wingsuit Flight">
          <span class="ico">${ICONS.fly}</span><span class="lbl">FLY</span>
        </button>

        <button type="button" class="mob-btn mob-domain" id="mobDomain" data-btn="domain" data-cust="domain" aria-label="Domain Expansion">
          <svg class="dom-cd-ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle class="cr-track" cx="50" cy="50" r="44"/>
            <circle class="cr-fill" id="mobDomainFill" cx="50" cy="50" r="44" stroke-dasharray="${RING_CIRC.toFixed(1)}" stroke-dashoffset="0"/>
          </svg>
          <span class="ico">${ICONS.domain}</span><span class="lbl">DOMAIN</span>
        </button>

        <button type="button" class="mob-btn mob-grapple" id="mobGrapple" data-btn="grapple" data-cust="grapple" aria-label="Web Shooter">
          <span class="ico">${ICONS.grapple}</span><span class="lbl">WEB</span>
        </button>

        <button type="button" class="mob-btn mob-melee" id="mobMelee" data-btn="melee" data-cust="melee" aria-label="Quick Slash">
          <span class="ico">${ICONS.slash}</span><span class="lbl">CUT</span>
        </button>

        <button type="button" class="mob-btn mob-grenade" id="mobGrenade" data-btn="grenade" data-cust="grenade" aria-label="Fireball">
          <span class="ico">${ICONS.grenade}</span><span class="badge" id="mobNadeBadge">3</span>
        </button>
      </div>

      <div class="mob-weapons" id="mobWeapons" data-cust="weapons"></div>
      <button type="button" class="mob-arsenal" id="mobArsenal" aria-label="Open Arsenal Wheel">${ICONS.arsenal}<span>ARSENAL</span></button>

      <div class="mob-editor" id="mobEditor" hidden>
        <div class="mob-ed-bar">
          <div class="mob-ed-title">Customize HUD <b id="edSelName">Fire / Slash</b></div>
          <div class="mob-ed-presets">
            <select id="edPreset" aria-label="Layout Preset">
              <option value="default">Default</option>
              <option value="twothumb">2-Thumb</option>
              <option value="claw3">3-Finger Claw</option>
              <option value="claw4">4-Finger Claw</option>
              <option value="custom">Custom</option>
            </select>
            <label>Size <input type="range" id="edScale" min="65" max="150" step="5" value="100"><span id="edScaleV">100%</span></label>
            <label>Opacity <input type="range" id="edOpacity" min="30" max="100" step="5" value="100"><span id="edOpacityV">100%</span></label>
          </div>
          <div class="mob-ed-btns">
            <button type="button" id="edResetOne" class="alt">Reset Item</button>
            <button type="button" id="edResetAll" class="alt">Reset All</button>
            <button type="button" id="edCancel" class="alt">Cancel</button>
            <button type="button" id="edSave" class="save">Save</button>
          </div>
        </div>
        <div class="mob-ed-hint">Drag any glowing control to reposition · tap to select size &amp; opacity</div>
      </div>

      <div class="mob-rotate" id="mobRotate">
        <div class="mob-rotate-card">
          <div class="mob-rotate-icon">📱↻</div>
          <div class="mob-rotate-title">Rotate for Landscape</div>
          <div class="mob-rotate-sub">Scenario-aware CODM / BGMI / Free Fire touch layout</div>
          <button type="button" id="mobRotateDismiss">Continue in Portrait</button>
        </div>
      </div>
    `;
    this.hudRoot.appendChild(wrap);
    const q = (id) => wrap.querySelector('#' + id);
    this.el = {
      wrap,
      top: q('mobTop'), fps: q('mobFps'), radar: q('mobRadar'), score: q('mobScore'), edit: q('mobEdit'), music: q('mobMusic'), full: q('mobFull'), pause: q('mobPause'),
      flightHud: q('mobFlightHud'), spd: q('mobSpd'), alt: q('mobAlt'), stall: q('mobStall'),
      moveZone: q('mobMoveZone'), joy: q('mobJoy'), joyKnob: q('mobJoyKnob'), sprintLock: q('mobSprintLock'), sprintLbl: q('mobSprintLbl'),
      lookZone: q('mobLookZone'),
      fireL: q('mobFireL'), fire: q('mobFire'), chargeFill: q('mobChargeFill'),
      block: q('mobBlock'), jump: q('mobJump'), crouch: q('mobCrouch'),
      fly: q('mobFly'), domain: q('mobDomain'), domainFill: q('mobDomainFill'), grapple: q('mobGrapple'), melee: q('mobMelee'),
      grenade: q('mobGrenade'), nadeBadge: q('mobNadeBadge'), nadeCancel: q('mobNadeCancel'),
      focus: q('mobFocus'), weapons: q('mobWeapons'), arsenal: q('mobArsenal'),
      editor: q('mobEditor'), edSelName: q('edSelName'), edPreset: q('edPreset'),
      edScale: q('edScale'), edScaleV: q('edScaleV'), edOpacity: q('edOpacity'), edOpacityV: q('edOpacityV'),
      edResetOne: q('edResetOne'), edResetAll: q('edResetAll'), edCancel: q('edCancel'), edSave: q('edSave'),
      rotate: q('mobRotate'), rotateDismiss: q('mobRotateDismiss'),
    };
  }

  _custEl(id) {
    return this.el.wrap.querySelector(`[data-cust="${id}"]`);
  }

  _applyHudLayout() {
    const gScale = Math.max(0.75, Math.min(1.3, (this.opts.hudScale ?? 100) / 100));
    const gAlpha = Math.max(0.4, Math.min(1, (this.opts.hudOpacity ?? 100) / 100));
    for (const c of CUSTOMIZABLE_ITEMS) {
      const node = this._custEl(c.id);
      if (!node) continue;
      const it = this.hudLayout[c.id] || { dx: 0, dy: 0, scale: 1, opacity: 1 };
      const sc = +(gScale * it.scale).toFixed(3);
      const op = +(gAlpha * it.opacity).toFixed(2);
      if (c.id === 'weapons') {
        node.style.setProperty('--cx', `${it.dx}px`);
        node.style.setProperty('--cy', `${it.dy}px`);
        node.style.setProperty('--cs', String(sc));
        node.style.transform = `translate3d(calc(-50% + ${it.dx}px), ${it.dy}px, 0) scale(${sc})`;
      } else if (c.id === 'joy') {
        node.style.setProperty('--cx', `${it.dx}px`);
        node.style.setProperty('--cy', `${it.dy}px`);
        node.style.setProperty('--cs', String(sc));
        node.style.marginLeft = `${it.dx}px`;
        node.style.marginBottom = `${-it.dy}px`;
        node.style.transform = sc !== 1 ? `scale(${sc})` : '';
      } else {
        node.style.translate = `${it.dx}px ${it.dy}px`;
        node.style.scale = String(sc);
      }
      node.style.opacity = String(op);
    }
  }

  openEditor() {
    if (!this.enabled) this.setEnabled(true);
    this.reset();
    this._editBackup = JSON.parse(JSON.stringify({ preset: this.hudPreset, items: this.hudLayout }));
    this.editing = true;
    this.hudRoot.classList.add('editing-hud');
    this.el.wrap.classList.add('editing');
    this.el.editor.hidden = false;
    this.el.edPreset.value = this.hudPreset;
    // Ensure weapon slots exist so user can drag the Weapon Bar even if opened from Start screen
    if (this.el.weapons.children.length === 0) {
      this.el.weapons.innerHTML = ['FIRE', 'STORM', 'VOID', 'BLADE', 'RINGS', 'LASER', 'JERICHO'].map((nm, i) => `
        <button type="button" data-slot="${i}" class="mob-wslot${i === 0 ? ' active' : ''}">
          <span class="wn">${i + 1}</span><span class="wname">${nm}</span><span class="wammo">${i === 3 || i === 4 ? '∞' : '100'}</span>
        </button>`).join('');
    }
    this._selectEditItem(this._editSelected || 'fire');
    this._applyHudLayout();
  }

  closeEditor(save = true) {
    if (!this.editing) return;
    if (!save && this._editBackup) {
      this.hudPreset = this._editBackup.preset;
      this.hudLayout = this._editBackup.items;
    } else if (save) {
      this._saveLayout();
    }
    this.editing = false;
    this._editDrag = null;
    this._editBackup = null;
    this.hudRoot.classList.remove('editing-hud');
    this.el.wrap.classList.remove('editing');
    this.el.editor.hidden = true;
    for (const el of this.el.wrap.querySelectorAll('.cust-selected')) el.classList.remove('cust-selected');
    this._applyHudLayout();
    if (this.cb.onEditClose) this.cb.onEditClose(save);
  }

  _selectEditItem(id) {
    this._editSelected = id;
    for (const el of this.el.wrap.querySelectorAll('.cust-selected')) el.classList.remove('cust-selected');
    const target = this._custEl(id);
    if (target) target.classList.add('cust-selected');
    const meta = CUSTOMIZABLE_ITEMS.find((c) => c.id === id) || CUSTOMIZABLE_ITEMS[0];
    const it = this.hudLayout[id] || { dx: 0, dy: 0, scale: 1, opacity: 1 };
    this.el.edSelName.textContent = meta.label;
    this.el.edScale.value = String(Math.round(it.scale * 100));
    this.el.edScaleV.textContent = `${Math.round(it.scale * 100)}%`;
    this.el.edOpacity.value = String(Math.round(it.opacity * 100));
    this.el.edOpacityV.textContent = `${Math.round(it.opacity * 100)}%`;
  }

  _coalescedDeltas(e, last) {
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    if (!events || events.length === 0) {
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last.x = e.clientX; last.y = e.clientY;
      return [{ dx, dy }];
    }
    const out = [];
    for (const ev of events) {
      const dx = ev.clientX - last.x, dy = ev.clientY - last.y;
      last.x = ev.clientX; last.y = ev.clientY;
      if (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08) out.push({ dx, dy });
    }
    return out;
  }

  _lookContext(source, dragDist = 0) {
    const ps = this._getPlayerState() || {};
    const firing = this.btnPtrs.has('fire') || this.btnPtrs.has('fireL') || source === 'fire';
    const blocking = !!ps.blocking;
    const assistFactor = (!ps.flying && this.opts.aimAssist !== 'off' && this.cb.getAimAssistFactor)
      ? this.cb.getAimAssistFactor(this.opts.aimAssist)
      : 1;
    return {
      flying: !!ps.flying,
      blocking,
      firing,
      source,
      dragDist,
      assistFactor,
    };
  }

  _queueLookDrag(dx, dy, source, dragDist = 0) {
    if (Math.abs(dx) < 0.08 && Math.abs(dy) < 0.08) return;
    const d = resolveEffectiveLook(dx, dy, this.opts, this._lookContext(source, dragDist));
    if (d.x || d.y) this.smoother.push(d.x, d.y);
  }

  _gyroSens() {
    const ps = this._getPlayerState() || {};
    const adsActive = this.btnPtrs.has('fire') || this.btnPtrs.has('fireL') || !!ps.blocking;
    const pct = adsActive ? (this.opts.gyroAdsSens ?? this.opts.gyroSens ?? 200) : (this.opts.gyroSens ?? 180);
    return BASE_GYRO_SENS * (pct / 100);
  }

  _tap(kind = 'tap', pitch = 1) {
    if (this.input && this.input.haptic) this.input.haptic(kind);
    if (this.cb.onUiTap) this.cb.onUiTap(pitch);
  }

  _stopEvent(e) { e.preventDefault(); e.stopPropagation(); }
  _markTouchActive() { this.input.setTouchActive(); }
  _capture(el, id) { try { el.setPointerCapture(id); } catch (_) { /* ignore */ } }
  _releaseCapture(el, id) { try { if (el.hasPointerCapture && el.hasPointerCapture(id)) el.releasePointerCapture(id); } catch (_) { /* ignore */ } }

  _bindEditorEvents() {
    const el = this.el;
    el.editor.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.edPreset.addEventListener('change', () => {
      const key = el.edPreset.value;
      if (key !== 'custom') {
        this.hudPreset = key;
        this.hudLayout = mergeHudLayout(key, {});
        this._applyHudLayout();
        this._selectEditItem(this._editSelected);
      }
    });
    el.edScale.addEventListener('input', () => {
      const id = this._editSelected;
      const it = this.hudLayout[id] || { dx: 0, dy: 0, scale: 1, opacity: 1 };
      it.scale = Number(el.edScale.value) / 100;
      this.hudLayout[id] = clampLayoutItem(it);
      this.hudPreset = 'custom'; el.edPreset.value = 'custom';
      el.edScaleV.textContent = `${el.edScale.value}%`;
      this._applyHudLayout();
    });
    el.edOpacity.addEventListener('input', () => {
      const id = this._editSelected;
      const it = this.hudLayout[id] || { dx: 0, dy: 0, scale: 1, opacity: 1 };
      it.opacity = Number(el.edOpacity.value) / 100;
      this.hudLayout[id] = clampLayoutItem(it);
      this.hudPreset = 'custom'; el.edPreset.value = 'custom';
      el.edOpacityV.textContent = `${el.edOpacity.value}%`;
      this._applyHudLayout();
    });
    el.edResetOne.addEventListener('click', (e) => {
      e.stopPropagation();
      delete this.hudLayout[this._editSelected];
      this.hudPreset = 'custom'; el.edPreset.value = 'custom';
      this._applyHudLayout();
      this._selectEditItem(this._editSelected);
    });
    el.edResetAll.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hudPreset = 'default'; el.edPreset.value = 'default';
      this.hudLayout = {};
      this._applyHudLayout();
      this._selectEditItem(this._editSelected);
    });
    el.edCancel.addEventListener('click', (e) => { e.stopPropagation(); this.closeEditor(false); });
    el.edSave.addEventListener('click', (e) => { e.stopPropagation(); this.closeEditor(true); });

    // Capture-phase drag listener for customizable elements when editing is active
    el.wrap.addEventListener('pointerdown', (e) => {
      if (!this.editing) return;
      if (e.target.closest('#mobEditor')) return;
      const cust = e.target.closest('[data-cust]');
      if (!cust) return;
      this._stopEvent(e);
      const id = cust.dataset.cust;
      this._selectEditItem(id);
      const cur = this.hudLayout[id] || { dx: 0, dy: 0, scale: 1, opacity: 1 };
      this._editDrag = { id, pid: e.pointerId, startX: e.clientX, startY: e.clientY, baseDx: cur.dx, baseDy: cur.dy, el: cust };
      this._capture(cust, e.pointerId);
    }, true);
    el.wrap.addEventListener('pointermove', (e) => {
      if (!this.editing || !this._editDrag || e.pointerId !== this._editDrag.pid) return;
      this._stopEvent(e);
      const d = this._editDrag;
      const cur = this.hudLayout[d.id] || { dx: 0, dy: 0, scale: 1, opacity: 1 };
      this.hudLayout[d.id] = clampLayoutItem({ ...cur, dx: d.baseDx + (e.clientX - d.startX), dy: d.baseDy + (e.clientY - d.startY) });
      this.hudPreset = 'custom'; el.edPreset.value = 'custom';
      this._applyHudLayout();
    }, true);
    const endEditDrag = (e) => {
      if (!this._editDrag || e.pointerId !== this._editDrag.pid) return;
      this._stopEvent(e);
      this._releaseCapture(this._editDrag.el, e.pointerId);
      this._editDrag = null;
    };
    el.wrap.addEventListener('pointerup', endEditDrag, true);
    el.wrap.addEventListener('pointercancel', endEditDrag, true);
  }

  _bindEvents() {
    const el = this.el;
    el.wrap.addEventListener('contextmenu', (e) => e.preventDefault());
    el.wrap.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

    this._bindEditorEvents();

    el.pause.addEventListener('pointerdown', (e) => { if (this.editing) return; this._stopEvent(e); this._markTouchActive(); this._tap('tap', 0.9); if (this.cb.onPause) this.cb.onPause(); });
    el.edit.addEventListener('pointerdown', (e) => { if (this.editing) return; this._stopEvent(e); this._markTouchActive(); this._tap('tap', 1.1); if (this.cb.onPause) this.cb.onPause(); this.openEditor(); });
    el.music.addEventListener('pointerdown', (e) => { if (this.editing) return; this._stopEvent(e); this._markTouchActive(); this._tap('tap', 1.05); if (this.cb.onMusic) this.cb.onMusic(); });
    el.score.addEventListener('pointerdown', (e) => { if (this.editing) return; this._stopEvent(e); this._markTouchActive(); this._tap('tap', 1.0); if (this.cb.onToggleScore) this.cb.onToggleScore(); });
    el.full.addEventListener('pointerdown', (e) => { if (this.editing) return; this._stopEvent(e); this._markTouchActive(); this._tap('tap', 1.15); this.toggleFullscreen(); });
    el.rotateDismiss.addEventListener('pointerdown', (e) => { this._stopEvent(e); this.portraitDismissed = true; this._updateOrientation(); });

    let _slotHoldT = null, _slotHoldFired = false;
    el.weapons.addEventListener('pointerdown', (e) => {
      if (this.editing) return;
      const btn = e.target.closest('button[data-slot]');
      if (!btn) return;
      this._stopEvent(e);
      this._markTouchActive();
      _slotHoldFired = false;
      clearTimeout(_slotHoldT);
      _slotHoldT = setTimeout(() => {
        _slotHoldFired = true;
        this._tap('lock', 1.15);
        if (this.cb.onOpenArsenal) this.cb.onOpenArsenal();
      }, 420);
      this._tap('tap', 1.25);
      if (this.cb.onSelectSlot) this.cb.onSelectSlot(Number(btn.dataset.slot));
    });
    const clearSlotHold = () => { clearTimeout(_slotHoldT); _slotHoldT = null; };
    el.weapons.addEventListener('pointerup', clearSlotHold);
    el.weapons.addEventListener('pointercancel', clearSlotHold);
    if (el.arsenal) {
      el.arsenal.addEventListener('pointerdown', (e) => {
        if (this.editing) return;
        this._stopEvent(e);
        this._markTouchActive();
        this._tap('lock', 1.2);
        if (this.cb.onOpenArsenal) this.cb.onOpenArsenal();
      });
    }

    // ---- Dynamic Floating / Fixed Joystick (BGMI & CODM style) ----
    el.moveZone.addEventListener('pointerdown', (e) => {
      if (this.editing || this.joyPtr !== null) return;
      this._stopEvent(e);
      this._markTouchActive();
      this.joyPtr = e.pointerId;
      this.sprintLocked = false;
      this._capture(el.moveZone, e.pointerId);
      const rect = el.moveZone.getBoundingClientRect();
      const r = this.joyRadius;
      let cx, cy;
      if (this.opts.joyMode === 'fixed') {
        const jr = el.joy.getBoundingClientRect();
        cx = jr.left + jr.width * 0.5;
        cy = jr.top + jr.height * 0.5;
      } else {
        cx = Math.max(rect.left + r * 0.7, Math.min(rect.right - r * 0.7, e.clientX));
        cy = Math.max(rect.top + r * 0.9, Math.min(rect.bottom - r * 0.7, e.clientY));
        el.joy.style.left = (cx - rect.left) + 'px';
        el.joy.style.top = (cy - rect.top) + 'px';
        el.joy.style.bottom = 'auto';
        el.joy.style.marginLeft = '0px';
        el.joy.style.marginBottom = '0px';
      }
      this.joyOrigin = { x: cx, y: cy };
      el.joy.classList.add('active');
      this._updateJoystick(e.clientX - cx, e.clientY - cy);
    });
    const onJoyMove = (e) => {
      if (e.pointerId !== this.joyPtr) return;
      this._stopEvent(e);
      this._markTouchActive();
      this._updateJoystick(e.clientX - this.joyOrigin.x, e.clientY - this.joyOrigin.y);
    };
    const onJoyEnd = (e) => {
      if (e.pointerId !== this.joyPtr) return;
      this._stopEvent(e);
      this._releaseCapture(el.moveZone, e.pointerId);
      const keepLock = this.opts.autoSprint && this.joyState.inLockZone;
      this.joyPtr = null;
      this.sprintLocked = keepLock;
      if (keepLock) this._tap('lock', 1.3);
      el.joy.classList.remove('active');
      el.joy.style.left = '';
      el.joy.style.top = '';
      el.joy.style.bottom = '';
      const jit = this.hudLayout.joy || { dx: 0, dy: 0 };
      el.joy.style.marginLeft = `${jit.dx}px`;
      el.joy.style.marginBottom = `${-jit.dy}px`;
      el.joyKnob.style.transform = '';
      if (keepLock) {
        this.joyState = { x: 0, y: 1, normX: 0, normY: 1, mag: 1, knobX: 0, knobY: -this.joyRadius, sprinting: true, inSprintZone: true, inLockZone: true, dead: false };
      } else {
        this.joyState = computeJoystick(0, 0, this.joyRadius, 0.08, 0.86, this.opts.autoSprint);
      }
      el.sprintLock.classList.toggle('locked', this.sprintLocked);
      el.sprintLock.classList.remove('hot');
      this._syncTouchState();
    };
    el.moveZone.addEventListener('pointermove', onJoyMove);
    el.moveZone.addEventListener('pointerup', onJoyEnd);
    el.moveZone.addEventListener('pointercancel', onJoyEnd);

    // ---- Right Look / Flight-Steer Zone (with 120Hz/240Hz coalesced sampling + distance accel tracking) ----
    el.lookZone.addEventListener('pointerdown', (e) => {
      if (this.editing || this.lookPtr !== null) return;
      this._stopEvent(e);
      this._markTouchActive();
      this.lookPtr = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
      this.lookDragDist = 0;
      this._capture(el.lookZone, e.pointerId);
    });
    const onLookMove = (e) => {
      if (e.pointerId !== this.lookPtr) return;
      this._stopEvent(e);
      this._markTouchActive();
      for (const s of this._coalescedDeltas(e, this.lookLast)) {
        this.lookDragDist += Math.hypot(s.dx, s.dy);
        this._queueLookDrag(s.dx, s.dy, 'look', this.lookDragDist);
      }
    };
    const onLookEnd = (e) => {
      if (e.pointerId !== this.lookPtr) return;
      this._stopEvent(e);
      this._releaseCapture(el.lookZone, e.pointerId);
      this.lookPtr = null;
      this.lookDragDist = 0;
    };
    el.lookZone.addEventListener('pointermove', onLookMove);
    el.lookZone.addEventListener('pointerup', onLookEnd);
    el.lookZone.addEventListener('pointercancel', onLookEnd);

    // ---- Primary Cast / Slash / Void Slash (coalesced drag-to-aim & Free Fire lift) ----
    this._bindHoldDragButton(el.fire, 'fire', {
      onDown: (e) => { this.fireLast = { x: e.clientX, y: e.clientY }; this.fireDragDist = 0; this._tap('tap', 0.92); },
      onMove: (e) => {
        if (!this.fireLast || !this.opts.fireAim) return;
        for (const s of this._coalescedDeltas(e, this.fireLast)) {
          this.fireDragDist += Math.hypot(s.dx, s.dy);
          this._queueLookDrag(s.dx, s.dy, 'fire', this.fireDragDist);
        }
      },
      onUp: () => { this.fireLast = null; this.fireDragDist = 0; },
    });

    // ---- Secondary Left Fire ----
    this._bindHoldDragButton(el.fireL, 'fireL', { onDown: () => { this._tap('tap', 0.92); } });

    // ---- Runeblade Hold-to-Block ----
    this._bindHoldDragButton(el.block, 'aim', { onDown: () => { this._tap('tap', 0.85); } });

    // ---- Jump / Wall Jump / Double Jump / Grapple Launch / Flight Climb ----
    this._bindHoldDragButton(el.jump, 'jump', { onDown: () => { this._tap('tap', 1.15); } });

    // ---- Smart Crouch / One-Tap Slide / Air Dash / Flight Dive ----
    el.crouch.addEventListener('pointerdown', (e) => {
      if (this.editing || this.btnPtrs.has('crouch')) return;
      this._stopEvent(e);
      this._markTouchActive();
      this._capture(el.crouch, e.pointerId);
      this.btnPtrs.set('crouch', e.pointerId);
      el.crouch.classList.add('down');

      const ps = this._getPlayerState();
      if (ps && ps.flying) {
        this.crouchToggled = false;
        this.slideLatchT = 0;
        this.slideStarted = false;
      } else if (ps && !ps.onGround) {
        this._dashPulse = 0.08;
        this.crouchToggled = false;
        this.slideLatchT = 0;
        this.slideStarted = false;
        this._tap('lock', 1.25);
      } else if (ps && shouldLatchSlide(ps.onGround, ps.hspeed, ps.sliding)) {
        this.crouchToggled = false;
        this.slideLatchT = 1.05;
        this.slideStarted = false;
        this.sprintLocked = false;
        this._tap('lock', 0.95);
      } else if (ps && ps.sliding) {
        this.slideLatchT = 0;
        this.slideStarted = false;
        this.crouchToggled = false;
        this._tap('tap', 0.85);
      } else {
        this.crouchToggled = !this.crouchToggled;
        this.slideLatchT = 0;
        this.slideStarted = false;
        this._tap('tap', 0.85);
      }
      this._syncTouchState();
    });
    const endCrouch = (e) => {
      if (this.btnPtrs.get('crouch') !== e.pointerId) return;
      this._stopEvent(e);
      this._releaseCapture(el.crouch, e.pointerId);
      this.btnPtrs.delete('crouch');
      el.crouch.classList.remove('down');
      this._syncTouchState();
    };
    el.crouch.addEventListener('pointerup', endCrouch);
    el.crouch.addEventListener('pointercancel', endCrouch);

    // ---- Flight Toggle (spread / fold wings) ----
    el.fly.addEventListener('pointerdown', (e) => {
      if (this.editing) return;
      this._stopEvent(e);
      this._markTouchActive();
      this._flyPulse = 0.09;
      this.crouchToggled = false;
      this.slideLatchT = 0;
      this._tap('lock', 1.2);
      this.input.pulseTouchButton('fly');
      this._syncTouchState();
    });

    // ---- Domain Expansion ----
    el.domain.addEventListener('pointerdown', (e) => {
      if (this.editing) return;
      this._stopEvent(e);
      this._markTouchActive();
      this._tap('lock', 0.78);
      if (this.cb.onDomain) this.cb.onDomain();
    });

    // ---- Quick Runeblade Slash ----
    this._bindHoldDragButton(el.melee, 'melee', { onDown: () => { this._meleePulse = 0.08; this._tap('tap', 1.15); } });

    // ---- Focus Dash Strike ----
    this._bindHoldDragButton(el.focus, 'focus', { onDown: () => { this._dashPulse = 0.08; this._tap('lock', 1.35); } });

    // ---- Grapple Hook (hold to reel + coalesced drag to steer) ----
    this._bindHoldDragButton(el.grapple, 'grapple', {
      onDown: (e) => { this.grappleLast = { x: e.clientX, y: e.clientY }; this._tap('tap', 1.05); },
      onMove: (e) => {
        if (!this.grappleLast) return;
        for (const s of this._coalescedDeltas(e, this.grappleLast)) this._queueLookDrag(s.dx, s.dy, 'grapple');
      },
      onUp: () => { this.grappleLast = null; },
    });

    // ---- Fireball (hold to charge + coalesced drag to aim + drag onto Cancel X) ----
    el.grenade.addEventListener('pointerdown', (e) => {
      if (this.editing || this.nadePtr !== null) return;
      this._stopEvent(e);
      this._markTouchActive();
      this._capture(el.grenade, e.pointerId);
      this.nadePtr = e.pointerId;
      this.nadeLast = { x: e.clientX, y: e.clientY };
      this.nadeCanceled = false;
      this.btnPtrs.set('grenade', e.pointerId);
      el.grenade.classList.add('down');
      el.nadeCancel.hidden = false;
      el.nadeCancel.classList.remove('hot');
      this._tap('tap', 0.9);
      this._syncTouchState();
    });
    const onNadeMove = (e) => {
      if (e.pointerId !== this.nadePtr) return;
      this._stopEvent(e);
      this._markTouchActive();
      if (this.nadeLast) {
        for (const s of this._coalescedDeltas(e, this.nadeLast)) this._queueLookDrag(s.dx, s.dy, 'grenade');
      }
      const inCancel = isInCancelZone(e.clientX, e.clientY, el.nadeCancel.getBoundingClientRect());
      if (inCancel && !this.nadeCanceled) this._tap('cancel', 0.72);
      this.nadeCanceled = inCancel;
      el.nadeCancel.classList.toggle('hot', inCancel);
    };
    const onNadeEnd = (e) => {
      if (e.pointerId !== this.nadePtr) return;
      this._stopEvent(e);
      this._releaseCapture(el.grenade, e.pointerId);
      const cancel = this.nadeCanceled || e.type === 'pointercancel';
      this.nadePtr = null;
      this.nadeLast = null;
      this.nadeCanceled = false;
      this.btnPtrs.delete('grenade');
      el.grenade.classList.remove('down');
      el.nadeCancel.hidden = true;
      el.nadeCancel.classList.remove('hot');
      if (cancel) { this._tap('cancel', 0.7); if (this.cb.onCancelGrenade) this.cb.onCancelGrenade(); }
      this._syncTouchState();
    };
    el.grenade.addEventListener('pointermove', onNadeMove);
    el.grenade.addEventListener('pointerup', onNadeEnd);
    el.grenade.addEventListener('pointercancel', onNadeEnd);

    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
    window.addEventListener('resize', () => this._updateOrientation());
    window.addEventListener('orientationchange', () => {
      this.gyroPrev = { beta: null, gamma: null };
      this._updateOrientation();
    });
  }

  _bindHoldDragButton(button, name, hooks = {}) {
    button.addEventListener('pointerdown', (e) => {
      if (this.editing || this.btnPtrs.has(name)) return;
      this._stopEvent(e);
      this._markTouchActive();
      this._capture(button, e.pointerId);
      this.btnPtrs.set(name, e.pointerId);
      button.classList.add('down');
      if (hooks.onDown) hooks.onDown(e);
      this._syncTouchState();
    });
    if (hooks.onMove) {
      button.addEventListener('pointermove', (e) => {
        if (this.btnPtrs.get(name) !== e.pointerId) return;
        this._stopEvent(e);
        this._markTouchActive();
        hooks.onMove(e);
      });
    }
    const end = (e) => {
      if (this.btnPtrs.get(name) !== e.pointerId) return;
      this._stopEvent(e);
      this._releaseCapture(button, e.pointerId);
      this.btnPtrs.delete(name);
      button.classList.remove('down');
      if (hooks.onUp) hooks.onUp(e);
      this._syncTouchState();
    };
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
  }

  _updateJoystick(dx, dy) {
    const st = computeJoystick(dx, dy, this.joyRadius, 0.08, 0.86, this.opts.autoSprint);
    this.joyState = st;
    this.el.joyKnob.style.transform = `translate3d(${st.knobX.toFixed(1)}px, ${st.knobY.toFixed(1)}px, 0)`;
    this.el.sprintLock.classList.toggle('hot', st.inLockZone);
    this.el.sprintLock.classList.toggle('locked', this.sprintLocked || st.inSprintZone);
    this._syncTouchState();
  }

  _getPlayerState() {
    return this.cb.getPlayerState ? this.cb.getPlayerState() : null;
  }

  _syncTouchState() {
    if (this.editing) return;
    const ps = this._getPlayerState();
    const wk = ps && ps.weaponKind;
    const hasSecondary = !!wk;
    const flying = ps && ps.flying;
    const blockActive = hasSecondary && !flying && this.btnPtrs.has('aim');
    const crouchHeld = this.btnPtrs.has('crouch');
    const crouchActive = flying ? crouchHeld : (crouchHeld || this.crouchToggled || this.slideLatchT > 0);
    const fireActive = this.btnPtrs.has('fire') || this.btnPtrs.has('fireL') || (!!this._autoFireActive && !flying && !blockActive);

    if (this.joyState.y < 0.05) this.sprintLocked = false;
    const sprintActive = this.opts.autoSprint && (!crouchActive || flying) && (this.sprintLocked || this.joyState.sprinting);

    this.input.setTouchMove(this.joyState.x, this.joyState.y);
    this.input.setTouchButtons({
      fire: fireActive,
      aim: blockActive,
      jump: this.btnPtrs.has('jump'),
      crouch: crouchActive,
      sprint: sprintActive,
      grapple: this.btnPtrs.has('grapple'),
      melee: this.btnPtrs.has('melee') || this._meleePulse > 0,
      dash: this.btnPtrs.has('focus') || this._dashPulse > 0,
      grenade: this.btnPtrs.has('grenade'),
      fly: this._flyPulse > 0,
    });
    this.el.crouch.classList.toggle('latched', !flying && (this.crouchToggled || this.slideLatchT > 0));
  }

  setOptions(partial = {}) {
    Object.assign(this.opts, partial);
    if (partial.gyroMode !== undefined) this.opts.gyro = partial.gyroMode !== 'off';
    else if (partial.gyro !== undefined) this.opts.gyroMode = partial.gyro ? (this.opts.gyroMode === 'ads' ? 'ads' : 'always') : 'off';
    if (partial.mode !== undefined) this.setEnabled(resolveTouchEnabled(this.opts.mode));
    if (partial.gyro !== undefined || partial.gyroMode !== undefined) this._syncGyroListener();
    if (partial.joyMode !== undefined) this.el.joy.classList.toggle('fixed-joy', this.opts.joyMode === 'fixed');
    if (!this.opts.autoSprint) this.sprintLocked = false;
    this.el.sprintLock.hidden = !this.opts.autoSprint;
    if (partial.hudScale !== undefined || partial.hudOpacity !== undefined) this._applyHudLayout();
    this._syncTouchState();
  }

  setEnabled(on) {
    const next = !!on;
    if (next === this.enabled) return;
    this.enabled = next;
    this.hudRoot.classList.toggle('touch', next);
    this.input.setTouchMode(next);
    if (!next) { if (this.editing) this.closeEditor(false); this.reset(); }
    this._syncGyroListener();
    this._updateOrientation();
    if (next) this._applyHudLayout();
  }

  _updateOrientation() {
    if (!this.enabled) { this.el.rotate.classList.remove('show'); return; }
    const isPortrait = window.innerHeight > window.innerWidth * 1.05;
    this.el.rotate.classList.toggle('show', isPortrait && !this.portraitDismissed);
  }

  async enableGyroWithPermission(mode = 'always') {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return false; } catch (_) { return false; }
    }
    this.opts.gyroMode = mode === 'off' ? 'always' : mode;
    this.opts.gyro = true;
    this._syncGyroListener();
    return true;
  }

  _syncGyroListener() {
    window.removeEventListener('deviceorientation', this._gyroBound);
    this.gyroPrev = { beta: null, gamma: null };
    const active = this.opts.gyroMode ? this.opts.gyroMode !== 'off' : !!this.opts.gyro;
    if (this.enabled && active && typeof window !== 'undefined') {
      window.addEventListener('deviceorientation', this._gyroBound);
    }
  }

  _onGyro(e) {
    const mode = this.opts.gyroMode || (this.opts.gyro ? 'always' : 'off');
    if (!this.enabled || mode === 'off' || this.editing) return;
    if (mode === 'ads') {
      const ps = this._getPlayerState() || {};
      const adsActive = this.btnPtrs.has('fire') || this.btnPtrs.has('fireL') || !!ps.blocking;
      if (!adsActive) { this.gyroPrev = { beta: e.beta, gamma: e.gamma }; return; }
    }
    const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
      ? screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : 0);
    const d = computeGyroDelta(e.beta, e.gamma, this.gyroPrev.beta, this.gyroPrev.gamma, angle, this._gyroSens());
    this.gyroPrev = { beta: e.beta, gamma: e.gamma };
    if (d.x || d.y) this.smoother.push(d.x, d.y);
  }

  toggleFullscreen() {
    if (this.cb.onFullscreen) { this.cb.onFullscreen(); return; }
    try {
      if (!document.fullscreenElement) {
        const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        if (p && p.then) p.then(() => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => {});
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) { /* unsupported */ }
  }

  reset() {
    this.joyPtr = null;
    this.lookPtr = null;
    this.nadePtr = null;
    this.fireLast = null;
    this.grappleLast = null;
    this.nadeLast = null;
    this.nadeCanceled = false;
    this.sprintLocked = false;
    this.crouchToggled = false;
    this.slideLatchT = 0;
    this.slideStarted = false;
    this._dashPulse = 0;
    this._meleePulse = 0;
    this._flyPulse = 0;
    this._autoFireActive = false;
    this.btnPtrs.clear();
    this.smoother.reset();
    this.joyState = computeJoystick(0, 0, this.joyRadius, 0.08, 0.86, this.opts.autoSprint);

    const el = this.el;
    el.joy.classList.remove('active');
    el.joy.style.left = '';
    el.joy.style.top = '';
    el.joy.style.bottom = '';
    const jit = this.hudLayout.joy || { dx: 0, dy: 0 };
    el.joy.style.marginLeft = `${jit.dx}px`;
    el.joy.style.marginBottom = `${-jit.dy}px`;
    el.joyKnob.style.transform = '';
    el.sprintLock.classList.remove('hot', 'locked');
    el.nadeCancel.hidden = true;
    el.nadeCancel.classList.remove('hot');
    for (const b of el.wrap.querySelectorAll('.mob-btn.down, .mob-btn.latched')) b.classList.remove('down', 'latched');
    this.input.clearTouch();
  }

  flushLook(dt) {
    if (!this.enabled || this.editing) return;
    const sm = this.smoother.flush(dt, this.opts.smoothing, this.opts.smoothStrength ?? 55);
    if (sm.x || sm.y) this.input.addTouchLook(sm.x, sm.y);
  }

  update(dt, snap, opts = {}) {
    if (!this.enabled || this.editing) return;

    if (!opts.skipLookFlush) this.flushLook(dt);

    if (this._dashPulse > 0) this._dashPulse = Math.max(0, this._dashPulse - dt);
    if (this._meleePulse > 0) this._meleePulse = Math.max(0, this._meleePulse - dt);
    if (this._flyPulse > 0) this._flyPulse = Math.max(0, this._flyPulse - dt);

    if (this.slideLatchT > 0) {
      if (snap.sliding) this.slideStarted = true;
      this.slideLatchT -= dt;
      if (snap.flying || this.btnPtrs.has('jump') || !snap.onGround || (this.slideStarted && !snap.sliding) || this.slideLatchT <= 0) {
        this.slideLatchT = 0;
        this.slideStarted = false;
        this._syncTouchState();
      }
    }

    if (!snap.playing || snap.menu || snap.domainState === 'cutscene') {
      if (this.joyPtr !== null || this.lookPtr !== null || this.btnPtrs.size > 0 || this.slideLatchT > 0 || this.crouchToggled || this._autoFireActive) {
        this.reset();
      }
      if (this.el.fps) this.el.fps.hidden = true;
      if (this.el.radar) this.el.radar.hidden = true;
      if (this._layoutCache.scenario !== 'cutscene') {
        this.el.wrap.dataset.scenario = 'cutscene';
        this._layoutCache.scenario = 'cutscene';
      }
      return;
    }

    this._autoFireActive = !!snap.autoFireFire;
    this._syncTouchState();

    // Optional FPS readout pill
    const showFps = !!snap.showFps && snap.playing && !snap.menu;
    if (this.el.fps) {
      this.el.fps.hidden = !showFps;
      if (showFps) {
        const fTxt = `${Math.round(snap.fps || 60)} FPS`;
        if (this._fpsTxt !== fTxt) { this._fpsTxt = fTxt; this.el.fps.textContent = fTxt; }
      }
    }
    // Optional circular threat radar (throttled ~18Hz to reduce 2D canvas churn on mobile)
    if (this.el.radar) {
      const showR = snap.showRadar !== false && snap.playing && !snap.menu && snap.domainState !== 'cutscene';
      this.el.radar.hidden = !showR;
      if (showR && snap.radar) {
        const nowR = performance.now();
        const rYaw = snap.radar.yaw || 0, rPx = snap.radar.px || 0, rPz = snap.radar.pz || 0;
        const moved = Math.abs(rYaw - (this._radYaw || 0)) > 0.08 || Math.abs(rPx - (this._radPx || 0)) > 1.5 || Math.abs(rPz - (this._radPz || 0)) > 1.5;
        if (!this._radAt || nowR - this._radAt >= 55 || moved) {
          this._radAt = nowR; this._radYaw = rYaw; this._radPx = rPx; this._radPz = rPz;
          this.drawRadar(snap.radar);
        }
      }
    }

    const sc = getScenarioLayout({
      weaponKind: snap.weaponKind,
      flying: snap.flying,
      grappling: snap.grappling,
      grappleTarget: snap.grappleTarget,
      sliding: snap.sliding,
      crouching: snap.crouching,
      onGround: snap.onGround,
      focusActive: snap.focusActive,
      online: snap.online,
      grenades: snap.grenades,
      nadeHeld: this.nadePtr !== null,
      domainState: snap.domainState,
      domainCd: snap.domainCd,
      domainLeft: snap.domainLeft,
      canCollapse: snap.canCollapse,
      chargeFrac: snap.chargeFrac,
      stalled: snap.stalled,
      airspeed: snap.airspeed,
      altitude: snap.altitude,
      manaLow: snap.manaLow,
      leftFire: this.opts.leftFire,
    });
    const c = this._layoutCache;

    if (c.scenario !== sc.scenario) this.el.wrap.dataset.scenario = sc.scenario;

    if (c.fireLabel !== sc.fireLabel || c.isSword !== sc.isSword || c.weaponKind !== snap.weaponKind) {
      const icoMap = { mjolnir: 'quake', katana: 'slash', storm: 'bolt', void: 'orb', tenrings: 'tenrings', crossbow: 'crossbow', laser: 'laser', quake: 'quake', glaive: 'glaive', starbow: 'starbow', reaper: 'reaper', mortar: 'mortar', jericho: 'jericho', flame: 'flame' };
      const ico = ICONS[icoMap[snap.weaponKind] || 'flame'];
      this.el.fire.querySelector('.ico').innerHTML = ico;
      this.el.fire.querySelector('.lbl').textContent = sc.fireLabel;
      this.el.fireL.querySelector('.ico').innerHTML = ico;
      c.weaponKind = snap.weaponKind;
    }
    if (c.blockLabel !== sc.blockLabel) {
      const bl = this.el.block.querySelector('.lbl');
      if (bl) bl.textContent = sc.blockLabel;
    }
    this.el.fire.classList.toggle('mana-low', sc.manaLow);
    this.el.fire.classList.toggle('charging', sc.chargeFrac > 0.01);
    this.el.fire.classList.toggle('charge-ready', sc.chargeReady);
    this.el.fire.dataset.charge = sc.chargeKind;
    const offset = (RING_CIRC * (1 - sc.chargeFrac)).toFixed(1);
    if (this._ringOffset !== offset) { this._ringOffset = offset; this.el.chargeFill.setAttribute('stroke-dashoffset', offset); }

    if (c.showLeftFire !== sc.showLeftFire) this.el.fireL.hidden = !sc.showLeftFire;
    if (c.showBlock !== sc.showBlock) this.el.block.hidden = !sc.showBlock;
    if (c.showMelee !== sc.showMelee) this.el.melee.hidden = !sc.showMelee;
    if (c.showFocus !== sc.showFocus) this.el.focus.hidden = !sc.showFocus;
    if (c.showScore !== sc.showScore) this.el.score.hidden = !sc.showScore;
    if (c.showGrapple !== sc.showGrapple) this.el.grapple.hidden = !sc.showGrapple;
    if (c.showGrenade !== sc.showGrenade) this.el.grenade.hidden = !sc.showGrenade;
    if (c.showFlightHud !== sc.showFlightHud) this.el.flightHud.hidden = !sc.showFlightHud;

    if (sc.showFlightHud) {
      if (this._spdTxt !== sc.airspeed) { this._spdTxt = sc.airspeed; this.el.spd.textContent = String(sc.airspeed); }
      if (this._altTxt !== sc.altitude) { this._altTxt = sc.altitude; this.el.alt.textContent = String(sc.altitude); }
      const nearStall = sc.stalled || sc.airspeed < 15;
      this.el.stall.hidden = !nearStall;
      this.el.flightHud.classList.toggle('stalling', nearStall);
    }

    if (c.sprintLabel !== sc.sprintLabel) this.el.sprintLbl.textContent = sc.sprintLabel;
    if (c.flyLabel !== sc.flyLabel) {
      this.el.fly.querySelector('.lbl').textContent = sc.flyLabel;
      this.el.fly.classList.toggle('latched', sc.flying);
    }
    if (c.jumpLabel !== sc.jumpLabel) {
      this.el.jump.querySelector('.ico').innerHTML = sc.flying ? ICONS.up : ICONS.jump;
      this.el.jump.querySelector('.lbl').textContent = sc.jumpLabel;
    }
    if (c.crouchLabel !== sc.crouchLabel || c.flying !== sc.flying) {
      this.el.crouch.querySelector('.ico').innerHTML = sc.flying ? ICONS.down : !snap.onGround ? ICONS.dash : snap.sliding ? ICONS.slide : ICONS.crouch;
      this.el.crouch.querySelector('.lbl').textContent = sc.crouchLabel;
    }
    if (c.grappleState !== sc.grappleState || c.grappleLabel !== sc.grappleLabel) {
      this.el.grapple.querySelector('.lbl').textContent = sc.grappleLabel;
      this.el.grapple.classList.toggle('target', sc.grappleState === 'target');
      this.el.grapple.classList.toggle('attached', sc.grappleState === 'attached');
    }
    if (c.domainLabel !== sc.domainLabel || c.domainReady !== sc.domainReady || c.domainActive !== sc.domainActive || c.canCollapse !== sc.canCollapse) {
      this.el.domain.querySelector('.lbl').textContent = sc.domainLabel;
      this.el.domain.classList.toggle('ready', sc.domainReady);
      this.el.domain.classList.toggle('active', sc.domainActive);
      this.el.domain.classList.toggle('collapse-ready', sc.canCollapse);
      this.el.domain.classList.toggle('cd', !sc.domainReady && !sc.domainActive);
    }
    if (this.el.domainFill) {
      const dMax = Math.max(1, snap.domainCdMax || 40);
      const dDur = Math.max(1, snap.domainDur || 10);
      const dFrac = sc.domainActive ? Math.max(0, Math.min(1, (snap.domainLeft || 0) / dDur))
        : sc.domainReady ? 1
        : Math.max(0, Math.min(1, 1 - (snap.domainCd || 0) / dMax));
      const dOff = (RING_CIRC * (1 - dFrac)).toFixed(1);
      if (this._domRingOff !== dOff) { this._domRingOff = dOff; this.el.domainFill.setAttribute('stroke-dashoffset', dOff); }
    }
    if (c.nadeCount !== sc.nadeCount || c.nadeEmpty !== sc.nadeEmpty) {
      this.el.nadeBadge.textContent = String(sc.nadeCount);
      this.el.grenade.classList.toggle('empty', sc.nadeEmpty);
    }
    this._layoutCache = { ...sc, weaponKind: snap.weaponKind };

    if (snap.slots) {
      const sk = snap.slots.map((s) => `${s.kind}|${s.active ? 1 : 0}|${s.ammo}|${s.empty ? 1 : 0}`).join(';');
      if (sk !== this._slotCache) {
        this._slotCache = sk;
        const container = this.el.weapons;
        if (container.children.length !== snap.slots.length) {
          container.innerHTML = snap.slots.map((s, i) => `
            <button type="button" data-slot="${i}" class="mob-wslot">
              <span class="wn">${i + 1}</span>
              <span class="wname">${WEAPON_SHORT[s.kind] || s.name}</span>
              <span class="wammo"></span>
            </button>`).join('');
        }
        for (let i = 0; i < snap.slots.length; i++) {
          const s = snap.slots[i];
          const btn = container.children[i];
          const cls = `mob-wslot${s.active ? ' active' : ''}${s.empty ? ' empty' : ''}`;
          if (btn.className !== cls) btn.className = cls;
          const wn = btn.querySelector('.wname');
          const lbl = WEAPON_SHORT[s.kind] || s.name;
          if (wn && wn.textContent !== lbl) wn.textContent = lbl;
          const wa = btn.querySelector('.wammo');
          const amt = String(s.ammo);
          if (wa && wa.textContent !== amt) wa.textContent = amt;
        }
      }
    }
  }

  drawRadar(data) {
    const cv = this.el.radar;
    if (!cv) return;
    const g = cv.getContext('2d');
    if (!g) return;
    const w = cv.width, h = cv.height, cx = w * 0.5, cy = h * 0.5, R = cx - 4;
    const range = data.range || 46;
    const scale = R / range;
    const cyaw = Math.cos(data.yaw || 0), syaw = Math.sin(data.yaw || 0);
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    // Dark tactical dial background
    g.fillStyle = 'rgba(12, 16, 30, 0.72)';
    g.fillRect(0, 0, w, h);
    // Range rings & crosshair ticks
    g.strokeStyle = 'rgba(217, 181, 106, 0.24)';
    g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, R * 0.5, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke();
    // Forward vision cone
    g.fillStyle = 'rgba(242, 193, 96, 0.14)';
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, -Math.PI * 0.5 - 0.55, -Math.PI * 0.5 + 0.55); g.closePath(); g.fill();
    const toRadar = (dx, dz) => {
      // Rotate world delta by player yaw so player forward is always UP on radar
      const rx = dx * cyaw - dz * syaw;
      const ry = dx * syaw + dz * cyaw;
      const d = Math.hypot(rx, ry);
      const cl = d > range * 0.94 ? (range * 0.94) / d : 1;
      return [cx + rx * cl * scale, cy + ry * cl * scale];
    };
    // Active domain ring
    if (data.domain) {
      const [dx, dy] = toRadar(data.domain.x - data.px, data.domain.z - data.pz);
      g.strokeStyle = data.domain.style === 'solar' ? 'rgba(255, 200, 90, 0.72)' : data.domain.style === 'void' ? 'rgba(100, 210, 255, 0.72)' : 'rgba(255, 92, 128, 0.72)';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(dx, dy, data.domain.r * scale, 0, Math.PI * 2); g.stroke();
    }
    // Pickups
    if (data.pickups) {
      for (const p of data.pickups) {
        const [x, y] = toRadar(p.x - data.px, p.z - data.pz);
        g.fillStyle = p.kind === 'health' ? '#5ef28f' : '#5bbcff';
        g.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    // Enemies / Elites / Bosses
    if (data.enemies) {
      for (const e of data.enemies) {
        const [x, y] = toRadar(e.x - data.px, e.z - data.pz);
        g.fillStyle = e.boss ? '#ffd95e' : e.elite ? '#c47dff' : '#ff5a52';
        const rad = e.boss ? 4.4 : e.elite ? 3.2 : 2.5;
        g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      }
    }
    // Player arrow
    g.fillStyle = '#fff5cf';
    g.beginPath(); g.moveTo(cx, cy - 5.5); g.lineTo(cx + 4, cy + 4); g.lineTo(cx, cy + 1.8); g.lineTo(cx - 4, cy + 4); g.closePath(); g.fill();
    g.restore();
    // Outer brass rim
    g.strokeStyle = 'rgba(217, 181, 106, 0.78)';
    g.lineWidth = 1.8;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  }
}
