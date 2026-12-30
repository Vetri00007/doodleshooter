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

export const MJOLNIR_CFG = {
  heroHeight: 1.88,
  assets: {
    vikingUrl: './assets/models/mjolnir/hero_viking.glb',
    goatUrl: './assets/models/mjolnir/billy_goat.glb',
    chariotUrl: './assets/models/mjolnir/war_chariot.glb',
    hammerUrl: './assets/models/weapons/war_hammer.glb',
  },
  throw: {
    id: 'throw', label: 'THROW', key: 'KeyH', keyLabel: 'H',
    damage: 40, range: 15, speed: 32, hitRadius: 1.45, cooldown: 3.0,
    color: [0.42, 0.86, 1.0],
  },
  lightning: {
    id: 'lightning', label: 'BOLT', key: 'KeyJ', keyLabel: 'J',
    damage: 60, range: 42, chains: 4, chainRadius: 11, cooldown: 8.0,
    stunDur: 0.45, color: [0.55, 0.9, 1.0],
  },
  slam: {
    id: 'slam', label: 'SLAM', key: 'KeyK', keyLabel: 'K',
    damage: 50, radius: 6.0, knockback: 16, lift: 8.5, cooldown: 10.0,
    color: [1.0, 0.78, 0.35],
  },
  clap: {
    id: 'clap', label: 'CLAP', key: 'KeyL', keyLabel: 'L',
    radius: 10.0, stunDur: 2.0, cooldown: 15.0, knockback: 9.0,
    color: [0.65, 0.9, 1.0],
  },
  belt: {
    id: 'belt', label: 'BELT', key: 'KeyU', keyLabel: 'U',
    damageMult: 2.0, duration: 8.0, cooldown: 30.0,
    color: [1.0, 0.82, 0.25],
  },
  chariot: {
    id: 'chariot', label: 'CHARIOT', key: 'KeyO', keyLabel: 'O',
    damage: 80, distance: 32, speed: 24, width: 4.2, knockback: 18, lift: 7.5, cooldown: 45.0,
    color: [0.75, 0.92, 1.0],
  },
  storm: {
    id: 'storm', label: 'STORM', key: 'KeyY', keyLabel: 'Y',
    duration: 8.0, killsRequired: 10, strikeInterval: 0.34, strikeDamage: 55,
    radius: 34, rainCount: { low: 140, balanced: 260, high: 420 },
    color: [0.48, 0.84, 1.0],
  },
};

// Pre-declared for Phase 2 (Isra, Frost Sorceress AI ally)
export const ISRA_CFG = {
  height: 1.78,
  followDist: 5.5,
  engageRange: 28,
  shards:     { count: 5, damage: 15, cooldown: 2.0, speed: 30, spread: 0.14 },
  freezeBurst:{ radius: 5.0, freezeDur: 3.0, cooldown: 12.0 },
  iceWall:    { width: 6.0, height: 3.2, depth: 0.9, duration: 5.0, cooldown: 15.0 },
  blizzard:   { radius: 8.0, duration: 6.0, slowMult: 0.5, dps: 10, cooldown: 25.0 },
  frostArmor: { damageTakenMult: 0.5, duration: 6.0, cooldown: 20.0 },
  iceGolem:   { duration: 15.0, cooldown: 40.0, hp: 500, damage: 28, tauntRadius: 12 },
  healingSnow:{ healFrac: 0.30, cooldown: 30.0, radius: 5.5 },
  deepWinter: { freezeDur: 4.0, killsRequired: 12 },
};
