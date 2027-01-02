// Game bootstrap: solo waves, free-for-all lobbies, checkpoints, scoring, screens and the loop.
// Online play is peer-to-peer: one player's browser hosts the lobby and keeps score, every
// player runs their own body, and each one tells the others what it did.
import * as THREE from 'three';
import { InkRenderer, INK, makeInkMaterial, loadMaterials, TIME_PRESETS, TOD_ORDER, detectGraphicsPreset } from './render.js';
import { World, SEE_THROUGH } from './physics.js';
import { Input } from './input.js';
import { buildLevel, LEVELS } from './level.js';
import { NavGrid } from './nav.js';
import { Effects } from './effects.js';
import { EnemyManager, BOSSES } from './enemies.js';
import { Player } from './player.js';
import { RemotePlayer, encodeLocal } from './players.js';
import { Net } from './net.js';
import { HUD, CONTROLS_HTML } from './hud.js';
import { audio } from './audio.js';
import { SpellFX } from './spellfx.js';
import { RealVFX } from './vfx_real.js';
import { Domain, DOMAIN_STYLES } from './domain.js';
import { spawnVoidOrb, spawnWave, spawnCleave } from './weapons.js';
import { rand, choose, clamp, damp } from './util.js';
import { detectLan } from './lan.js';
import { loadSoldier, buildSoldier, soldierAsset } from './soldier.js';
import { Grass } from './grass.js';
import { Ivy } from './ivy.js';
import { Nature } from './nature.js';
import { CastleProps } from './castle_props.js';
import { loadHeroAvatar, heroAsset, PlayerHeroShadow } from './player_avatar.js';
import { loadEnemyModels, enemyAssets } from './enemy_models.js';
import { loadWeaponModels, weaponAssets } from './weapon_models.js';
import { MjolnirAbilities, loadMjolnirAssets, mjolnirAssets } from './mjolnir.js';
import { IsraAlly, loadIsraAssets, israAssets } from './isra.js';
import { MobileControls, TOUCH_DEFAULTS, SENS_PRESETS, resolveTouchEnabled, computeAimAssistFactor, encodeShareCode, decodeShareCode } from './mobile.js';

const canvas = document.getElementById('c');
const R = new InkRenderer(canvas);
const world = new World();
const knownMap = (k) => (LEVELS.some((m) => m.key === k) ? k : LEVELS[0].key);
let mapKey = knownMap(localStorage.getItem('doodle_map') || 'castle');
let level = buildLevel(R.scene, world, mapKey, { arena: false });
let nav = new NavGrid(world, level.bounds, 1).build();
let loadedKey = mapKey, arenaLoaded = false;
audio.setTune(mapKey);
// the map in play: solo uses the picked map, a match uses the host's choice; a rebuild wipes broken props
function setLevel(key, on, force = false) {
  if (!force && key === loadedKey && on === arenaLoaded) return; loadedKey = key; arenaLoaded = on;
  for (const m of level.meshes) { R.scene.remove(m); if (m.geometry) m.geometry.dispose(); if (m.traverse) m.traverse((o) => { if (o !== m && o.geometry) o.geometry.dispose(); }); }
  if (level.vox) level.vox.dispose();
  level.animated.length = 0; world.clear();
  level = buildLevel(R.scene, world, key, { arena: on }); nav = new NavGrid(world, level.bounds, 1).build();
  ctx.level = level; ctx.nav = nav; if (window.__game) { window.__game.level = level; window.__game.nav = nav; }
  if (nature) nature.group.visible = key === 'castle' && !on;
  if (castleProps && castleProps.ready) castleProps.applyToLevel(level, key === 'castle' && !on);
  wireVoxels(); levelLights();
  R.invalidateStaticShadows(); R.renderer.compile(R.scene, R.camera);
  audio.setTune(key);
}
let nature = null, castleProps = null, playerShadow = null;
// the level's own lights (torches, lanterns) go to the renderer with each new level
function levelLights() { R.clearLights(); for (const l of (level.lights || [])) R.addLight(l); }
const setArena = (on) => setLevel(knownMap(net.active ? (lobby.map || mapKey) : mapKey), on);
// ---------------- destruction ----------------
// Every weapon and blast that breaks the castle goes through ctx.destroy: it carves the voxels here
// and tells the other players, who carve the same hole (the support checks then agree everywhere).
let navT = -1, navNext = null, grass = null, grassFireT = 0, ivy = null;
const ivyAtlas = new THREE.TextureLoader().loadAsync('./assets/grass/atlas.png');
function wireVoxels() {
  // the dense grass grows on the voxel ground (and replaces the old sparse tufts)
  if (grass) { grass.dispose(); grass = null; }
  if (ivy) { ivy.dispose(); ivy = null; }
  const vw = level.vox; if (!vw) return;
  // ivy grows up the stone walls (the same strands for every player: it's seeded)
  ivyAtlas.then((atlas) => { if (level.vox !== vw) return; atlas.anisotropy = 4; ivy = new Ivy(R.scene, vw, atlas); if (window.__game) window.__game.ivy = ivy; });
  grass = new Grass(R.scene, R.renderer); grass.build(vw); for (const m of level.meshes) if (m.userData.tufts) m.visible = false;
  const onCarve0 = vw.onCarve, onBand0 = vw.onCarveBand;
  vw.onCarve = (c, r) => { if (onCarve0) onCarve0(c, r); grass.touch(c.x - r, c.z - r, c.x + r, c.z + r); };
  vw.onCarveBand = (O, F, N, w, a0, a1) => { if (onBand0) onBand0(O, F, N, w, a0, a1); const xs = [], zs = []; for (const a of [a0, a1]) for (const o of [w, -w]) { xs.push(O.x + F.x * a + N.x * o); zs.push(O.z + F.z * a + N.z * o); } grass.touch(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)); };
  vw.fx = ctx.spellfx;
  // the world changed shape: its cached shadows are stale, and the enemies' routes get rebuilt once
  // it has been quiet for a moment
  vw.onChange = () => { R.invalidateStaticShadows(); navT = 1.2; };
  vw.isOccupied = (x, y, z) => {
    if (typeof player !== 'undefined' && player && player.alive) {
      const p = player.body.pos;
      if (Math.abs(x - p.x) < 0.72 && Math.abs(z - p.z) < 0.72 && y >= p.y - 0.15 && y <= p.y + player.body.height + 0.15) return true;
    }
    if (typeof enemies !== 'undefined' && enemies && enemies.enemies) {
      for (const e of enemies.enemies) {
        if (!e.alive) continue;
        const p = e.body.pos, r = e.body.halfW + 0.35;
        if (Math.abs(x - p.x) < r && Math.abs(z - p.z) < r && y >= p.y - 0.1 && y <= p.y + e.body.height + 0.1) return true;
      }
    }
    return false;
  };
  vw.onRepair = (pos, n) => { if (n > 8 && Math.random() < 0.3) audio.bulletImpact(pos); };
  vw.onDamageStage = (pos, stage, r = 1.8) => {
    const cP = new THREE.Vector3(pos.x, pos.y, pos.z);
    const rr = Math.max(1.2, r);
    const crN = stage === 1 ? 2 : stage === 2 ? 3 : 4;
    for (let i = 0; i < crN; i++) {
      const a = (i / crN) * Math.PI * 2 + Math.random() * 0.5;
      const off = new THREE.Vector3(Math.cos(a) * rr * 0.92, (Math.random() - 0.3) * rr * 0.7, Math.sin(a) * rr * 0.92);
      effects.crack(cP.clone().add(off), off.clone().normalize().negate(), 1.1 + stage * 0.45 + Math.random() * 0.4, INK.BLACK);
    }
    if (stage >= 2) {
      const chunks = stage === 2 ? 6 : 14;
      for (let i = 0; i < chunks; i++) {
        const sp = cP.clone().add(new THREE.Vector3((Math.random() - 0.5) * rr * 1.4, (Math.random() - 0.2) * rr * 0.8, (Math.random() - 0.5) * rr * 1.4));
        const sv = new THREE.Vector3((Math.random() - 0.5) * (stage * 2.4), 1.5 + Math.random() * (stage * 1.8), (Math.random() - 0.5) * (stage * 2.4));
        vw.rubble.spawn(sp, sv, 0.22 + Math.random() * 0.24 * stage, i % 3 === 0 ? INK.STEEL : INK.BLUE);
      }
      if (vw.fx && vw.fx.smoke && vw.fx.smoke.spawn) vw.fx.smoke.spawn(cP, { size: 0.45 + stage * 0.2, rise: 0.9, life: 1.8, spread: 0.7, hot: 0 });
    }
  };
  vw.setRepairMode(localStorage.getItem('doodle_repair_mode') || 'timed');
  vw.onDetach = (c, n) => { if (n > 40) audio.crumble(c, Math.min(1, n / 2000)); };
  // a falling piece lands: whatever is under it is crushed
  vw.onCrush = (p, half, n, speed) => {
    const big = Math.min(1, n / 1500); audio.crash(p, big); effects.shakeAmt += Math.min(1.2, (0.2 + big) * Math.max(0, 1 - player.center.distanceTo(p) / 60));
    input.rumble(0.4 + big * 0.6, 0.6, 150 + big * 300);
    const rx = half.x + 1.2, rz = half.z + 1.2;
    for (const e of enemies.enemies) { if (!e.alive) continue; if (Math.abs(e.body.pos.x - p.x) < rx && Math.abs(e.body.pos.z - p.z) < rz && e.body.pos.y < p.y + half.y) enemies.damage(e, 60 + n * 0.4, { point: e.center.clone(), dir: new THREE.Vector3(0, -1, 0), part: 'torso', source: 'blast', crit: false }); }
    const safeFromRubble = (player.cleaveSafeT || 0) > 0 || (player.weapon && player.weapon.kind === 'katana' && player.weapon.charging);
    if (!safeFromRubble && player.alive && Math.abs(player.body.pos.x - p.x) < rx && Math.abs(player.body.pos.z - p.z) < rz && player.body.pos.y >= p.y - half.y - 1.5 && player.body.pos.y < p.y + half.y && !online()) player.takeDamage(Math.min(80, 15 + n * 0.05), p);
  };
}
const input = new Input(canvas);
const hud = new HUD(document.getElementById('hud'));
const effects = new Effects(R.scene, world);
const realVfx = new RealVFX(R);
effects.setRealVfx(realVfx);
effects.setRenderer(R);
R.setRealVfx(realVfx);
const ctx = { scene: R.scene, camera: R.camera, world, level, nav, input, hud, effects, realVfx, audio, renderer: R };
ctx.spellfx = new SpellFX(ctx);
ctx.domain = new Domain(ctx);
ctx.mjolnir = new MjolnirAbilities(ctx);
ctx.isra = new IsraAlly(ctx);
wireVoxels(); levelLights();
// every explosion flashes the walls around it
{ const boom0 = effects.boom.bind(effects); effects.boom = (pos, r = 5) => { R.addLight({ pos: pos.clone().add(new THREE.Vector3(0, 0.8, 0)), color: [1.0, 0.55, 0.22], radius: r * 2.6, intensity: 4.5, life: 0.7 }); boom0(pos, r); }; }
let breathLight = null;
ctx.destroy = (center, radius, opts = {}, remote = false) => {
  const vw = level.vox; if (!vw) return 0;
  const n = vw.carve(center, radius, opts);
  // grass near the ground is flattened and scorched round the blast (hot blasts set it alight)
  if (grass && !opts.filter && center.y < radius + 1.5) grass.blast(center, radius * 1.9, opts.hot ?? 0.15);
  // breakable props (barrels, carts, crates) caught in it break too
  if (!remote && !opts.filter && level.breakables) for (const br of level.breakables) if (br.alive && br.pos.distanceTo(center) < radius + 1) ctx.breakHit(br, 99999, br.pos.clone(), br.pos.clone().sub(center).normalize());
  if (n > 0 && !remote && net.active && inMatch()) net.broadcast('carve', { c: center.toArray().map((v) => +v.toFixed(2)), r: +radius.toFixed(2), w: opts.filter ? 1 : 0 });
  if (n > 30 && !opts.quiet) audio.crumble(center, Math.min(1, n / 600));
  return n;
};
ctx.destroyBand = (O, F, N, w, len, opts = {}) => { const vw = level.vox; if (!vw) return 0; const n = vw.carveBand(O, F, N, w, len, opts); if (grass) grass.scorchBand(O, F, N, opts.topW ?? w, opts.from ?? 0, len); if (n > 30) audio.crumble(O.clone().addScaledVector(F, len), Math.min(1, n / 2000)); return n; };
// set grass alight (the flamethrower, burning bodies, fire); a no-op where there is none
ctx.grassBurn = (p, r = 1) => { if (grass && p.y < 1.4) grass.burn(p, r); };
ctx.grassBurning = (p) => !!grass && grass.burningAt(p);
const WOOD_ONLY = (m) => m === INK.ORANGE || m === INK.LEATHER || m === INK.FOLIAGE;
ctx.WOOD_ONLY = WOOD_ONLY;

// ---------------- persistent bits ----------------
let best = Number(localStorage.getItem('doodle_best') || 0);
let musicWanted = localStorage.getItem('doodle_music') !== '0';
let checkpoint = Number(localStorage.getItem('doodle_checkpoint') || 0);
let myName = (localStorage.getItem('doodle_name') || '').slice(0, 14) || 'Knight' + Math.floor(Math.random() * 90 + 10);
const CLEAVE_CHARGE_SEC = 2.8;
function loadTouchSettings() {
  const num = (k, d) => { const v = localStorage.getItem(k); return v == null ? d : Number(v); };
  const str = (k, d) => localStorage.getItem(k) || d;
  const bool = (k, d) => { const v = localStorage.getItem(k); return v == null ? d : v === '1'; };
  return {
    touchMode: str('doodle_touch_mode', TOUCH_DEFAULTS.mode),
    touchPreset: str('doodle_touch_preset', TOUCH_DEFAULTS.preset),
    touchSens: num('doodle_touch_sens', TOUCH_DEFAULTS.sens),
    touchBlockSens: num('doodle_touch_block', TOUCH_DEFAULTS.blockSens),
    touchFireSens: num('doodle_touch_fire', TOUCH_DEFAULTS.fireSens),
    touchFlightSens: num('doodle_touch_flight', TOUCH_DEFAULTS.flightSens),
    touchAccelMode: str('doodle_touch_accel_mode', TOUCH_DEFAULTS.accelMode),
    touchAccelVal: num('doodle_touch_accel_val', TOUCH_DEFAULTS.accelVal),
    touchAccelMult: num('doodle_touch_accel_mult', TOUCH_DEFAULTS.accelMult),
    touchVRatio: num('doodle_touch_vratio', TOUCH_DEFAULTS.vRatio),
    touchVBoost: num('doodle_touch_vboost', TOUCH_DEFAULTS.verticalBoost),
    touchSmooth: bool('doodle_touch_smooth', TOUCH_DEFAULTS.smoothing),
    smoothStrength: num('doodle_touch_smooth_str', TOUCH_DEFAULTS.smoothStrength),
    leftFire: bool('doodle_touch_leftfire', TOUCH_DEFAULTS.leftFire),
    fireAim: bool('doodle_touch_fireaim', TOUCH_DEFAULTS.fireAim),
    autoSprint: bool('doodle_touch_autosprint', TOUCH_DEFAULTS.autoSprint),
    joyMode: str('doodle_touch_joymode', TOUCH_DEFAULTS.joyMode),
    aimAssist: str('doodle_touch_aimassist', TOUCH_DEFAULTS.aimAssist),
    gyro: bool('doodle_touch_gyro', TOUCH_DEFAULTS.gyro),
    gyroMode: str('doodle_touch_gyromode', TOUCH_DEFAULTS.gyroMode),
    gyroSens: num('doodle_touch_gyrosens', TOUCH_DEFAULTS.gyroSens),
    gyroAdsSens: num('doodle_touch_gyroads', TOUCH_DEFAULTS.gyroAdsSens),
    hudScale: num('doodle_hud_scale', TOUCH_DEFAULTS.hudScale),
    hudOpacity: num('doodle_hud_opacity', TOUCH_DEFAULTS.hudOpacity),
  };
}
const settings = {
  sens: Number(localStorage.getItem('doodle_sens') || 100),
  invert: localStorage.getItem('doodle_invert') === '1',
  fullscreen: localStorage.getItem('doodle_fs') !== '0',
  sfxVol: localStorage.getItem('doodle_sfx_vol') == null ? 72 : Number(localStorage.getItem('doodle_sfx_vol')),
  musicVol: localStorage.getItem('doodle_music_vol') == null ? 45 : Number(localStorage.getItem('doodle_music_vol')),
  haptics: localStorage.getItem('doodle_haptics') !== '0',
  hapticStrength: localStorage.getItem('doodle_haptic_str') == null ? 100 : Number(localStorage.getItem('doodle_haptic_str')),
  quality: localStorage.getItem('doodle_quality') || 'auto',
  showFps: localStorage.getItem('doodle_show_fps') === '1',
  showRadar: localStorage.getItem('doodle_show_radar') !== '0',
  autoFire: localStorage.getItem('doodle_auto_fire') === '1',
  repairMode: localStorage.getItem('doodle_repair_mode') || 'timed',
  domainStyle: localStorage.getItem('doodle_domain_style') || 'shrine',
  unlockAllWeapons: localStorage.getItem('doodle_unlock_all') !== '0',
  ...loadTouchSettings(),
};
let mobile = null;
function applyTouchPreset(presetKey) {
  const p = SENS_PRESETS[presetKey];
  if (!p) { settings.touchPreset = 'custom'; return; }
  settings.touchPreset = presetKey;
  settings.touchSens = p.sens;
  settings.touchBlockSens = p.blockSens;
  settings.touchFireSens = p.fireSens;
  settings.touchFlightSens = p.flightSens;
  settings.gyroSens = p.gyroSens;
  settings.gyroAdsSens = p.gyroAdsSens ?? p.gyroSens;
  settings.gyroMode = p.gyroMode ?? (p.gyro ? 'always' : 'off');
  settings.gyro = settings.gyroMode !== 'off';
  settings.touchAccelMode = p.accelMode;
  settings.touchAccelVal = p.accelVal ?? (p.accelMode === 'fixed' ? 0 : 90);
  settings.touchAccelMult = p.accelMult;
  settings.touchVRatio = p.vRatio ?? 0.78;
  settings.touchVBoost = p.verticalBoost;
  settings.touchSmooth = p.smoothing;
  settings.smoothStrength = p.smoothStrength;
}
function applySettings() {
  input.mouseSens = 0.0024 * settings.sens / 100; input.padSensX = 3.4 * settings.sens / 100; input.padSensY = 2.6 * settings.sens / 100; input.invertY = settings.invert;
  input.haptics = !!settings.haptics;
  input.hapticStrength = clamp((settings.hapticStrength ?? 100) / 100, 0, 1);
  audio.setSfxVolume(clamp((settings.sfxVol ?? 72) / 100, 0, 1));
  audio.setMusicVolume(clamp((settings.musicVol ?? 45) / 100, 0, 1));
  const rawQ = settings.quality || 'auto';
  const effQ = rawQ === 'auto' ? detectGraphicsPreset(R.renderer) : rawQ;
  R.autoQuality = rawQ === 'auto';
  R.setQualityPreset(effQ);
  realVfx.setQuality(effQ);
  if (nature) nature.setQuality(effQ);
  if (castleProps) castleProps.setQuality(effQ);
  if (playerShadow) playerShadow.setEnabled(effQ !== 'low');
  ctx.domain.setStyle(settings.domainStyle || 'shrine');
  if (level.vox && level.vox.setRepairMode) level.vox.setRepairMode(settings.repairMode || 'timed');
  settings.gyro = settings.gyroMode !== 'off';
  localStorage.setItem('doodle_sens', String(settings.sens)); localStorage.setItem('doodle_invert', settings.invert ? '1' : '0');
  localStorage.setItem('doodle_sfx_vol', String(settings.sfxVol));
  localStorage.setItem('doodle_music_vol', String(settings.musicVol));
  localStorage.setItem('doodle_haptics', settings.haptics ? '1' : '0');
  localStorage.setItem('doodle_haptic_str', String(settings.hapticStrength));
  localStorage.setItem('doodle_quality', settings.quality);
  localStorage.setItem('doodle_show_fps', settings.showFps ? '1' : '0');
  localStorage.setItem('doodle_show_radar', settings.showRadar ? '1' : '0');
  localStorage.setItem('doodle_auto_fire', settings.autoFire ? '1' : '0');
  localStorage.setItem('doodle_repair_mode', settings.repairMode);
  localStorage.setItem('doodle_domain_style', settings.domainStyle);
  localStorage.setItem('doodle_unlock_all', settings.unlockAllWeapons ? '1' : '0');
  localStorage.setItem('doodle_touch_mode', settings.touchMode);
  localStorage.setItem('doodle_touch_preset', settings.touchPreset);
  localStorage.setItem('doodle_touch_sens', String(settings.touchSens));
  localStorage.setItem('doodle_touch_block', String(settings.touchBlockSens));
  localStorage.setItem('doodle_touch_fire', String(settings.touchFireSens));
  localStorage.setItem('doodle_touch_flight', String(settings.touchFlightSens));
  localStorage.setItem('doodle_touch_accel_mode', settings.touchAccelMode);
  localStorage.setItem('doodle_touch_accel_val', String(settings.touchAccelVal));
  localStorage.setItem('doodle_touch_accel_mult', String(settings.touchAccelMult));
  localStorage.setItem('doodle_touch_vratio', String(settings.touchVRatio));
  localStorage.setItem('doodle_touch_vboost', String(settings.touchVBoost));
  localStorage.setItem('doodle_touch_smooth', settings.touchSmooth ? '1' : '0');
  localStorage.setItem('doodle_touch_smooth_str', String(settings.smoothStrength));
  localStorage.setItem('doodle_touch_leftfire', settings.leftFire ? '1' : '0');
  localStorage.setItem('doodle_touch_fireaim', settings.fireAim ? '1' : '0');
  localStorage.setItem('doodle_touch_autosprint', settings.autoSprint ? '1' : '0');
  localStorage.setItem('doodle_touch_joymode', settings.joyMode);
  localStorage.setItem('doodle_touch_aimassist', settings.aimAssist);
  localStorage.setItem('doodle_touch_gyro', settings.gyro ? '1' : '0');
  localStorage.setItem('doodle_touch_gyromode', settings.gyroMode);
  localStorage.setItem('doodle_touch_gyrosens', String(settings.gyroSens));
  localStorage.setItem('doodle_touch_gyroads', String(settings.gyroAdsSens));
  localStorage.setItem('doodle_hud_scale', String(settings.hudScale));
  localStorage.setItem('doodle_hud_opacity', String(settings.hudOpacity));
  if (mobile) {
    mobile.setOptions({
      mode: settings.touchMode,
      preset: settings.touchPreset,
      sens: settings.touchSens,
      blockSens: settings.touchBlockSens,
      fireSens: settings.touchFireSens,
      flightSens: settings.touchFlightSens,
      accelMode: settings.touchAccelMode,
      accelVal: settings.touchAccelVal,
      accelMult: settings.touchAccelMult,
      vRatio: settings.touchVRatio,
      verticalBoost: settings.touchVBoost,
      smoothing: settings.touchSmooth,
      smoothStrength: settings.smoothStrength,
      leftFire: settings.leftFire,
      fireAim: settings.fireAim,
      autoSprint: settings.autoSprint,
      joyMode: settings.joyMode,
      aimAssist: settings.aimAssist,
      gyro: settings.gyro,
      gyroMode: settings.gyroMode,
      gyroSens: settings.gyroSens,
      gyroAdsSens: settings.gyroAdsSens,
      hudScale: settings.hudScale,
      hudOpacity: settings.hudOpacity,
    });
  }
}
// ---------------- game state ----------------
const FFA_TARGET = 20, FFA_TIME = 600, RESPAWN = 2.5;
let matchLeft = FFA_TIME, clockT = 0, clockRunning = false;
const mmss = (t) => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const game = ctx.game = {
  state: 'start', mode: 'solo', menu: false, time: 0, hitstopT: 0, hitstopScale: 1, wave: 0, score: 0, combo: 0, comboT: 0, kills: 0, intermission: 0, queue: [], spawnT: 0, maxAlive: 6, deathT: 0,
  focus: { active: false, t: 0, chain: 0, target: null, dash: null, arm: 0, ready: false }, katanaStreak: 0, boss: null, respawnT: 0, matchT: 0, over: null, overT: 0,
  hitstop(d, s) { this.hitstopT = Math.max(this.hitstopT, d); this.hitstopScale = s; },
  addScore(pts, label) { const mult = 1 + Math.min(this.combo, 9) * 0.25; const p = Math.round(pts * mult); this.score += p; if (label) hud.kill(label, p); hud.setScore(this.score, this.combo); },
  onPlayerDeath() { endFocus(); onLocalDeath(); },
};
const online = () => game.mode === 'ffa';
const enemies = ctx.enemies = new EnemyManager(ctx);
const player = ctx.player = new Player(ctx);
player.name = myName;
const _aaDir = new THREE.Vector3();
function getAimAssistFactor(mode) {
  if (mode === 'off' || game.state !== 'play' || game.menu) return 1;
  let best = 1;
  const fwd = player.forward, eye = player.eye;
  for (const e of enemies.enemies) {
    if (!e.alive || e.state === 'spawn') continue;
    _aaDir.subVectors(e.center, eye);
    const dist = _aaDir.length();
    if (dist > 36 || dist < 0.8) continue;
    const dot = _aaDir.divideScalar(dist).dot(fwd);
    if (dot < 0.99) continue; // outside ~8 deg cone
    const ang = Math.acos(Math.min(1, dot));
    const f = computeAimAssistFactor(ang, dist, mode);
    if (f < best) best = f;
  }
  return best;
}
mobile = new MobileControls(hud.root, input, {
  onPause: () => { if (game.menu) resume(); else { pause(); input.exitLock(); } },
  onToggleScore: () => { if (online()) { boardToggle = !boardToggle; hud.setBoard(boardToggle && !game.menu ? boardHTML() : null); } },
  onMusic: () => { musicWanted = !musicWanted; localStorage.setItem('doodle_music', musicWanted ? '1' : '0'); audio.musicOn(musicWanted); hud.tip(musicWanted ? 'Music on' : 'Music off', 1.4); },
  onSelectSlot: (idx) => { if (game.state === 'play' && !game.menu && !ctx.domain.cutscene) player.switchTo(Math.min(idx, player.weapons.length - 1)); },
  onCancelGrenade: () => { if (player.cancelGrenade) player.cancelGrenade(); },
  onDomain: () => { if (game.state === 'play' && !game.menu && !game.focus.dash) ctx.domain.trigger(); },
  onFullscreen: () => toggleFullscreen(),
  onUiTap: (pitch) => { audio.init(); audio.resume(); audio.uiTap(pitch); },
  getAimAssistFactor,
  getPlayerState: () => ({
    onGround: player.body.onGround,
    hspeed: Math.hypot(player.body.vel.x, player.body.vel.z),
    sliding: player.sliding,
    crouching: player.crouching,
    flying: !!player.flying,
    blocking: player.isBlocking,
    weaponKind: player.weapon.kind,
  }),
});
const _initTouch = resolveTouchEnabled(settings.touchMode);
mobile.setEnabled(_initTouch);
document.documentElement.classList.toggle('touch-fs', _initTouch);
document.body.classList.toggle('touch-fs', _initTouch);
R.shadowExclude.push(player.rig);   // the first-person arms and weapon do not cast onto the world
// the foot soldier's model and clips load in the background; then one is built off-screen so his
// skinned shaders are ready before the first one walks in
loadSoldier().then(() => {
  if (window.__game) window.__game.soldierReady = !!soldierAsset.ready;
  if (soldierAsset.ready) R.warm(buildSoldier(null, 0).root).catch(() => {});
});
loadHeroAvatar().then(() => {
  if (window.__game) window.__game.heroReady = !!heroAsset.ready;
  if (heroAsset.ready && playerShadow) playerShadow.ensureBuilt();
});
loadEnemyModels().then(() => {
  if (window.__game) window.__game.enemyModelsReady = !!enemyAssets.ready;
});
loadWeaponModels().then(() => {
  if (window.__game) window.__game.weaponModelsReady = !!weaponAssets.ready;
});
loadMjolnirAssets().then(() => {
  if (window.__game) window.__game.mjolnirReady = !!mjolnirAssets.ready;
});
loadIsraAssets().then(() => {
  if (window.__game) window.__game.israReady = !!israAssets.ready;
  if (israAssets.isra && ctx.isra) ctx.isra.ensureBuilt();
});
loadMaterials().then(() => { R.invalidateStaticShadows(); if (window.__game) window.__game.matsReady = true; }).catch((e) => console.warn('materials did not load', e));   // the castle's textures
R.loadHDRI('./assets/hdri/plains_sunset_1k.hdr').catch((e) => console.warn('HDRI did not load; using procedural sky', e));
nature = new Nature(R.scene, { arena: false, name: 'Castle' }, settings.quality || 'balanced');
nature.group.visible = loadedKey === 'castle' && !arenaLoaded;
castleProps = new CastleProps(R.scene, loadedKey === 'castle' && !arenaLoaded ? level : null, settings.quality || 'balanced');
playerShadow = new PlayerHeroShadow(R.scene, player);
playerShadow.setEnabled((settings.quality || 'balanced') !== 'low');
const net = new Net();
// served by serve.py? then online play runs over its LAN relay (no internet needed)
detectLan().then((info) => { if (!info) return; net.lan = info; if (screen === 'online' && !net.active && game.state === 'start') showStart(); });
const remote = new Map();      // peer id -> RemotePlayer
const lobby = { players: new Map(), hostId: null, isPublic: true, status: '', code: '', map: null };
const scores = new Map();      // peer id -> { name, kills, deaths }
let screen = 'main';           // which start-screen panel is showing: main | online | lobby
window.__game = { ctx, game, player, enemies, nav, world, level, hud, effects, input, net, remote, lobby, scores, mobile, nature, castleProps, playerShadow, mjolnir: ctx.mjolnir, isra: ctx.isra, matsReady: false, soldierReady: !!soldierAsset.ready, heroReady: !!heroAsset.ready, enemyModelsReady: !!enemyAssets.ready, weaponModelsReady: !!weaponAssets.ready, mjolnirReady: !!mjolnirAssets.ready, israReady: !!israAssets.ready };

// anything a bullet or a blade can hit besides enemies
ctx.targets = () => [player, ...remote.values()];
ctx.canHurt = (t) => online() && t !== player;
ctx.raycastPlayers = (o, d, maxDist) => {
  let best = null;
  for (const t of remote.values()) {
    if (!t.alive || !ctx.canHurt(t)) continue;
    for (let i = 0; i < t.hit.length; i++) {
      const c = t.hitSpheres[i], r = t.hit[i][1];
      _v.subVectors(c, o); const tca = _v.dot(d); if (tca < 0 || tca > maxDist) continue;
      const d2 = _v.lengthSq() - tca * tca; if (d2 > r * r) continue;
      const tt = tca - Math.sqrt(r * r - d2); if (tt < 0) continue;
      if (!best || tt < best.dist) best = { player: t, part: t.hit[i][0], dist: tt, point: new THREE.Vector3(o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt) };
    }
    // a raised katana sits in front of the chest: a ray that reaches it before the body is turned aside
    if (t.blocking) {
      _bc.set(t.center.x + t.forward.x * 0.5, t.center.y + 0.3, t.center.z + t.forward.z * 0.5); const r = 0.42;
      _v.subVectors(_bc, o); const tca = _v.dot(d);
      if (tca > 0 && tca <= maxDist) { const d2 = _v.lengthSq() - tca * tca; if (d2 <= r * r) { const tt = tca - Math.sqrt(r * r - d2); if (tt >= 0 && (!best || best.player !== t || tt < best.dist)) best = { player: t, part: 'blade', dist: tt, point: new THREE.Vector3(o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt) }; } }
    }
  }
  return best;
};
const _bc = new THREE.Vector3();
ctx.playersInArc = (pos, dir, range, cosHalf) => { const out = []; for (const t of remote.values()) { if (!t.alive || !ctx.canHurt(t)) continue; _v.subVectors(t.center, pos); const d = _v.length(); if (d > range + 0.3) continue; if (d > 0.3 && _v.normalize().dot(dir) < cosHalf) continue; if (!world.hasLineOfSight(pos, t.center)) continue; out.push(t); } return out; };
ctx.hitPlayer = (t, dmg, info) => {
  if (!ctx.canHurt(t) || !t.alive) return;
  // a raised katana facing you parries a slash outright and turns some bullets aside
  // the bullet met the blade itself: it glances off, and now and then comes straight back at you
  if (info.part === 'blade') {
    effects.strokeBurst(info.point, INK.ORANGE, 8, 6, { life: 0.22, size: 0.035 }); audio.shieldHit(t.center);
    const ret = Math.random() < 0.4;
    if (ret) {
      effects.tracer(info.point, player.eye, INK.RED, 0.03, 0.08); hud.tip('Deflected', 0.9); input.rumble(0.5, 0.4, 90);
      player.lastHitBy = t.id; player.lastHit = { from: t.center.toArray(), crit: false, amount: dmg * 0.6, src: 'deflect' }; player.takeDamage(dmg * 0.6, t.center);
    } else hud.tip('Parried', 0.7);
    net.sendTo(t.id, 'parry', { ret, by: net.id });
    return;
  }
  const facing = t.blocking ? _v.subVectors(player.center, t.center).normalize().dot(t.forward) : -1;
  const frontHit = /^(head|torso|arm|fore)/.test(info.part || '');
  // a slash is only parried by a guard that just came up and faces you
  if (facing > 0.6 && frontHit && info.source === 'katana' && t.parryWindow) { effects.strokeBurst(info.point, INK.ORANGE, 10, 6, { life: 0.25, size: 0.04 }); audio.shieldHit(t.center); game.hitstop(0.08, 0.15); player.weapons[player.katanaIndex].cooldown = Math.max(player.weapons[player.katanaIndex].cooldown, 0.6); input.rumble(0.6, 0.3, 90); hud.tip('Blocked', 0.9); return; }
  effects.blood(info.point, info.dir, clamp(0.4 + dmg / 80, 0.4, 1.6), { ink: INK.BLOOD }); hud.hitmarker(false, info.crit);
  if (info.crit) { audio.headshot(t.center); input.haptic('crit'); } else { audio.hitEnemy(t.center); input.haptic('hit'); }
  t.flash();
  net.sendTo(t.id, 'pdmg', { amount: Math.round(dmg), from: player.center.toArray().map((v) => +v.toFixed(1)), by: net.id, crit: !!info.crit, src: info.source });
};
// a slash through another player's rope cuts it: their client drops the hook
const _rp = new THREE.Vector3(), _rq = new THREE.Vector3();
ctx.cutRopes = (eye, dir, range) => {
  let cut = false;
  for (const r of remote.values()) {
    if (!r.alive || !r.grappling) continue;
    _rp.set(r.body.pos.x + r.right.x * 0.35, r.body.pos.y + 1.25, r.body.pos.z + r.right.z * 0.35);
    for (let i = 0; i <= 14; i++) {
      _rq.lerpVectors(_rp, r.gPoint, i / 14).sub(eye); const t = _rq.dot(dir); if (t < 0.3 || t > range) continue;
      const lat = Math.sqrt(Math.max(0, _rq.lengthSq() - t * t)); if (lat > 0.9) continue;
      _rq.add(eye); effects.strokeBurst(_rq, INK.ORANGE, 10, 5, { life: 0.25, size: 0.035 }); net.sendTo(r.id, 'cut', {}); hud.tip('Rope cut', 0.9); cut = true; break;
    }
  }
  return cut;
};
const _v = new THREE.Vector3();
// breakable props: bullets, blades and blasts break them, and everyone in a match sees it go
ctx.breakHit = (br, dmg, point, dir) => {
  if (!br.alive) return; br.hp -= dmg;
  if (br.hp <= 0) breakProp(br, dir, true); else { effects.strokeBurst(point, br.ink, 5, 4, { life: 0.2, size: 0.03 }); audio.shieldHit(point); }
};
ctx.breakablesInArc = (pos, dir, range, cosHalf) => level.breakables.filter((br) => { if (!br.alive) return false; _v.subVectors(br.pos, pos); const d = _v.length(); return d < range + 0.5 && (d < 0.4 || _v.divideScalar(d).dot(dir) > cosHalf); });
ctx.blastBreakables = (c, R) => { for (const br of level.breakables) if (br.alive && br.pos.distanceTo(c) < R * 0.9) breakProp(br, br.pos.clone().sub(c).normalize(), true); };
function breakProp(br, dir, local, quiet = false) {
  if (!br.alive) return; br.alive = false; world.removeBox(br.box);
  const g = br.group, pos = br.pos; R.invalidateStaticShadows(); const d = dir && dir.lengthSq() > 0.01 ? dir.clone().normalize() : new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1)).normalize();
  if (quiet) { R.scene.remove(g); return; }
  g.updateMatrixWorld(true);
  for (const child of [...g.children]) {
    child.updateWorldMatrix(true, false); R.scene.attach(child); child.traverse((o) => { o.matrixAutoUpdate = true; });
    const v = d.clone().multiplyScalar(rand(2, 6)); v.x += rand(-3, 3); v.z += rand(-3, 3); v.y += rand(2.5, 6.5);
    effects.debris(child, child.position, v, new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), { radius: 0.14, blood: false, life: rand(6, 9) });
  }
  R.scene.remove(g);
  const up = new THREE.Vector3(0, 1, 0);
  if (br.kind === 'pinata') {
    for (const ink of [INK.PINK, INK.ORANGE, INK.GREEN]) effects.strokeBurst(pos, ink, 16, 7, { life: 0.7, size: 0.05 });
    effects.explosion(pos, 2.5, INK.PINK); if (!net.active || net.isHost) for (let i = 0; i < 2; i++) spawnPickup('health', pos.clone().add(new THREE.Vector3(rand(-1.2, 1.2), 0, rand(-1.2, 1.2))));
    if (game.mode === 'solo') game.addScore(25, 'Piñata');
  } else if (br.kind === 'hay' || br.kind === 'dummy') { for (let i = 0; i < 2; i++) effects.strokeBurst(pos, INK.ORANGE, 18, 6, { life: 0.6, size: 0.05, gravity: 3 }); effects.smoke(pos, up, 2); }
  else if (br.kind === 'cactus') { effects.blood(pos, d, 1.4, { ink: INK.GREEN }); effects.bloodPool(new THREE.Vector3(pos.x, 0, pos.z), 1.1, INK.GREEN); }
  else { effects.strokeBurst(pos, br.ink, 12, 5, { life: 0.35, size: 0.04 }); effects.smoke(pos, up, 3); }
  audio.smash(pos, br.kind === 'barrel' || br.kind === 'crate' || br.kind === 'cactus' || br.kind === 'hay' || br.kind === 'dummy');
  if (local && net.active) net.broadcast('brk', { id: br.id });
}
// every ray a gun fires this tick is sent to the others, who draw it as a tracer from the shooter's gun
const shotQueue = [];
ctx.onShot = (end) => { if (net.active && inMatch()) shotQueue.push(+end.x.toFixed(1), +end.y.toFixed(1), +end.z.toFixed(1)); };
// spells cast here are sent to the others, who draw them (damage is decided by the caster)
ctx.onSpell = (k, d) => { if (net.active && inMatch()) net.broadcast('spell', { k, ...d }); };
const V3 = (a) => new THREE.Vector3().fromArray(a);
function remoteSpell(d) {
  const fx = ctx.spellfx;
  if (d.k === 'flame') { const a = V3(d.a), b = V3(d.b); for (let t = 0; t <= 1; t += 0.2) { const p = a.clone().lerp(b, t); effects._spawn('drop', p, new THREE.Vector3(rand(-1, 1), rand(0.5, 2), rand(-1, 1)), { size: rand(0.12, 0.3) * (0.4 + t), life: 0.25, ink: t < 0.3 ? INK.FIRE : INK.ORANGE, fill: true, gravity: -3, drag: 2, collide: null, grow: 1.8, shrink: false }); } if (Math.random() < 0.5) fx.smoke.spawn(b, { hot: 0.3, size: 0.24, rise: 2.4 }); audio.remoteSpell('flame', a); }
  else if (d.k === 'storm') { let from = V3(d.a); for (const e of d.b || []) { const p = V3(e); fx.bolt(from, p, 0.045, 0.08, 0.45, 2); from = p; } if (Math.random() < 0.4) audio.remoteSpell('storm', from); }
  else if (d.k === 'void') { spawnVoidOrb(ctx, V3(d.p), V3(d.v), d.c || 0, true, d.u || 1); audio.remoteSpell('void', V3(d.p)); }
  else if (d.k === 'domain') { ctx.domain.openRemote(V3(d.c), d.s || 'shrine'); }
  else if (d.k === 'cleave') { spawnCleave(ctx, V3(d.o), V3(d.f), d.r || 0, true); }
  else if (d.k === 'wave') { spawnWave(ctx, d.s || 1, true, V3(d.o), V3(d.d)); audio.remoteSpell('wave', V3(d.o)); }
}
const TRACER_THICK = { rifle: 0.024, shotgun: 0.016, sniper: 0.03 };
const TRACER_INK = { rifle: INK.PINK, shotgun: INK.ORANGE, sniper: INK.BLACK };
const _sm = new THREE.Vector3(), _se = new THREE.Vector3();

// ---------------- pickups ----------------
const pickups = []; let pickupId = 1;
const pmat = { ammo: makeInkMaterial({ ink: INK.BLUE }), health: makeInkMaterial({ ink: INK.GREEN }), cap: makeInkMaterial({ ink: INK.BLACK }), shell: makeInkMaterial({ ink: INK.ORANGE }), heal: makeInkMaterial({ ink: INK.RED, fill: true }), mana: makeInkMaterial({ ink: INK.BLUE, fill: true }), glass: makeInkMaterial({ ink: INK.BLACK }), cork: makeInkMaterial({ ink: INK.ORANGE }), shield: makeInkMaterial({ ink: INK.BOLT, fill: true }), gold: makeInkMaterial({ ink: INK.GOLD, fill: true }), steel: makeInkMaterial({ ink: INK.STEEL }), cursed: makeInkMaterial({ ink: INK.RED, fill: true }), core: makeInkMaterial({ ink: INK.FIRE, fill: true }) };
// a round potion flask: blue is mana (ammo and a fireball), red is healing
function potion(g, liquid) {
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), liquid)); const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.26, 8), pmat.glass); neck.position.y = 0.36; g.add(neck);
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.12, 8), pmat.cork); cork.position.y = 0.53; g.add(cork); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 4, 10), pmat.glass); rim.rotation.x = Math.PI / 2; rim.position.y = 0.48; g.add(rim);
}
function makePickup(kind) {
  const g = new THREE.Group();
  if (kind === 'shield') {
    // Aegis Armor Plate: glowing cyan-steel floating hex shield emblem
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.12, 6), pmat.steel); plate.rotation.x = Math.PI / 2; g.add(plate);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 6, 6), pmat.shield); g.add(ring);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), pmat.shield); core.position.z = 0.07; g.add(core);
  } else if (kind === 'domain') {
    // Cursed Relic (Domain Charge): dark obsidian talisman wrapped in crimson rings
    const relic = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.62, 8), pmat.glass); relic.rotation.z = 0.42; g.add(relic);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.036, 6, 18), pmat.cursed); g.add(ring);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), pmat.cursed); core.position.y = 0.22; g.add(core);
  } else if (kind === 'overcharge') {
    // Arcane Overcharge Core: spinning golden octahedron with fire halo
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), pmat.gold));
    const h1 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 6, 20), pmat.core); h1.rotation.x = Math.PI / 3; g.add(h1);
    const h2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 6, 20), pmat.gold); h2.rotation.y = Math.PI / 2.2; g.add(h2);
  } else if (kind === 'supply') {
    // Jericho Munition Crate: steel tactical box with gold chevron lid & missile nose tip
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.42), pmat.steel));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.46), pmat.gold); band.position.y = 0.08; g.add(band);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), pmat.core); tip.position.y = 0.3; g.add(tip);
  } else if (level.key === 'castle') potion(g, kind === 'ammo' ? pmat.mana : pmat.heal);
  else if (kind === 'ammo') { g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.5, 10), pmat.ammo)); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 8), pmat.cap); c.position.y = 0.33; g.add(c); const l = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.02), pmat.cap); l.position.set(0, 0, 0.24); g.add(l); }
  else if (level.key === 'mexico') { const sh = new THREE.CylinderGeometry(0.42, 0.42, 0.22, 12, 1, false, 0, Math.PI); sh.rotateZ(Math.PI / 2); sh.rotateX(-Math.PI / 2); g.add(new THREE.Mesh(sh, pmat.shell)); const f = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.2), pmat.health); f.position.y = 0.02; g.add(f); const m = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.14), pmat.cap); m.position.y = 0.1; g.add(m); }
  else { g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.2), pmat.health), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), pmat.health)); }
  return g;
}
function spawnPickup(kind, pos, id = null) {
  const m = makePickup(kind); m.position.copy(pos); m.position.y += 0.6; R.scene.add(m);
  const p = { id: id ?? pickupId++, kind, mesh: m, base: m.position.y, t: rand(0, 6), life: 45 }; pickups.push(p);
  if (net.isHost) net.send('pickup', { id: p.id, kind, pos: pos.toArray() });
  return p;
}
function removePickup(p) { R.scene.remove(p.mesh); const i = pickups.indexOf(p); if (i >= 0) pickups.splice(i, 1); }
function collectPickup(p) {
  let burstInk = p.kind === 'ammo' ? INK.BLUE : INK.GREEN;
  if (p.kind === 'shield') {
    player.shield = Math.min(player.maxShield, (player.shield || 0) + 60);
    burstInk = INK.BOLT;
    hud.kill('Aegis Plate · +60 Shield', 0);
    hud.spawnDmgPop('+60 SHIELD', 'combo');
  } else if (p.kind === 'domain') {
    if (ctx.domain && ctx.domain.cd > 0) ctx.domain.cd = Math.max(0, ctx.domain.cd - 16);
    burstInk = INK.RED;
    hud.kill('Cursed Relic · +40% Domain', 0);
    hud.spawnDmgPop('+40% DOMAIN', 'combo');
  } else if (p.kind === 'overcharge') {
    player.overchargeT = Math.max(player.overchargeT || 0, 8.0);
    for (const wp of player.weapons) if (wp.isSpell && wp.maxMana) wp.mana = wp.maxMana;
    burstInk = INK.GOLD;
    hud.kill('Arcane Core · 8s Overcharge (+50% DMG)', 0);
    hud.spawnDmgPop('OVERCHARGE 8s!', 'combo');
  } else if (p.kind === 'supply') {
    player.addAmmoAll(1.0);
    player.grenades = Math.min(player.maxGrenades, player.grenades + 2);
    player.shield = Math.min(player.maxShield, (player.shield || 0) + 25);
    burstInk = INK.GOLD;
    hud.kill('Jericho Supply · Full MP · +2 Fireballs · +25 SHD', 0);
    hud.spawnDmgPop('SUPPLY RESUPPLY!', 'combo');
  } else if (p.kind === 'ammo') { player.addAmmoAll(0.4); player.grenades = Math.min(player.maxGrenades, player.grenades + 1); hud.kill(level.key === 'castle' ? 'Mana potion · +mana · +fireball' : '+ammo · +grenade', 0); }
  else { player.hp = Math.min(player.maxHp, player.hp + 35); hud.kill(level.key === 'mexico' ? 'Taco · +35 health' : level.key === 'castle' ? 'Healing potion · +35 health' : '+35 health', 0); }
  audio.pickup(); effects.strokeBurst(p.mesh.position, burstInk, 16, 5, { life: 0.34 });
  if (effects.flashLight) effects.flashLight(p.mesh.position, burstInk === INK.RED ? [1, 0.15, 0.2] : [1, 0.85, 0.35], 8, 2.8, 0.22);
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.t += dt; p.mesh.position.y = p.base + Math.sin(p.t * 2.5) * 0.12; p.mesh.rotation.y += dt * 1.8;
    if (player.alive && p.mesh.position.distanceTo(player.center) < 1.5) {
      collectPickup(p); removePickup(p);
      if (net.active) net.send(net.isHost ? 'taken' : 'take', { id: p.id });
      continue;
    }
    if (!net.active || net.isHost) { p.life -= dt; if (p.life <= 0) { removePickup(p); if (net.isHost) net.send('taken', { id: p.id }); } }
  }
}
let pickupClock = 0;
function updateArenaPickups(dt) {
  if (!net.isHost) return; pickupClock -= dt;
  if (pickupClock <= 0 && pickups.length < 10) { pickupClock = 7; spawnPickup('ammo', choose(level.pickups)); }
}

// ---------------- solo waves ----------------
const ROSTER = [
  { t: 'grunt', from: 1, w: 10 }, { t: 'rusher', from: 2, w: 6 }, { t: 'flyer', from: 2, w: 3 },
  { t: 'bomber', from: 3, w: 3 }, { t: 'sniper', from: 3, w: 4 }, { t: 'assassin', from: 3, w: 4 },
  { t: 'paladin', from: 4, w: 3 }, { t: 'pyromancer', from: 4, w: 3 }, { t: 'heavy', from: 5, w: 4 },
  { t: 'frostknight', from: 5, w: 3 }, { t: 'shield', from: 6, w: 4 },
];
const MODIFIERS = [
  { name: '', apply: () => { enemies.mods.speed = 1; enemies.mods.damage = 1; } },
  { name: 'Rage Draught · they move faster', apply: () => { enemies.mods.speed = 1.35; enemies.mods.damage = 0.85; } },
  { name: 'Poisoned Blades · they hit harder', apply: () => { enemies.mods.speed = 0.9; enemies.mods.damage = 1.4; } },
  { name: 'Horde · more of them, but frailer', apply: () => { enemies.mods.speed = 1.15; enemies.mods.damage = 0.9; } },
];
const tips = () => [
  `Hold <b>${hud.key('grapple')}</b> to reel in · press again mid-swing to let go`,
  `With the Longsword, <b>${hud.key('block')}</b> blocks & parries arrows back`,
  'Air kills score more · hunt Sky Dragons for Full HP, MP & +35% Domain!',
  `<b>${hud.key('grenade')}</b> throws a fireball · blue mana potions refill them`,
  `Press <b>${hud.key('jump')}</b> again in the air to double jump`,
];
const bossFor = (n) => BOSSES[(Math.floor(n / 5) - 1) % BOSSES.length];
const enemyName = (t) => ({ boss: 'Lich King', eraser: 'Rune Golem', inkblot: 'Miasma Slime', assassin: 'Shadow Assassin', paladin: 'Paladin Warden', pyromancer: 'Pyromancer', frostknight: 'Frost Sentinel' })[t] || t.toUpperCase();
function startWave(n) {
  game.wave = n; game.queue = []; game.spawnT = 2; game.intermission = 0; game.boss = null; hud.setBoss(null, null);
  const boss = n > 0 && n % 5 === 0;
  const allowed = boss || n < 4 ? 1 : n < 6 ? 3 : MODIFIERS.length; const mod = MODIFIERS[Math.floor(Math.random() * allowed)];
  mod.apply(); enemies.mods.damage *= 1.2; hud.setModifier(mod.name);
  const swarm = mod.name.startsWith('Horde');
  // the crowd on screen and the wave size both keep growing with the wave number
  game.maxAlive = Math.min(4 + Math.floor(n * 0.9) + (swarm ? 3 : 0), (swarm ? 22 : 18) + Math.floor(n / 3));
  let count = Math.round(Math.min(5 + n * 2.0, 32 + n) * (swarm ? 1.35 : 1));
  if (boss) { count = 7 + n; game.maxAlive += 2 + Math.floor(n / 5); game.queue.push(bossFor(n)); }
  const pool = ROSTER.filter((r) => n >= r.from).map((r) => ({ t: r.t, w: r.w * Math.min(1, 0.3 + 0.25 * (n - r.from)) }));
  const total = pool.reduce((a, r) => a + r.w, 0);
  for (let i = 0; i < count; i++) { let r = Math.random() * total, t = pool[0].t; for (const c of pool) { r -= c.w; if (r <= 0) { t = c.t; break; } } game.queue.push(t); }
  if (n >= 2 && !game.queue.includes('flyer')) game.queue.splice(Math.min(3, game.queue.length), 0, 'flyer');
  if (boss) { hud.message('Wave ' + n, enemyName(bossFor(n)) + ' approaches', 3); audio.bossRoar(player.center); }
  else hud.message('Wave ' + n, n === 1 ? 'The enemy pours through the gates' : mod.name || choose(['Hold the castle', 'For the kingdom', 'Stay off the ground', 'Draw your sword', 'Send the arrows back', 'Let the staff sing']), 2.6);
  if (R.setTimeOfDay) {
    const tod = TOD_ORDER[(n - 1) % TOD_ORDER.length];
    R.setTimeOfDay(tod, n <= 1);
  }
  audio.wave();
  if (n <= tips().length && !(n === 1 && player._didHook)) hud.tip(tips()[n - 1], 4.2);
  player.grenades = Math.min(player.maxGrenades, player.grenades + 1);
  const startItems = ['ammo', 'ammo', 'health', 'shield', 'domain', 'overcharge', 'supply'];
  for (let i = 0; i < startItems.length; i++) spawnPickup(startItems[i], choose(level.pickups));
  if (n >= 5 && n % 5 === 0 && n > checkpoint) { checkpoint = n; localStorage.setItem('doodle_checkpoint', String(n)); hud.kill('Campfire · wave ' + n, 0); }
}
function pickSpawn(type) {
  const spots = type === 'sniper' ? level.snipers : level.spawns; const pp = player.body.pos;
  if (type === 'flyer') { const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 10; return new THREE.Vector3(clamp(pp.x + Math.cos(a) * r, level.bounds.minX + 4, level.bounds.maxX - 4), pp.y + 12 + Math.random() * 6, clamp(pp.z + Math.sin(a) * r, level.bounds.minZ + 4, level.bounds.maxZ - 4)); }
  if (BOSSES.includes(type)) {
    const fits = (sp) => !world.overlapsAABB({ x: sp.x - 1.1, y: sp.y + 0.1, z: sp.z - 1.1 }, { x: sp.x + 1.1, y: sp.y + 5.2, z: sp.z + 1.1 });
    const open = spots.filter((sp) => fits(sp)); const far = open.filter((sp) => sp.distanceTo(pp) > 20);
    if (far.length) return choose(far).clone(); if (open.length) return choose(open).clone();
    for (let i = 0; i < 200; i++) { const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 18; const c = new THREE.Vector3(clamp(pp.x + Math.cos(a) * r, -44, 44), 0, clamp(pp.z + Math.cos(a) * 0 + Math.sin(a) * r, -44, 44)); c.y = world.groundBelow(c.x, 30, c.z, 40); if (c.y > -3 && fits(c)) return c; }
    return level.playerStart.clone();
  }
  let cands = spots.filter((s) => { const d = s.distanceTo(pp); return d > 14 && d < 48; });
  if (cands.length < 2) cands = spots.filter((s) => s.distanceTo(pp) > 14);
  const hidden = cands.filter((s) => !world.hasLineOfSight(player.eye, new THREE.Vector3(s.x, s.y + 1.2, s.z)));
  return (choose(hidden.length ? hidden : cands.length ? cands : spots)).clone();
}
function updateWaves(dt) {
  if (game.intermission > 0) {
    game.intermission -= dt; hud.setTimer('Next wave in ' + Math.ceil(game.intermission) + 's');
    if (game.intermission <= 0) { hud.setTimer(''); startWave(game.wave + 1); }
    return;
  }
  if (game.queue.length && enemies.alive < game.maxAlive) {
    game.spawnT -= dt;
    if (game.spawnT <= 0) {
      game.spawnT = Math.max(0.7, 2.9 - game.wave * 0.13); const t = game.queue.shift(); const e = enemies.spawn(t, pickSpawn(t));
      if (e.T.boss) { const mul = 1 + 0.35 * Math.floor((game.wave - 5) / 15); e.hp = e.maxHp = Math.round(e.T.hp * mul); }
    }
  }
  if (!game.queue.length && enemies.alive === 0) {
    game.intermission = 8; hud.message('Wave ' + game.wave + ' repelled', 'Supply drop incoming · castle repairing · +' + 200 * game.wave, 2.8);
    if (level.vox && settings.repairMode !== 'off' && level.vox.repairNow) level.vox.repairNow(null, Infinity, 0.12);
    game.addScore(200 * game.wave, null); audio.waveClear(); player.hp = Math.min(player.maxHp, player.hp + 40);
    spawnPickup('supply', player.body.pos.clone().add(new THREE.Vector3(2.2, 0, -2.0)));
    spawnPickup('shield', player.body.pos.clone().add(new THREE.Vector3(-2.2, 0, -2.0)));
    effects.strokeBurst(player.eye.clone().add(new THREE.Vector3(0, 4, 0)), INK.GOLD, 32, 14, { life: 1.2, size: 0.055 });
  }
  hud.setWave(game.wave, enemies.alive + game.queue.length);
}
enemies.onKill = (e, info, over) => {
  game.kills++; game.combo++; game.comboT = 3.5; game.maxCombo = Math.max(game.maxCombo || 0, game.combo);
  if (ctx.domain) ctx.domain.onKillInside(e.center);
  if (ctx.mjolnir) ctx.mjolnir.onKill();
  if (ctx.isra) ctx.isra.onKill();
  let label = e.T.name, pts = e.T.score;
  if (info.crit) { label = 'Headshot'; pts += 60; }
  if (info.source === 'katana') { label = over ? 'Cut in two' : 'Cut down'; pts += 50; }
  if (info.source === 'focus') { label = 'Executed'; pts += 150; }
  if (info.source === 'katana' || info.source === 'focus') { game.katanaStreak++; const kw = player.weapons[player.katanaIndex]; if (kw && kw.addBlood) kw.addBlood(0.42); if (game.katanaStreak >= KATANA_CHARGE_KILLS) enterFocus(); }
  else if (info.source !== 'blast') game.katanaStreak = 0;
  if (info.source === 'deflect') { label = 'PARRY DEFLECT!'; pts += 150; }
  if (info.source === 'flame') { label = 'Burnt to a crisp'; pts += 30; }
  if (info.source === 'storm') { label = 'Thunderstruck'; pts += 30; }
  if (info.source === 'void') { label = 'Annihilated'; pts += 40; }
  if (info.source === 'laser') { label = 'Vaporized'; pts += 40; }
  if (info.source === 'quake') { label = 'Crushed!'; pts += 45; }
  if (info.source === 'glaive') { label = 'Ricochet kill'; pts += 40; }
  if (info.source === 'starbow') { label = 'Astral pierce'; pts += 60; }
  if (info.source === 'reaper') { label = 'Soul reaped'; pts += 45; }
  if (info.source === 'mortar') { label = 'Blasted!'; pts += 40; }
  if (info.source === 'tenrings') { label = info.crit ? 'Ten Rings Crit!' : 'Ten Rings Strike'; pts += 55; }
  if (info.source === 'jericho') { label = 'Jericho Strike'; pts += 65; }
  if (info.source === 'cleave') { label = 'Void Slash · split in two'; pts += 100; }
  if (info.source === 'fall') label = 'Fell into the abyss';
  else if (!player.body.onGround && info.source !== 'deflect') { label += ' · Air kill'; pts += 40; }
  if (e.type === 'flyer') {
    player.hp = player.maxHp;
    for (const wp of player.weapons) if (wp.isSpell && wp.maxMana) wp.mana = wp.maxMana;
    if (ctx.domain && ctx.domain.cd > 0) ctx.domain.cd = Math.max(0, ctx.domain.cd - (ctx.domain.cdMax || 35) * 0.35);
    pts += 500;
    label = 'DRAGON SLAYER · FULL HP/MP +35% DOM';
    hud.spawnDmgPop('+500 DRAGON DROP', 'combo');
    audio.waveClear();
  }
  game.addScore(pts, label); audio.kill(!!info.crit || e.T.boss || e.type === 'flyer');
  const r = Math.random();
  if (r < 0.30) spawnPickup('ammo', e.body.pos);
  else if (r < 0.42) spawnPickup('health', e.body.pos);
  else if (r < 0.52) spawnPickup('shield', e.body.pos);
  else if (r < 0.59) spawnPickup('domain', e.body.pos);
  else if (r < 0.64) spawnPickup('overcharge', e.body.pos);
  else if (r < 0.68) spawnPickup('supply', e.body.pos);
};
enemies.onBoss = (e) => { if (!e.alive) { hud.setBoss(null, null); game.boss = null; } else { game.boss = e; hud.setBoss(e.T.name, e.hp / e.maxHp); } };
player.onThrow = (d) => { if (net.active) net.broadcast('nade', d); };

// ---------------- focus slash (solo only) ----------------
const FOCUS_TIME = 2.6, FOCUS_SCALE = 0.26, FOCUS_RANGE = 24, FOCUS_MAX_CHAIN = 2, FOCUS_ARM = 0.18, DASH_SPEED = 46, KATANA_CHARGE_KILLS = 3;
const _fv = new THREE.Vector3();
function focusCandidate() {
  let best = null, bestScore = -1;
  for (const e of enemies.enemies) {
    if (!e.alive || e.state === 'spawn') continue;
    _fv.subVectors(e.center, player.eye); const d = _fv.length(); if (d > FOCUS_RANGE || d < 0.5) continue;
    const aim = _fv.divideScalar(d).dot(player.forward); if (aim < 0.4) continue;
    if (!world.hasLineOfSight(player.eye, e.center)) continue;
    const score = aim * 3 - d / FOCUS_RANGE; if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}
function enterFocus() {
  if (online() || game.focus.chain >= FOCUS_MAX_CHAIN || !focusCandidate()) return;
  const fresh = !game.focus.active;
  game.focus.active = true; game.focus.t = FOCUS_TIME; game.focus.chain++; game.focus.arm = FOCUS_ARM; game.focus.ready = false;
  if (fresh) { audio.focusIn(); hud.tip(`<b>Strike ready</b> · hold ${hud.key('focus')} to dash`, 2.2); }
}
function endFocus() { if (!game.focus.active && !game.focus.dash) return; game.focus.active = false; game.focus.target = null; game.focus.chain = 0; game.focus.dash = null; game.katanaStreak = 0; player.dashLock = false; hud.setFocusMark(null); }
function startFocusDash(target) { game.focus.dash = { target, t: 0, trail: player.center.clone(), lastTrail: 0 }; player.dashLock = true; player.body.vel.set(0, 0, 0); audio.dash(); player.kickFov(5); input.rumble(0.5, 0.4, 120); hud.setFocusMark(null); }
function marchBody(b, nx, nz, dist) {
  let moved = 0;
  for (let step = Math.min(0.22, dist); moved + 1e-4 < dist;) { const s2 = Math.min(step, dist - moved); b.pos.x += nx * s2; b.pos.z += nz * s2; if (world.overlapsBody(b)) { b.pos.y += 0.65; if (world.overlapsBody(b)) { b.pos.y -= 0.65; b.pos.x -= nx * s2; b.pos.z -= nz * s2; return moved; } } moved += s2; }
  return moved;
}
function updateFocusDash(dt) {
  const d = game.focus.dash; if (!d) return true;
  const target = d.target; d.t += dt;
  if (!target.alive || d.t > 1.2) { endDash(false); return true; }
  const b = player.body; const dx = target.body.pos.x - b.pos.x, dz = target.body.pos.z - b.pos.z; const flat = Math.hypot(dx, dz); const nx = dx / (flat || 1), nz = dz / (flat || 1);
  player.yaw = Math.atan2(-dx, -dz); _fv.subVectors(target.center, player.eye); player.pitch = clamp(Math.atan2(_fv.y, Math.hypot(_fv.x, _fv.z)), -1.2, 1.2);
  const want = Math.max(0, flat - 1.1); const moved = marchBody(b, nx, nz, Math.min(DASH_SPEED * dt, want));
  const aimY = target.body.pos.y + (target.T.flying ? 0.2 : 0); const dy = aimY - b.pos.y;
  if (Math.abs(dy) > 0.05) { const y = b.pos.y; b.pos.y += clamp(dy, -DASH_SPEED * dt, DASH_SPEED * dt); if (world.overlapsBody(b)) { b.pos.y = y; d.stuckY = (d.stuckY || 0) + dt; } else d.stuckY = 0; }
  d.lastTrail += dt; if (d.lastTrail > 0.02) { d.lastTrail = 0; effects.tracer(d.trail, player.center, INK.BLUE, 0.045, 0.28); d.trail.copy(player.center); effects.strokeBurst(player.center, INK.BLUE, 2, 5, { life: 0.22, size: 0.03 }); }
  const reach = Math.hypot(flat, Math.max(0, Math.abs(dy) - 0.6));
  if (reach <= 1.5) { focusExecute(target); return true; }
  if (moved < 1e-4 && want > 0.05 && (d.stuckY || 0) > 0.08) { endDash(true); return true; }
  return false;
}
function endDash(blocked) { player.dashLock = false; game.focus.dash = null; player.body.vel.set(0, 0, 0); if (blocked) { player.weapons[player.katanaIndex].startSlash(player._weaponState(false, false, 0)); audio.katanaSwing(); hud.tip('Blocked · the dash missed', 1.2); } }
function focusExecute(target) {
  player.dashLock = false; game.focus.dash = null; player.body.vel.set(0, 0, 0);
  player.weapons[player.katanaIndex].startSlash(player._weaponState(false, false, 0));
  _fv.subVectors(target.center, player.eye); const dir = _fv.clone().normalize(); const chainBefore = game.focus.chain;
  enemies.damage(target, 100000, { point: target.center.clone(), dir, part: 'head', source: 'focus', crit: true });
  audio.focusSlash(); game.hitstop(0.1, 0.08); effects.shakeAmt += 0.35; input.rumble(0.9, 0.7, 140); player.kickFov(6); player.hp = Math.min(player.maxHp, player.hp + 6);
  if (game.focus.chain === chainBefore) game.focus.t = Math.min(game.focus.t, 0.35);
  game.focus.target = null; hud.setFocusMark(null);
}
function updateFocus(dt) {
  const f = game.focus; if (!f.active) return;
  if (f.dash) { updateFocusDash(dt); return; }
  f.t -= dt; f.arm -= dt; if (f.t <= 0 || !player.alive) { endFocus(); return; }
  const combo = (input.down('aim') && input.down('fire')) || input.down('dash'); if (!combo) f.ready = true;
  const target = focusCandidate(); f.target = target;
  if (!target) { hud.setFocusMark(null); return; }
  _fv.copy(target.center).project(R.camera);
  if (_fv.z < 1) hud.setFocusMark((_fv.x * 0.5 + 0.5) * window.innerWidth, (-_fv.y * 0.5 + 0.5) * window.innerHeight); else hud.setFocusMark(null);
  if (combo && f.ready && f.arm <= 0) { input.consume('fire'); startFocusDash(target); }
}

// ---------------- free for all: spawning, death, scoring ----------------
const HOW = { flame: "Dragon's Breath", storm: 'Storm Rod', void: 'Void Orb', katana: 'Runeblade', tenrings: 'Ten Rings', sniper: 'Ten Rings', frost: 'Frost Sentinel', laser: 'Laser Gun', cleave: 'Void Slash', grenade: 'Fireball', deflect: 'their own ring' };
const howWord = (src) => HOW[src] || null;
const spawnSpots = () => (level.arenaSpawns && level.arenaSpawns.length ? level.arenaSpawns : level.spawns);
function arenaSpawn() {
  const spots = spawnSpots(); const others = [...remote.values()].filter((r) => r.alive && r.root && r.root.visible);
  const scored = spots.map((s) => ({ s, d: others.reduce((a, r) => Math.min(a, r.body.pos.distanceTo(s)), 999) }));
  scored.sort((a, b) => b.d - a.d);
  return choose(scored.slice(0, Math.min(3, scored.length))).s.clone();
}
// a spot for a late joiner: the one farthest from everybody already in the match
function farthestSpawnIndex() {
  const spots = spawnSpots(); const bodies = [player, ...remote.values()].filter((r) => r.alive); let best = 0, bd = -1;
  spots.forEach((s, i) => { const d = bodies.reduce((a, r) => Math.min(a, r.body.pos.distanceTo(s)), 999); if (d > bd) { bd = d; best = i; } });
  return best;
}
function onLocalDeath() {
  if (player.weapon.stopCast) player.weapon.stopCast();
  if (!online()) { game.state = 'dying'; game.deathT = 0; return; }
  const killer = player.lastHitBy || null; const h = player.lastHit || {};
  const dir = h.from ? player.center.clone().sub(new THREE.Vector3().fromArray(h.from)).normalize().toArray().map((v) => +v.toFixed(2)) : null;
  const how = killer ? howWord(h.src) : null;
  net.broadcast('pdead', { killer, dir, over: !!(h.crit || h.amount >= 90 || h.src === 'katana'), how, crit: !!h.crit });
  if (net.isHost) tallyDeath(net.id, killer);
  game.respawnT = RESPAWN; game.state = 'dying'; game.deathT = 0;
  const kn = killer && scores.get(killer) ? scores.get(killer).name : null;
  hud.kill(kn ? 'Erased by ' + kn + (how ? ' · ' + how + (h.crit ? ' headshot' : '') : '') : 'Erased', 0);
}
function respawnLocal() {
  player.reset(arenaSpawn()); player.name = myName; player.lastHitBy = null; player.lastHit = null; game.state = 'play'; player.shieldT = 2; hud.tip('Spawn shield · 2s', 1.6);
  effects.strokeBurst(player.center, INK.BLUE, 24, 6, { life: 0.5, size: 0.03 }); audio.spawn(player.center);
}
function tallyDeath(victim, killer) {
  const v = scores.get(victim); if (v) v.deaths++;
  if (killer && killer !== victim) { const k = scores.get(killer); if (k) k.kills++; }
  sendScores(); checkWin();
}
function sendScores() { const rows = [...scores.entries()].map(([id, s]) => ({ id, ...s })); net.send('score', rows); applyScores(rows); }
function applyScores(rows) { scores.clear(); for (const r of rows) scores.set(r.id, { name: r.name, kills: r.kills, deaths: r.deaths }); refreshScoreHud(); }
function sortedScores() { return [...scores.entries()].sort((a, b) => b[1].kills - a[1].kills || a[1].deaths - b[1].deaths); }
function refreshScoreHud() {
  if (!online()) return;
  const rows = sortedScores(); const top = rows.slice(0, 3); const myIdx = rows.findIndex(([id]) => id === net.id);
  if (myIdx >= 3) top.push(rows[myIdx]);
  hud.setPvpScore(top.map(([id, sc]) => `<div class="row${id === net.id ? ' me' : ''}"><span class="rank">${rows.findIndex(([x]) => x === id) + 1}.</span><span>${esc(sc.name)}${id === net.id ? ' (you)' : ''}</span><b>${sc.kills}</b></div>`).join('') + `<div class="target">First to ${FFA_TARGET} kills</div>`);
  hud.setModifier('');
  if (!hud.el.board.hidden) hud.setBoard(boardHTML());
}
function boardHTML(title = 'Free for All') {
  const rows = sortedScores();
  return `<h3>${title}</h3>${rows.map(([id, s]) => `<div class="${id === net.id ? 'me' : ''}"><span>${s.name}${id === net.id ? ' (you)' : ''}</span><span>${s.kills} kills · ${s.deaths} deaths</span></div>`).join('')}<div class="foot">First to ${FFA_TARGET} kills · ${mmss(matchLeft)} left · Lobby ${String(net.aliasCode || net.code || '').replace(/-\d+$/, '')}</div>`;
}
function checkWin() {
  if (!net.isHost || !online() || game.over) return;
  let winner = null;
  for (const [id, s] of scores) if (s.kills >= FFA_TARGET) winner = { id, name: s.name };
  if (winner) { net.send('end', winner); endMatch(winner); }
}
function endMatch(winner) {
  game.over = winner; game.overT = 0; game.state = 'over'; endFocus(); input.exitLock(); hud.setBoard(null);
  const title = winner.id === net.id ? 'You win' : (winner.name || 'Someone') + ' wins';
  hud.setGameplayVisible(false); hud.showScreen(`<h1>${title}</h1><div class="scoreboard">${sortedScores().map(([id, s]) => `<div class="${id === net.id ? 'me' : ''}"><span>${s.name}</span><span>${s.kills} kills · ${s.deaths} deaths</span></div>`).join('')}</div><div class="go" id="overGo">Back to the lobby in a moment…</div>`);
}

// ---------------- networking ----------------
function addRemote(id, name) {
  if (remote.has(id)) { const r = remote.get(id); r.name = name; return r; }
  const rp = new RemotePlayer(ctx, id, name, 0, INK.RED);
  rp.onDamage = (t, amount, fromPos) => { if (!ctx.canHurt(t) || !t.alive) return; hud.hitmarker(false, false); net.sendTo(t.id, 'pdmg', { amount: Math.round(amount), from: fromPos ? fromPos.toArray().map((v) => +v.toFixed(1)) : null, by: net.id, src: 'grenade' }); };
  remote.set(id, rp); return rp;
}
function removeRemote(id) { const r = remote.get(id); if (r) { r.dispose(); remote.delete(id); } lobby.players.delete(id); scores.delete(id); }
function lobbyRows() { return [...lobby.players.entries()].map(([id, p]) => ({ id, name: p.name })); }
function broadcastLobby() { net.send('lobby', { players: lobbyRows(), hostId: net.id, isPublic: lobby.isPublic, map: lobby.map || mapKey, shown: net.aliasCode || net.code }); renderLobby(); }
const inMatch = () => ['play', 'dying', 'over'].includes(game.state);
net.onPeerLeave = (id) => { const nm = (lobby.players.get(id) || {}).name; removeRemote(id); broadcastLobby(); if (inMatch()) { hud.kill((nm || 'Someone') + ' left', 0); sendScores(); } };
net.onDisconnect = () => { if (lobby.order && lobby.order.some((id) => id !== lobby.hostId)) migrateHost(); else leaveOnline('The host left the lobby'); };
// ---- host transfer: when the host goes, the earliest-joined player left takes over on a generation
// code (the old code is slow to free up on the signalling server); everyone else rejoins there
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let migrating = false;
async function migrateHost() { if (migrating) return; migrating = true; try { await _migrateHost(); } finally { migrating = false; } }
async function _migrateHost() {
  const oldHost = lobby.hostId, myId = net.id; const gen = (lobby.gen || 0) + 1; lobby.gen = gen;
  const base = (lobby.code || net.code || '').replace(/-\d+$/, ''); const code = base + '-' + gen;
  const roster = (lobby.order || []).filter((id) => id !== oldHost && lobby.players.has(id)); if (!roster.length || !base) { leaveOnline('The host left the lobby'); return; }
  const successor = roster[0]; const wasInMatch = inMatch();
  if (oldHost) { const r = remote.get(oldHost); if (r) r.dispose(); remote.delete(oldHost); lobby.players.delete(oldHost); scores.delete(oldHost); }
  hud.message('The host left', successor === myId ? 'You are the host now' : 'Moving to the new host…', 2.6);
  if (successor === myId) {
    let ok = false;
    for (let tries = 0; tries < 2 && !ok; tries++) { try { await net.host({ isPublic: lobby.isPublic, code }); ok = true; } catch (e) { await sleep(800); } }
    if (!ok) { leaveOnline('Could not take over the lobby'); return; }
    const mine = lobby.players.get(myId) || { name: myName }; lobby.players.delete(myId); lobby.players.set(net.id, mine);
    const ms = scores.get(myId); scores.delete(myId); if (ms) scores.set(net.id, ms);
    lobby.hostId = net.id; lobby.code = code; lobby.order = [net.id, ...roster.filter((id) => id !== myId)]; net.accepting = true; game.clockStarted = clockRunning || matchLeft < FFA_TIME;
    net.onAlias = () => { broadcastLobby(); hud.kill('Lobby code ' + base + ' restored', 0); }; net.claimAlias(base);
    if (game.state === 'over') { /* the results stay up; the host timer now runs here */ } else if (wasInMatch) { if (game.state !== 'play' && game.state !== 'dying') game.state = 'play'; refreshScoreHud(); } else { game.state = 'lobby'; screen = 'lobby'; showStart(); }
    broadcastLobby();
  } else {
    await sleep(1200);
    const deadline = performance.now() + 20000; let joined = false;
    while (!joined && performance.now() < deadline) { try { await net.join(code, { name: myName, prev: myId }); joined = true; } catch (e) { await sleep(1200); } }
    if (!joined) { leaveOnline('The host left and the match was lost'); return; }
    lobby.code = code; if (!wasInMatch) { game.state = 'lobby'; screen = 'lobby'; showStart(); }
  }
}
net.on('refused', (d) => leaveOnline(d.reason));
net.hostName = myName;
net.onPeerJoin = (from, meta) => {
  const name = String(meta && meta.name || 'doodle').slice(0, 14);
  if (meta && meta.prev && meta.prev !== from) { const sc = scores.get(meta.prev); if (sc) { scores.delete(meta.prev); scores.set(from, sc); } const r = remote.get(meta.prev); if (r) r.dispose(); remote.delete(meta.prev); lobby.players.delete(meta.prev); if (lobby.order) lobby.order = lobby.order.filter((id) => id !== meta.prev); }
  lobby.players.set(from, { name }); addRemote(from, name); broadcastLobby();
  if (game.state === 'play' || game.state === 'dying') { if (!scores.has(from)) scores.set(from, { name, kills: 0, deaths: 0 }); net.sendTo(from, 'start', { late: true, spawn: farthestSpawnIndex(), map: lobby.map || mapKey, broken: level.breakables.filter((b) => !b.alive).map((b) => b.id) }); sendScores(); hud.kill(name + ' joined', 0); }
};
net.on('lobby', (d) => {
  lobby.hostId = d.hostId; lobby.isPublic = !!d.isPublic; lobby.code = net.code; lobby.shown = d.shown || net.code; if (d.map) lobby.map = knownMap(d.map); lobby.order = d.players.map((p) => p.id); lobby.players.clear();
  for (const p of d.players) lobby.players.set(p.id, { name: p.name });
  for (const p of d.players) if (p.id !== net.id) addRemote(p.id, p.name);
  for (const id of [...remote.keys()]) if (!lobby.players.has(id)) removeRemote(id);
  if (inMatch()) { for (const p of d.players) if (!scores.has(p.id)) scores.set(p.id, { name: p.name, kills: 0, deaths: 0 }); refreshScoreHud(); }
  renderLobby();
});
net.on('leave', (d) => { const nm = (lobby.players.get(d.id) || {}).name; removeRemote(d.id); if (inMatch()) hud.kill((nm || 'Someone') + ' left', 0); renderLobby(); });
net.on('start', (d) => { if (net.isHost) return; if (d.map) lobby.map = knownMap(d.map); startMatch(!!d.late, d.spawns ? d.spawns[net.id] : d.spawn); if (d.broken) for (const id of d.broken) { const br = level.breakables[id]; if (br) breakProp(br, null, false, true); } });
net.on('startreq', () => { if (net.isHost && game.state === 'lobby') hostStart(); });
net.on('end', (d) => endMatch(d));
net.on('backtolobby', () => { if (!net.isHost) toLobbyScreen(); });
net.on('pickup', (d) => { if (!net.isHost) spawnPickup(d.kind, new THREE.Vector3().fromArray(d.pos), d.id); });
net.on('taken', (d) => { const p = pickups.find((x) => x.id === d.id); if (p) removePickup(p); });
net.on('take', (d) => { if (!net.isHost) return; const p = pickups.find((x) => x.id === d.id); if (p) { removePickup(p); net.send('taken', { id: d.id }); } });
net.on('ps', (d, from) => { const r = remote.get(from); if (r) { r.push(d, performance.now() / 1000); r.lastSeen = performance.now(); } });
net.on('pdmg', (d) => {
  if (!player.alive || game.state !== 'play' || player.shieldT > 0) return; player.lastHitBy = d.by || null; player.lastHit = { from: d.from || null, crit: !!d.crit, amount: d.amount, src: d.src };
  player.takeDamage(d.amount, d.from ? new THREE.Vector3().fromArray(d.from) : null);
});
net.on('pdead', (d, from) => {
  const r = remote.get(from); const vn = r ? r.name : 'Someone'; const kn = d.killer && scores.get(d.killer) ? scores.get(d.killer).name : null;
  if (r) { r.ragdoll(d.dir ? new THREE.Vector3().fromArray(d.dir) : null, !!d.over); audio.enemyDie(r.center); }
  const how = d.how ? ' · ' + d.how + (d.crit ? ' headshot' : '') : '';
  if (d.killer === net.id) { game.kills++; game.addScore(100, 'Erased ' + vn + how); audio.kill(true); }
  else hud.kill(kn ? kn + ' erased ' + vn + how : vn + ' fell into the abyss', 0);
  if (net.isHost) tallyDeath(from, d.killer);
});
net.on('nade', (d) => player.throwGrenade(d));
net.on('spell', (d) => remoteSpell(d));
net.on('brk', (d) => { const br = level.breakables[d.id]; if (br) breakProp(br, null, false); });
net.on('carve', (d) => ctx.destroy(new THREE.Vector3().fromArray(d.c), d.r, d.w ? { filter: WOOD_ONLY } : {}, true));
net.on('parry', (d) => { audio.shieldHit(player.center); input.rumble(0.35, 0.3, 60); effects.strokeBurst(player.eye.clone().addScaledVector(player.forward, 0.5), INK.ORANGE, 8, 5, { life: 0.2, size: 0.03 }); hud.kill(d.ret ? 'Return to sender' : 'Parried', d.ret ? 25 : 0); });
net.on('shots', (d, from) => {
  const r = remote.get(from); if (!r || !r.root || !r.alive) return;
  _sm.set(r.body.pos.x + r.right.x * 0.3 + r.forward.x * 0.8, r.body.pos.y + 1.35 + r.forward.y * 0.8, r.body.pos.z + r.right.z * 0.3 + r.forward.z * 0.8);
  const th = TRACER_THICK[d.k] || 0.02; const e = d.e || [];
  for (let i = 0; i + 2 < e.length; i += 3) { _se.set(e[i], e[i + 1], e[i + 2]); effects.tracer(_sm, _se, TRACER_INK[d.k] ?? INK.BLUE, th, 0.06); }
  r.flash(); audio.remoteShot(d.k, _sm);
});
net.on('cut', () => { if (player.grapple.state !== 'idle') { player.detachGrapple(false); effects.strokeBurst(player.center, INK.ORANGE, 8, 4, { life: 0.25, size: 0.03 }); hud.tip('Your rope was cut', 1.3); input.rumble(0.5, 0.3, 80); } });
net.on('score', (rows) => { if (!net.isHost) applyScores(rows); });
net.on('fell', (d, from) => { if (!net.isHost) return; const sc = scores.get(from); if (sc) { sc.kills = Math.max(0, sc.kills - 1); sendScores(); net.send('feed', { text: sc.name + ' fell into the abyss · -1' }); hud.kill(sc.name + ' fell into the abyss · -1', 0); } });
net.on('feed', (d) => hud.kill(String(d.text || ''), 0));
player.onFall = () => {
  if (!online() || !inMatch()) return;
  hud.kill('Fell into the abyss · kills -1', 0);
  if (net.isHost) { const sc = scores.get(net.id); if (sc) { sc.kills = Math.max(0, sc.kills - 1); sendScores(); net.send('feed', { text: sc.name + ' fell into the abyss · -1' }); } }
  else net.send('fell', {});
};
net.on('clock', (d) => { if (!net.isHost) { matchLeft = d.left; clockRunning = !!d.on; } });

// ---- idle players: a warning, then out; a lobby with nobody active in it shuts down ----
const IDLE_FLAG = 30, IDLE_MATCH = 150, IDLE_LOBBY = 300, IDLE_WARN = 20;
let idleWarned = false, idleCheckT = 0;
function idleUpdate(dt) {
  if (!net.active) { idleWarned = false; return; }
  idleCheckT -= dt; if (idleCheckT > 0) return; idleCheckT = 1;
  const limit = inMatch() ? IDLE_MATCH : IDLE_LOBBY; const idle = input.idleSeconds;
  const othersActive = [...remote.values()].some((r) => !r.idle);
  // a host that still has active players stays; kicking it would end their match
  const canDrop = !net.isHost || !othersActive;
  if (idle > limit - IDLE_WARN && !idleWarned && canDrop) { idleWarned = true; hud.message('Still there?', 'Move, or you will be kicked for idling', 3); audio.empty(); }
  if (idle <= limit - IDLE_WARN) idleWarned = false;
  if (idle > limit && canDrop) { const back = net.isHost ? null : String(net.aliasCode || net.code || '').replace(/-\d+$/, ''); leaveOnline(net.isHost ? 'Lobby closed: everyone was idle' : 'Kicked for idling'); lobby.rejoinCode = back; if (back) showStart(); return; }
  // the host also clears out a client that has sat idle past the limit, in case its tab cannot do it itself
  if (net.isHost) for (const [id, r] of remote) if (r.idle && r.idleSince && performance.now() / 1000 - r.idleSince > limit - IDLE_FLAG + 15) { net.sendTo(id, 'kick', { reason: 'Kicked for idling' }); const c = net.conns.get(id); setTimeout(() => { try { c && c.close(); } catch (e) { /* ignore */ } }, 500); }
}
net.on('kick', (d) => { const back = String(net.aliasCode || net.code || '').replace(/-\d+$/, ''); leaveOnline(d && d.reason || 'Kicked'); lobby.rejoinCode = back; if (back) showStart(); });
let syncTick = 0;
function netUpdate(dt) {
  idleUpdate(dt);
  if (!net.active) return; const now = performance.now() / 1000; syncTick++;
  for (const r of remote.values()) r.update(dt, now);
  // a connection that died without saying so leaves a figure standing around: drop anyone silent too long
  if (inMatch() && !migrating) for (const [id, r] of remote) { if (r.lastSeen && performance.now() - r.lastSeen > 9000) { if (!net.isHost && id === net.hostId) { net.leave(); migrateHost(); break; } const nm = r.name; removeRemote(id); hud.kill(nm + ' lost connection', 0); if (net.isHost) { const c = net.conns.get(id); if (c) { try { c.close(); } catch (e) { /* ignore */ } net.conns.delete(id); } net.send('leave', { id }); broadcastLobby(); sendScores(); } } }
  if (syncTick % 3 === 0 && inMatch()) net.send('ps', encodeLocal(player, player.weaponIndex, { firing: player.firing, idle: input.idleSeconds > IDLE_FLAG }), true);
  if (shotQueue.length) net.broadcast('shots', { k: player.weapon.kind, e: shotQueue.splice(0) });
  if (net.isHost && inMatch() && remote.size > 0) game.clockStarted = true;
  const clockOn = inMatch() && !game.over && (net.isHost ? !!game.clockStarted : clockRunning);
  if (inMatch() && !game.over) { if (clockOn) matchLeft = Math.max(0, matchLeft - dt); if (net.isHost) { clockT -= dt; if (clockT <= 0) { clockT = 2; net.send('clock', { left: Math.round(matchLeft), on: clockOn }); } } hud.setTimer(clockOn ? mmss(matchLeft) : 'The clock starts when someone joins'); }
  if (net.isHost && clockOn) { game.matchT += dt; if (matchLeft <= 0) { const rows = sortedScores(); const w = rows.length ? { id: rows[0][0], name: rows[0][1].name } : { id: net.id, name: myName }; net.send('end', w); endMatch(w); } }
}
function leaveOnline(reason) {
  net.leave(); for (const id of [...remote.keys()]) removeRemote(id); lobby.players.clear(); scores.clear(); hud.setBoard(null);
  if (game.state !== 'start') { game.state = 'start'; game.mode = 'solo'; setArena(false); resetGame(); hud.setGameplayVisible(false); }
  game.menu = false; lobby.status = reason || ''; screen = 'online'; showStart();
}
async function createLobby(isPublic) {
  setStatus('Creating lobby…');
  try { await net.host({ isPublic }); }
  catch (err) { setStatus(friendlyError(err)); unlockButtons(); return; }
  lobby.isPublic = isPublic; lobby.map = mapKey; lobby.players.clear(); lobby.players.set(net.id, { name: myName }); lobby.hostId = net.id; lobby.status = '';
  game.state = 'lobby'; screen = 'lobby'; showStart();
}
async function joinLobby(code) {
  setStatus('Connecting…');
  try { await net.join(code, { name: myName }); } catch (err) { setStatus(friendlyError(err)); unlockButtons(); return; }
  lobby.isPublic = net.isPublic; lobby.status = ''; game.state = 'lobby'; screen = 'lobby'; showStart();
}
async function quickPlay() {
  try { await net.quickJoin({ name: myName }, setStatus); lobby.isPublic = true; lobby.status = ''; game.state = 'lobby'; screen = 'lobby'; showStart(); return; }
  catch (err) { if (!/no open public/.test(String(err.message))) { setStatus(friendlyError(err)); unlockButtons(); return; } }
  setStatus('No open lobbies · opening a public one for you…');
  await createLobby(true);
}
function friendlyError(err) {
  const m = String(err && err.message || err || ''); if (!m) return 'Something went wrong';
  if (/lan relay/.test(m)) return 'Cannot reach the LAN server · make sure serve.py is still running';
  if (/networking library/.test(m)) return 'The networking library did not load · check your connection and reload';
  if (/timed out|signalling/.test(m)) return 'Cannot reach the matchmaking server · check your connection';
  if (/no lobby with that code/.test(m)) return 'No lobby with that code · double-check it with your friend';
  if (/no answer/.test(m)) return 'Found the lobby but could not connect · one of you may be on a network that blocks direct connections';
  if (/full/.test(m)) return 'That lobby is full · try another code';
  if (/leave the lobby/.test(m)) return 'Leave your current lobby first';
  return m;
}
function setStatus(t) { lobby.status = t; const el = hud.el.panel.querySelector('#status'); if (el) el.textContent = t; }

// ---------------- screens ----------------
function settingsHTML() {
  const showMob = mobile ? mobile.enabled || settings.touchMode !== 'off' : true;
  const vRatioPct = Math.round((settings.touchVRatio ?? 0.78) * 100);
  return `<div class="settings" id="settings">
    <label>Mouse sensitivity <input type="range" id="setSens" min="25" max="250" step="5" value="${settings.sens}"><b id="setSensV">${settings.sens}%</b></label>
    <label><input type="checkbox" id="setInv" ${settings.invert ? 'checked' : ''}> Invert vertical look</label>
    <label><input type="checkbox" id="setFs" ${settings.fullscreen ? 'checked' : ''}> Play fullscreen <span class="k">(hides browser bar)</span></label>
    <label>Touch Controls
      <select id="setTouchMode">
        <option value="auto" ${settings.touchMode === 'auto' ? 'selected' : ''}>Auto (Detect)</option>
        <option value="on" ${settings.touchMode === 'on' ? 'selected' : ''}>On (Mobile)</option>
        <option value="off" ${settings.touchMode === 'off' ? 'selected' : ''}>Off (Desktop)</option>
      </select>
    </label>
    <div class="mob-grid" id="audioSettings">
      <div class="mob-subhead">Sound Effects &amp; Haptics</div>
      <label>SFX Volume <input type="range" id="setSfxVol" min="0" max="100" step="5" value="${settings.sfxVol}"><b id="setSfxVolV">${settings.sfxVol}%</b></label>
      <label>Music Volume <input type="range" id="setMusVol" min="0" max="100" step="5" value="${settings.musicVol}"><b id="setMusVolV">${settings.musicVol}%</b></label>
      <label><input type="checkbox" id="setMus" ${musicWanted ? 'checked' : ''}> Music <span class="k">(M)</span></label>
      <label><input type="checkbox" id="setHaptics" ${settings.haptics ? 'checked' : ''}> Haptic feedback</label>
      <label>Haptic Strength <input type="range" id="setHapticStr" min="0" max="100" step="5" value="${settings.hapticStrength}"><b id="setHapticStrV">${settings.hapticStrength}%</b></label>
      <div class="mob-test-cell"><button type="button" class="mob-test-btn" id="testSfxHaptic">Test Sound &amp; Haptic</button></div>
    </div>
    <div class="mob-grid" id="worldSettings">
      <div class="mob-subhead">Graphics, World &amp; Domain</div>
      <label>Graphics Quality
        <select id="setQuality">
          <option value="auto" ${settings.quality === 'auto' ? 'selected' : ''}>Auto (Recommended)</option>
          <option value="low" ${settings.quality === 'low' ? 'selected' : ''}>Low (Smooth)</option>
          <option value="balanced" ${settings.quality === 'balanced' ? 'selected' : ''}>Medium (Balanced)</option>
          <option value="high" ${settings.quality === 'high' ? 'selected' : ''}>High (Crisp)</option>
        </select>
      </label>
      <label>Castle Self-Repair
        <select id="setRepairMode">
          <option value="timed" ${settings.repairMode === 'timed' ? 'selected' : ''}>Timed (14s)</option>
          <option value="wave" ${settings.repairMode === 'wave' ? 'selected' : ''}>Wave Clear</option>
          <option value="off" ${settings.repairMode === 'off' ? 'selected' : ''}>Off</option>
        </select>
      </label>
      <label>Domain Aspect
        <select id="setDomainStyle">
          <option value="shrine" ${settings.domainStyle === 'shrine' ? 'selected' : ''}>Malevolent Shrine</option>
          <option value="void" ${settings.domainStyle === 'void' ? 'selected' : ''}>Infinite Void</option>
          <option value="solar" ${settings.domainStyle === 'solar' ? 'selected' : ''}>Solar Citadel</option>
        </select>
      </label>
      <div class="mob-test-cell"><button type="button" class="mob-test-btn" id="repairCastleBtn">Repair Castle Now</button></div>
      <label><input type="checkbox" id="setShowRadar" ${settings.showRadar ? 'checked' : ''}> Threat Radar</label>
      <label><input type="checkbox" id="setShowFps" ${settings.showFps ? 'checked' : ''}> Show FPS counter</label>
      <label><input type="checkbox" id="setAutoFire" ${settings.autoFire ? 'checked' : ''}> Auto-Fire (Touch)</label>
      <label><input type="checkbox" id="setUnlockAll" ${settings.unlockAllWeapons ? 'checked' : ''}> Unlock All Weapons</label>
      <div class="mob-test-cell"><button type="button" class="mob-test-btn" id="shareCodeBtn">Copy / Share Code</button></div>
    </div>
    ${showMob ? `<div class="mob-grid" id="mobSettings">
      <div class="mob-subhead">BGMI &amp; CODM Sensitivity &amp; Controls</div>
      <label>Preset
        <select id="setTouchPreset">
          <option value="codm" ${settings.touchPreset === 'codm' ? 'selected' : ''}>CODM — MP (Fixed)</option>
          <option value="codm_br" ${settings.touchPreset === 'codm_br' ? 'selected' : ''}>CODM — BR (Accel)</option>
          <option value="bgmi" ${settings.touchPreset === 'bgmi' ? 'selected' : ''}>BGMI — Classic</option>
          <option value="bgmi_gyro" ${settings.touchPreset === 'bgmi_gyro' ? 'selected' : ''}>BGMI — Pro Gyro</option>
          <option value="freefire" ${settings.touchPreset === 'freefire' ? 'selected' : ''}>Free Fire — Drag</option>
          <option value="custom" ${settings.touchPreset === 'custom' ? 'selected' : ''}>Custom</option>
        </select>
      </label>
      <label>Rotation
        <select id="setTouchAccel">
          <option value="fixed" ${settings.touchAccelMode === 'fixed' ? 'selected' : ''}>Fixed Speed</option>
          <option value="accel" ${settings.touchAccelMode === 'accel' ? 'selected' : ''}>Speed Accel</option>
          <option value="distance" ${settings.touchAccelMode === 'distance' ? 'selected' : ''}>Distance Accel</option>
        </select>
      </label>
      <label>Camera / General <input type="range" id="setTouchSens" min="25" max="300" step="5" value="${settings.touchSens}"><b id="setTouchSensV">${settings.touchSens}%</b></label>
      <label>Scope / Block <input type="range" id="setTouchBlock" min="25" max="300" step="5" value="${settings.touchBlockSens}"><b id="setTouchBlockV">${settings.touchBlockSens}%</b></label>
      <label>ADS / Fire Sens <input type="range" id="setTouchFire" min="25" max="300" step="5" value="${settings.touchFireSens}"><b id="setTouchFireV">${settings.touchFireSens}%</b></label>
      <label>Accel Value <input type="range" id="setAccelVal" min="0" max="200" step="5" value="${settings.touchAccelVal}"><b id="setAccelValV">${settings.touchAccelVal}%</b></label>
      <label>Flight Steering <input type="range" id="setTouchFlight" min="25" max="300" step="5" value="${settings.touchFlightSens}"><b id="setTouchFlightV">${settings.touchFlightSens}%</b></label>
      <label>Vertical Ratio <input type="range" id="setVRatio" min="50" max="130" step="2" value="${vRatioPct}"><b id="setVRatioV">${vRatioPct}%</b></label>
      <label>Gyro Mode
        <select id="setGyroMode">
          <option value="off" ${settings.gyroMode === 'off' ? 'selected' : ''}>Off</option>
          <option value="ads" ${settings.gyroMode === 'ads' ? 'selected' : ''}>Firing &amp; Guard</option>
          <option value="always" ${settings.gyroMode === 'always' ? 'selected' : ''}>Always On</option>
        </select>
      </label>
      <label>Smooth Strength <input type="range" id="setSmoothStr" min="0" max="100" step="5" value="${settings.smoothStrength}"><b id="setSmoothStrV">${settings.smoothStrength}%</b></label>
      <label>Gyro Camera <input type="range" id="setGyroSens" min="25" max="400" step="5" value="${settings.gyroSens}"><b id="setGyroSensV">${settings.gyroSens}%</b></label>
      <label>Gyro ADS / Fire <input type="range" id="setGyroAds" min="25" max="400" step="5" value="${settings.gyroAdsSens}"><b id="setGyroAdsV">${settings.gyroAdsSens}%</b></label>
      <label>Joystick
        <select id="setJoyMode">
          <option value="floating" ${settings.joyMode === 'floating' ? 'selected' : ''}>Floating (Dynamic)</option>
          <option value="fixed" ${settings.joyMode === 'fixed' ? 'selected' : ''}>Fixed Position</option>
        </select>
      </label>
      <label>Aim Assist
        <select id="setAimAssist">
          <option value="off" ${settings.aimAssist === 'off' ? 'selected' : ''}>Off</option>
          <option value="light" ${settings.aimAssist === 'light' ? 'selected' : ''}>Light (Sticky)</option>
          <option value="standard" ${settings.aimAssist === 'standard' ? 'selected' : ''}>Standard (BGMI)</option>
        </select>
      </label>
      <label>HUD Scale <input type="range" id="setHudScale" min="75" max="130" step="5" value="${settings.hudScale}"><b id="setHudScaleV">${settings.hudScale}%</b></label>
      <label>HUD Opacity <input type="range" id="setHudOpacity" min="40" max="100" step="5" value="${settings.hudOpacity}"><b id="setHudOpacityV">${settings.hudOpacity}%</b></label>
      <label><input type="checkbox" id="setTouchSmooth" ${settings.touchSmooth ? 'checked' : ''}> Smooth aim (adaptive)</label>
      <label><input type="checkbox" id="setLeftFire" ${settings.leftFire ? 'checked' : ''}> Left fire button (claw)</label>
      <label><input type="checkbox" id="setFireAim" ${settings.fireAim ? 'checked' : ''}> Drag on fire to aim</label>
      <label><input type="checkbox" id="setAutoSprint" ${settings.autoSprint ? 'checked' : ''}> Auto-sprint / boost lock</label>
      <div class="mob-cust-row" style="gap:8px;flex-wrap:wrap"><button type="button" class="mob-cust-btn" id="openHudEditor">Customize HUD Layout</button><button type="button" class="mob-test-btn" id="importCodeBtn">Import Code</button></div>
    </div>` : ''}
  </div>`;
}
function wireSettings() {
  const box = hud.el.panel.querySelector('#settings'); if (!box) return;
  box.addEventListener('click', (e) => e.stopPropagation()); box.addEventListener('keydown', (e) => e.stopPropagation());
  const q = (id) => box.querySelector('#' + id);
  const sens = q('setSens'), out = q('setSensV');
  sens.addEventListener('input', () => { settings.sens = Number(sens.value); out.textContent = settings.sens + '%'; applySettings(); });
  q('setInv').addEventListener('change', (e) => { settings.invert = e.target.checked; applySettings(); });
  q('setFs').addEventListener('change', (e) => { settings.fullscreen = e.target.checked; localStorage.setItem('doodle_fs', settings.fullscreen ? '1' : '0'); if (!settings.fullscreen && document.fullscreenElement) document.exitFullscreen().catch(() => {}); });
  q('setMus').addEventListener('change', (e) => { musicWanted = e.target.checked; localStorage.setItem('doodle_music', musicWanted ? '1' : '0'); audio.musicOn(musicWanted); });

  const sfxR = q('setSfxVol'), sfxO = q('setSfxVolV');
  if (sfxR) sfxR.addEventListener('input', () => { settings.sfxVol = Number(sfxR.value); sfxO.textContent = settings.sfxVol + '%'; applySettings(); });
  const musR = q('setMusVol'), musO = q('setMusVolV');
  if (musR) musR.addEventListener('input', () => { settings.musicVol = Number(musR.value); musO.textContent = settings.musicVol + '%'; applySettings(); });
  const hapC = q('setHaptics');
  if (hapC) hapC.addEventListener('change', () => { settings.haptics = hapC.checked; applySettings(); if (hapC.checked) input.haptic('tap'); });
  const hapR = q('setHapticStr'), hapO = q('setHapticStrV');
  if (hapR) hapR.addEventListener('input', () => { settings.hapticStrength = Number(hapR.value); hapO.textContent = settings.hapticStrength + '%'; applySettings(); });
  const testBtn = q('testSfxHaptic');
  if (testBtn) testBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init(); audio.resume();
    audio.headshot(player.center);
    const vibrated = input.haptic('crit');
    hud.tip(vibrated ? 'Sound & haptic triggered!' : 'Sound played · haptics unavailable on this device', 1.8);
  });

  const syncFsClass = () => {
    const on = !!(mobile && mobile.enabled);
    document.documentElement.classList.toggle('touch-fs', on);
    document.body.classList.toggle('touch-fs', on);
    hud.setDevice(input.deviceMode);
  };
  const modeSel = q('setTouchMode');
  if (modeSel) modeSel.addEventListener('change', () => {
    settings.touchMode = modeSel.value;
    applySettings();
    syncFsClass();
    if (game.state === 'start') showStart(); else if (game.menu) showPause();
  });
  const presetSel = q('setTouchPreset');
  const markCustom = () => { settings.touchPreset = 'custom'; if (presetSel) presetSel.value = 'custom'; };
  const bindRange = (id, outId, key, custom = true, scale = 1) => {
    const r = q(id), o = q(outId); if (!r) return;
    r.addEventListener('input', () => {
      const val = Number(r.value);
      settings[key] = scale === 1 ? val : +(val / scale).toFixed(2);
      if (o) o.textContent = val + '%';
      if (custom) markCustom();
      applySettings();
    });
  };
  if (presetSel) presetSel.addEventListener('change', () => {
    if (presetSel.value !== 'custom') applyTouchPreset(presetSel.value);
    else settings.touchPreset = 'custom';
    applySettings();
    const setPair = (id, outId, v) => { const r = q(id), o = q(outId); if (r) r.value = String(v); if (o) o.textContent = v + '%'; };
    setPair('setTouchSens', 'setTouchSensV', settings.touchSens);
    setPair('setTouchBlock', 'setTouchBlockV', settings.touchBlockSens);
    setPair('setTouchFire', 'setTouchFireV', settings.touchFireSens);
    setPair('setAccelVal', 'setAccelValV', settings.touchAccelVal);
    setPair('setTouchFlight', 'setTouchFlightV', settings.touchFlightSens);
    setPair('setVRatio', 'setVRatioV', Math.round((settings.touchVRatio ?? 0.78) * 100));
    setPair('setGyroSens', 'setGyroSensV', settings.gyroSens);
    setPair('setGyroAds', 'setGyroAdsV', settings.gyroAdsSens);
    setPair('setSmoothStr', 'setSmoothStrV', settings.smoothStrength);
    const ac = q('setTouchAccel'); if (ac) ac.value = settings.touchAccelMode;
    const gm = q('setGyroMode'); if (gm) gm.value = settings.gyroMode;
    const sm = q('setTouchSmooth'); if (sm) sm.checked = settings.touchSmooth;
  });
  const accelSel = q('setTouchAccel');
  if (accelSel) accelSel.addEventListener('change', () => { settings.touchAccelMode = accelSel.value; markCustom(); applySettings(); });
  const joySel = q('setJoyMode');
  if (joySel) joySel.addEventListener('change', () => { settings.joyMode = joySel.value; applySettings(); });
  const aaSel = q('setAimAssist');
  if (aaSel) aaSel.addEventListener('change', () => { settings.aimAssist = aaSel.value; applySettings(); });
  bindRange('setTouchSens', 'setTouchSensV', 'touchSens');
  bindRange('setTouchBlock', 'setTouchBlockV', 'touchBlockSens');
  bindRange('setTouchFire', 'setTouchFireV', 'touchFireSens');
  bindRange('setAccelVal', 'setAccelValV', 'touchAccelVal');
  bindRange('setTouchFlight', 'setTouchFlightV', 'touchFlightSens');
  bindRange('setVRatio', 'setVRatioV', 'touchVRatio', true, 100);
  bindRange('setGyroSens', 'setGyroSensV', 'gyroSens');
  bindRange('setGyroAds', 'setGyroAdsV', 'gyroAdsSens');
  bindRange('setSmoothStr', 'setSmoothStrV', 'smoothStrength');
  bindRange('setHudScale', 'setHudScaleV', 'hudScale', false);
  bindRange('setHudOpacity', 'setHudOpacityV', 'hudOpacity', false);
  const edBtn = q('openHudEditor');
  if (edBtn) edBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (mobile) { mobile.openEditor(); syncFsClass(); }
  });
  const bindChk = (id, key) => { const c = q(id); if (c) c.addEventListener('change', () => { settings[key] = c.checked; applySettings(); }); };
  bindChk('setTouchSmooth', 'touchSmooth');
  bindChk('setLeftFire', 'leftFire');
  bindChk('setFireAim', 'fireAim');
  bindChk('setAutoSprint', 'autoSprint');
  bindChk('setShowFps', 'showFps');
  bindChk('setShowRadar', 'showRadar');
  bindChk('setAutoFire', 'autoFire');
  bindChk('setUnlockAll', 'unlockAllWeapons');
  const qSel = q('setQuality');
  if (qSel) qSel.addEventListener('change', () => { settings.quality = qSel.value; applySettings(); hud.tip(`Graphics: ${qSel.options[qSel.selectedIndex].text}`, 1.4); });
  const repSel = q('setRepairMode');
  if (repSel) repSel.addEventListener('change', () => { settings.repairMode = repSel.value; applySettings(); });
  const domSel = q('setDomainStyle');
  if (domSel) domSel.addEventListener('change', () => { settings.domainStyle = domSel.value; applySettings(); hud.tip(`Domain aspect: ${DOMAIN_STYLES[settings.domainStyle]?.name || settings.domainStyle}`, 1.6); });
  const repBtn = q('repairCastleBtn');
  if (repBtn) repBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const n = level.vox && level.vox.repairNow ? level.vox.repairNow(null, Infinity, 0.02) : 0;
    hud.tip(n > 0 ? `Repairing ${n} damaged blocks…` : 'Castle is already intact', 1.8);
  });
  const exportSettingsCode = () => encodeShareCode({
    v: 1, preset: settings.touchPreset, sens: settings.touchSens, blockSens: settings.touchBlockSens,
    fireSens: settings.touchFireSens, flightSens: settings.touchFlightSens, accelMode: settings.touchAccelMode,
    accelVal: settings.touchAccelVal, vRatio: settings.touchVRatio, vBoost: settings.touchVBoost,
    smooth: settings.touchSmooth, smoothStr: settings.smoothStrength, joyMode: settings.joyMode,
    aimAssist: settings.aimAssist, gyroMode: settings.gyroMode, gyroSens: settings.gyroSens,
    gyroAdsSens: settings.gyroAdsSens, hudScale: settings.hudScale, hudOpacity: settings.hudOpacity,
    quality: settings.quality, repairMode: settings.repairMode, domainStyle: settings.domainStyle,
    autoFire: settings.autoFire, showRadar: settings.showRadar, showFps: settings.showFps,
    unlockAll: settings.unlockAllWeapons,
    hudPreset: mobile ? mobile.hudPreset : 'default', hudLayout: mobile ? mobile.hudLayout : {},
  });
  const applySettingsCode = (str) => {
    const d = decodeShareCode(str);
    if (!d || typeof d !== 'object') return false;
    const setNum = (k, v, min, max) => { if (Number.isFinite(Number(v))) settings[k] = clamp(Number(v), min, max); };
    if (d.preset) settings.touchPreset = String(d.preset);
    setNum('touchSens', d.sens, 25, 300); setNum('touchBlockSens', d.blockSens, 25, 300);
    setNum('touchFireSens', d.fireSens, 25, 300); setNum('touchFlightSens', d.flightSens, 25, 300);
    if (['fixed', 'accel', 'distance'].includes(d.accelMode)) settings.touchAccelMode = d.accelMode;
    setNum('touchAccelVal', d.accelVal, 0, 200); setNum('touchVRatio', d.vRatio, 0.5, 1.3);
    setNum('touchVBoost', d.vBoost, 0.8, 1.8); if (d.smooth != null) settings.touchSmooth = !!d.smooth;
    setNum('smoothStrength', d.smoothStr, 0, 100);
    if (d.joyMode === 'fixed' || d.joyMode === 'floating') settings.joyMode = d.joyMode;
    if (['off', 'light', 'standard'].includes(d.aimAssist)) settings.aimAssist = d.aimAssist;
    if (['off', 'ads', 'always'].includes(d.gyroMode)) settings.gyroMode = d.gyroMode;
    setNum('gyroSens', d.gyroSens, 25, 400); setNum('gyroAdsSens', d.gyroAdsSens, 25, 400);
    setNum('hudScale', d.hudScale, 75, 130); setNum('hudOpacity', d.hudOpacity, 40, 100);
    if (['auto', 'low', 'balanced', 'high'].includes(d.quality)) settings.quality = d.quality;
    if (['timed', 'wave', 'off'].includes(d.repairMode)) settings.repairMode = d.repairMode;
    if (DOMAIN_STYLES[d.domainStyle]) settings.domainStyle = d.domainStyle;
    if (d.autoFire != null) settings.autoFire = !!d.autoFire;
    if (d.showRadar != null) settings.showRadar = !!d.showRadar;
    if (d.showFps != null) settings.showFps = !!d.showFps;
    if (d.unlockAll != null) settings.unlockAllWeapons = !!d.unlockAll;
    if (mobile && d.hudLayout && typeof d.hudLayout === 'object') {
      mobile.hudPreset = d.hudPreset || 'custom';
      mobile.hudLayout = d.hudLayout;
      mobile._saveLayout(); mobile._applyHudLayout();
    }
    applySettings();
    return true;
  };
  const shareBtn = q('shareCodeBtn');
  if (shareBtn) shareBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const code = exportSettingsCode();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => hud.tip('Share code copied (KOD-...)', 2.0)).catch(() => window.prompt('Copy your Kingdom of Dawn Share Code:', code));
    } else window.prompt('Copy your Kingdom of Dawn Share Code:', code);
  });
  const impBtn = q('importCodeBtn');
  if (impBtn) impBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const code = window.prompt('Paste a Kingdom of Dawn Share Code (KOD-...):', '');
    if (!code) return;
    if (applySettingsCode(code)) {
      hud.tip('Settings & HUD code imported', 2.0);
      if (game.state === 'start') showStart(); else if (game.menu) showPause();
    } else hud.tip('Invalid share code (expected KOD-...)', 2.2);
  });
  window.__game.exportSettingsCode = exportSettingsCode;
  window.__game.applySettingsCode = applySettingsCode;
  const gyroSel = q('setGyroMode');
  if (gyroSel) gyroSel.addEventListener('change', async () => {
    const want = gyroSel.value;
    if (want !== 'off' && mobile) {
      const ok = await mobile.enableGyroWithPermission(want);
      settings.gyroMode = ok ? want : 'off';
      settings.gyro = ok;
      gyroSel.value = settings.gyroMode;
      if (!ok) hud.tip('Gyroscope unavailable or permission denied', 2);
    } else {
      settings.gyroMode = 'off';
      settings.gyro = false;
    }
    markCustom();
    applySettings();
  });
}
function wireName(box) {
  const nb = box.querySelector('#setName'); if (!nb) return;
  nb.addEventListener('input', (e) => { myName = e.target.value.trim().slice(0, 14) || myName; localStorage.setItem('doodle_name', myName); player.name = myName; net.hostName = myName; });
}
function checkpointHTML() {
  if (checkpoint < 5) return '';
  let h = '<div class="checkpoints"><span>Campfires</span>';
  for (let w = 5; w <= checkpoint; w += 5) h += `<button type="button" data-cp="${w}">Wave ${w}</button>`;
  return h + '</div>';
}
function wireCheckpoints(onGo) { const box = hud.el.panel.querySelector('.checkpoints'); if (!box) return; box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (b) onGo(Number(b.dataset.cp)); }); }
const mapName = (k) => (LEVELS.find((m) => m.key === k) || LEVELS[0]).name;
function mapHTML(sel, canPick) { if (LEVELS.length < 2) return ''; return `<div class="mapsel" id="mapsel"><span>Map</span>${LEVELS.map((m) => `<button type="button" class="mapbtn${m.key === sel ? ' on' : ''}" data-map="${m.key}" ${canPick ? '' : 'disabled'}>${m.name}<i>${m.blurb}</i></button>`).join('')}</div>`; }
function wireMap(onPick) { const box = hud.el.panel.querySelector('#mapsel'); if (!box) return; box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('.mapbtn'); if (b && !b.disabled) onPick(b.dataset.map); }); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function mainHTML() {
  return `<h1>Kingdom of Dawn</h1><h2>A cel-shaded sword-and-sorcery survival game</h2>
    <div class="mainbtns"><button type="button" class="start" id="soloBtn">Play<i>Solo · hold the castle against wave after wave</i></button><button type="button" id="onlineBtn">Play Online<i>Free for all · up to 10 players</i></button></div>
    ${mapHTML(mapKey, true)}${CONTROLS_HTML}${settingsHTML()}${checkpointHTML()}${best ? `<div class="beststat">Best: ${best}</div>` : ''}`;
}
function onlineHTML() {
  const lan = net.lan;
  return `<h1>${lan ? 'LAN Play' : 'Play Online'}</h1><h2>Free for all · first to ${FFA_TARGET} kills · up to 10 players</h2>
    <div class="online" id="online">
      ${lan ? `<div class="hint">LAN mode · no internet needed · ${lan.urls && lan.urls.length ? 'players on the same network open <b>' + lan.urls.map(esc).join('</b> or <b>') + '</b>' : 'test with several tabs on this machine; to let other computers join, start it with <b>python3 serve.py --lan</b>'}</div>` : ''}
      <div class="row"><span>Your name</span><input type="text" class="namebox" id="setName" maxlength="14" value="${esc(myName)}"></div>
      <div class="row"><button type="button" class="big" id="quickBtn">Quick Play</button><span class="hint">Joins an open public lobby, or opens one for you</span></div>
      <div class="row split"><span>or</span></div>
      <div class="row"><button type="button" id="createBtn">Create lobby</button><div class="radio"><label><input type="radio" name="vis" value="public" ${lobby.isPublic ? 'checked' : ''}> Public</label><label><input type="radio" name="vis" value="private" ${lobby.isPublic ? '' : 'checked'}> Private · friends only</label></div></div>
      <div class="row"><span>Have a code?</span><input type="text" id="codeBox" placeholder="CODE" maxlength="5" autocomplete="off"><button type="button" id="joinBtn">Join</button></div>
      <div class="lobbylist" id="lobbylist"><div class="row"><span>Public lobbies</span><button type="button" class="alt" id="refreshBtn">Refresh</button></div><div class="rows" id="lobbyRows">${lobbyListHTML()}</div></div>
      <div class="status" id="status">${esc(lobby.status || '')}</div>
      ${lobby.rejoinCode ? `<div class="row"><button type="button" class="big" id="rejoinBtn">Rejoin ${esc(lobby.rejoinCode)}</button></div>` : ''}
      <div class="row"><button type="button" class="alt" id="backBtn">Back</button></div>
    </div>`;
}
function lobbyHTML() {
  const rows = lobbyRows(); const host = net.isHost; const n = rows.length;
  return `<h1>Lobby</h1><h2>Free for all · first to ${FFA_TARGET} kills · ${n}/${net.maxPlayers} players</h2>
    <div class="online" id="online">
      <div class="row"><span>Code</span><span class="code">${String(net.isHost ? (net.aliasCode || net.code) : (lobby.shown || net.code) || '').replace(/-\d+$/, '')}</span></div>
      ${mapHTML(lobby.map || mapKey, host)}
      <div class="hint">${lobby.isPublic ? 'This lobby is public: anyone can join with Quick Play or the code' : 'Private lobby: friends enter this code under Play Online → Join'}</div>
      <div class="plist">${rows.map((p) => `<div class="${p.id === lobby.hostId ? 'host' : ''}${p.id === net.id ? ' me' : ''}"><span>${esc(p.name)}</span><span>${p.id === net.id ? 'you' : ''}</span></div>`).join('')}</div>
      <div class="row"><button type="button" class="big" id="startBtn">Start match</button><button type="button" class="alt" id="leaveBtn">Leave</button></div>
      <div class="status" id="status">${esc(lobby.status || '')}</div><div class="hint">Anyone can start · ${n < 2 ? 'people can still join after it starts' : n + ' players ready'}</div>
    </div>`;
}
let lobbyList = null, listBusy = false;
function lobbyListHTML() {
  if (listBusy) return '<div class="hint">Searching…</div>';
  if (!lobbyList) return '<div class="hint">Press Refresh to look for open lobbies</div>';
  if (!lobbyList.length) return '<div class="hint">Press Quick Play to join a lobby</div>';
  return lobbyList.map((l) => `<div class="lobbyrow"><span class="code">${esc(l.code)}</span><span>${esc(l.hostName || 'Someone')}'s lobby</span><span>${l.players}/${l.max}${l.inMatch ? ' · in a match' : ''}</span>${l.full ? '<span class="status">Full</span>' : `<button type="button" data-join="${esc(l.code)}">Join</button>`}</div>`).join('');
}
async function refreshLobbies() {
  if (listBusy || net.active) return; listBusy = true; const box = hud.el.panel.querySelector('#lobbyRows'); if (box) box.innerHTML = lobbyListHTML();
  let err = null; try { lobbyList = await net.listLobbies({ name: myName }); } catch (e) { lobbyList = []; err = e; }
  listBusy = false; const rows = hud.el.panel.querySelector('#lobbyRows'); if (rows) rows.innerHTML = err ? `<div class="hint">Search failed: ${esc(friendlyError(err))}</div>` : lobbyListHTML();
}
function wireOnline() {
  const box = hud.el.panel.querySelector('#online'); if (!box) return;
  box.addEventListener('click', (e) => e.stopPropagation()); box.addEventListener('keydown', (e) => e.stopPropagation());
  const q = (id) => box.querySelector('#' + id); wireName(box);
  if (q('quickBtn')) q('quickBtn').addEventListener('click', () => { lockButtons(box); quickPlay(); });
  if (q('createBtn')) q('createBtn').addEventListener('click', () => { lockButtons(box); createLobby(box.querySelector('input[name=vis]:checked').value === 'public'); });
  if (q('joinBtn')) { q('joinBtn').addEventListener('click', () => { const c = q('codeBox').value.trim().toUpperCase(); if (!c) { setStatus('Enter the lobby code your friend gave you'); return; } lockButtons(box); joinLobby(c); }); q('codeBox').addEventListener('keydown', (e) => { if (e.key === 'Enter') q('joinBtn').click(); }); }
  if (q('rejoinBtn')) q('rejoinBtn').addEventListener('click', () => { const c = lobby.rejoinCode; lobby.rejoinCode = null; lockButtons(box); joinLobby(c); });
  if (q('backBtn')) q('backBtn').addEventListener('click', () => { lobby.status = ''; lobby.rejoinCode = null; screen = 'main'; showStart(); });
  if (q('refreshBtn')) { q('refreshBtn').addEventListener('click', () => refreshLobbies()); if (!lobbyList && !listBusy) refreshLobbies(); }
  if (q('lobbyRows')) q('lobbyRows').addEventListener('click', (e) => { const b = e.target.closest('button[data-join]'); if (b) { lockButtons(box); joinLobby(b.dataset.join); } });
  wireMap((k) => { if (net.isHost) { lobby.map = k; broadcastLobby(); } });
  if (q('startBtn')) q('startBtn').addEventListener('click', () => { if (net.isHost) hostStart(); else { net.send('startreq', {}); setStatus('Asking the host to start…'); } });
  if (q('leaveBtn')) q('leaveBtn').addEventListener('click', () => { lobby.rejoinCode = null; leaveOnline(''); });
}
function lockButtons(box) { for (const b of box.querySelectorAll('button')) if (b.id !== 'backBtn') b.disabled = true; }
function unlockButtons() { const box = hud.el.panel.querySelector('#online'); if (box) for (const b of box.querySelectorAll('button')) b.disabled = false; }
function renderLobby() { if (game.state === 'lobby') showStart(); }
function showStart() {
  hud.setGameplayVisible(false);
  if (game.state === 'lobby') screen = 'lobby';
  const html = screen === 'lobby' ? lobbyHTML() : screen === 'online' ? onlineHTML() : mainHTML();
  hud.showScreen(html);
  const p = hud.el.panel;
  if (screen === 'main') {
    wireSettings(); wireCheckpoints((w) => beginAtWave(w)); wireMap((k) => { mapKey = k; localStorage.setItem('doodle_map', k); showStart(); });
    p.querySelector('#soloBtn').addEventListener('click', (e) => { e.stopPropagation(); begin(); });
    p.querySelector('#onlineBtn').addEventListener('click', (e) => { e.stopPropagation(); screen = 'online'; showStart(); });
  } else wireOnline();
}
function resumePrompt(verb = 'resume') {
  return (input.deviceMode === 'touch' || input.touchMode)
    ? `Tap anywhere to ${verb}`
    : `Click anywhere (or press ${hud.key('confirm')}) to ${verb}`;
}
function showPause() {
  if (online()) {
    hud.showScreen(`<h1>Menu</h1><h2>Free for all · Lobby ${String(net.aliasCode || net.code || '').replace(/-\d+$/, '')}</h2><div class="scoreboard">${sortedScores().map(([id, s]) => `<div class="${id === net.id ? 'me' : ''}"><span>${esc(s.name)}</span><span>${s.kills} kills · ${s.deaths} deaths</span></div>`).join('')}</div>${CONTROLS_HTML}${settingsHTML()}<div class="online" id="online"><div class="row"><button type="button" class="alt" id="leaveBtn">Leave match</button></div></div><div class="go">${resumePrompt('resume')}</div>`);
    wireSettings(); wireOnline(); return;
  }
  hud.showScreen(`<h1>Paused</h1><h2>Wave ${game.wave} · Score ${game.score}</h2>${CONTROLS_HTML}${settingsHTML()}${menuBtnHTML()}<div class="go">${resumePrompt('resume')}</div>`);
  wireSettings(); wireMenuBtn();
}
function showClickToPlay() { hud.showScreen(`<h1>Match on</h1><h2>Free for all · first to ${FFA_TARGET} kills</h2><div class="go">${resumePrompt('fight')}</div>`); }
function showDead() {
  hud.setGameplayVisible(false); hud.cinema(true); const nb = game.score > best; if (nb) { best = game.score; localStorage.setItem('doodle_best', String(best)); }
  const dmg = level.vox ? (level.vox.damagedCount || 0) : 0;
  const integrity = Math.round(clamp(100 - (dmg / 24000) * 100, 0, 100));
  const title = game.castleFallen ? 'The Castle Has Fallen' : 'You Have Fallen';
  const sub = game.castleFallen ? 'Dawn fades over the broken keep.' : 'Ashes drift across the silent courtyard.';
  hud.showScreen(`<h1>${title}</h1><p style="opacity:.8;margin:-6px 0 12px;font-style:italic">${sub}</p><div class="stats">Waves Held <b>${game.wave}</b> · Kills <b>${game.kills}</b> · Max Combo <b>x${Math.max(1, game.maxCombo || 1)}</b><br>Score <b>${game.score}</b>${nb ? ' · <b>NEW BEST</b>' : ` · Best <b>${best}</b>`} · Castle <b>${integrity}%</b></div>${checkpointHTML()}${menuBtnHTML()}<div class="go">${resumePrompt('fight again')}</div>`);
  wireCheckpoints((w) => beginAtWave(w)); wireMenuBtn();
}
function menuBtnHTML() { return '<div class="online menubtn"><div class="row"><button type="button" class="alt" id="menuBtn">Main menu</button></div></div>'; }
function wireMenuBtn() { const b = hud.el.panel.querySelector('#menuBtn'); if (b) b.addEventListener('click', (e) => { e.stopPropagation(); toMainMenu(); }); }
function toMainMenu() { closeWeaponWheel(); game.state = 'start'; game.mode = 'solo'; game.menu = false; setArena(false); resetGame(); audio.reelLoop(false); input.exitLock(); hud.setGameplayVisible(false); screen = 'main'; showStart(); }
function toLobbyScreen() { closeWeaponWheel(); net.inMatch = false; for (const r of remote.values()) r.lastSeen = performance.now(); setArena(true); resetGame(); game.state = 'lobby'; game.over = null; game.menu = false; hud.setGameplayVisible(false); hud.setBoard(null); screen = 'lobby'; showStart(); }

// ---------------- run control ----------------
function resetGame() {
  // a new run gets a fresh castle if the last one was knocked about
  if (level.breakables.some((b) => !b.alive) || (level.vox && level.vox.everChanged)) setLevel(loadedKey, arenaLoaded, true);
  closeWeaponWheel();
  enemies.clear(); effects.clear(); realVfx.clear(); ctx.spellfx.clear(); R.clearCut && R.clearCut(); ctx.domain.reset(); if (ctx.mjolnir) ctx.mjolnir.reset(); if (ctx.isra) ctx.isra.reset(); hud.cinema(false); for (const p of pickups) R.scene.remove(p.mesh); pickups.length = 0; pickupClock = 0;
  player.maxHp = online() ? 110 : 120; player.regenDelay = online() ? 4 : 4.5; player.regenRate = online() ? 14 : 11;
  player.reset(level.playerStart); player.name = myName; player.lastHitBy = null; player.lastHit = null; enemies.mods.speed = 1; enemies.mods.damage = 1; hud.setModifier(''); hud.setBoss(null, null); game.boss = null; endFocus(); game.katanaStreak = 0; game.castleFallen = false; hud.setCastleIntegrity(100);
  game.score = 0; game.kills = 0; game.combo = 0; game.maxCombo = 0; game.wave = 0; game.intermission = 0; game.queue = []; game.time = 0; game.over = null; game.matchT = 0; hud.setScore(0, 0); hud.setTimer(''); hud.setPvpScore(null); hud.setWave(1, 0); hud.setBoard(null);
}
// ---- keeping the browser's own shortcuts out of the way ----
// Ctrl+W, Ctrl+Q, Ctrl+T and friends belong to the browser and a normal page cannot block them. A page
// that is fullscreen can, in Chrome and Edge, claim keys with the Keyboard Lock API; then Ctrl+W
// reaches the game instead of closing the tab. Escape is left alone so it still pauses and leaves
// fullscreen as usual. Browsers without the API just get plain fullscreen.
const LOCK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyN', 'KeyF', 'KeyG', 'KeyC', 'KeyX', 'Tab', 'AltLeft', 'AltRight'];
function enterFullscreen() {
  if (!settings.fullscreen || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* refused: fine, keep playing windowed */ });
}
function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  } else if (document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      .then(() => { if (input.touchMode && screen.orientation?.lock) screen.orientation.lock('landscape').catch(() => {}); })
      .catch(() => {});
  }
}
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement && (input.touchMode || input.usingTouch) && screen.orientation?.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
  const kb = navigator.keyboard;
  if (!kb || !kb.lock) return;
  if (document.fullscreenElement) kb.lock(LOCK_KEYS).catch(() => { /* not allowed here */ }); else kb.unlock();
});
// and in any browser: while a run is going, closing or reloading the tab asks first
window.addEventListener('beforeunload', (e) => {
  if (['play', 'dying', 'pause'].includes(game.state) || net.active) { e.preventDefault(); e.returnValue = ''; }
});
function beginCommon() { audio.init(); audio.resume(); enterFullscreen(); if (!input.usingGamepad && !input.usingTouch && !input.touchMode) input.requestLock(); if (musicWanted && !audio.musicPlaying) audio.musicOn(true); hud.hideScreen(); hud.setGameplayVisible(true); game.menu = false; }
function begin() { game.mode = 'solo'; setArena(false); beginCommon(); if (game.state === 'start' || game.state === 'dead') { resetGame(); startWave(1); } game.state = 'play'; }
function beginAtWave(n) { game.mode = 'solo'; setArena(false); beginCommon(); resetGame(); startWave(n); game.state = 'play'; }
function jumpToWave(n) { enemies.clear(); effects.clear(); enemies.mods.speed = 1; enemies.mods.damage = 1; endFocus(); game.intermission = 0; game.queue = []; startWave(n); hud.hideScreen(); hud.setGameplayVisible(true); game.state = 'play'; game.menu = false; audio.reelLoop(false); }
function hostStart() {
  scores.clear(); for (const [id, p] of lobby.players) scores.set(id, { name: p.name, kills: 0, deaths: 0 });
  // deal everyone a different spot, shuffled so the same people do not always start together
  setArena(true); const order = spawnSpots().map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const spawns = {}; [...lobby.players.keys()].forEach((id, i) => { spawns[id] = order[i % order.length]; });
  net.send('start', { spawns, map: lobby.map || mapKey }); startMatch(false, spawns[net.id]); sendScores();
}
function startMatch(late, spawnIdx) {
  net.inMatch = true; game.mode = 'ffa'; setArena(true); resetGame(); matchLeft = FFA_TIME; clockT = 0; game.clockStarted = false;
  // nobody sends snapshots in the lobby, so the silence clock restarts here or the sweep would drop everyone
  for (const r of remote.values()) r.lastSeen = performance.now();
  if (!scores.size) for (const [id, p] of lobby.players) scores.set(id, { name: p.name, kills: 0, deaths: 0 });
  const spots = spawnSpots(); player.reset(spawnIdx != null && spots[spawnIdx] ? spots[spawnIdx].clone() : arenaSpawn()); beginCommon(); game.state = 'play'; screen = 'lobby'; player.shieldT = 2;
  refreshScoreHud(); hud.message('Free for All', late ? 'You joined a match in progress' : 'First to ' + FFA_TARGET + ' kills · ' + Math.round(FFA_TIME / 60) + ' minutes · everyone is a target', 3);
  hud.tip(`Hold <b>${hud.key('score')}</b> for the scoreboard`, 5);
  // a match started by someone else's click cannot grab the mouse: ask for a click
  setTimeout(() => { if (game.state === 'play' && !input.pointerLocked && !input.usingGamepad && !input.usingTouch && !input.touchMode) { game.menu = true; showClickToPlay(); } }, 250);
}
function pause() { if ((game.state !== 'play' && !(game.state === 'dying' && online())) || game.menu) return; if (player.weapon.stopCast) player.weapon.stopCast(); if (mobile) mobile.reset(); if (!online()) game.state = 'pause'; game.menu = true; showPause(); audio.reelLoop(false); }
function resume() { if (online()) { game.menu = false; if (game.state === 'dying' && game.respawnT <= 0) game.respawnArm = input.lastActive; hud.hideScreen(); hud.setGameplayVisible(true); if (!input.usingGamepad && !input.usingTouch && !input.touchMode) input.requestLock(); return; } begin(); }
function openWeaponWheel() {
  if (game.wheelOpen || game.state !== 'play' || game.menu || ctx.domain.cutscene) return;
  game.wheelOpen = true;
  if (mobile) mobile.reset();
  const items = player.getWheelItems ? player.getWheelItems(game.wave, settings.unlockAllWeapons) : player.weapons.map((wp) => ({ id: wp.kind, name: wp.name, short: wp.short || wp.kind.toUpperCase(), icon: wp.icon || wp.kind, unlockWave: 1, locked: false }));
  hud.showWeaponWheel(items, player.weapon.kind, (wid) => {
    if (player.equipById) player.equipById(wid);
    else { const idx = player.weapons.findIndex((wp) => wp.kind === wid); if (idx >= 0) player.switchTo(idx); }
    audio.uiTap(1.25);
    closeWeaponWheel();
  }, () => closeWeaponWheel());
}
function closeWeaponWheel() {
  if (!game.wheelOpen) return;
  game.wheelOpen = false;
  hud.hideWeaponWheel();
}
Object.assign(window.__game, { startWave, updateWaves, begin, beginAtWave, jumpToWave, resetGame, spawnPickup, focusCandidate, enterFocus, pickSpawn, startMatch, createLobby, joinLobby, quickPlay, leaveOnline, hostStart, settings, renderer: R, applySettings, openWeaponWheel, closeWeaponWheel, setTimeOfDay: (n, inst) => R.setTimeOfDay(n, inst), todPresets: TIME_PRESETS, detectGraphicsPreset: () => detectGraphicsPreset(R.renderer) });
hud.onScreenClick = () => {
  const st = game.state;
  if (st === 'over') { if (net.isHost) { net.send('backtolobby', {}); toLobbyScreen(); } return; }
  if (st === 'lobby') return;
  if (st === 'start') { if (screen === 'main') begin(); return; }
  if ((st === 'play' || st === 'dying') && game.menu) { resume(); return; }
  if (st === 'pause' || st === 'dead') resume();
};
canvas.addEventListener('click', () => { if (game.state === 'play' && !game.menu && !game.wheelOpen && !input.pointerLocked && !input.usingGamepad && !input.usingTouch && !input.touchMode) input.requestLock(); });
input.onLockChange = (locked) => { if (!locked && (game.state === 'play' || (game.state === 'dying' && online())) && !game.menu && !game.wheelOpen && !input.usingGamepad && !input.usingTouch && !input.touchMode) pause(); };
input.onDeviceChange = (dev) => { hud.setDevice(dev); hud.setWeapon(player.weapon.name, player.weapon.hint); };
window.addEventListener('pagehide', () => { if (net.active) net.leave(); });
// browsers only let audio start on a gesture; any press wakes the context if it went to sleep
for (const ev of ['pointerdown', 'touchstart', 'touchend', 'keydown']) window.addEventListener(ev, () => { audio.init(); audio.resume(); }, { passive: true });
hud.setDevice(input.deviceMode); applySettings(); hud.setWeapon(player.weapon.name, player.weapon.hint); showStart();

// ---------------- loop ----------------
let last = performance.now(), boardToggle = false, lockTipT = 0.5, musicHealT = 2, dustT = 0, castleT = 0, hookTipCleared = false;
const _dustPos = new THREE.Vector3(), _dustVel = new THREE.Vector3();
function tick(now) { requestAnimationFrame(tick); step(now); }
// browsers starve animation frames in hidden tabs; a host that alt-tabs would freeze everyone's
// match, so a coarse timer runs extra steps (never extra frame chains) while that happens
setInterval(() => { if (net.active && performance.now() - last > 300) step(performance.now()); }, 250);
function step(now) {
  // never more than 50 ms a step: a bigger jump (a tab coming back) makes the springs in the view model fly apart
  const realDt = (now - last) / 1000; const dt = Math.min(0.05, realDt); last = now;
  if (realDt < 0.25 && !document.hidden) R.autoScale(realDt);
  if (mobile && !game.wheelOpen) mobile.flushLook(dt);
  input.update(dt);
  const st = game.state; const playing = st === 'play' || st === 'dying';
  if (st === 'start' || st === 'pause' || st === 'dead' || st === 'over') { if (input.pressed('jump') || input.pressed('confirm') || (st === 'pause' && input.pressed('pause'))) hud.onScreenClick(); }
  else if ((st === 'play' || (st === 'dying' && online())) && input.pressed('pause') && !ctx.domain.cutscene) { if (game.wheelOpen) closeWeaponWheel(); else if (game.menu) resume(); else { pause(); input.exitLock(); } }
  else if ((st === 'play' || st === 'dying') && game.menu && (input.pressed('jump') || input.pressed('confirm'))) resume();
  if (input.pressed('music')) { musicWanted = !musicWanted; localStorage.setItem('doodle_music', musicWanted ? '1' : '0'); audio.musicOn(musicWanted); hud.tip(musicWanted ? 'Music on' : 'Music off', 1.5); }
  if (st === 'play' && !game.menu && !ctx.domain.cutscene && input.pressed('arsenal')) { if (game.wheelOpen) closeWeaponWheel(); else openWeaponWheel(); }
  if (online() && playing) {
    if (input.usingGamepad && input.pressed('score')) boardToggle = !boardToggle;
    const want = ((input.down('score') && !input.usingGamepad && !input.usingTouch && !input.touchMode) || boardToggle) && !game.menu; if (want !== !hud.el.board.hidden) hud.setBoard(want ? boardHTML() : null);
  } else boardToggle = false;
  if (st === 'play' && !game.menu && !game.wheelOpen && !input.pointerLocked && !input.usingGamepad && !input.usingTouch && !input.touchMode) { lockTipT -= dt; if (lockTipT <= 0) { lockTipT = 2.5; hud.tip('Click the screen to lock the mouse', 2); } }
  let scale = 1;
  if (game.wheelOpen) scale = 0.25;
  else if (game.hitstopT > 0) { game.hitstopT -= dt; scale = game.hitstopScale; }
  else if (game.focus.active) scale = FOCUS_SCALE;
  const sdt = dt * scale;
  if (st === 'play' && !online() && !game.wheelOpen) updateFocus(dt); else if (game.wheelOpen) {} else endFocus();
  if (playing) {
    game.time += sdt; if (player.shieldT > 0) player.shieldT -= dt;
    if (player.overchargeT > 0) {
      player.overchargeT = Math.max(0, player.overchargeT - dt);
      for (const wp of player.weapons) if (wp.isSpell && wp.maxMana) wp.mana = wp.maxMana;
    }
    musicHealT -= dt; if (musicHealT <= 0) { musicHealT = 2; if (musicWanted && st === 'play' && !audio.musicPlaying && audio.ctx) audio.musicOn(true); if (input.anyInput) audio.resume(); }
    { const B = level.bounds, bp = player.body.pos; if (bp.x < B.minX - 8 || bp.x > B.maxX + 8 || bp.z < B.minZ - 8 || bp.z > B.maxZ + 8 || bp.y > 150) bp.y = -100; }
    // Domain Expansion: G key, both Alt keys together, or both sticks clicked on a pad
    if (st === 'play' && !game.menu && !game.wheelOpen && !game.focus.dash) {
      const keys = input.pressed('domain') || (input.down('altL') && input.down('altR') && (input.pressed('altL') || input.pressed('altR')));
      const pad = input.usingGamepad && input.down('sprint') && input.down('grenade') && (input.pressed('sprint') || input.pressed('grenade'));
      if (keys || pad) ctx.domain.trigger();
      if (ctx.mjolnir && !ctx.domain.cutscene) {
        if (input.pressed('mjThrow')) ctx.mjolnir.cast('throw');
        else if (input.pressed('mjBolt')) ctx.mjolnir.cast('lightning');
        else if (input.pressed('mjSlam')) ctx.mjolnir.cast('slam');
        else if (input.pressed('mjClap')) ctx.mjolnir.cast('clap');
        else if (input.pressed('mjBelt')) ctx.mjolnir.cast('belt');
        else if (input.pressed('mjChariot')) ctx.mjolnir.cast('chariot');
        else if (input.pressed('mjStorm')) ctx.mjolnir.cast('storm');
      }
    }
    if (ctx.domain.cutscene) {
      // the world holds its breath while the domain unfolds: only effects keep moving
      if (playerShadow) playerShadow.update(0, false, false);
      effects.update(dt); realVfx.update(dt); ctx.spellfx.update(dt); netUpdate(dt);
    } else if (game.wheelOpen) {
      if (playerShadow) playerShadow.update(sdt, st === 'play', false);
      enemies.update(sdt * ctx.domain.timeScaleEnemies); effects.update(sdt); realVfx.update(sdt); ctx.spellfx.update(sdt); netUpdate(sdt);
    } else {
      player.update(sdt); if (playerShadow) playerShadow.update(sdt, st === 'play', !!player.firing); enemies.update(sdt * ctx.domain.timeScaleEnemies); if (ctx.mjolnir) ctx.mjolnir.update(sdt); if (ctx.isra) ctx.isra.update(sdt); effects.update(sdt); realVfx.update(sdt); ctx.spellfx.update(sdt); updatePickups(sdt); netUpdate(sdt);
    }
    if (st === 'play' && !online() && !ctx.domain.cutscene && !game.wheelOpen) updateWaves(sdt);
    if (online()) updateArenaPickups(dt);
    if (player._didHook && !hookTipCleared) { hookTipCleared = true; if (hud.el.tip.innerHTML.includes('reel in')) hud.clearTip(); }
    castleT -= dt;
    if (castleT <= 0) {
      castleT = 0.25;
      const dmg = level.vox ? (level.vox.damagedCount || 0) : 0;
      const pct = clamp(100 - (dmg / 24000) * 100, 0, 100);
      hud.setCastleIntegrity(pct);
    }
    if (game.comboT > 0) { game.comboT -= sdt; if (game.comboT <= 0) { game.combo = 0; hud.setScore(game.score, 0); } }
    if (st === 'dying') {
      game.deathT += dt;
      if (online()) {
        const before = Math.ceil(game.respawnT); game.respawnT -= dt; const left = Math.ceil(game.respawnT);
        if (left > 0) { if (left !== before || game.deathT <= dt) hud.message(String(left), 'Back in a moment', 1.1); }
        else if (before > 0) { game.respawnArm = input.lastActive; game.promptT = 0; }
        else if (!game.menu) {
          // waiting on a press: any key, button or click brings you back; pause opens the menu instead
          game.promptT -= dt; if (game.promptT <= 0) { game.promptT = 1.4; hud.message('Ready', `Press ${hud.key('confirm')} · any key or click to respawn`, 1.5); }
          if (input.lastActive !== game.respawnArm && !input.pressed('pause') && !input.down('pause')) respawnLocal();
        }
      }
      else if (game.deathT > 1.7) { game.state = 'dead'; showDead(); input.exitLock(); }
    }
  } else {
    if (playerShadow) playerShadow.update(0, false, false);
    game.time += dt; if (st === 'start' || st === 'dead' || st === 'lobby' || st === 'over') player.idleCam(game.time); effects.update(dt); realVfx.update(dt); ctx.spellfx.update(dt); if (net.active) netUpdate(dt);
    if (st === 'over') { game.overT += dt; if (net.isHost && game.overT > 8) { net.send('backtolobby', {}); toLobbyScreen(); } else if (!net.isHost && game.overT > 15) { toLobbyScreen(); } }
  }
  ctx.domain.update(dt);
  if (ctx.mjolnir) ctx.mjolnir.syncBar();
  if (ctx.isra) ctx.isra.syncHud();
  // Dragon's Breath lights up what it's burning
  { const on = player.alive && player.firing && player.weapon.kind === 'flame';
    if (on && !breathLight) breathLight = R.addLight({ pos: player.eye, color: [1.0, 0.5, 0.18], radius: 9, intensity: 0, flicker: true });
    if (breathLight) { breathLight.pos.copy(player.eye).addScaledVector(player.forward, 3.5); breathLight.intensity = damp(breathLight.intensity, on ? 2.6 : 0, 10, dt); if (!on && breathLight.intensity < 0.02) { breathLight.dead = true; breathLight = null; } } }
  if (level.vox) level.vox.update(Math.min(dt, 0.033));
  if (ivy) ivy.update();
  if (grass) {
    grass.update(dt, ctx.spellfx, effects);
    grassFireT -= dt;
    if (grassFireT <= 0 && grass.burning.size) {
      grassFireT = 0.25;
      for (const e of enemies.enemies) if (e.alive && !e.T.flying && e.body.pos.y < 1 && grass.burningAt(e.body.pos)) enemies.ignite(e, 3, 14);
      const safeFire = (player.cleaveSafeT || 0) > 0 || (player.weapon && player.weapon.kind === 'katana' && player.weapon.charging);
      if (!safeFire && player.alive && player.body.pos.y < 1 && grass.burningAt(player.body.pos)) { player.takeDamage(4, null); }
    }
  }
  // once the castle has been quiet for a moment, re-plan the enemies' routes in the background, a few
  // milliseconds a frame, and swap the new grid in when it is ready
  if (navT > 0) { navT -= dt; if (navT <= 0) { if (level.vox && level.vox.falling.length) navT = 0.5; else navNext = new NavGrid(world, level.bounds, 1); } }
  if (navNext && navNext.buildSliced(3)) { nav = ctx.nav = navNext; navNext = null; if (window.__game) window.__game.nav = nav; for (const e of enemies.enemies) e.path = null; }
  for (const a of level.animated) a.update(game.time);
  audio.setListener(player.eye, player.right);
  if ((st === 'play' || st === 'dead') && !game.menu && settings.quality !== 'low') {
    dustT -= dt;
    if (dustT <= 0) {
      const isNight = R._todName === 'stormy_night';
      dustT = isNight ? 0.045 : (st === 'dead' ? 0.08 : (settings.quality === 'high' ? 0.09 : 0.13));
      const epos = st === 'dead' ? R.camera.position : player.eye;
      if (isNight && st !== 'dead') {
        _dustPos.set(epos.x + (Math.random() - 0.5) * 24, epos.y + 4.5 + Math.random() * 5.0, epos.z + (Math.random() - 0.5) * 24);
        _dustVel.set(-1.6 + (Math.random() - 0.5) * 0.8, -11.5 - Math.random() * 3.0, -1.2 + (Math.random() - 0.5) * 0.8);
        effects._spawn('drop', _dustPos, _dustVel, { size: 0.022 + Math.random() * 0.012, life: 0.9 + Math.random() * 0.35, ink: INK.BOLT, gravity: 4.5, drag: 0.05, collide: null, grow: 1.0, shrink: false });
      } else {
        const isEmber = Math.random() < (st === 'dead' ? 0.52 : (settings.quality === 'high' ? 0.30 : 0.22));
        _dustPos.set(epos.x + (Math.random() - 0.5) * 22, Math.max(0.6, epos.y + (Math.random() - 0.45) * 6.5), epos.z + (Math.random() - 0.5) * 22);
        _dustVel.set((Math.random() - 0.5) * (isEmber ? 0.85 : 0.55) + 0.18, (isEmber ? 0.35 : 0.14) + Math.random() * 0.28, (Math.random() - 0.5) * (isEmber ? 0.85 : 0.55));
        effects._spawn('drop', _dustPos, _dustVel, { size: isEmber ? 0.024 + Math.random() * 0.02 : 0.028 + Math.random() * 0.022, life: isEmber ? 2.2 + Math.random() * 1.4 : 2.8 + Math.random() * 1.4, ink: isEmber ? (st === 'dead' ? INK.RED : INK.FIRE) : INK.GOLD, gravity: isEmber ? -0.14 : -0.03, drag: 0.30, collide: null, grow: 1.0, shrink: true });
      }
    }
  }
  const w = player.weapon;
  if (w.isMag) hud.setAmmo(w.mag, w.magSize, w.magSize, (w.reloadT || 0) > 0);
  else if (w.isSpell) hud.setMana(w.mana, w.maxMana);
  else hud.setKatana();
  const slots = player.weapons.map((wp, i) => ({
    name: wp.name, kind: wp.kind, active: i === player.weaponIndex,
    ammo: wp.isMag ? `${wp.mag}/${wp.magSize}` : wp.isSpell ? String(Math.floor(wp.mana)) : '∞',
    empty: wp.isMag ? wp.mag <= 0 : (wp.isSpell && wp.mana < wp.minCost),
  }));
  hud.setSlots(slots);
  let aimTarget = false;
  if (st === 'play' && !game.menu && !ctx.domain.cutscene) {
    const he = enemies.raycast(player.eye, player.forward, 65);
    if (he && he.enemy && he.enemy.alive) {
      const hw = world.raycast(player.eye, player.forward, he.dist, SEE_THROUGH);
      if (!hw) aimTarget = true;
    }
  }
  const noMana = !!w.isSpell && !w.isMag && w.mana < w.minCost;
  hud.setCrosshairState(aimTarget, noMana);
  hud.setGrenades(player.grenades); hud.setGrappleStamina(player.grapStam); hud.setHealth(player.hp, player.maxHp, !!player.inDomainGodMode, player.shield); hud.setSpread(w.spreadPx); hud.update(dt);
  if (mobile) {
    const grClass = hud.el.gret.classList;
    const grappleTarget = grClass.contains('attached') ? 2 : grClass.contains('on') ? 1 : 0;
    const chargeFrac = w.kind === 'void'
      ? (w.charging ? w.charge : 0)
      : w.kind === 'starbow'
        ? (w.charging ? clamp(w.charge || 0, 0, 1) : 0)
        : w.kind === 'laser'
          ? (w.lanceActive ? clamp(w.lanceT / 1.5, 0, 1) : clamp(w.lanceCharge || 0, 0, 1))
          : w.kind === 'katana'
            ? (w.charging ? Math.min(1, w.chargeT / (ctx.domain.active ? 1.0 : CLEAVE_CHARGE_SEC)) : 0)
            : 0;
    let autoFireFire = false;
    if (settings.autoFire && mobile.enabled && st === 'play' && !game.menu && !game.wheelOpen && w.kind !== 'katana' && w.kind !== 'quake' && w.kind !== 'reaper' && !ctx.domain.cutscene && (!w.isSpell || w.isMag || w.mana >= w.minCost) && aimTarget) {
      autoFireFire = true;
    }
    const nowMs = performance.now();
    if (settings.showRadar !== false) {
      if (!game._radarCache || nowMs - (game._radarAt || 0) >= 55) {
        game._radarAt = nowMs;
        const rEn = game._radarEnemies || (game._radarEnemies = []);
        let ec = 0;
        for (let i = 0; i < enemies.enemies.length; i++) {
          const e = enemies.enemies[i];
          if (!e.alive) continue;
          let slot = rEn[ec];
          if (!slot) { slot = { x: 0, z: 0, boss: false, elite: false }; rEn[ec] = slot; }
          slot.x = e.body.pos.x; slot.z = e.body.pos.z; slot.boss = !!e.T.boss;
          slot.elite = e.type === 'paladin' || e.type === 'frostknight' || e.type === 'pyromancer' || e.type === 'assassin';
          ec++;
        }
        rEn.length = ec;
        const rPk = game._radarPickups || (game._radarPickups = []);
        let pc = 0;
        for (let i = 0; i < pickups.length; i++) {
          const p = pickups[i];
          let slot = rPk[pc];
          if (!slot) { slot = { x: 0, z: 0, kind: '' }; rPk[pc] = slot; }
          slot.x = p.mesh.position.x; slot.z = p.mesh.position.z; slot.kind = p.kind;
          pc++;
        }
        rPk.length = pc;
        const rc = game._radarCache || (game._radarCache = { px: 0, pz: 0, yaw: 0, range: 46, enemies: rEn, pickups: rPk, domain: null });
        rc.px = player.body.pos.x; rc.pz = player.body.pos.z; rc.yaw = player.yaw;
        rc.domain = (ctx.domain.active || ctx.domain.cutscene) ? { x: ctx.domain.center.x, z: ctx.domain.center.z, r: ctx.domain.r, style: ctx.domain.style } : null;
      }
    }
    const radar = settings.showRadar !== false ? game._radarCache : null;
    mobile.update(dt, {
      playing: st === 'play',
      menu: game.menu || game.wheelOpen,
      online: online(),
      weaponKind: w.kind,
      flying: !!player.flying,
      grappling: player.grapple.state === 'on',
      grappleTarget,
      sliding: player.sliding,
      crouching: player.crouching,
      onGround: player.body.onGround,
      focusActive: game.focus.active,
      grenades: player.grenades,
      domainState: ctx.domain.state,
      domainCd: ctx.domain.cd,
      domainCdMax: ctx.domain.cdMax || 40,
      domainLeft: ctx.domain.left,
      domainDur: (ctx.domain.meta && ctx.domain.meta.duration) || 10,
      canCollapse: !!ctx.domain.canCollapse,
      chargeFrac,
      stalled: (player.flyStall || 0) > 0.35,
      airspeed: player.body.vel.length(),
      altitude: player.body.pos.y,
      manaLow: !!w.isSpell && !w.isMag && w.mana < w.minCost,
      showFps: !!settings.showFps,
      fps: R.fps,
      showRadar: settings.showRadar !== false,
      radar,
      autoFireFire,
      slots,
    }, { skipLookFlush: true });
  }
  if (online()) hud.setFocusMeter(playing && !ctx.domain.cutscene, player.grapStam, false, 'Grapple');
  else hud.setFocusMeter(playing && w.kind === 'katana' && !ctx.domain.cutscene, game.focus.active ? 1 : clamp(game.katanaStreak / KATANA_CHARGE_KILLS, 0, 1), game.focus.active, 'Runeblade');
  if (game.boss) { if (game.boss.alive) hud.setBoss(game.boss.T.name, game.boss.hp / game.boss.maxHp); else { hud.setBoss(null, null); game.boss = null; } }
  audio.setIntensity(clamp((enemies.alive + game.queue.length + remote.size * 2) / 12, 0, 1) * (game.intermission > 0 ? 0.25 : 1));
  R.render(game.time, { hurt: player.hurtFx, flash: player.flashFx, slow: scale < 1 ? 1 : 0, lowHp: player.alive && player.hp < 30 ? 1 - player.hp / 30 : 0 });
}
// compile every shader up front so the first spell, gib or domain does not hitch
R.renderer.compile(R.scene, R.camera);
requestAnimationFrame(tick);
