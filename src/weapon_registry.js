// Modular Weapon Registry for all 11 Kingdom of Dawn weapons.
// Drives the 6-slot bottom hotbar, the 11-slot Radial Weapon Wheel (0.25x slow-mo),
// and optional Wave unlock milestones (bypassed when "Unlock All Weapons" is ON).
import { DragonBreath, StormRod, VoidOrb, Runeblade, HeavyCrossbow, FrostLance } from './weapons.js';
import { Earthbreaker, AstralChakrams, Starbow, SoulScythe, ArcaneMortar } from './weapons_extra.js';

export const WEAPON_REGISTRY = [
  { id: 'flame', name: "Dragon's Breath", short: 'FIRE', category: 'elemental', slotGroup: 0, damage: '11/tick + Burn / 95 Wave', manaCost: 26, ammoType: 'mana', cooldown: 0.1, fireMode: 'stream', icon: 'flame', unlockWave: 1, build: (ctx) => new DragonBreath(ctx) },
  { id: 'storm', name: 'Storm Rod', short: 'STORM', category: 'elemental', slotGroup: 1, damage: '14 Chain / 135 Clap', manaCost: 30, ammoType: 'mana', cooldown: 0.1, fireMode: 'chain', icon: 'bolt', unlockWave: 1, build: (ctx) => new StormRod(ctx) },
  { id: 'void', name: 'Void Orb', short: 'VOID', category: 'arcane', slotGroup: 2, damage: '52 Bolt / 200-520 Well', manaCost: 12, ammoType: 'mana', cooldown: 0.35, fireMode: 'charge', icon: 'orb', unlockWave: 1, build: (ctx) => new VoidOrb(ctx) },
  { id: 'katana', name: 'Runeblade', short: 'BLADE', category: 'melee', slotGroup: 3, damage: '75-101 Combo + Wave', manaCost: 0, ammoType: 'none', cooldown: 0.32, fireMode: 'melee', icon: 'slash', unlockWave: 1, build: (ctx) => new Runeblade(ctx) },
  { id: 'crossbow', name: 'Heavy Crossbow', short: 'XBOW', category: 'ranged', slotGroup: 4, damage: '115 / 288 HS (x2.5)', manaCost: 0, ammoType: 'mag-8', cooldown: 0.38, fireMode: 'semi', icon: 'crossbow', unlockWave: 1, build: (ctx) => new HeavyCrossbow(ctx) },
  { id: 'frost', name: 'Frost Lance', short: 'FROST', category: 'elemental', slotGroup: 5, damage: '44 / 76 HS + Freeze', manaCost: 9, ammoType: 'mana', cooldown: 0.19, fireMode: 'auto', icon: 'frost', unlockWave: 1, build: (ctx) => new FrostLance(ctx) },
  { id: 'quake', name: 'Earthbreaker', short: 'QUAKE', category: 'melee', slotGroup: 3, damage: '105 Crush / 115 Slam', manaCost: 0, ammoType: 'none', cooldown: 0.54, fireMode: 'melee', icon: 'quake', unlockWave: 2, build: (ctx) => new Earthbreaker(ctx) },
  { id: 'glaive', name: 'Astral Chakrams', short: 'GLAIVE', category: 'ranged', slotGroup: 4, damage: '68 x4 Ricochet / Orbit', manaCost: 14, ammoType: 'mana', cooldown: 0.62, fireMode: 'throw', icon: 'glaive', unlockWave: 2, build: (ctx) => new AstralChakrams(ctx) },
  { id: 'starbow', name: 'Starbow', short: 'STAR', category: 'precision', slotGroup: 4, damage: '95-280 (3x vs Dragons)', manaCost: 16, ammoType: 'mana', cooldown: 0.28, fireMode: 'charge', icon: 'starbow', unlockWave: 3, build: (ctx) => new Starbow(ctx) },
  { id: 'reaper', name: 'Soul Scythe', short: 'REAP', category: 'melee', slotGroup: 3, damage: '84 (+4 HP, +2.5% Dom)', manaCost: 0, ammoType: 'none', cooldown: 0.44, fireMode: 'melee', icon: 'reaper', unlockWave: 3, build: (ctx) => new SoulScythe(ctx) },
  { id: 'mortar', name: 'Arcane Cannon', short: 'MORTAR', category: 'siege', slotGroup: 5, damage: '165 Blast / 82x5 Clust', manaCost: 22, ammoType: 'mana', cooldown: 0.72, fireMode: 'arc', icon: 'mortar', unlockWave: 4, build: (ctx) => new ArcaneMortar(ctx) },
];

export const WEAPON_MAP = Object.fromEntries(WEAPON_REGISTRY.map((w) => [w.id, w]));
export const DEFAULT_QUICKBAR_IDS = ['flame', 'storm', 'void', 'katana', 'crossbow', 'frost'];
