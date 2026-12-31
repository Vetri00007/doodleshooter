# Kingdom of Dawn (`doodleshooter`) — Handoff Guide

## Repository & Branch
- **Repo:** `https://github.com/Vetri00007/doodleshooter` (`PUBLIC`, default branch `main`)
- **Active branch:** `voxel-destruction-flight-lan` *(GitHub Pages deploys from this branch)*
- **Live URL:** `https://vetri00007.github.io/doodleshooter/`
- **Local serve command:** `python3 serve.py 8910` (static ES modules, no build step)

## Completed Work
- **Visual Realism Phases 1–3 (`be5fd32`):** HDRI sky, warm sunlight, soft shadows, fog, filmic tone mapping, PBR ground/nature (`src/nature.js`), castle PBR props (`src/castle_props.js`).
- **Visual Realism Phases 4–6 (`d545c75`):** Rigged hero (`src/player_avatar.js`, `assets/models/player/hero_vanguard.glb`), 5 CC0 Grab3D enemy GLBs (`src/enemy_models.js`, `assets/models/enemies/`), 7 CC0 weapon GLBs (`src/weapon_models.js`, `assets/models/weapons/`), `RealVFX` soft particles/sparks/dust (`src/vfx_real.js`, `src/effects.js`).
- **Phase 1 — Hero with Mjölnir (`588a1c4`):**
  - CC0 1.0 assets in `assets/models/mjolnir/` (1.8 MB total, credits in `CREDITS.txt`):
    - `hero_viking.glb` (54 bones, native `walk`/`run` clips, red hair & beard, fur armor, leather tunic, iron bracers, broad bronze belt, faces `+Z`, no native `idle` clip — procedural relaxed combat-idle pose with saved `restQ` in `src/player_avatar.js`)
    - `billy_goat.glb` (×2, faces `+Z`)
    - `war_chariot.glb` (spoked crimson/bronze chariot, body `-Z`, yoke `+Z`)
  - 7 player abilities in `src/mjolnir.js` (keys `H J K L U O Y` + `#mjolnirBar` buttons): Hammer Throw, Lightning Strike (chains to 4 nearby), Ground Slam (6m→9m shockwave), Thunderclap (2s stun), Belt of Strength (2× dmg, 8s), Goat Chariot (2 goats + chariot), Great Storm ult (dark overcast sky + lightning + single-draw-call rain, charged by 10 kills).
  - Sky/world storm overcast & lightning flash shader uniforms (`uStorm`, `uStormFlash`) and `setStorm(amt, flash)` in `src/render.js`.
  - Procedural Web Audio SFX in `src/audio.js` (`mjolnirThrow`, `mjolnirCatch`, `mjolnirBolt`, `mjolnirSlam`, `mjolnirClap`, `mjolnirBelt`, `mjolnirChariot`, `mjolnirStorm`).
- **Playable Mjölnir Weapon + Odin-Force Missiles + Domain Deluge + Weapon Boost (this commit):**
  - **`MjolnirHammer`** class in `src/weapons_extra.js`, registered first in `src/weapon_registry.js` (`DEFAULT_QUICKBAR_IDS` now has **8 slots**: `mjolnir`, `flame`, `storm`, `void`, `katana`, `tenrings`, `laser`, `jericho`; `Digit8: 'slot8'` in `src/input.js`).
  - Uses real `war_hammer.glb` with cyan rune halo & orbiting orbs in first-person (hides automatically while thrown via `H`), and attaches `war_hammer.glb` to `hero.handSlot` (`RightHand`) normalized via `B.RightHand.getWorldScale()` in `src/player_avatar.js`.
  - **Odin-Force homing lightning-missiles** (`src/mjolnir.js`): 2-draw-call GPU `InstancedMesh` pool (`maxPool: 96`) firing sleek cyan-white lances with micro-bolts, homing curve, AoE shockwaves, and 2-hop chain lightning. Triggered by Mjölnir primary (`3`; `6` in Domain), Alt-Fire `BARRAGE` (`10`; `16` in Domain), Hammer Throw (`2`), Ground Slam (`6`), and Great Storm bolts (`2` per strike).
  - **Domain Expansion missile deluge** (`src/domain.js`): Upgraded to `4,000`-slot GPU-instanced pool (2 draw calls total, `900` scorch scars), scaled via `DOMAIN_RAIN_CFG` (`low`: 18/0.045s cap 480; `balanced`: 70/0.035s cap 1500; `high`: 180/0.03s cap 4000). Verified `3,323` simultaneous active missiles on High.
  - **Global `WEAPON_BOOST`** in `src/abilities_config.js`: `damageMult: 2.0` (applied in `src/enemies.js` `damage()` for non-ability player weapons & `mjolnir_hammer`), `rangeMult: 1.75` (applied in `src/weapons.js` & `src/weapons_extra.js`).
  - Mobile HUD labels (`SMITE`/`ODIN`, `BARRAGE`, `THOR`) in `src/mobile.js`, `mjolnir` in `src/players.js` `WEAPON_KINDS`, service worker cache bumped to `kod-v15-m1b` in `sw.js`.

## Single Config File
All ability numbers live in `src/abilities_config.js`:
- `ABILITY_SCALING` + `scaleAbilityDamage(baseDmg, enemy, extraMult)` (`1.0×`–`3.5×` relative to 100 HP grunt)
- `WEAPON_BOOST` (`damageMult`, `rangeMult`)
- `DOMAIN_RAIN_CFG` (`maxInst`, `scarInst`, `presets`)
- `MJOLNIR_CFG` (Phase 1 — implemented)
- `ISRA_CFG` (Phase 2 — **pre-declared, ready to implement**)

## Remaining Phases (Work One Phase at a Time — Show Screenshots & Wait for Approval)

### Phase 2: Isra, Frost Sorceress (AI Ally, Casts on Her Own)
- **Look:** long silver braid, deep teal hooded robe, bronze trim, wooden staff with a pale blue crystal. Use free CC0 GLB/PBR assets (e.g., Grab3D / Mint.gg / Poly Haven / ambientCG; credit honestly in `CREDITS.txt`; tell user if any asset requires login).
- **Behavior:** Follows player (`followDist: 5.5`), engages enemies within `28 m`, autonomously chooses and casts her 8 powers on cooldowns (all values from `ISRA_CFG`, damage scaled with `scaleAbilityDamage()`):
  1. **Ice shards:** `5` shards, `15` dmg each, `2s` CD.
  2. **Freeze burst:** `5 m` radius, `3s` freeze, `12s` CD.
  3. **Ice wall:** blocks a path for `5s`, `15s` CD.
  4. **Blizzard:** `8 m` area, `6s`, `50%` slow, `10` dmg/s, `25s` CD.
  5. **Frost armor:** hero takes `50%` less damage for `6s`, `20s` CD.
  6. **Ice golem:** tanks enemies for `15s`, `40s` CD (`hp: 500`, `damage: 28`, `tauntRadius: 12`).
  7. **Healing snow:** restores `30%` of hero HP, `30s` CD.
  8. **Ultimate — Deep Winter:** freezes all enemies on screen for `4s` (charged by `12` kills).
- Every power needs its own animation, particles, and procedural Web Audio SFX (`audio.tone` / `audio.noise`).
- Wire into `src/main.js` (asset loader, `ctx.isra`, `reset()`, `onKill()`, `update(sdt)`), `src/enemies.js` (freeze/slow/taunt hooks), `src/player.js` (Frost Armor 50% incoming dmg reduction), and `sw.js` (bump cache + precache GLBs).

### Phase 3: Polish
- Camera shake tuning & dynamic flash lights on Mjölnir + Isra powers.
- Ground crack decals for Ground Slam and frost/ice decals for Isra powers.
- Soften/desaturate glossy red blood splatter discs in `src/effects.js` (noted during Phase 1 screenshot review).
- SVG/conic radial cooldown rings on touch buttons (`#mjolnirBar` and any Isra status pills).
- Sound effect polish across both ability sets.

## Hard Rules & Gotchas
- **English-only UI:** verify `rg -n '[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]' src/ index.html style.css sw.js` returns zero hits.
- **No recoil/bloom drift** on aiming weapons; keep **≥30 FPS on mobile** (`low` / `balanced` / `high` presets, pooled/instanced meshes).
- **Audio API (`src/audio.js`):** use `this.tone({ freq, freqEnd, dur, gain, type, attack, pos, delay })` and `this.noise({ dur, gain, type, freq, freqEnd, q, attack, pos, delay, hp })` — `_tone`, `_noise`, and `_at` do **not** exist.
- **Body CSS classes:** only `touch-fs` exists (no `menu-open`/`is-start`/`is-dead` classes); toggle HUD overlay visibility directly from `ctx.game.state`, `ctx.game.menu`, `ctx.game.wheelOpen`, and `ctx.domain.cutscene`.
- **Test gotchas (Playwright SwiftShader):**
  - `enemies.spawn(type, pos)` requires a `THREE.Vector3` (not plain `{x,y,z}`). Valid type keys include `'grunt'` (not `'archer'`).
  - Newly spawned enemies start at `e.root.scale = 0.001` in `'spawn'` state; set `e.state = 'hunt'; e.t = 1.5; e.root.scale.setScalar(e.T.scale); g.enemies._syncHit(e);` in test helpers so they are visible and hit-aligned.
  - Courtyard props: stone well at `z=32`, wooden platform at `z=22`. Place combat tests at `z=21` facing `-Z` into the open arch courtyard.
  - Use `timeout=90000, animations="disabled"` on `page.screenshot(...)` under SwiftShader and open a fresh `new_context(viewport={"width":844,"height":390}, has_touch=True, is_mobile=True)` for mobile captures.
  - Always check `node --check` on every `src/*.js` and `sw.js`, verify `glErr: 0`, zero console/network errors, zero HUD overlaps, and visually inspect every screenshot before presenting a phase for approval.
