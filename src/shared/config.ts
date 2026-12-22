import type { BuildingKind, Cost, EnemyKind, NodeKind, PowerKind, ResourceKind, Stockpile, Tier, UnitKind } from './types';

export const MAP_SIZE = 96;
export const TICK_RATE = 20;
export const DAY_LENGTH = 150;
/** Fraction of the day at which night falls; a wave arrives every nightfall. */
export const NIGHT_START = 0.62;
export const FINAL_WAVE = 10;
export const MAX_POPULATION = 80;

export const START_STOCK: Stockpile = { food: 250, wood: 300, coal: 250, steel: 100 };
export const START_WORKERS = 6;
export const START_RIFLEMEN = 2;

/** Temperatures in °C. A tile is warm when ambient + heat >= COMFORT. */
export const CLIMATE = {
  comfort: 0,
  day: -18,
  night: -28,
  stormDrop: 14,
  /** The world gets this much colder each day. */
  dailyDrop: 1.5,
  heatCap: 75,
  firstStorm: 260,
  stormInterval: 240,
  stormDuration: 45,
  stormWarning: 20,
};

export const WARMTH = {
  /** Warmth lost per second per °C below comfort. */
  lossPerDegree: 0.06,
  gainPerSecond: 9,
  /** Workers drop what they are doing and head for heat below this, returning to work at `resumeAt`. */
  retreatAt: 25,
  resumeAt: 90,
  frostDamagePerSecond: 2.5,
  /** Multiplier on enemy speed while standing in a warm tile: the frozen hate heat. */
  enemyHeatSlow: 0.75,
};

export interface BuildingDef {
  name: string;
  description: string;
  hotkey: string;
  size: number;
  hp: number;
  cost: Cost;
  /** Seconds for one worker to build. */
  buildTime: number;
  tier: Tier;
  needsHeat: boolean;
  /** Heat emitted at the centre, fading smoothly to 0 at radius (tiles from centre). */
  heat?: { output: number; radius: number; coalPerSecond: number };
  population?: number;
  trains?: UnitKind[];
  dropOff?: boolean;
  farmSlots?: number;
  weapon?: Weapon;
}
export interface Weapon { damage: number; range: number; cooldown: number; splash?: number }

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  core: { name: 'Ember Core', description: 'The beating heart of the hold. If it goes dark for good, so do you.', hotkey: '', size: 4, hp: 2400, cost: {}, buildTime: 1, tier: 1, needsHeat: false, heat: { output: 62, radius: 15, coalPerSecond: 0.7 }, population: 10, trains: ['worker'], dropOff: true },
  habitat: { name: 'Habitat', description: 'Insulated bunks and warm windows. Raises population by 6.', hotkey: 'Q', size: 2, hp: 350, cost: { wood: 60 }, buildTime: 14, tier: 1, needsHeat: true, population: 6 },
  depot: { name: 'Depot', description: 'Drop-off point. Build it near resources to shorten the walk through the cold.', hotkey: 'W', size: 2, hp: 400, cost: { wood: 70 }, buildTime: 12, tier: 1, needsHeat: false, dropOff: true },
  greenhouse: { name: 'Greenhouse Dome', description: 'Endless food under glass for up to 4 workers. Needs heat.', hotkey: 'E', size: 3, hp: 300, cost: { wood: 80, steel: 20 }, buildTime: 18, tier: 1, needsHeat: true, farmSlots: 4 },
  pylon: { name: 'Heat Pylon', description: 'Projects a new heat zone anywhere. Burns coal.', hotkey: 'R', size: 1, hp: 260, cost: { wood: 40, steel: 40 }, buildTime: 12, tier: 1, needsHeat: false, heat: { output: 48, radius: 8, coalPerSecond: 0.3 } },
  barracks: { name: 'Barracks', description: 'Trains riflemen and pyros. Needs heat.', hotkey: 'A', size: 3, hp: 800, cost: { wood: 140 }, buildTime: 24, tier: 1, needsHeat: true, trains: ['rifleman', 'pyro'] },
  turret: { name: 'Autocannon', description: 'Automated defence. Works in any cold.', hotkey: 'S', size: 2, hp: 600, cost: { wood: 50, steel: 90 }, buildTime: 20, tier: 1, needsHeat: false, weapon: { damage: 14, range: 10, cooldown: 0.6 } },
  barrier: { name: 'Thermal Barrier', description: 'Hard-light wall. Your people pass through; the frozen burn on it. Recharges when left alone.', hotkey: 'D', size: 1, hp: 1000, cost: { steel: 8 }, buildTime: 4, tier: 1, needsHeat: false },
  workshop: { name: 'Mech Workshop', description: 'Assembles Warden walkers. Needs heat.', hotkey: 'F', size: 4, hp: 1100, cost: { wood: 200, steel: 200 }, buildTime: 40, tier: 2, needsHeat: true, trains: ['walker'] },
};

export interface UnitDef {
  name: string;
  description: string;
  hotkey: string;
  hp: number;
  speed: number;
  radius: number;
  cost: Cost;
  population: number;
  trainTime: number;
  tier: Tier;
  /** Multiplies warmth loss: lower is better insulated. */
  exposure: number;
  weapon?: Weapon;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  worker: { name: 'Worker', description: 'Gathers, builds, repairs and tends the domes.', hotkey: 'Q', hp: 50, speed: 3, radius: 0.3, cost: { food: 50 }, population: 1, trainTime: 10, tier: 1, exposure: 1 },
  rifleman: { name: 'Rifleman', description: 'Railgun infantry in heated armour.', hotkey: 'Q', hp: 90, speed: 3.1, radius: 0.32, cost: { food: 50, steel: 25 }, population: 1, trainTime: 12, tier: 1, exposure: 0.4, weapon: { damage: 11, range: 7, cooldown: 0.9 } },
  pyro: { name: 'Pyro', description: 'Short-range flamethrower. Devastating against packs.', hotkey: 'W', hp: 140, speed: 2.9, radius: 0.35, cost: { food: 60, coal: 40, steel: 20 }, population: 1, trainTime: 15, tier: 2, exposure: 0.2, weapon: { damage: 9, range: 3, cooldown: 0.35, splash: 1.3 } },
  walker: { name: 'Warden Walker', description: 'Bipedal siege mech with a furnace for a heart.', hotkey: 'Q', hp: 650, speed: 2, radius: 0.8, cost: { food: 100, coal: 80, steel: 180 }, population: 4, trainTime: 32, tier: 2, exposure: 0, weapon: { damage: 48, range: 8.5, cooldown: 1.6, splash: 1.6 } },
};

export interface EnemyDef {
  name: string; hp: number; speed: number; radius: number;
  /** Damage multiplier against buildings. */
  siege: number; weapon: Weapon; firstWave: number;
}
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  husk: { name: 'Husk', hp: 65, speed: 1.9, radius: 0.32, siege: 1, weapon: { damage: 7, range: 0.7, cooldown: 1 }, firstWave: 1 },
  stalker: { name: 'Stalker', hp: 50, speed: 3.8, radius: 0.4, siege: 0.5, weapon: { damage: 10, range: 0.8, cooldown: 0.8 }, firstWave: 3 },
  breaker: { name: 'Breaker', hp: 750, speed: 1.2, radius: 0.9, siege: 3, weapon: { damage: 32, range: 1.2, cooldown: 2 }, firstWave: 5 },
};

export const NODES: Record<NodeKind, { name: string; yields: ResourceKind; amount: number; radius: number }> = {
  pine: { name: 'Frozen Pine', yields: 'wood', amount: 100, radius: 0.4 },
  coalSeam: { name: 'Coal Seam', yields: 'coal', amount: 700, radius: 0.8 },
  wreck: { name: 'Crashed Hauler', yields: 'steel', amount: 500, radius: 0.9 },
  cache: { name: 'Supply Cache', yields: 'food', amount: 150, radius: 0.5 },
};

/**
 * Barriers scorch whatever strikes them, down to `burnFloor` of its health: a wall softens an attack but
 * only defenders finish it. They heal once unharmed for `rechargeDelay` seconds.
 */
export const BARRIER = { burn: 2, burnFloor: 0.35, rechargePerSecond: 20, rechargeDelay: 5 };

export const GATHER = { carry: 10, perSecond: 1.1, farmFoodPerSecond: 0.55, repairHpPerSecond: 12 };
/** Extra workers on one site add this fraction of a builder each. */
export const EXTRA_BUILDER = 0.6;
export const DEMOLISH_REFUND = 0.5;

export const TIERS: Record<2 | 3, { name: string; cost: Cost; time: number; coreRadiusBonus: number; coreHeatBonus: number }> = {
  2: { name: 'Furnace Age', cost: { food: 250, wood: 250, steel: 150 }, time: 40, coreRadiusBonus: 3, coreHeatBonus: 6 },
  3: { name: 'Fusion Age', cost: { food: 500, coal: 300, steel: 450 }, time: 60, coreRadiusBonus: 6, coreHeatBonus: 14 },
};

export const POWERS: Record<PowerKind, { name: string; description: string; hotkey: string; cooldown: number; duration: number; tier: Tier; targeted: boolean }> = {
  overdrive: { name: 'Overdrive', description: 'All heat sources burn 50% hotter for 20s at triple the coal.', hotkey: 'Z', cooldown: 100, duration: 20, tier: 1, targeted: false },
  flare: { name: 'Orbital Flare', description: 'Call down a spear of sunlight. Annihilates everything frozen in radius 5.', hotkey: 'X', cooldown: 150, duration: 0, tier: 2, targeted: true },
};
export const OVERDRIVE = { heatMultiplier: 1.5, coalMultiplier: 3 };
export const FLARE = { radius: 5, damage: 320 };
