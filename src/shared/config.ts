import type { DeedKind } from './ages';
import type { NextTier, GameMode, SeasonKind, BuildingKind, Cost, EnemyKind, GameState, NodeKind, Outfit, PowerKind, JobKind, ResearchKind, ResearchLine, ResourceKind, SiteKind, SkillKind, Stockpile, Tier, TraitKind, UnitKind, Vec2 } from './types';

export const MAP_SIZE = 192;
/** Waves gather out of the dark this far from the Core, wherever the map ends. */
export const WAVE_RADIUS = 46;

/** The land beyond the hold. Distances in tiles from the Core. */
export const WILDS = {
  /** Explored from the start. */
  homeRadius: 26,
  /** Colder by this many °C per tile beyond `coldFrom`, up to `coldest`. */
  coldFrom: 40, coldPerTile: 0.25, coldest: 14,
  /** How far people see; armed people and walkers scout a little further. */
  sight: 11, soldierSight: 14,
  /** Sleeping packs notice people this close. */
  wakeRadius: 7,
  /** Relit shelters: warmth, free of coal. */
  shelterHeat: { radius: 5, heat: 60 },
  mastReveal: 34,
};
export const SITES: Record<SiteKind, { name: string; description: string; count: number; searchTime: number; near: number; far: number }> = {
  shelter: { name: 'Old shelter', description: 'Relight its stove for a warm stop on the way out.', count: 7, searchTime: 4, near: 34, far: 78 },
  supplies: { name: 'Supply crate', description: 'Whatever is inside goes straight to the hold.', count: 9, searchTime: 5, near: 30, far: 88 },
  survivor: { name: 'Crashed pod', description: 'Someone may still be alive in there.', count: 4, searchTime: 6, near: 38, far: 85 },
  mast: { name: 'Radio mast', description: 'Climb it to see the land around.', count: 3, searchTime: 6, near: 45, far: 75 },
  den: { name: 'Frozen den', description: 'A rich wreck. Something sleeps around it.', count: 5, searchTime: 9, near: 48, far: 88 },
  tower: { name: 'Heat tower', description: 'Dead for a century. Relight it and spring comes back to the land around it.', count: 8, searchTime: 14, near: 50, far: 84 },
};
export const BURROWS = {
  /** Nothing may be built or paved this close to the middle of one. */
  clearRadius: 4,
  /** Drawn, and impassable to nobody, within this radius. */
  radius: 1.8,
  /** Seconds before nightfall that tonight's start to rumble. */
  warning: 20,
  /** Seconds to climb out. */
  climb: 1.4,
  /** Bringing one down: seconds for one person, nights it stays shut, and how many may be at once. */
  collapse: { cost: { coal: 30, steel: 30 } as Cost, time: 24, nights: 4, most: 4 },
  /** For each one shut, this much more comes out of the others. */
  crowding: 0.05,
};
/** Who comes up to stop anyone collapsing a burrow: more of them the longer they have been digging, and tougher in the end. */
export const answerOn = (day: number) => ({
  husk: 2 + Math.min(4, Math.floor(day / 6)), stalker: day < 9 ? 0 : 1 + Math.min(1, Math.floor((day - 9) / 12)), rank: (day > 50 ? 1 : 0) as 0 | 1,
});
/** What sends the raiders. Drawn up out of any open burrow, once the hold knows how: it is fought at the mouth. */
export const DEEP = {
  name: 'Hollow King',
  /** The age, and burrows collapsed before anyone knows what to do. */
  tier: 4 as Tier, needs: 3,
  cost: { coal: 200, steel: 200 } as Cost, time: 30,
  /** Seconds between those it calls up to its side, and how many of them there may be at once. */
  callEvery: 10, court: 8,
};
/** Days to do what was taken on in. */
export const QUEST = { days: 3, saplings: 15 };
export const JOBS: Record<JobKind, { name: string; description: string }> = {
  food: { name: 'Food', description: 'Tends a dome with room, else gathers from supply caches.' },
  coal: { name: 'Coal', description: 'Digs the nearest safe coal seam.' },
  wood: { name: 'Wood', description: 'Clears marked trees, works in an Arboretum, else fells the nearest safe trees.' },
  steel: { name: 'Steel', description: 'Works in a Mine or salvages a safe wreck, whichever is nearer.' },
  building: { name: 'Building', description: 'Mends what is badly damaged, raises what is planned, then mends the rest.' },
  study: { name: 'Study', description: 'Works on the research at hand, in a warm Study with a desk free.' },
};
/** Villagers find work for themselves only this close to the Core. */
export const WORK_RADIUS = 40;
/** Running out of coal: a warning, then a dying fire, then the cold. */
export const EMBERS = {
  /** Seconds of coal left, at the present rate of burning, at which to warn. */
  warnings: [90, 30],
  /** Seconds for the heat to fade once coal is gone. Pylons go first, the Core holds out longest. */
  pylonFade: 20, coreFade: 75,
  /** Coal villagers keep in hand from the start, until the player changes it. */
  startingTarget: 120,
};
/** Armed people working by day do so at this rate: the rifle stays on their back. */
export const ARMED_WORK = 0.75;
export const MODES: Record<GameMode, { name: string; description: string }> = {
  endless: { name: 'Endless', description: 'Hold out for as long as you like. Great goals to chase, and life goes on after them.' },
  peaceful: { name: 'Peaceful', description: 'No raids. Only the cold, the wilds and whatever you want to build.' },
};
/** Endless and peaceful. A year is one round, starting mild; `ambient` is added to the air, `raids` scales what comes. */
export const SEASONS: Record<SeasonKind, { name: string; days: number; ambient: number; raids: number }> = {
  mild: { name: 'The Mild', days: 5, ambient: 0, raids: 0.9 },
  cold: { name: 'The Cold', days: 4, ambient: -7, raids: 1 },
  deepWinter: { name: 'Deep Winter', days: 3, ambient: -16, raids: 1.1 },
};
export const RANKS: Record<0 | 1 | 2 | 3, { name: string; hp: number; damage: number; size: number }> = {
  0: { name: '', hp: 1, damage: 1, size: 1 }, 1: { name: 'Scarred', hp: 1.9, damage: 1.35, size: 1.1 }, 2: { name: 'Champion', hp: 4, damage: 1.9, size: 1.25 },
  3: { name: 'King', hp: 7, damage: 2, size: 1.8 },
};
/** For `days` in a row: this many people, all housed, fed and warm, in good spirits, with stores for `reserveDays`. */
export const THRIVING = { people: 25, morale: 65, reserveDays: 2, days: 4 };
/** Raiders alive at once at most; beyond that raids grow in rank. */
export const MAX_RAIDERS = 90;
/** Adults age `yearsPerDay`; from `old` on they slow down a little, and from `frail` on may die in their sleep. */
export const LIFE = { yearsPerDay: 1, comesOfAge: 18, arrive: [20, 46] as [number, number], old: 62, frail: 74, oldest: 96 };
export const HEARTH = {
  /** Costs of stages 2 to 5; the first is the building itself. */
  stages: 5,
  costs: [
    { wood: 300, steel: 300, coal: 200 }, { wood: 400, steel: 450, coal: 350 }, { wood: 550, steel: 650, coal: 500 }, { food: 500, wood: 800, steel: 900, coal: 800 },
  ] as Cost[],
  raiseTime: 120,
  /** The age the last stage waits for. */
  lastTier: 5 as Tier,
  /** By stages finished. Its heat needs no coal and outlasts the Core's fire. */
  heat: [0, 30, 38, 46, 54, 64], radius: [0, 12, 17, 23, 30, 40],
};
export const SPRING = {
  /** Paid from the stock when people get to work on a tower. */
  cost: { coal: 120, steel: 60 } as Cost,
  /** Stages of the Great Hearth needed, by order of distance from the Core: the nearest can be lit at once. */
  needsHearth: [0, 0, 1, 2, 3, 4, 4, 5],
  radius: 40, days: 1.5,
  /** °C added to thawed land. */
  warmth: 16,
};
/**
 * 100 is well rested. `awake` is lost a second while up, less while only `standing`, least on `watch` or in a fight, which keeps anyone sharp; `bed` and `floor` are gained asleep.
 * Below `tired` people work slower and go to bed by themselves, day or night; guards sleep earlier, so as to last the night.
 * An order given after that keeps them up, until at 0 they pass out where they stand.
 */
export const REST = { awake: 0.5, standing: 0.6, watch: 0.3, tireless: 0.7, bed: 2.2, floor: 1.4, tired: 25, tiredGuard: 60, exhausted: 10, comesRound: 20, wakes: 95, slowest: 0.6 };
export const TICK_RATE = 20;
export const DAY_LENGTH = 150;
/** Fraction of the day at which night falls; a wave arrives every nightfall. */
export const NIGHT_START = 0.62;
/** Now and then the sun hardly comes up: night falls this early, and what comes out of the ground has all that time. Every year from the second, in the cold. */
export const LONG_DARK = { duskAt: 0.34, fromYear: 2, twiceFromYear: 4 };
export const MAX_POPULATION = 60;
export const FOUNDERS = 5;
export const FOUNDER_POOL = 10;

export const START_STOCK: Stockpile = { food: 250, wood: 300, coal: 250, steel: 100 };

/** Temperatures in °C. A tile is warm when ambient + heat >= COMFORT. */
export const CLIMATE = {
  comfort: 0,
  day: -18,
  night: -28,
  stormDrop: 14,
  heatCap: 75,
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
  /** Has to be worked out before it can be built. */
  study?: ResearchKind;
  /** Heat emitted at the centre, fading smoothly to 0 at radius (tiles from centre). */
  heat?: { output: number; radius: number; coalPerSecond: number };
  beds?: number;
  outfits?: Outfit[];
  dropOff?: boolean;
  /** Domes and mines: places to work in, and what comes of it. */
  farmSlots?: number;
  grows?: 'food' | 'wood' | 'steel' | 'knowledge';
  weapon?: Weapon;
}
/** `pierces`: goes on through everything in line behind the target, as far as it reaches. */
export interface Weapon { damage: number; range: number; cooldown: number; splash?: number; pierces?: boolean }

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  core: { name: 'Ember Core', description: 'The beating heart of the hold. If it goes dark for good, so do you.', hotkey: '', size: 4, hp: 2400, cost: {}, buildTime: 1, tier: 1, needsHeat: false, heat: { output: 62, radius: 15, coalPerSecond: 0.7 }, outfits: ['worker', 'rifleman'], dropOff: true },
  habitat: { name: 'Habitat', description: 'A warm home for up to 4 people. Couples who share one may raise children.', hotkey: '1', size: 3, hp: 350, cost: { wood: 60 }, buildTime: 14, tier: 1, needsHeat: true, beds: 4 },
  depot: { name: 'Storehouse', description: 'Keeps supplies off the snow, where a thief needs longer to get at them, and saves people the walk to the Core. From the Furnace Age, one beside a coal seam digs deeper, so it never runs out.', hotkey: '2', size: 2, hp: 400, cost: { wood: 70 }, buildTime: 12, tier: 1, needsHeat: false, dropOff: true },
  greenhouse: { name: 'Greenhouse Dome', description: 'Endless food under glass for up to 6 workers. Needs heat.', hotkey: '3', size: 4, hp: 360, cost: { wood: 100, steel: 25 }, buildTime: 18, tier: 1, needsHeat: true, farmSlots: 6, grows: 'food' },
  pylon: { name: 'Heat Pylon', description: 'Projects a new heat zone anywhere. Burns coal.', hotkey: '4', size: 1, hp: 260, cost: { wood: 40, steel: 40 }, buildTime: 12, tier: 1, needsHeat: false, heat: { output: 48, radius: 8, coalPerSecond: 0.3 } },
  barracks: { name: 'Armoury', description: 'Arms your people as riflemen or pyros. Needs heat.', hotkey: '5', size: 3, hp: 800, cost: { wood: 140 }, buildTime: 24, tier: 1, needsHeat: true, outfits: ['worker', 'rifleman', 'pyro'] },
  turret: { name: 'Autocannon', description: 'Automated defence. Works in any cold.', hotkey: '6', size: 2, hp: 600, cost: { wood: 50, steel: 90 }, buildTime: 20, tier: 1, needsHeat: false, weapon: { damage: 14, range: 10, cooldown: 0.6 } },
  barrier: { name: 'Thermal Barrier', description: 'Hard-light wall. Your people pass through; the frozen burn on it. Recharges when left alone.', hotkey: '7', size: 1, hp: 1000, cost: { steel: 8 }, buildTime: 4, tier: 1, needsHeat: false },
  workshop: { name: 'Mech Workshop', description: 'Fits a pilot into a Warden walker. Needs heat.', hotkey: '8', size: 4, hp: 1100, cost: { wood: 200, steel: 200 }, buildTime: 40, tier: 2, needsHeat: true, outfits: ['worker', 'walker'] },
  park: { name: 'Park', description: 'Benches, lanterns and living green. Lifts the spirits of everyone nearby.', hotkey: '9', size: 3, hp: 200, cost: { wood: 70, steel: 10 }, buildTime: 14, tier: 1, needsHeat: false },
  tree: { name: 'Lantern Tree', description: 'A little evergreen hung with lights. A small lift for the homes around it.', hotkey: '0', size: 1, hp: 60, cost: { wood: 15 }, buildTime: 4, tier: 1, needsHeat: false },
  hearth: { name: 'Great Hearth', description: 'A monument to everyone who kept the fire. Raise it stage by stage: each warms more land without coal, and draws a great raid.', hotkey: '', size: 6, hp: 3000, cost: { wood: 400, steel: 400 }, buildTime: 90, tier: 4, needsHeat: false },
  arboretum: { name: 'Arboretum', description: 'Living trees under glass: slow, steady wood for up to 4 workers, and a lift to all nearby. Research can turn it into a Synthesiser. Needs heat.', hotkey: '⇧T', size: 4, hp: 380, cost: { wood: 160, steel: 60 }, buildTime: 24, tier: 2, needsHeat: true, farmSlots: 4, grows: 'wood' },
  mine: { name: 'Mine', description: 'Stands on an iron vein and brings up steel for good, with up to 4 miners. Research makes it dig faster. No heat of its own, so a pylon beside it keeps them at it.', hotkey: '⇧I', size: 4, hp: 700, cost: { wood: 120 }, buildTime: 26, tier: 1, needsHeat: false, farmSlots: 4, grows: 'steel' },
  study: { name: 'Study', description: 'A quiet room with desks for 3. People here work out better ways of doing things, one at a time, for the whole hold. Needs heat.', hotkey: '⇧U', size: 4, hp: 400, cost: { wood: 130 }, buildTime: 24, tier: 1, needsHeat: true, farmSlots: 3, grows: 'knowledge' },
  sickbay: { name: 'Sickbay', description: 'Four clean beds. The ill and the badly hurt go there by themselves, mend twice as fast and pass no fever on, and whoever was brought round from a fall gets all their strength back. Needs heat.', hotkey: '⇧B', size: 3, hp: 380, cost: { wood: 140, steel: 40 }, buildTime: 22, tier: 2, needsHeat: true, study: 'nursing' },
  wall: { name: 'Wall', description: 'Solid to everybody, and far tougher than a Thermal Barrier, but it neither burns nor mends itself. Build it within reach of your guns: raiders gather in safety before one that nobody shoots from.', hotkey: '⇧K', size: 1, hp: 1400, cost: { wood: 6 }, buildTime: 4, tier: 1, needsHeat: false },
  gate: { name: 'Gate', description: 'Opens for your people and nobody else. Weaker than the wall beside it, and raiders know it.', hotkey: '', size: 1, hp: 850, cost: { wood: 6 }, buildTime: 4, tier: 1, needsHeat: false },
};

/** What makes somebody good at the work there. */
export const craftOf = (kind: BuildingKind): SkillKind => (({ food: 'farming', wood: 'farming', steel: 'labour', knowledge: 'learning' }) as const)[BUILDINGS[kind].grows ?? 'food'];

/**
 * Making the hold a nice place to live. Everything here improves by itself with the age.
 * Comfort at a point adds up what is near it; living and working in it lifts morale, and so work and fighting.
 */
export const COMFORT = {
  /** Comfort given to points within `radius` of the centre, fading to 0 at its edge. Repeats of a kind count for less. */
  park: { amount: 9, radius: 11 }, tree: { amount: 2.5, radius: 6 }, arboretum: { amount: 4, radius: 9 },
  /** At most, when the ground within 4 tiles is well paved. */
  paving: 4,
  most: 18,
  byTier: { 1: 1, 2: 1.35, 3: 1.55, 4: 1.75, 5: 1.95 } as Record<Tier, number>,
};
/** Per tile. `speed` multiplies the walking speed of people (never the frozen); `names` are shown to the player. */
export const PAVING = {
  hotkey: 'R', cost: { wood: 2 } as Cost,
  /** Seconds for an average villager to lay one tile. */
  layTime: 0.4,
  speed: { 1: 1.25, 2: 1.4, 3: 1.5, 4: 1.6, 5: 1.7 } as Record<Tier, number>,
  names: { 1: 'Boardwalk', 2: 'Cobbled road', 3: 'Lamplit street', 4: 'Heated causeway', 5: 'Shining way' } as Record<Tier, string>,
};

/**
 * Living woods. An ordinary tree leaves its roots behind and may come up again; one marked for clearing does not.
 * Nothing sprouts within `clearOf` tiles of a building or road, nor, unless spring has come there, more than `seed`
 * tiles from a grown tree.
 */
export const WOODS = {
  hotkey: '⇧F', cost: { wood: 3 } as Cost,
  /** Seconds for an average villager to plant one sapling. */
  plantTime: 1.5,
  /** Days before a stump sprouts, and from sapling to full grown. On land won back by spring both go `spring` times as fast. */
  sproutDays: 2.5, growDays: 4, spring: 2.5,
  /** Wood in a new sapling. */
  sapling: 8,
  clearOf: 3, seed: 5,
  /** Grown trees among a tile and its eight neighbours from which it counts as inside the woods. */
  thick: 3,
  /** Walking in the thick of it takes up to this many times as long, for everyone. */
  slowest: 2,
  /** For people and the frozen alike, in the woods: seen from this share of the distance, taking this share of a blow. */
  seen: 0.6, hurt: 0.7,
  /** Share of its range a weapon has when either end of the shot is in the woods. */
  range: 0.75,
};
/** Wood a second from each worker in an Arboretum. A Synthesiser presses more, from food and coal, whenever both are plentiful. */
export const ARBORETUM = {
  pressedName: 'Synthesiser',
  woodPerSecond: 0.42, pressed: 0.95, uses: { food: 0.16, coal: 0.14 } as Cost,
};

/** `cost` and `trainTime` are for changing into the outfit. */
export interface UnitDef {
  name: string;
  description: string;
  hotkey: string;
  hp: number;
  speed: number;
  radius: number;
  cost: Cost;
  trainTime: number;
  tier: Tier;
  /** Multiplies warmth loss: lower is better insulated. */
  exposure: number;
  weapon?: Weapon;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  child: { name: 'Child', description: 'Stays near home and grows up in a few days.', hotkey: '', hp: 40, speed: 2.8, radius: 0.22, cost: {}, trainTime: 0, tier: 1, exposure: 0.8 },
  worker: { name: 'Worker', description: 'Gathers, builds, repairs and tends the domes.', hotkey: '1', hp: 50, speed: 3, radius: 0.3, cost: {}, trainTime: 2, tier: 1, exposure: 1 },
  rifleman: { name: 'Rifleman', description: 'Railgun infantry in heated armour.', hotkey: '1', hp: 90, speed: 3.1, radius: 0.32, cost: { steel: 25 }, trainTime: 5, tier: 1, exposure: 0.4, weapon: { damage: 11, range: 7, cooldown: 0.9 } },
  pyro: { name: 'Pyro', description: 'Short-range flamethrower. Devastating against packs.', hotkey: '2', hp: 140, speed: 2.9, radius: 0.35, cost: { coal: 40, steel: 30 }, trainTime: 7, tier: 2, exposure: 0.2, weapon: { damage: 9, range: 3, cooldown: 0.35, splash: 1.3 } },
  walker: { name: 'Warden Walker', description: 'Siege mech with a furnace for a heart. If it falls, its pilot bails out.', hotkey: '1', hp: 650, speed: 2, radius: 0.8, cost: { coal: 80, steel: 180 }, trainTime: 20, tier: 2, exposure: 0, weapon: { damage: 48, range: 8.5, cooldown: 1.6, splash: 1.6 } },
};

export const SKILLS: Record<SkillKind, { name: string; description: string }> = {
  labour: { name: 'Labour', description: 'Chops, mines and salvages faster.' },
  building: { name: 'Building', description: 'Builds and repairs faster.' },
  farming: { name: 'Farming', description: 'Grows more food in the domes.' },
  shooting: { name: 'Shooting', description: 'Hits harder and fires faster when armed.' },
  learning: { name: 'Learning', description: 'Works things out faster in the Study.' },
};
/** Work or fire rate multiplier at a skill level: 0.7 at 0, 1 at 3, 1.7 at 10. */
export const skillFactor = (level: number) => 0.7 + level * 0.1;

export const TRAITS: Record<TraitKind, { name: string; description: string; good: boolean }> = {
  hardy: { name: 'Hardy', description: '+30% health', good: true },
  frail: { name: 'Frail', description: '-20% health', good: false },
  thickBlooded: { name: 'Thick-blooded', description: 'Freezes 40% slower', good: true },
  coldSensitive: { name: 'Feels the cold', description: 'Freezes 30% faster', good: false },
  swift: { name: 'Swift', description: 'Moves 20% faster', good: true },
  greenThumb: { name: 'Green thumb', description: 'Farms 30% better', good: true },
  deadeye: { name: 'Deadeye', description: '+20% weapon damage', good: true },
  tireless: { name: 'Tireless', description: 'Works 15% faster at everything', good: true },
  cheerful: { name: 'Cheerful', description: '+15 morale', good: true },
  gloomy: { name: 'Gloomy', description: '-12 morale', good: false },
  brave: { name: 'Brave', description: 'Loses no morale to battle or grief', good: true },
  quickLearner: { name: 'Quick learner', description: 'Skills grow twice as fast, and studies 25% faster', good: true },
};

/** Morale 0..100 maps linearly onto a work and combat multiplier. */
export const MORALE = { base: 55, factorAtZero: 0.75, factorAtFull: 1.2 };

/** Saved within `seconds` by another adult tending them for `tendTime`, else lost. Children are pulled out of danger by the enemy ignoring them. */
export const DOWNED = { seconds: 40, tendTime: 4, reviveHealth: 0.35 };

/** Days from birth to adulthood, and the seconds a warm, fed, housed couple takes to have a child. */
export const FAMILY = { growDays: 2.5, childEvery: 200, childFood: 60, maxChildren: 2 };

export const POD = { cost: { food: 80, steel: 40 } as Cost, cooldown: 170, passengers: 3, eta: 12 };

/** sRGB hex. */
export const APPEARANCE = {
  skin: [0xf3cfb3, 0xe0ac86, 0xc68a5e, 0x9a623c, 0x6f4429, 0x4f3020],
  hair: [0x1d1815, 0x3d2718, 0x6e4322, 0xa8602c, 0xd9b070, 0x9b9ea3],
  /** Accent on scarves, hats and home furnishings; work coats themselves stay hi-vis yellow. */
  coat: [0xc8452f, 0x2f7f8c, 0x7a4c96, 0x4c8a45, 0xd06a9a, 0x35569c, 0xe8e0cf, 0x8c5a34],
};
export const HAIR_STYLES = 5;

/**
 * Where people stand or lie in a habitat, in tiles from its centre. `heading` as in Unit.
 * The door is on the +z side. Resident i sleeps at beds[i]; `floor` spots are for those awake.
 */
export const HOME_SLOTS = {
  beds: [{ x: -0.95, z: -0.9 }, { x: -0.35, z: -0.9 }, { x: 0.35, z: -0.9 }, { x: 0.95, z: -0.9 }],
  floor: [
    { x: -0.75, z: 0.45, heading: 1.57 }, { x: 0.05, z: 0.45, heading: -1.57 },
    { x: 0.75, z: 0.1, heading: 1.2 }, { x: 0.45, z: 0.85, heading: -2.4 },
  ],
};

/**
 * Where farmers work in a dome, in tiles from its centre; `heading` as in Unit. Planting beds lie between
 * the two rows and along the glass, the aisle runs along z, and the door is on the +z side.
 */
export const FARM_SLOTS = [
  { x: -0.45, z: -0.95, heading: -1.57 }, { x: 0.45, z: -0.95, heading: 1.57 },
  { x: -0.45, z: 0, heading: -1.57 }, { x: 0.45, z: 0, heading: 1.57 },
  { x: -0.45, z: 0.95, heading: -1.57 }, { x: 0.45, z: 0.95, heading: 1.57 },
];

export interface EnemyDef {
  name: string; hp: number; speed: number; radius: number;
  /** Damage multiplier against buildings. */
  siege: number; weapon: Weapon; firstWave: number;
}
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  husk: { name: 'Husk', hp: 75, speed: 1.9, radius: 0.32, siege: 1, weapon: { damage: 8, range: 0.7, cooldown: 1 }, firstWave: 1 },
  stalker: { name: 'Stalker', hp: 85, speed: 3.8, radius: 0.4, siege: 0.5, weapon: { damage: 14, range: 0.8, cooldown: 0.8 }, firstWave: 3 },
  breaker: { name: 'Breaker', hp: 1200, speed: 1.2, radius: 0.9, siege: 3, weapon: { damage: 32, range: 1.2, cooldown: 2 }, firstWave: 5 },
};

export const NODES: Record<NodeKind, { name: string; yields: ResourceKind; amount: number; radius: number }> = {
  pine: { name: 'Frozen Pine', yields: 'wood', amount: 100, radius: 0.4 },
  coalSeam: { name: 'Coal Seam', yields: 'coal', amount: 700, radius: 0.8 },
  wreck: { name: 'Crashed Hauler', yields: 'steel', amount: 500, radius: 0.9 },
  cache: { name: 'Supply Cache', yields: 'food', amount: 150, radius: 0.5 },
  // Never gives out, and nothing comes of it without a Mine on top.
  ironVein: { name: 'Iron Vein', yields: 'steel', amount: 1, radius: 1 },
};

/**
 * Barriers scorch whatever strikes them, down to `burnFloor` of its health: a wall softens an attack but
 * only defenders finish it. They heal once unharmed for `rechargeDelay` seconds.
 */
export const BARRIER = { burn: 2, burnFloor: 0.35, rechargePerSecond: 20, rechargeDelay: 5 };

/** Eaten in the mild days; more in winter. */
export const FOOD_PER_PERSON_PER_DAY = 8;
/**
 * Seams run out, but from the second age on a Storehouse within `reach` of one goes down after the rest: it then never gives out.
 * Below `dregs` of what it held, such a seam is dug at `pace` for the age. Steel for good comes from a Mine instead.
 */
export const DEEP_DIGGING = { reach: 6, dregs: 0.15, pace: { 1: 0, 2: 0.55, 3: 0.7, 4: 0.85, 5: 1 } as Record<Tier, number> };

/** Steel each miner brings up, by age. Slower than stripping a wreck close by, but there is no carrying and no end to it. */
/** Before winches, with them, and with borers. */
export const MINE = { steelPerSecond: [0.55, 0.73, 0.91] as const };

/** The Mine on a vein, finished or not. */
export const mineOn = ({ buildings }: Readonly<GameState>, vein: Vec2) =>
  [...buildings.values()].find((b) => b.kind === 'mine' && b.tx + BUILDINGS.mine.size / 2 === vein.x && b.ty + BUILDINGS.mine.size / 2 === vein.z);

export const GATHER = { carry: 15, perSecond: 1.7, farmFoodPerSecond: 0.55, repairHpPerSecond: 12 };
/** Extra workers on one site add this fraction of a builder each. */
export const EXTRA_BUILDER = 0.6;
export const DEMOLISH_REFUND = 0.5;

/** Heat bonuses count from the first age, not from the one before. `studies` are finished researches, and any one of the `deeds` will do. */
export const TIERS: Record<NextTier, { name: string; brings: string; cost: Cost; time: number; coreRadiusBonus: number; coreHeatBonus: number; studies: number; deeds: Partial<Record<DeedKind, number>> }> = {
  2: { name: 'Furnace Age', brings: 'A working town, with forges for machines and finer weapons.', cost: { food: 200, wood: 200, steel: 120 }, time: 40, coreRadiusBonus: 3, coreHeatBonus: 6, studies: 0, deeds: { people: 9, searched: 3 } },
  3: { name: 'Lantern Age', brings: 'A place worth living in: lit streets, gardens and warm glass.', cost: { food: 350, wood: 400, steel: 120 }, time: 50, coreRadiusBonus: 4, coreHeatBonus: 10, studies: 5, deeds: { winters: 1, people: 18, searched: 4, burrows: 1 } },
  4: { name: 'Fusion Age', brings: 'White plate and clean fire. The Great Hearth can be begun.', cost: { food: 500, coal: 400, steel: 700 }, time: 60, coreRadiusBonus: 6, coreHeatBonus: 14, studies: 13, deeds: { winters: 3, people: 45, towers: 2, burrows: 4 } },
  5: { name: 'Aurora Age', brings: 'Light in the sky. The Great Hearth can be finished.', cost: { food: 1200, wood: 1200, coal: 1200, steel: 1800 }, time: 80, coreRadiusBonus: 7, coreHeatBonus: 17, studies: 21, deeds: { winters: 5, towers: 8, king: 1 } },
};

export const POWERS: Record<PowerKind, { name: string; description: string; hotkey: string; cooldown: number; duration: number; tier: Tier; targeted: boolean }> = {
  overdrive: { name: 'Overdrive', description: 'All heat sources burn 50% hotter for 20s at triple the coal.', hotkey: 'Z', cooldown: 100, duration: 20, tier: 1, targeted: false },
  flare: { name: 'Orbital Flare', description: 'Call down a spear of sunlight. Annihilates everything frozen in radius 5.', hotkey: 'X', cooldown: 150, duration: 0, tier: 2, targeted: true },
};
export const OVERDRIVE = { heatMultiplier: 1.5, coalMultiplier: 3 };
export const FLARE = { radius: 5, damage: 320 };

export interface ResearchDef {
  line: ResearchLine;
  name: string;
  /** What it does, in numbers. */
  description: string;
  /** What will look different. */
  look: string;
  /** Paid when somebody sits down to begin. */
  cost: Cost;
  /** Seconds of an ordinary person's study. */
  work: number;
  tier: Tier;
  needs?: ResearchKind;
  /** A hold has one or the other, for good. */
  instead?: ResearchKind;
  /** Cannot be thought of at home: the plans lie in places like this. Always an extra, never needed for an age. */
  plans?: 'mast' | 'den';
}
export const RESEARCH_LINES: Record<ResearchLine, { name: string }> = { homes: { name: 'Homes' }, heat: { name: 'Heat' }, streets: { name: 'Streets and parks' }, domes: { name: 'Domes' }, digging: { name: 'Digging and hauling' }, mines: { name: 'Mines' }, care: { name: 'Care' }, arms: { name: 'Armour' }, guns: { name: 'Guns' }, walls: { name: 'Walls' } };
/** Applies to the whole hold at once, with nothing to upgrade building by building. */
export const RESEARCH: Record<ResearchKind, ResearchDef> = {
  stoves: { line: 'homes', name: 'Iron stoves', description: 'Habitats stay liveable in 10° more cold.', look: 'A tall iron flue on every home', cost: { wood: 120 }, work: 150, tier: 1 },
  insulation: { line: 'homes', name: 'Thick walls', description: 'Habitats stay liveable in another 12° of cold.', look: 'Banked turf and timber around every home', cost: { wood: 260, steel: 60 }, work: 400, tier: 2, needs: 'stoves' },
  nightStoves: { line: 'homes', name: 'Night stoves', description: 'A home that loses its heat stays warm for one night, and banks up again by day.', look: 'A brick stove against every home, red while they live on it', cost: { wood: 160, coal: 140 }, work: 420, tier: 2, needs: 'stoves' },
  tallPylons: { line: 'heat', name: 'Taller pylons', description: 'Heat Pylons reach 2 tiles further, for the same coal.', look: 'A second crown of coils on every pylon', cost: { wood: 110, coal: 40 }, work: 170, tier: 1 },
  bankedFires: { line: 'heat', name: 'Banked fires', description: 'Every fire burns a fifth less coal.', look: 'Brick fire-boxes around the foot of every pylon', cost: { wood: 80, steel: 140 }, work: 420, tier: 2, needs: 'tallPylons' },
  steelPicks: { line: 'digging', name: 'Steel tools', description: 'Everyone chops, digs, mines and salvages 20% faster.', look: 'Bright steel heads on every tool', cost: { wood: 70, steel: 25 }, work: 160, tier: 1 },
  sledges: { line: 'digging', name: 'Sledges', description: 'Everyone brings home half as much again each trip.', look: 'Sledges behind people hauling a load', cost: { wood: 220, steel: 80 }, work: 400, tier: 2, needs: 'steelPicks' },
  longBarrels: { line: 'guns', name: 'Long barrels', description: 'Autocannons reach 1.5 tiles further.', look: 'Longer barrels on every Autocannon', cost: { wood: 60, steel: 45 }, work: 170, tier: 1 },
  blastShells: { line: 'guns', name: 'Blast shells', description: 'Autocannon shots burst, and hurt everything within 1.2 tiles. Best against packs.', look: 'Wide black muzzles', cost: { steel: 200, coal: 120 }, work: 430, tier: 2, needs: 'longBarrels', instead: 'piercingBolts' },
  piercingBolts: { line: 'guns', name: 'Piercing bolts', description: 'Autocannon shots hit 25% harder and go on through everything in line. Best against big ones.', look: 'Slim barrels between glowing rails', cost: { steel: 200, coal: 120 }, work: 430, tier: 2, needs: 'longBarrels', instead: 'blastShells' },
  searchlights: { line: 'guns', name: 'Searchlights', description: 'Trees hide nobody within 14 tiles of an Autocannon, and it reaches 1 tile further.', look: 'A lamp on every Autocannon, sweeping the snow', cost: { wood: 80, steel: 160, coal: 120 }, work: 640, tier: 3, needs: 'longBarrels' },
  stoneWalls: { line: 'walls', name: 'Stone walls', description: 'Walls and gates take over twice as much before they fall.', look: 'Every palisade rebuilt in stone and iron', cost: { wood: 200, steel: 120 }, work: 400, tier: 2 },
  platedWalls: { line: 'walls', name: 'Plated walls', description: 'Walls and gates take twice as much again. Made for great raids.', look: 'Lit steel plate along every wall', cost: { steel: 420, coal: 200 }, work: 1000, tier: 4, needs: 'stoneWalls' },
  braces: { line: 'walls', name: 'Timber braces', description: 'Breakers do half the harm to walls and gates, and everything else a fifth less.', look: 'Heavy struts behind every wall', cost: { wood: 380, steel: 80 }, work: 640, tier: 3, needs: 'stoneWalls' },
  hotWalls: { line: 'walls', name: 'Heated faces', description: 'Walls and gates burn whoever claws at them, down to half their health, and keep guards on top warm. Each burn takes a little coal; they go cold before the fires would.', look: 'Glowing grilles along every wall', cost: { steel: 380, coal: 320 }, work: 1050, tier: 4, needs: 'stoneWalls' },
  kitchens: { line: 'homes', name: 'Proper kitchens', description: 'Nothing is wasted: everyone eats a fifth less.', look: 'A baking oven by every home', cost: { wood: 300, steel: 180 }, work: 700, tier: 3, needs: 'insulation' },
  steamMains: { line: 'heat', name: 'Steam mains', description: 'Roads that touch warm ground carry warmth up to 12 tiles on, and a little to either side. No extra coal.', look: 'Brass hatches in the roads, breathing steam', cost: { steel: 220, coal: 180 }, work: 680, tier: 3, needs: 'cobbles' },
  stormglass: { line: 'heat', name: 'Storm rings', description: 'Blizzards bring only half the cold.', look: 'A ribbon of light around every pylon', cost: { steel: 700, coal: 500 }, work: 1700, tier: 5, needs: 'bankedFires', plans: 'mast' },
  cobbles: { line: 'streets', name: 'Cobbled roads', description: 'People walk 40% faster on roads. Parks and trees give a third more comfort.', look: 'Stone roads, and a fountain in every park', cost: { wood: 160, steel: 60 }, work: 360, tier: 2 },
  lamplight: { line: 'streets', name: 'Lamplit streets', description: '50% faster on roads. Half as much comfort again as at the start.', look: 'Pale flags with lamps let in, and paper lanterns', cost: { wood: 320, coal: 160 }, work: 650, tier: 3, needs: 'cobbles' },
  causeways: { line: 'streets', name: 'Heated causeways', description: '60% faster on roads, which keep themselves clear of snow. Parks bloom.', look: 'Dark slabs with warmth in the seams', cost: { steel: 420, coal: 300 }, work: 1100, tier: 4, needs: 'lamplight' },
  skyways: { line: 'streets', name: 'Shining ways', description: '70% faster on roads. Nearly twice the comfort of the first parks.', look: 'Pearl roads, and northern lights over the parks', cost: { steel: 700, coal: 400 }, work: 1600, tier: 5, needs: 'causeways' },
  growLamps: { line: 'domes', name: 'Grow lamps', description: 'Every dome gives a fifth more food.', look: 'Rose-coloured lamps over the beds', cost: { wood: 120, steel: 120 }, work: 400, tier: 2 },
  doubleGlass: { line: 'domes', name: 'Double glass', description: 'Deep Winter takes nothing from the harvest any more.', look: 'A second set of ribs around every dome', cost: { wood: 200, steel: 260 }, work: 700, tier: 3, needs: 'growLamps' },
  synthesis: { line: 'domes', name: 'Pressed wood', description: 'Every Arboretum becomes a Synthesiser, and turns spare food and coal into wood.', look: 'A press and a glowing vat under the glass', cost: { steel: 450, coal: 200 }, work: 1050, tier: 4, needs: 'doubleGlass' },
  winches: { line: 'mines', name: 'Steam winches', description: 'Mines bring up a third more steel.', look: 'A boiler beside every winch house', cost: { wood: 140, coal: 120 }, work: 340, tier: 2 },
  borers: { line: 'mines', name: 'Deep borers', description: 'Mines bring up another quarter more steel.', look: 'A lit drill in the head of every mine', cost: { steel: 480, coal: 260 }, work: 1000, tier: 4, needs: 'winches' },
  furCoats: { line: 'care', name: 'Fur-lined coats', description: 'Everyone loses warmth a third more slowly out in the cold.', look: 'Pale fur at every collar', cost: { wood: 60, food: 90 }, work: 160, tier: 1 },
  dressings: { line: 'care', name: 'Field dressings', description: 'The badly hurt hold on half as long again, and are back on their feet in half the time.', look: 'A white satchel at everyone’s hip', cost: { food: 250, wood: 150 }, work: 650, tier: 3, needs: 'furCoats' },
  nursing: { line: 'care', name: 'Nursing', description: 'You can build a Sickbay: four beds where the ill and badly hurt mend twice as fast, away from everybody else.', look: 'A white house with a lamp over the door', cost: { wood: 100, food: 120 }, work: 380, tier: 2, needs: 'furCoats' },
  breastplates: { line: 'arms', name: 'Breastplates', description: 'Riflemen and pyros take a fifth less harm.', look: 'Bright steel on every chest', cost: { steel: 190, coal: 60 }, work: 400, tier: 2 },
  heavyWalkers: { line: 'arms', name: 'Heavy Walkers', description: 'Warden Walkers hit a quarter harder and take a third less harm.', look: 'Thick shoulder plates and a wider cannon', cost: { steel: 600, coal: 240 }, work: 1100, tier: 4, needs: 'breastplates', plans: 'den' },
};
/** By how much. */
const GAINS = { stoves: 10, insulation: 12, pylonReach: 2, thrift: 0.8, tools: 1.2, sledge: 1.5, barrel: 1.5, blast: 1.2, bolt: 1.25, thriftyMeals: 0.8, lamps: 1.2, fur: 0.67, holdOn: 1.5, quickCare: 0.5, plate: 0.8, heavyPlate: 0.67, heavyHand: 1.25, calm: 0.5, lamp: 1, brace: 0.8, braceBreaker: 0.5 };

type Learned = { readonly research: Pick<GameState['research'], 'steps'> };
export const knows = ({ research }: Learned, kind: ResearchKind) => (research.steps[kind] ?? 0) >= 1;
/** °C on a home's floor below which nobody can live in it. */
export const homeComfort = (state: Learned) => CLIMATE.comfort - (knows(state, 'stoves') ? GAINS.stoves : 0) - (knows(state, 'insulation') ? GAINS.insulation : 0);
/** Heat radius without what the age adds to the Core. */
export const heatRadius = (state: Learned, kind: BuildingKind) => (BUILDINGS[kind].heat?.radius ?? 0) + (kind === 'pylon' && knows(state, 'tallPylons') ? GAINS.pylonReach : 0);
export const coalPerSecond = (state: Learned, kind: BuildingKind) => (BUILDINGS[kind].heat?.coalPerSecond ?? 0) * (knows(state, 'bankedFires') ? GAINS.thrift : 1);
/** Multiplies whatever is chopped, dug, mined or salvaged. */
export const toolFactor = (state: Learned) => (knows(state, 'steelPicks') ? GAINS.tools : 1);
export const carryLimit = (state: Learned) => GATHER.carry * (knows(state, 'sledges') ? GAINS.sledge : 1);
export function gunOf(state: Learned, kind: BuildingKind): Weapon | undefined {
  const { weapon } = BUILDINGS[kind];
  if (!weapon) return undefined;
  const range = weapon.range + (knows(state, 'longBarrels') ? GAINS.barrel : 0) + (knows(state, 'searchlights') ? GAINS.lamp : 0);
  if (knows(state, 'blastShells')) return { ...weapon, range, splash: GAINS.blast };
  return knows(state, 'piercingBolts') ? { ...weapon, range, damage: weapon.damage * GAINS.bolt, pierces: true } : { ...weapon, range };
}

/** How far streets, parks and trees have come: an index into PAVING and COMFORT. */
export const streetGrade = (state: Learned): Tier => (knows(state, 'skyways') ? 5 : knows(state, 'causeways') ? 4 : knows(state, 'lamplight') ? 3 : knows(state, 'cobbles') ? 2 : 1);
/** Per miner, before tools. */
export const steelPerSecond = (state: Learned) => MINE.steelPerSecond[knows(state, 'borers') ? 2 : knows(state, 'winches') ? 1 : 0] * toolFactor(state);
export const mealSize = (state: Learned) => FOOD_PER_PERSON_PER_DAY * (knows(state, 'kitchens') ? GAINS.thriftyMeals : 1);
/** Share of the harvest left when `dark` of it is lost to the season. */
export const harvest = (state: Learned, dark: number) => (knows(state, 'growLamps') ? GAINS.lamps : 1) * (knows(state, 'doubleGlass') ? 1 : 1 - dark);
/** Share of the cold that gets through a coat. */
export const coatChill = (state: Learned) => (knows(state, 'furCoats') ? GAINS.fur : 1);
/** Seconds the badly hurt have, and how long it takes to get them up. */
export const lastsDowned = (state: Learned) => DOWNED.seconds * (knows(state, 'dressings') ? GAINS.holdOn : 1);
export const tendTime = (state: Learned) => DOWNED.tendTime * (knows(state, 'dressings') ? GAINS.quickCare : 1);
/** Share of a blow that gets through what somebody wears. */
export const armourOf = (state: Learned, kind: UnitKind) => (kind === 'walker' ? (knows(state, 'heavyWalkers') ? GAINS.heavyPlate : 1) : climbsWalls(kind) && knows(state, 'breastplates') ? GAINS.plate : 1);
export const strikeOf = (state: Learned, kind: UnitKind) => (kind === 'walker' && knows(state, 'heavyWalkers') ? GAINS.heavyHand : 1);
/** Share of a blizzard that is felt. */
export const stormShare = (state: Learned) => (knows(state, 'stormglass') ? GAINS.calm : 1);
/** Share of a blow that a wall feels. */
export const braceShare = (state: Learned, by: EnemyKind) => (!knows(state, 'braces') ? 1 : by === 'breaker' ? GAINS.braceBreaker : GAINS.brace);
/** Seconds a home stays warm on a full stove, and how long it takes to bank it up again. */
export const NIGHT_STOVES = { lasts: 75, refill: 90 };
/**
 * Roads take on warmth from ground that fires have made at least `from` degrees warmer, up to `most`, and lose it evenly over
 * `reach` tiles. `beside` is the share of it on the road itself and 1 and 2 tiles off.
 */
export const STEAM_MAINS = { from: 14, most: 34, reach: 12, beside: [1, 0.75, 0.4] };
/** In a Sickbay people mend so many times faster. The badly hurt go there below `from` of their health and leave at `until`. */
export const SICKBAY = { mends: 2, from: 0.55, until: 0.95 };
/** Every blow burns a `share` of the raider's own health, down to `burnFloor` of it, and takes `coal`, for as long as there is more than `reserve` in stock. */
export const HOT_WALLS = { share: 0.04, burnFloor: 0.5, coal: 0.3, reserve: 80 };
export const areWallsHot = (state: Learned & Pick<GameState, 'stock' | 'coalBurn'>) => knows(state, 'hotWalls') && state.coalBurn > 0 && state.stock.coal > HOT_WALLS.reserve;
/** How far around each gun trees are no cover. */
export const SEARCHLIGHT = 14;

/** What walls are made of: 0 timber, 1 stone, 2 plate. */
export const wallGrade = (state: Learned) => (knows(state, 'platedWalls') ? 2 : knows(state, 'stoneWalls') ? 1 : 0);
const WALL_STRENGTH = [1, 2.3, 4.6];
export const WALL_MADE_OF = ['Sharpened timber', 'Stone and iron', 'Steel plate on stone'];
/** Up on a wall people shoot `reach` tiles further and take this share of a stalker's blows, but lose `fall` health if it goes down under them. */
export const WALL_TOP = { reach: 2.5, cover: 0.5, fall: 25 };
/** Walkers are far too heavy, and the unarmed have no business up there. */
export const climbsWalls = (kind: UnitKind) => kind === 'rifleman' || kind === 'pyro';
export const isWall = (kind: BuildingKind) => kind === 'wall' || kind === 'gate';
/** Whether people can walk through it while raiders cannot. */
export const letsThrough = (kind: BuildingKind) => kind === 'barrier' || kind === 'gate';
export const buildingHp = (state: Learned, kind: BuildingKind) => BUILDINGS[kind].hp * (isWall(kind) ? WALL_STRENGTH[wallGrade(state)] : 1);

/** What has to come first before anything of a kind can be built, or null. */
export function buildLock(state: Learned & Pick<GameState, 'tier'>, kind: BuildingKind): string | null {
  const { tier, study } = BUILDINGS[kind];
  if (tier > state.tier) return `Requires the ${TIERS[tier as NextTier].name}`;
  return study && !knows(state, study) ? `Study ${RESEARCH[study].name} first` : null;
}

/** Why a step cannot be lined up now, or null. */
export function researchRefusal({ research: { steps, queue }, tier, sites }: Pick<Readonly<GameState>, 'research' | 'tier' | 'sites'>, kind: ResearchKind): string | null {
  const { needs, instead, tier: age, plans } = RESEARCH[kind];
  if ((steps[kind] ?? 0) >= 1) return 'Already known';
  if (instead && ((steps[instead] ?? 0) >= 1 || queue.includes(instead))) return `This hold chose ${RESEARCH[instead].name}`;
  if (age > tier) return `Requires the ${TIERS[age as NextTier].name}`;
  if (plans && ![...sites.values()].some((site) => site.kind === plans && site.progress >= 1)) return `The plans lie in a ${SITES[plans].name.toLowerCase()}, out in the wilds`;
  if (needs && (steps[needs] ?? 0) < 1 && !queue.includes(needs)) return `Needs ${RESEARCH[needs].name}`;
  return null;
}
/** What is wanting before a step can begin. Never touches what the player asked to keep in hand. */
export const researchShort = ({ research, stock, targets }: Pick<Readonly<GameState>, 'research' | 'stock' | 'targets'>, kind: ResearchKind): ResourceKind[] =>
  (research.steps[kind] !== undefined ? [] : (Object.entries(RESEARCH[kind].cost) as [ResourceKind, number][]).filter(([k, n]) => stock[k] - n < (targets[k] ?? 0)).map(([k]) => k));
