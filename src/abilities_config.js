// Single config file for ALL Hero (Mjölnir) and Isra (Frost Sorceress) ability values.
// Damage scales smoothly to enemy max HP relative to the 100-HP baseline grunt, capped for bosses.

export const ABILITY_SCALING = {
  baselineHp: 100,
  minFactor: 1.0,
  maxFactor: 3.5,
};

export function scaleAbilityDamage(baseDmg, enemy, extraMult = 1) {
  const hp = enemy && enemy.maxHp ? enemy.maxHp : ABILITY_SCALING.baselineHp;
  const f = Math.min(ABILITY_SCALING.maxFactor, Math.max(ABILITY_SCALING.minFactor, hp / ABILITY_SCALING.baselineHp));
  return Math.round(baseDmg * f * extraMult);
}

export const WEAPON_BOOST = {
  damageMult: 2.0,   // Global player weapon power boost
  rangeMult: 1.75,   // Extended effective weapon reach/range
};

export const DOMAIN_RAIN_CFG = {
  maxInst: 4000,     // GPU-instanced single-draw-call ceiling (thousands active simultaneously)
  scarInst: 900,
  presets: {
    low:      { batch: 18,  interval: 0.045, cap: 480,  fxEvery: 8,  dmgEvery: 5,  carveEvery: 18, sfxEvery: 12 },
    balanced: { batch: 70,  interval: 0.035, cap: 1500, fxEvery: 18, dmgEvery: 10, carveEvery: 34, sfxEvery: 26 },
    high:     { batch: 180, interval: 0.03,  cap: 4000, fxEvery: 36, dmgEvery: 18, carveEvery: 64, sfxEvery: 48 },
  },
};

export const MJOLNIR_CFG = {
  heroHeight: 1.88,
  assets: {
    vikingUrl: './assets/models/mjolnir/hero_viking.glb',
    goatUrl: './assets/models/mjolnir/billy_goat.glb',
    chariotUrl: './assets/models/mjolnir/war_chariot.glb',
    hammerUrl: './assets/models/weapons/war_hammer.glb',
  },
  weapon: {
    id: 'mjolnir', name: 'Mjölnir', short: 'THOR',
    meleeRange: 5.8, meleeDamage: 125, meleeCd: 0.36, meleeCarveR: 1.75, meleeCrackR: 2.35,
    missileCount: 3, missileDamage: 75, missileRange: 85,
    barrageCount: 10, barrageDamage: 90, barrageRange: 95, barrageCd: 1.65,
    maxPool: 96, missileSpeed: 54, hitRadius: 1.45, blastRadius: 5.6, missileCarveR: 1.9, chainCount: 2, chainRadius: 11,
  },
  throw: {
    id: 'throw', label: 'THROW', key: 'KeyH', keyLabel: 'H',
    damage: 40, range: 26, speed: 36, hitRadius: 1.55, cooldown: 3.0, carveR: 1.9, crackR: 2.7,
    color: [0.42, 0.86, 1.0],
  },
  lightning: {
    id: 'lightning', label: 'BOLT', key: 'KeyJ', keyLabel: 'J',
    damage: 60, range: 72, chains: 4, chainRadius: 15, cooldown: 8.0, carveR: 2.2, crackR: 3.2,
    stunDur: 0.45, color: [0.55, 0.9, 1.0],
  },
  slam: {
    id: 'slam', label: 'SLAM', key: 'KeyK', keyLabel: 'K',
    damage: 50, radius: 9.0, knockback: 18, lift: 9.0, cooldown: 10.0, carveR: 3.0, crackR: 5.2,
    color: [1.0, 0.78, 0.35],
  },
  clap: {
    id: 'clap', label: 'CLAP', key: 'KeyL', keyLabel: 'L',
    radius: 14.0, stunDur: 2.0, cooldown: 15.0, knockback: 11.0, carveR: 1.65, crackR: 3.4,
    color: [0.65, 0.9, 1.0],
  },
  belt: {
    id: 'belt', label: 'BELT', key: 'KeyU', keyLabel: 'U',
    damageMult: 2.0, duration: 8.0, cooldown: 30.0,
    color: [1.0, 0.82, 0.25],
  },
  chariot: {
    id: 'chariot', label: 'CHARIOT', key: 'KeyO', keyLabel: 'O',
    damage: 80, distance: 42, speed: 26, width: 4.8, knockback: 20, lift: 8.0, cooldown: 45.0, carveR: 1.55,
    color: [0.75, 0.92, 1.0],
  },
  storm: {
    id: 'storm', label: 'STORM', key: 'KeyY', keyLabel: 'Y',
    duration: 8.0, killsRequired: 10, strikeInterval: 0.3, strikeDamage: 65, carveR: 1.85, crackR: 2.8,
    radius: 48, rainCount: { low: 140, balanced: 260, high: 420 },
    color: [0.48, 0.84, 1.0],
  },
};

// Phase 2: Isra, Frost Sorceress AI ally — all values live here
export const ISRA_CFG = {
  height: 1.78,
  golemHeight: 2.55,
  followDist: 5.5,
  engageRange: 28,
  assets: {
    israUrl: './assets/models/isra/isra.glb',
    golemUrl: './assets/models/isra/ice_golem.glb',
  },
  shards:     { count: 5, damage: 15, cooldown: 2.0, speed: 30, spread: 0.14, hitRadius: 0.85 },
  freezeBurst:{ radius: 5.0, freezeDur: 3.0, cooldown: 12.0, damage: 22 },
  iceWall:    { width: 6.0, height: 3.2, depth: 0.9, duration: 5.0, cooldown: 15.0 },
  blizzard:   { radius: 8.0, duration: 6.0, slowMult: 0.5, dps: 10, cooldown: 25.0, snowCount: { low: 100, balanced: 200, high: 340 } },
  frostArmor: { damageTakenMult: 0.5, duration: 6.0, cooldown: 20.0 },
  iceGolem:   { duration: 15.0, cooldown: 40.0, hp: 500, damage: 28, tauntRadius: 12, speed: 4.8, attackRange: 2.4, attackCd: 1.1 },
  healingSnow:{ healFrac: 0.30, cooldown: 30.0, radius: 5.5, duration: 1.8 },
  deepWinter: { freezeDur: 4.0, killsRequired: 12, snowCount: { low: 140, balanced: 260, high: 420 } },
};
