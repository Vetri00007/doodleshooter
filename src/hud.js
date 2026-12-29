// DOM heads-up display drawn in "pen" style (multiplied over the paper canvas).
export class HUD {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="scope" id="scope"><div class="mask"></div><div class="ring"></div><div class="cx"></div><div class="cy"></div><div class="dot"></div></div>
      <div class="focus-meter" id="focusmeter"><div class="fm-label">Longsword</div><div class="fm-tube"><div class="fm-fill" id="fmfill"></div><i class="fm-f1"></i><i class="fm-f2"></i><i class="fm-f3"></i></div><div class="fm-ready" id="fmready">Focus ready</div></div>
      <div class="focus-mark" id="focusmark"><i></i><i></i><i></i><i></i></div>
      <div class="crosshair" id="crosshair"><i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i><i class="ch-dot"></i></div>
      <div class="grapple-ret" id="gret"></div><div class="gstam" id="gstam" hidden><i id="gstamfill"></i></div>
      <div class="hitmarker" id="hitmarker"><i></i><i></i></div>
      <div class="dmg-ind" id="dmg"></div>
      <div class="gore" id="gore"></div>
      <div class="cinema" id="cinema"><i></i><i></i></div><div class="dtitle" id="dtitle"><b></b><span></span></div>
      <div class="dbar" id="dbar" hidden><span>Domain</span><div class="dtrack"><i id="dfill"></i></div><em id="dsec"></em></div>
      <div class="hud-tl"><div class="score">Score <b id="score">0</b></div><div class="combo" id="combo"></div></div>
      <div class="hud-tr"><div class="wave">Wave <b id="wave">1</b></div><div class="castle-bar" id="castleBar"><span class="cs-ico" aria-hidden="true"></span><div class="cs-track"><i id="castleFill"></i></div><b id="castlePct">100%</b></div><div class="modifier" id="modifier"></div><div class="left"><b id="left">0</b> enemies left</div><div class="timer" id="timer"></div><div class="pvpscore" id="pvpscore" hidden></div></div><div class="board" id="board" hidden></div>
      <div class="bossbar" id="bossbar"><div class="bossname" id="bossname"></div><div class="bar big"><div class="fill red" id="bossfill"></div></div></div>
      <div class="hud-bl">
        <div class="health"><span>HP</span><div class="bar"><div class="trail" id="hptrail"></div><div class="fill" id="hpfill"></div></div><span id="hpnum">120/120</span></div>
        <div class="mana-row" id="manaRow"><span id="mpLabel">MP</span><div class="bar mpbar"><div class="fill mpfill" id="mpfill"></div></div><span class="mpnum"><b id="mag">100</b><span id="reserve">/100</span></span><span class="reloading" id="reloading"></span><span class="nades" id="nades" title="Fireballs"></span></div>
        <div class="tally" id="tally"></div>
      </div>
      <div class="dmg-pops" id="dmgPops"></div>
      <div class="weapon-wheel" id="weaponWheel" hidden><div class="ww-ring" id="wwRing"></div><div class="ww-center" id="wwCenter"><span>ARSENAL</span><b id="wwSelName">Select</b></div></div>
      <div class="hud-br"><div class="slots" id="slots"></div><div class="weapon" id="weapon">Dragon's Breath</div><div class="hint" id="hint"></div></div>
      <div class="tip" id="tip"></div>
      <div class="message"><div class="msg-main" id="msg"></div><div class="msg-sub" id="msgsub"></div></div>
      <div class="killfeed" id="killfeed"></div>
      <div class="screen" id="screen"><div class="panel" id="panel"></div></div>`;
    const q = (id) => root.querySelector('#' + id);
    this.el = { crosshair: q('crosshair'), gret: q('gret'), hitmarker: q('hitmarker'), dmg: q('dmg'), score: q('score'), combo: q('combo'), wave: q('wave'), castleBar: q('castleBar'), castleFill: q('castleFill'), castlePct: q('castlePct'), modifier: q('modifier'), left: q('left'), timer: q('timer'), hptrail: q('hptrail'), hpfill: q('hpfill'), hpnum: q('hpnum'), mpLabel: q('mpLabel'), mpfill: q('mpfill'), mag: q('mag'), reserve: q('reserve'), reloading: q('reloading'), tally: q('tally'), weapon: q('weapon'), hint: q('hint'), slots: q('slots'), tip: q('tip'), msg: q('msg'), msgsub: q('msgsub'), killfeed: q('killfeed'), screen: q('screen'), panel: q('panel'), nades: q('nades'), scope: q('scope'), focusmark: q('focusmark'), focusmeter: q('focusmeter'), fmfill: q('fmfill'), bossbar: q('bossbar'), bossname: q('bossname'), bossfill: q('bossfill'), pvpscore: q('pvpscore'), board: q('board'), gstam: q('gstam'), gstamfill: q('gstamfill'), dmgPops: q('dmgPops'), weaponWheel: q('weaponWheel'), wwRing: q('wwRing'), wwSelName: q('wwSelName') };
    this._msgT = 0; this._scope = false; this._nades = -1; this._pad = false; this.onDevice = null; this._fmShow = false; this._fmFrac = -1; this._fmReady = false; this._lastTally = -1; this._lastSlots = ''; this._ads = false; this._mode = ''; this._chTarget = false; this._chNoMana = false; this.onScreenClick = null; this._tipT = 0; this._hpTrail = 100; this._hpTarget = 100;
    this._popPool = Array.from({ length: 14 }, () => { const d = document.createElement('i'); d.className = 'dmg-pop'; d.hidden = true; this.el.dmgPops.appendChild(d); return { el: d, life: 0, max: 0.7, x: 0, y: 0, vy: -42 }; });
    this.el.screen.addEventListener('click', () => { if (this.onScreenClick) this.onScreenClick(); });
  }
  // Runeblade charge gauge: strictly visible only while BLADE is equipped
  setFocusMeter(show, frac, ready, label = 'Runeblade') {
    const m = this.el.focusmeter;
    if (show !== this._fmShow) { this._fmShow = show; m.classList.toggle('on', show); }
    if (!show) return;
    if (label !== this._fmLabel) { this._fmLabel = label; m.querySelector('.fm-label').textContent = label; }
    const f = Math.max(0, Math.min(1, frac));
    if (Math.abs(f - (this._fmFrac ?? -1)) > 0.005) { this._fmFrac = f; this.el.fmfill.style.width = (f * 100).toFixed(1) + '%'; this.el.fmfill.style.height = '100%'; }
    if (ready !== this._fmReady) { this._fmReady = ready; m.classList.toggle('ready', ready); }
  }
  setCastleIntegrity(pct) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    if (p === this._castlePct) return;
    this._castlePct = p;
    this.el.castleFill.style.width = p + '%';
    this.el.castlePct.textContent = p + '%';
    this.el.castleBar.classList.toggle('low', p < 40);
  }
  spawnDmgPop(text, kind = 'norm', sx = null, sy = null) {
    const slot = this._popPool.find((p) => p.life <= 0) || this._popPool[0];
    slot.life = kind === 'combo' ? 1.05 : 0.72;
    slot.max = slot.life;
    const vw = window.innerWidth, vh = window.innerHeight;
    slot.x = sx != null ? sx : vw * 0.5 + (Math.random() - 0.5) * 46;
    slot.y = sy != null ? sy : vh * 0.44 + (Math.random() - 0.5) * 26;
    slot.vy = kind === 'combo' ? -54 : -42;
    slot.el.textContent = text;
    slot.el.className = 'dmg-pop ' + kind;
    slot.el.style.transform = `translate3d(${slot.x.toFixed(0)}px, ${slot.y.toFixed(0)}px, 0)`;
    slot.el.style.opacity = '1';
    slot.el.hidden = false;
  }
  setCrosshairState(target, nomana) {
    if (target === this._chTarget && nomana === this._chNoMana) return;
    this._chTarget = !!target; this._chNoMana = !!nomana;
    this._applyCross();
  }
  setGrenades(n) { if (n === this._nades) return; this._nades = n; let h = ''; for (let i = 0; i < n; i++) h += '<i></i>'; this.el.nades.innerHTML = h; }
  // control labels follow whatever you touched last ('kb' | 'pad' | 'touch', or boolean for pad)
  setDevice(mode) {
    const dev = mode === true ? 'pad' : mode === false ? 'kb' : (mode === 'pad' || mode === 'touch' ? mode : 'kb');
    if (dev === this._dev) return;
    this._dev = dev;
    this._pad = dev === 'pad';
    this.root.classList.toggle('pad', dev === 'pad');
    this.root.classList.toggle('touch-dev', dev === 'touch');
    if (this.onDevice) this.onDevice(dev);
  }
  key(action) { return (this._dev === 'touch' ? TOUCH_KEYS : this._pad ? PAD_KEYS : KB_KEYS)[action] || action; }
  setScope(on) { if (on === this._scope) return; this._scope = on; this.el.scope.classList.toggle('on', on); }
  setFocusMark(x, y) {
    const m = this.el.focusmark;
    if (x == null) { m.classList.remove('on'); return; }
    m.classList.add('on'); m.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }
  setSpread(px) { const v = px.toFixed(1); if (v === this._spread) return; this._spread = v; this.el.crosshair.style.setProperty('--s', v + 'px'); }
  setCrosshairMode(mode) { this._mode = mode; this._applyCross(); }
  setAds(on) { if (on === this._ads) return; this._ads = on; this._applyCross(); }
  _applyCross() { this.el.crosshair.className = 'crosshair ' + this._mode + (this._ads ? ' ads' : '') + (this._chTarget ? ' target' : '') + (this._chNoMana ? ' nomana' : ''); }
  setGrappleStamina(f) { const show = f < 0.995; if (this.el.gstam.hidden === show) this.el.gstam.hidden = !show; if (show) { const w = (f * 100).toFixed(0); if (w !== this._gstam) { this._gstam = w; this.el.gstamfill.style.width = w + '%'; this.el.gstam.classList.toggle('low', f < 0.2); } } }
  grappleTarget(state) { this.el.gret.className = 'grapple-ret' + (state === 1 ? ' on' : state === 2 ? ' on attached' : ''); }
  hitmarker(kill = false, crit = false) { const h = this.el.hitmarker; h.className = 'hitmarker' + (kill ? ' kill' : '') + (crit ? ' crit' : ''); void h.offsetWidth; h.classList.add('show'); }
  setAmmo(mag, reserve, magSize, reloading = false) {
    this._text('mpLabel', 'MAG');
    this._text('mag', mag); this._text('reserve', '/' + reserve); this._text('reloading', reloading ? ' reloading…' : '');
    const pct = magSize > 0 ? Math.max(0, Math.min(100, mag / magSize * 100)).toFixed(1) : '0';
    if (pct !== this._mpW) { this._mpW = pct; this.el.mpfill.style.width = pct + '%'; }
    if (mag !== this._lastTally) { this._lastTally = mag; let s = ''; for (let i = 0; i < Math.min(mag, 12); i++) s += '<i></i>'; this.el.tally.innerHTML = s; }
  }
  // a spell's mana: labeled cyan bar, numeric readout, and pips
  setMana(mana, max) {
    this._text('mpLabel', 'MP');
    this._text('mag', Math.floor(mana)); this._text('reserve', '/' + max); this._text('reloading', '');
    const pct = max > 0 ? Math.max(0, Math.min(100, mana / max * 100)).toFixed(1) : '0';
    if (pct !== this._mpW) { this._mpW = pct; this.el.mpfill.style.width = pct + '%'; }
    const n = Math.round(mana / max * 10); if (n !== this._lastTally) { this._lastTally = n; let s = ''; for (let i = 0; i < n; i++) s += '<i></i>'; this.el.tally.innerHTML = s; }
  }
  setKatana() { this._text('mpLabel', 'MP'); this._text('mag', '∞'); this._text('reserve', ''); this._text('reloading', ''); if (this._mpW !== '100') { this._mpW = '100'; this.el.mpfill.style.width = '100%'; } if (this._lastTally !== -1) { this.el.tally.innerHTML = ''; this._lastTally = -1; } }
  setSlots(slots) {
    const key = slots.map((s) => `${s.name}|${s.active ? 1 : 0}|${s.ammo}`).join(';'); if (key === this._lastSlots) return; this._lastSlots = key;
    this.el.slots.innerHTML = slots.map((s, i) => `<div class="slot${s.active ? ' active' : ''}${s.empty ? ' empty' : ''}"><span class="num">${i + 1}</span>${s.name}<span class="sammo">${s.ammo}</span></div>`).join('');
  }
  setHealth(hp, max, infinite = false, shield = 0) {
    const f = infinite ? 1 : Math.max(0, hp / max), w = f * 100, ws = w.toFixed(1);
    this._hpTarget = w;
    if (w > this._hpTrail) { this._hpTrail = w; this.el.hptrail.style.width = ws + '%'; }
    const sh = Math.round(Math.max(0, shield || 0));
    const key = (infinite ? 'INF' : ws) + '|' + sh;
    if (key === this._hpW) return; this._hpW = key;
    this.el.hpfill.style.width = ws + '%';
    this.el.hpfill.style.background = infinite ? 'linear-gradient(90deg, #ffd36b, #ff5d7a)' : '';
    this._text('hpnum', infinite ? '∞ / UNLIMITED' : `${Math.ceil(Math.max(0, hp))}/${max}${sh > 0 ? ' · +' + sh + ' SHD' : ''}`);
    this.root.classList.toggle('low', !infinite && f < 0.3);
  }
  // writes text only when it changed: the HUD is refreshed every frame and a write costs a style pass
  _text(id, v) { v = String(v); const c = this._txt || (this._txt = {}); if (c[id] === v) return; c[id] = v; this.el[id].textContent = v; }
  setBoard(html) { const on = !!html; this.el.board.hidden = !on; if (on) this.el.board.innerHTML = html; }
  setPvpScore(html) { const on = !!html; this.el.pvpscore.hidden = !on; if (on) this.el.pvpscore.innerHTML = html; this.el.wave.parentElement.hidden = on; this.el.left.parentElement.hidden = on; }
  setWave(n, left) { this._text('wave', n); this._text('left', left); }
  setModifier(text) { this.el.modifier.textContent = text || ''; }
  setTimer(text) { this.el.timer.textContent = text || ''; }
  setScore(score, combo) { this.el.score.textContent = score; this.el.combo.textContent = combo > 1 ? 'Combo x' + combo : ''; }
  setWeapon(name, hint) { this.el.weapon.textContent = name; this.el.hint.textContent = hint || ''; }
  setBoss(name, frac) { if (frac == null) { this.el.bossbar.classList.remove('show'); return; } this.el.bossbar.classList.add('show'); this.el.bossname.textContent = name; this.el.bossfill.style.width = (Math.max(0, frac) * 100).toFixed(1) + '%'; }
  tip(text, dur = 3) { this.el.tip.innerHTML = text; this.el.tip.classList.add('show'); this._tipT = dur; }
  clearTip() { this._tipT = 0; this.el.tip.classList.remove('show'); }
  message(main, sub = '', dur = 2.2) { const m = this.el.msg; m.textContent = main; m.classList.remove('show'); void m.offsetWidth; m.classList.add('show'); this.el.msgsub.textContent = sub; this._msgT = dur; }
  kill(text, pts) {
    const d = document.createElement('div'); d.innerHTML = pts > 0 ? `${text} <span class="pts">+${pts}</span>` : text; this.el.killfeed.appendChild(d);
    setTimeout(() => d.remove(), 1700); while (this.el.killfeed.children.length > 6) this.el.killfeed.firstChild.remove();
  }
  // realistic arterial blood thrown onto the screen by a close kill: layered crimson splatters,
  // darker coagulated venous cores, micro-mist scatter, glossy edge highlight, and GPU-smooth drips
  screenBlood(amount = 1) {
    const box = this.root.querySelector('#gore'); if (!box) return;
    const a = Math.max(0.25, Math.min(1.4, amount));
    const n = Math.round(3 + a * 6);
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i');
      const sz = (36 + Math.random() * 135) * (0.55 + a * 0.48);
      const edge = Math.random() < 0.74;
      const x = edge ? (Math.random() < 0.5 ? Math.random() * 28 : 72 + Math.random() * 28) : 22 + Math.random() * 56;
      const y = Math.random() * 82;
      const run = Math.round(38 + Math.random() * 155 * (0.65 + a * 0.35));
      const rot = (Math.random() * 48 - 24).toFixed(1);
      const slide = Math.round(28 + Math.random() * 68);
      const dur = (2.8 + Math.random() * 1.9).toFixed(2);
      const r1 = 42 + Math.floor(Math.random() * 18), r2 = 34 + Math.floor(Math.random() * 26);
      d.className = 'gsplat';
      d.style.cssText = `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;width:${sz.toFixed(0)}px;height:${(sz * (0.68 + Math.random() * 0.56)).toFixed(0)}px;border-radius:${r1}% ${100 - r1}% ${r2}% ${100 - r2}% / ${100 - r2}% ${r1}% ${100 - r1}% ${r2}%;--run:${run}px;--rot:${rot}deg;--slide:${slide}px;animation-duration:${dur}s`;
      box.appendChild(d);
      setTimeout(() => d.remove(), Math.ceil((parseFloat(dur) + 0.15) * 1000));
    }
    // fine arterial mist speckles around the edges for depth & realism
    const mist = Math.round(5 + a * 10);
    for (let i = 0; i < mist; i++) {
      const m = document.createElement('i');
      const sz = (5 + Math.random() * 16) * (0.7 + a * 0.3);
      const side = Math.random() < 0.5 ? Math.random() * 34 : 66 + Math.random() * 34;
      const dur = (1.9 + Math.random() * 1.4).toFixed(2);
      m.className = 'gmist';
      m.style.cssText = `left:${side.toFixed(1)}%;top:${(5 + Math.random() * 86).toFixed(1)}%;width:${sz.toFixed(0)}px;height:${(sz * (0.85 + Math.random() * 0.45)).toFixed(0)}px;--slide:${Math.round(8 + Math.random() * 24)}px;--rot:${(Math.random() * 360).toFixed(0)}deg;animation-duration:${dur}s`;
      box.appendChild(m);
      setTimeout(() => m.remove(), Math.ceil((parseFloat(dur) + 0.1) * 1000));
    }
    while (box.children.length > 48) box.firstChild.remove();
  }
  // cutscene letterbox bars
  cinema(on) { const c = this.root.querySelector('#cinema'); if (c) c.classList.toggle('on', on); this.root.classList.toggle('incinema', on); }
  // a big calligraphy title card with a subtitle under it
  title(main, sub, dur = 2.5) {
    const t = this.root.querySelector('#dtitle'); if (!t) return; t.querySelector('b').textContent = main; t.querySelector('span').textContent = sub || '';
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); clearTimeout(this._titleT); this._titleT = setTimeout(() => t.classList.remove('show'), dur * 1000);
  }
  // the domain's remaining time (null hides it)
  setDomain(frac, secs) {
    const b = this.root.querySelector('#dbar'); if (!b) return; if (frac == null) { b.hidden = true; return; }
    b.hidden = false; b.querySelector('#dfill').style.width = (Math.max(0, frac) * 100).toFixed(1) + '%'; b.querySelector('#dsec').textContent = secs + 's';
  }
  damageFrom(angle) { const i = document.createElement('i'); i.style.transform = `rotate(${(angle * 180 / Math.PI).toFixed(1)}deg)`; this.el.dmg.appendChild(i); setTimeout(() => i.remove(), 1000); }
  showScreen(html) { this.el.panel.innerHTML = html; this.el.screen.classList.add('show'); }
  hideScreen() { this.el.screen.classList.remove('show'); }
  setGameplayVisible(v) { this.root.classList.toggle('nogame', !v); }
  showWeaponWheel(items, activeId, onPick, onClose) {
    const ww = this.el.weaponWheel;
    if (!ww) return;
    const ring = this.el.wwRing;
    const n = items.length;
    const rad = window.innerHeight <= 400 ? 126 : 144;
    ring.innerHTML = items.map((it, i) => {
      const a = -Math.PI * 0.5 + (i / n) * Math.PI * 2;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      const locked = it.locked ? ' locked' : '';
      const active = it.id === activeId ? ' active' : '';
      const tip = it.perks && it.perks.length ? it.perks.join(' • ') : (it.damage || '');
      return `<button type="button" class="ww-slot${active}${locked}" data-wid="${it.id}" title="${tip.replace(/"/g, '&quot;')}" style="transform:translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)" ${it.locked ? 'disabled' : ''}>
        <i class="mob-ico" aria-hidden="true" style="--ico:url('./assets/icons/${it.icon}.svg')"></i>
        <span>${it.short}</span>${it.locked ? `<em>W${it.unlockWave}</em>` : ''}
      </button>`;
    }).join('');
    const cur = items.find((x) => x.id === activeId);
    this.el.wwSelName.textContent = cur ? cur.name : 'Close';
    ww.hidden = false;
    ring.onpointerover = (e) => {
      const btn = e.target.closest('button[data-wid]');
      if (!btn) return;
      const it = items.find((x) => x.id === btn.dataset.wid);
      if (it) this.el.wwSelName.textContent = it.name;
    };
    ring.onclick = (e) => {
      const btn = e.target.closest('button[data-wid]');
      if (!btn || btn.disabled) return;
      e.stopPropagation();
      if (onPick) onPick(btn.dataset.wid);
    };
    ww.onclick = (e) => {
      if (e.target === ww || e.target.closest('#wwCenter')) {
        e.stopPropagation();
        if (onClose) onClose();
      }
    };
  }
  hideWeaponWheel() {
    if (this.el.weaponWheel) this.el.weaponWheel.hidden = true;
  }
  update(dt) {
    if (this._msgT > 0) { this._msgT -= dt; if (this._msgT <= 0) { this.el.msg.classList.remove('show'); this.el.msgsub.textContent = ''; } }
    if (this._tipT > 0) { this._tipT -= dt; if (this._tipT <= 0) this.el.tip.classList.remove('show'); }
    if (this._hpTrail > this._hpTarget) {
      this._hpTrail = Math.max(this._hpTarget, this._hpTrail - Math.max(12, (this._hpTrail - this._hpTarget) * 3.5) * dt);
      this.el.hptrail.style.width = this._hpTrail.toFixed(1) + '%';
    }
    if (this._popPool) {
      for (const p of this._popPool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) { p.el.hidden = true; continue; }
        p.y += p.vy * dt; p.vy *= 0.92;
        p.el.style.transform = `translate3d(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px, 0)`;
        p.el.style.opacity = Math.min(1, p.life / (p.max * 0.45)).toFixed(2);
      }
    }
  }
}

export const KB_KEYS = { fire: 'LMB', aim: 'RMB', block: 'RMB', jump: 'Space', sprint: 'Shift', slide: 'C', dash: 'C', grapple: 'Q', melee: 'F', reload: 'R', grenade: 'B', domain: 'G', focus: 'LMB + RMB (or X)', next: 'Wheel', pause: 'Esc', confirm: 'Space', score: 'Tab' };
export const PAD_KEYS = { fire: 'R2', aim: 'L2', block: 'L2', jump: '✕', sprint: 'L3', slide: '○', dash: '○', grapple: 'L1', melee: 'R1', reload: '□', grenade: 'R3', focus: 'L2 + R2', next: '△', pause: 'Options', confirm: '✕', score: 'Create' };
export const TOUCH_KEYS = { fire: 'CAST', aim: 'BLOCK', block: 'BLOCK', jump: 'JUMP', sprint: 'STICK UP', slide: 'SLIDE', dash: 'DASH', grapple: 'WEB', melee: 'CUT', reload: 'MANA', grenade: 'FRAG', focus: 'EXEC', fly: 'FLY', domain: 'DOMAIN', next: 'WEAPON BAR', pause: 'PAUSE', confirm: 'TAP SCREEN', score: 'SCORE' };
export const CONTROLS_HTML = `
<div class="cols">
  <div><div class="colhead">Mouse + Keyboard</div>
    <div><b>WASD</b> move &nbsp; <b>Mouse</b> look &nbsp; <b>Shift</b> sprint</div>
    <div><b>LMB</b> cast (hold) / swing &nbsp; <b>RMB</b> block / alt-fire / Ring Slam</div>
    <div><b>Space</b> jump (again on a wall = wall jump)</div>
    <div><b>Space</b> again in the air = double jump</div>
    <div><b>Z</b> or <b>Space</b> twice in the air = fly (<b>W</b> thrust · <b>Shift</b> boost · <b>S</b> brake)</div>
    <div><b>C</b> slide on the ground · dash in the air</div>
    <div><b>Q / E</b> Web-Shooter: swing, hold to reel in, jump to Web-Zip</div>
    <div><b>F</b> quick Runeblade swing &nbsp; <b>M</b> music &nbsp; mana refills on its own</div>
    <div>Runeblade: <b>hold LMB 2.8 seconds</b> for the Void Slash (shielded)</div>
    <div><b>B</b> fireball · hold to throw further</div>
    <div><b>Tab</b> scoreboard (online) &nbsp; <b>Esc</b> pause</div>
    <div><b>G</b> (or <b>Left + Right Alt</b>) Malevolent Shrine + Missile Rain</div>
    <div><b>LMB + RMB</b> dash strike when Focus is full</div>
    <div><b>1-7 / Wheel</b> quick bar · <b>I / ~</b> Arsenal Radial Wheel (12 weapons, 0.25x slow-mo)</div>
  </div>
  <div><div class="colhead">PS5 Controller</div>
    <div><b>Left stick</b> move &nbsp; <b>Right stick</b> look &nbsp; <b>L3</b> sprint</div>
    <div><b>R2</b> cast (hold) / swing &nbsp; <b>L2</b> block / Lance / Ring Slam</div>
    <div><b>✕</b> jump &nbsp; <b>○</b> slide · air dash</div>
    <div><b>L1</b> Web-Shooter (hold to reel in, ✕ to Web-Zip)</div>
    <div><b>L2 + R2</b> dash strike when Focus is full</div>
    <div><b>R1</b> quick Runeblade swing, then back to your spell</div>
    <div><b>△</b> next weapon</div>
    <div><b>R3 / D-pad up</b> fireball · hold to throw further</div>
    <div><b>Create</b> scoreboard (online) &nbsp; <b>Options</b> pause</div>
    <div><b>L3 + R3</b> Domain Expansion / Collapse finisher</div>
  </div>
  <div class="touchonly"><div class="colhead">Mobile Touch (Scenario-Adaptive)</div>
    <div><b>Left zone</b> dynamic joystick · push up to <b>Sprint / Boost Lock</b></div>
    <div><b>Right zone</b> smooth look / flight steering (optional <b>Gyro</b>)</div>
    <div><b>FIRE / STORM / ORB / BLADE / RINGS / LASER / JERICHO</b> drag to aim</div>
    <div><b>WAVE / CLAP / BLOCK / SLAM / LANCE / SALVO</b> weapon secondary action</div>
    <div><b>FLY / LAND</b> wingsuit toggle (<b>UP</b> climb · <b>DOWN</b> dive · <b>BOOST</b> lock)</div>
    <div><b>WEB / SWING</b> Spider-Man Web-Shooter · <b>ZIP!</b> slingshot boost</div>
    <div><b>DOMAIN</b> Malevolent Shrine + Missile Rain (tap again after 3s to <b>BLAST</b>!)</div>
    <div><b>Fireball</b> hold to arc &amp; aim · drag to <b>×</b> to cancel</div>
    <div><b>EXEC</b> Focus dash strike (solo) · <b>Weapon bar</b> tap slots 1-7</div>
  </div>
</div>`;
