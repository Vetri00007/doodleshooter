// Unified keyboard/mouse + gamepad (PS5 DualSense / standard mapping) input.
import { clamp } from './util.js';

const KEYMAP = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right', ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch',   // no Ctrl: Ctrl+W (forward) would close the tab
  KeyR: 'reload', KeyQ: 'grapple', KeyE: 'grapple', KeyF: 'melee', KeyV: 'melee',
  Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5', Digit6: 'slot6', Digit7: 'slot7', Digit8: 'slot8', Escape: 'pause', KeyP: 'pause', Enter: 'confirm', KeyG: 'domain', KeyB: 'grenade', KeyX: 'dash', AltLeft: 'altL', AltRight: 'altR', KeyM: 'music', KeyT: 'talk', Tab: 'score', KeyZ: 'fly', KeyI: 'arsenal', Backquote: 'arsenal',
  KeyH: 'mjThrow', KeyJ: 'mjBolt', KeyK: 'mjSlam', KeyL: 'mjClap', KeyU: 'mjBelt', KeyO: 'mjChariot', KeyY: 'mjStorm',
};
const MOUSEMAP = { 0: 'fire', 2: 'aim', 1: 'grapple', 3: 'grapple', 4: 'melee' };
// Standard gamepad mapping (DualSense): 0 cross,1 circle,2 square,3 triangle,4 L1,5 R1,6 L2,7 R2,8 create,9 options,10 L3,11 R3,12-15 dpad
const PADMAP = { 0: 'jump', 1: 'crouch', 2: 'reload', 3: 'nextWeapon', 4: 'grapple', 5: 'melee', 6: 'aim', 7: 'fire', 9: 'pause', 10: 'sprint', 11: 'grenade', 12: 'grenade', 13: 'slot5', 14: 'prevWeapon', 15: 'nextWeapon', 8: 'score', 17: 'confirm' };

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = {}; this.prev = {}; this.frameState = {};
    this.keys = {}; this.mouseBtns = {};
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.mx = 0; this.my = 0; this.wheel = 0;
    this.mouseSens = 0.0022; this.padSensX = 3.4; this.padSensY = 2.6;
    this.usingGamepad = false; this.usingTouch = false; this.touchMode = false; this.gamepadIndex = -1; this.padHoldTime = 0;
    this.touchMove = { x: 0, y: 0 }; this.touchLook = { x: 0, y: 0 }; this.touchBtns = {}; this._touchPulse = {};
    this.touchState = {}; this.touchPrev = {}; this._lastTouchMs = 0;
    this.pointerLocked = false; this.anyInput = false; this.lastPadButtons = [];
    this.onLockChange = null; this.onAnyInput = null; this.lastActive = performance.now();
    this.invertY = false; this.onDeviceChange = null;
    this.haptics = true; this.hapticStrength = 1.0;
    this._vibUntil = 0; this._vibPri = 0; this._lastHaptic = null;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.lastActive = performance.now(); const a = KEYMAP[e.code]; if (a) { this.keys[a] = true; this._switchDevice(false, false); }
      if (!e.shiftKey) this.keys.sprint = false;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'AltLeft', 'AltRight'].includes(e.code)) e.preventDefault();   // Alt alone would focus the browser's menu
      // Ctrl+S, Ctrl+D, Ctrl+F, Ctrl+P and the like can be stopped by a page; do that while the mouse is captured
      if ((e.ctrlKey || e.metaKey) && this.pointerLocked && e.code !== 'KeyC' && e.code !== 'KeyV') e.preventDefault();
      this.anyInput = true;
    });
    window.addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a) this.keys[a] = false; if (!e.shiftKey) this.keys.sprint = false; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.keys = {}; this.mouseBtns = {}; this.clearTouch(); } });
    window.addEventListener('blur', () => { this.keys = {}; this.mouseBtns = {}; this.clearTouch(); });
    this.padState = {}; this.padPrev = {};
    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      let dx = e.movementX, dy = e.movementY;
      // guard against pointer-lock spikes
      if (Math.abs(dx) > 400) dx = 0; if (Math.abs(dy) > 400) dy = 0;
      this.mx += dx; this.my += dy; this._switchDevice(false, false); this.lastActive = performance.now();
    });
    document.addEventListener('mousedown', (e) => {
      if (this.touchMode) return;
      const a = MOUSEMAP[e.button]; if (a) this.mouseBtns[a] = true;
      this._switchDevice(false, false);
      this.anyInput = true; this.lastActive = performance.now();
      if (e.button === 1 || e.button === 3 || e.button === 4) e.preventDefault();
    });
    document.addEventListener('mouseup', (e) => {
      if (this.touchMode) return;
      const a = MOUSEMAP[e.button]; if (a) this.mouseBtns[a] = false;
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.pointerLocked);
    });
    window.addEventListener('gamepadconnected', (e) => { this.gamepadIndex = e.gamepad.index; });
  }

  get deviceMode() { return this.usingGamepad ? 'pad' : (this.usingTouch || this.touchMode) ? 'touch' : 'kb'; }
  _switchDevice(pad, touch) {
    const prev = this.deviceMode;
    this.usingGamepad = !!pad;
    this.usingTouch = !!touch;
    const next = this.deviceMode;
    if (next !== prev && this.onDeviceChange) this.onDeviceChange(next);
  }
  setTouchMode(on) {
    const next = !!on;
    this.touchMode = next;
    if (next) {
      this.mouseBtns = {};
      if (this.pointerLocked) this.exitLock();
      this._switchDevice(false, true);
    } else {
      this.clearTouch();
      this._switchDevice(this.usingGamepad, false);
    }
  }
  setTouchActive() { this._lastTouchMs = performance.now(); this.lastActive = this._lastTouchMs; this.anyInput = true; this._switchDevice(false, true); }
  setTouchMove(x, y) { this.touchMove.x = clamp(x, -1, 1); this.touchMove.y = clamp(y, -1, 1); }
  addTouchLook(dx, dy) { this.touchLook.x += dx; this.touchLook.y += dy; }
  setTouchButtons(btns) {
    const next = btns || {};
    for (const k in next) {
      if (next[k] && !this.touchBtns[k]) this._touchPulse[k] = true;
    }
    this.touchBtns = { ...next };
  }
  pulseTouchButton(k) { this._touchPulse[k] = true; }
  clearTouchPulse(k) { delete this._touchPulse[k]; }
  clearTouch() {
    this.touchMove.x = 0; this.touchMove.y = 0;
    this.touchLook.x = 0; this.touchLook.y = 0;
    this.touchBtns = {}; this._touchPulse = {};
    this.touchState = {}; this.touchPrev = {};
  }

  // browsers refuse a new pointer lock for about a second after Esc released the last one, so a
  // failed request is retried until it takes or the game stops wanting it
  requestLock() {
    if (this.usingTouch || this.touchMode) return;
    this.wantLock = true; if (this.pointerLocked) return;
    const attempt = (opts) => { try { const p = this.canvas.requestPointerLock(opts); return p && p.catch ? p : Promise.resolve(); } catch (err) { return Promise.reject(err); } };
    attempt({ unadjustedMovement: true }).catch(() => attempt()).catch(() => {
      clearTimeout(this._lockRetry); this._lockRetry = setTimeout(() => { if (this.wantLock && !this.pointerLocked && !this.usingTouch && !this.touchMode) this.requestLock(); }, 1200);
    });
  }
  exitLock() { this.wantLock = false; clearTimeout(this._lockRetry); if (document.pointerLockElement) document.exitPointerLock(); }

  _getPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (this.gamepadIndex >= 0 && pads[this.gamepadIndex]) return pads[this.gamepadIndex];
    for (const p of pads) if (p && p.connected) { this.gamepadIndex = p.index; return p; }
    return null;
  }

  update(dt) {
    // rotate button states
    this.prev = this.state; this.state = {};
    const s = this.state;
    for (const k in this.keys) if (this.keys[k]) s[k] = true;
    for (const k in this.mouseBtns) if (this.mouseBtns[k]) s[k] = true;
    if (this.wheel > 0) s.nextWeapon = true; else if (this.wheel < 0) s.prevWeapon = true; this.wheel = 0;

    // movement from keys
    let mx = (s.right ? 1 : 0) - (s.left ? 1 : 0);
    let my = (s.forward ? 1 : 0) - (s.back ? 1 : 0);
    // look from mouse
    let lx = -this.mx * this.mouseSens, ly = -this.my * this.mouseSens; this.mx = 0; this.my = 0;

    // touch virtual controls & latched quick-tap pulses
    this.touchPrev = this.touchState;
    const tS = {};
    if (this.touchMode || this.usingTouch) {
      if (Math.abs(this.touchMove.x) > 0.001 || Math.abs(this.touchMove.y) > 0.001) {
        mx = this.touchMove.x; my = this.touchMove.y;
      }
      lx += this.touchLook.x; ly += this.touchLook.y;
      this.touchLook.x = 0; this.touchLook.y = 0;
      for (const k in this.touchBtns) if (this.touchBtns[k]) { s[k] = true; tS[k] = true; }
      for (const k in this._touchPulse) if (this._touchPulse[k]) { s[k] = true; tS[k] = true; }
      this._touchPulse = {};
    }
    this.touchState = tS;

    const pad = this._getPad(); const padS = {};
    if (pad) {
      const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      const ax = dz(pad.axes[0] || 0), ay = dz(pad.axes[1] || 0), rx = dz(pad.axes[2] || 0), ry = dz(pad.axes[3] || 0);
      let padActive = false;
      if (Math.abs(ax) > 0 || Math.abs(ay) > 0) { mx = ax; my = -ay; padActive = true; }
      if (Math.abs(rx) > 0 || Math.abs(ry) > 0) {
        padActive = true;
        const mag = Math.hypot(rx, ry);
        if (mag > 0.94) this.padHoldTime += dt; else this.padHoldTime = 0;
        const accel = 1 + clamp((this.padHoldTime - 0.25) / 0.6, 0, 1) * 0.9;
        const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.8);
        lx += -curve(rx) * this.padSensX * accel * dt;
        ly += -curve(ry) * this.padSensY * accel * dt;
      } else this.padHoldTime = 0;
      for (const idx in PADMAP) {
        const b = pad.buttons[idx]; if (!b) continue;
        const pressed = b.pressed || b.value > 0.35;
        if (pressed) { s[PADMAP[idx]] = true; padS[PADMAP[idx]] = true; padActive = true; }
      }
      if (padActive) { this._switchDevice(true, false); this.anyInput = true; this.lastActive = performance.now(); }
      this._pad = pad;
    } else this._pad = null;
    this.padPrev = this.padState; this.padState = padS;

    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    this.move.x = mx; this.move.y = my;
    this.look.x = lx; this.look.y = this.invertY ? -ly : ly;
  }

  down(a) { return !!this.state[a]; }
  get idleSeconds() { return (performance.now() - this.lastActive) / 1000; }
  pressed(a) { return (!!this.state[a] && !this.prev[a]) || (!!this.padState[a] && !this.padPrev[a]) || (!!this.touchState[a] && !this.touchPrev[a]); }
  released(a) { return !this.state[a] && !!this.prev[a]; }
  consume(a) { this.state[a] = false; }
  anyPressed() { for (const k in this.state) if (this.state[k] && !this.prev[k]) return true; return false; }

  haptic(kind = 'tap') {
    if (!this.haptics || this.hapticStrength <= 0.01) return false;
    const s = clamp(this.hapticStrength, 0, 1);
    const TABLE = {
      tap: { p: [8], pri: 1, strong: 0.08, weak: 0.16, ms: 16 },
      lock: { p: [10, 18, 12], pri: 2, strong: 0.18, weak: 0.32, ms: 34 },
      cancel: { p: [10, 16, 8], pri: 2, strong: 0.15, weak: 0.22, ms: 28 },
      hit: { p: [12], pri: 3, strong: 0.18, weak: 0.34, ms: 24 },
      parry: { p: [18, 22, 34], pri: 5, strong: 0.55, weak: 0.72, ms: 90 },
      crit: { p: [16, 20, 26], pri: 5, strong: 0.48, weak: 0.65, ms: 72 },
      kill: { p: [24, 24, 42], pri: 6, strong: 0.72, weak: 0.58, ms: 120 },
    };
    const spec = TABLE[kind] || TABLE.tap;
    const now = performance.now();
    if (now < this._vibUntil && spec.pri < this._vibPri) return false;
    const pad = this._pad;
    if (pad) {
      const act = pad.vibrationActuator || (pad.hapticActuators && pad.hapticActuators[0]);
      if (act && act.playEffect) {
        try { act.playEffect('dual-rumble', { duration: spec.ms, strongMagnitude: clamp(spec.strong * s, 0, 1), weakMagnitude: clamp(spec.weak * s, 0, 1) }); } catch (e) { /* ignore */ }
      }
      this._vibUntil = now + spec.ms * 0.7; this._vibPri = spec.pri;
      this._lastHaptic = { kind, pattern: spec.p, ts: now, device: 'pad' };
      return true;
    }
    if ((this.usingTouch || this.touchMode) && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern = spec.p.map((v, i) => (i % 2 === 0 ? Math.max(5, Math.round(v * (0.45 + 0.55 * s))) : v));
      const total = pattern.reduce((a, b) => a + b, 0);
      try { navigator.vibrate(pattern.length === 1 ? pattern[0] : pattern); } catch (e) { /* ignore */ }
      this._vibUntil = now + total; this._vibPri = spec.pri;
      this._lastHaptic = { kind, pattern, ts: now, device: 'touch' };
      return true;
    }
    return false;
  }

  rumble(strong = 0.5, weak = 0.5, ms = 80, priority = 4) {
    if (!this.haptics || this.hapticStrength <= 0.01) return;
    const s = clamp(this.hapticStrength, 0, 1);
    const now = performance.now();
    if (now < this._vibUntil && priority < this._vibPri) return;
    const pad = this._pad;
    if (pad) {
      const act = pad.vibrationActuator || (pad.hapticActuators && pad.hapticActuators[0]);
      if (act && act.playEffect) {
        try { act.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strong * s, 0, 1), weakMagnitude: clamp(weak * s, 0, 1) }); } catch (e) { /* ignore */ }
      }
      this._vibUntil = now + ms * 0.65; this._vibPri = priority;
      return;
    }
    if ((this.usingTouch || this.touchMode) && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const dur = Math.max(8, Math.min(200, Math.round(ms * Math.max(strong, weak) * (0.4 + 0.6 * s))));
      try { navigator.vibrate(dur); } catch (e) { /* ignore */ }
      this._vibUntil = now + dur; this._vibPri = priority;
      this._lastHaptic = { kind: 'rumble', pattern: [dur], ts: now, device: 'touch' };
    }
  }
}
