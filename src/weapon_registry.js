// Modular Weapon Registry for all 11 Kingdom of Dawn weapons.
// Drives the 6-slot bottom hotbar, the 11-slot Radial Weapon Wheel (0.25x slow-mo),
// and optional Wave unlock milestones (bypassed when "Unlock All Weapons" is ON).
import { DragonBreath, StormRod, VoidOrb, Runeblade, TenRings, LaserGun } from './weapons.js';
import { Earthbreaker, AstralChakrams, Starbow, SoulScythe, ArcaneMortar, JerichoMissile } from './weapons_extra.js';

export const WEAPON_REGISTRY = [
  { id: 'flame', name: "Dragon's Breath", short: 'FIRE', category: 'elemental', slotGroup: 0, damage: '11/tick + Burn / 95 Wave', manaCost: 26, ammoType: 'mana', cooldown: 0.1, fireMode: 'stream', icon: 'flame', unlockWave: 1, build: (ctx) => new DragonBreath(ctx) },
  { id: 'storm', name: 'Storm Rod', short: 'STORM', category: 'elemental', slotGroup: 1, damage: '14 Chain / 135 Clap', manaCost: 30, ammoType: 'mana', cooldown: 0.1, fireMode: 'chain', icon: 'bolt', unlockWave: 1, build: (ctx) => new StormRod(ctx) },
  { id: 'void', name: 'Void Orb', short: 'VOID', category: 'arcane', slotGroup: 2, damage: '52 Bolt / 200-520 Well', manaCost: 12, ammoType: 'mana', cooldown: 0.35, fireMode: 'charge', icon: 'orb', unlockWave: 1, build: (ctx) => new VoidOrb(ctx) },
  { id: 'katana', name: 'Runeblade', short: 'BLADE', category: 'melee', slotGroup: 3, damage: '75-101 Combo + Wave', manaCost: 0, ammoType: 'none', cooldown: 0.32, fireMode: 'melee', icon: 'slash', unlockWave: 1, build: (ctx) => new Runeblade(ctx) },
  {
    id: 'tenrings',
    name: 'Ten Rings',
    short: 'RINGS',
    category: 'mystic',
    slotGroup: 4,
    damage: '108 x3 Ricochet (2.5x HS) / 185 Slam',
    manaCost: 0,
    ammoType: 'none',
    cooldown: 0.21,
    fireMode: 'ring',
    icon: 'tenrings',
    unlockWave: 1,
    perks: [
      'Dual-Wrist Ten Rings: 5 forged-gold mystic rings orbit each forearm in real time.',
      'Ricochet Volley: Zero-recoil energy rings bounce across up to 3 enemies with 2.5x headshot crits.',
      'Ten-Ring Whip Slam (Alt-Fire): Hurls all 10 rings downrange, staggering hordes & shattering cover.',
      'Domain Resonance: Inside Domain Expansion, every shot calls giant golden rings from the sky.',
    ],
    build: (ctx) => new TenRings(ctx),
  },
  {
    id: 'laser',
    name: 'Laser Gun',
    short: 'LASER',
    category: 'energy',
    slotGroup: 5,
    damage: '14-56/tick (2x HS) + Solar Lance',
    manaCost: 20,
    ammoType: 'mana',
    cooldown: 0.1,
    fireMode: 'beam',
    icon: 'laser',
    unlockWave: 1,
    perks: [
      'Omni-Piercing: Cuts straight through ALL walls, castle blocks, breakables, and enemies for 95m with zero falloff.',
      'Thermal Meltdown: Continuous contact ramps 1x → 4x DPS over 1.5s; superheated kills trigger a 6m Plasma Detonation.',
      'Prismatic Refraction: Impacts fracture into 3 auto-targeting chain beams locking onto enemies within 10m.',
      'Solar Lance (Alt-Fire): Hold 1s to carve a molten 2.5m-radius annihilation tunnel straight through the entire castle.',
    ],
    build: (ctx) => new LaserGun(ctx),
  },
  { id: 'quake', name: 'Earthbreaker', short: 'QUAKE', category: 'melee', slotGroup: 3, damage: '105 Crush / 115 Slam', manaCost: 0, ammoType: 'none', cooldown: 0.54, fireMode: 'melee', icon: 'quake', unlockWave: 2, build: (ctx) => new Earthbreaker(ctx) },
  { id: 'glaive', name: 'Astral Chakrams', short: 'GLAIVE', category: 'ranged', slotGroup: 4, damage: '68 x4 Ricochet / Orbit', manaCost: 14, ammoType: 'mana', cooldown: 0.62, fireMode: 'throw', icon: 'glaive', unlockWave: 2, build: (ctx) => new AstralChakrams(ctx) },
  { id: 'starbow', name: 'Starbow', short: 'STAR', category: 'precision', slotGroup: 4, damage: '95-280 (3x vs Dragons)', manaCost: 16, ammoType: 'mana', cooldown: 0.28, fireMode: 'charge', icon: 'starbow', unlockWave: 3, build: (ctx) => new Starbow(ctx) },
  { id: 'reaper', name: 'Soul Scythe', short: 'REAP', category: 'melee', slotGroup: 3, damage: '84 (+4 HP, +2.5% Dom)', manaCost: 0, ammoType: 'none', cooldown: 0.44, fireMode: 'melee', icon: 'reaper', unlockWave: 3, build: (ctx) => new SoulScythe(ctx) },
  { id: 'mortar', name: 'Arcane Cannon', short: 'MORTAR', category: 'siege', slotGroup: 5, damage: '165 Blast / 82x5 Clust', manaCost: 22, ammoType: 'mana', cooldown: 0.72, fireMode: 'arc', icon: 'mortar', unlockWave: 4, build: (ctx) => new ArcaneMortar(ctx) },
  {
    id: 'jericho',
    name: 'Jericho Missile',
    short: 'JERICHO',
    category: 'siege',
    slotGroup: 5,
    damage: '380 x18 Cluster (22m AoE)',
    manaCost: 34,
    ammoType: 'mana',
    cooldown: 2.1,
    fireMode: 'missile',
    icon: 'jericho',
    unlockWave: 1,
    perks: [
      'Mid-Air Separation: Main warhead splits into 18 homing micro-munitions in a radial umbrella fan.',
      'Delayed Rolling Shockwave: Brief flash followed by a 26m concussion wave blanketing a 22m AoE zone.',
      'Total Destruction: Carves fiery voxel craters, shatters props, ignites survivors & ragdolls hordes.',
      '3-Warhead Salvo (Alt-Fire): Launches 3 rapid spread missiles (18 sub-munitions) on a 1.55s cooldown.',
    ],
    build: (ctx) => new JerichoMissile(ctx),
  },
];

export const WEAPON_MAP = Object.fromEntries(WEAPON_REGISTRY.map((w) => [w.id, w]));
export const DEFAULT_QUICKBAR_IDS = ['flame', 'storm', 'void', 'katana', 'tenrings', 'laser', 'jericho'];
