/**
 * The contract between the simulation, renderer and UI.
 * Coordinates: 1 tile = 1 world unit. Tile (tx,ty) covers world x in [tx,tx+1), z in [ty,ty+1).
 * The map spans 0..MAP_SIZE on both axes; gameplay is flat at y = 0.
 */
export type ResourceKind = 'food' | 'wood' | 'coal' | 'steel';
export type Stockpile = Record<ResourceKind, number>;
export type Cost = Partial<Stockpile>;

export type BuildingKind =
  | 'core' | 'habitat' | 'depot' | 'greenhouse' | 'pylon'
  | 'barracks' | 'workshop' | 'turret' | 'barrier';
export type UnitKind = 'worker' | 'rifleman' | 'pyro' | 'walker';
export type EnemyKind = 'husk' | 'stalker' | 'breaker';
export type NodeKind = 'pine' | 'coalSeam' | 'wreck' | 'cache';
export type PowerKind = 'overdrive' | 'flare';
export type Tier = 1 | 2 | 3;

export interface Vec2 { x: number; z: number }

export type UnitActivity =
  | 'idle' | 'moving' | 'gathering' | 'hauling' | 'building' | 'farming'
  | 'attacking' | 'warming'; // warming = worker has auto-retreated to a warm spot

export interface Unit {
  id: number;
  kind: UnitKind;
  x: number; z: number;
  /** Position at the previous tick, for render interpolation. */
  prevX: number; prevZ: number;
  /** Radians. 0 faces +z, i.e. direction = (sin(heading), cos(heading)). */
  heading: number;
  hp: number;
  /** 0 (frozen) .. 100 (toasty). At 0 the unit loses hp. */
  warmth: number;
  activity: UnitActivity;
  carrying: { kind: ResourceKind; amount: number } | null;
  /** Entity being attacked / gathered / built, if any. */
  targetId: number | null;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number; z: number;
  prevX: number; prevZ: number;
  heading: number;
  hp: number;
  attacking: boolean;
}

export interface Building {
  id: number;
  kind: BuildingKind;
  /** Top-left tile of the footprint. */
  tx: number; ty: number;
  hp: number;
  /** 0..1; buildings function only at 1. */
  progress: number;
  /** Finished, heated (if it needs heat) and fuelled (if it burns coal). Drives lit/unlit visuals. */
  operational: boolean;
  /** Turret aim; same convention as Unit.heading. */
  heading: number;
  queue: UnitKind[];
  /** 0..1 progress of queue[0]. */
  trainProgress: number;
  rally: Vec2 | null;
  /** Greenhouse workers currently tending. */
  workerIds: number[];
}

export interface ResourceNode {
  id: number;
  kind: NodeKind;
  x: number; z: number;
  amount: number;
  maxAmount: number;
}

export interface WaveInfo {
  /** Number of the next (or, while `active`, current) wave, starting at 1. */
  number: number;
  active: boolean;
  /** Seconds until the next wave spawns. */
  timeUntil: number;
  /** World positions where the next/current wave arrives. Known in advance so the UI can warn. */
  entries: Vec2[];
  enemiesRemaining: number;
}

export interface Weather {
  /** 0..1 position in the day: 0 = dawn, NIGHT_START..1 = night. */
  timeOfDay: number;
  /** 1-based. */
  day: number;
  isNight: boolean;
  /** 0 calm .. 1 full blizzard, smoothly ramped. */
  storm: number;
  /** Seconds until the next blizzard begins; 0 while one rages. */
  timeUntilStorm: number;
  /** Outside air temperature in °C. */
  ambient: number;
}

export interface PowerState { cooldown: number; active: number }

export interface GameState {
  time: number;
  status: 'playing' | 'won' | 'lost';
  tier: Tier;
  /** 0..1 while the core is upgrading, else null. */
  tierProgress: number | null;
  stock: Stockpile;
  population: number;
  populationCap: number;
  /** Net coal burn per second at present. */
  coalBurn: number;
  units: Map<number, Unit>;
  enemies: Map<number, Enemy>;
  buildings: Map<number, Building>;
  nodes: Map<number, ResourceNode>;
  /** °C added above ambient per tile, row-major [ty * MAP_SIZE + tx]. Temperature = ambient + heat. */
  heat: Float32Array;
  /** Increments whenever `heat` changes, so the renderer can re-upload lazily. */
  heatVersion: number;
  weather: Weather;
  wave: WaveInfo;
  powers: Record<PowerKind, PowerState>;
  kills: number;
  lost: number;
}

export type Command =
  | { type: 'move'; unitIds: number[]; x: number; z: number; attackMove?: boolean }
  /** Context order on an entity: gather a node, build/repair/farm a building, or attack an enemy. */
  | { type: 'interact'; unitIds: number[]; targetId: number }
  | { type: 'stop'; unitIds: number[] }
  | { type: 'build'; kind: BuildingKind; tx: number; ty: number; workerIds: number[] }
  | { type: 'demolish'; buildingId: number }
  | { type: 'train'; buildingId: number; unit: UnitKind }
  | { type: 'cancelTrain'; buildingId: number }
  | { type: 'rally'; buildingId: number; x: number; z: number }
  | { type: 'upgradeTier' }
  | { type: 'power'; power: PowerKind; x: number; z: number };

/** `reason` is short player-facing text, e.g. "Not enough steel". */
export type CommandResult = { ok: true } | { ok: false; reason: string };

export type GameEvent =
  | { type: 'shot'; from: Vec2; to: Vec2; shooter: UnitKind | 'turret'; }
  | { type: 'melee'; at: Vec2 }
  | { type: 'death'; entity: UnitKind | EnemyKind; at: Vec2 }
  | { type: 'buildingPlaced' | 'buildingComplete' | 'buildingDestroyed'; kind: BuildingKind; at: Vec2 }
  | { type: 'trained'; unit: UnitKind; at: Vec2 }
  | { type: 'waveIncoming'; number: number; entries: Vec2[] }
  | { type: 'waveCleared'; number: number }
  | { type: 'stormWarning' | 'stormStart' | 'stormEnd' }
  | { type: 'nightfall' | 'dawn'; day: number }
  | { type: 'underAttack'; at: Vec2 }
  | { type: 'freezing'; unitId: number; at: Vec2 }
  | { type: 'outOfCoal' }
  | { type: 'tierUp'; tier: Tier }
  | { type: 'power'; power: PowerKind; at: Vec2 }
  | { type: 'gameOver'; won: boolean };

/** What the renderer and UI may see of the simulation. State is read-only outside src/sim. */
export interface GamePort {
  readonly state: Readonly<GameState>;
  dispatch(command: Command): CommandResult;
  /** Placement legality only (terrain, overlap, map bounds, tier); affordability is reported by dispatch. */
  canPlace(kind: BuildingKind, tx: number, ty: number): CommandResult;
}
