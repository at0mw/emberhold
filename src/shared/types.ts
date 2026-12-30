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
  | 'barracks' | 'workshop' | 'turret' | 'barrier' | 'park' | 'tree' | 'hearth' | 'arboretum' | 'mine' | 'study' | 'wall' | 'gate' | 'sickbay';
/** What a person currently is or carries. Outfits change; the person (and unit id) stays the same. */
export type Outfit = 'worker' | 'rifleman' | 'pyro' | 'walker';
export type UnitKind = Outfit | 'child';
export type EnemyKind = 'husk' | 'stalker' | 'breaker';
export type NodeKind = 'pine' | 'coalSeam' | 'wreck' | 'cache' | 'ironVein';
export type PowerKind = 'overdrive' | 'flare';
/** The five ages: Ember, Furnace, Lantern, Fusion and Aurora. */
export type Tier = 1 | 2 | 3 | 4 | 5;
/** Those there are to advance to. */
export type NextTier = Exclude<Tier, 1>;
/** Only losing the hold ends a game. peaceful: no raids; packs in the wilds still sleep there. */
export type GameMode = 'endless' | 'peaceful';
export type SeasonKind = 'mild' | 'cold' | 'deepWinter';
/**
 * Reaching one is a celebration and never ends the game.
 * winter: the first Deep Winter survived. thriving: a hold that looks after itself, see THRIVING.
 * deep: whatever sends the raiders, faced and beaten, see DEEP. There is no such thing in peaceful holds.
 */
export type GoalKind = 'winter' | 'thriving' | 'hearth' | 'spring' | 'deep';

/** Honours kept across holds, see ACHIEVEMENTS. */
export type AchievementKind =
  | 'firstLight' | 'winter' | 'forty' | 'longDark' | 'relit' | 'wedding' | 'fullHouse' | 'cameOfAge' | 'unharmed' | 'thriving' | 'master'
  | 'park' | 'snug' | 'hearth' | 'aurora' | 'scholars' | 'shelters' | 'masts' | 'broughtHome' | 'spring' | 'forest' | 'noAxe'
  | 'greatRaid' | 'champion' | 'fromWall' | 'putBack' | 'collapse' | 'king' | 'fireWinter' | 'fireForty' | 'fireHearth';
/** When this hold did it, and who, if it was anyone in particular. */
export interface Achieved { day: number; names: string[] }
/** What achievements need to know that nothing else keeps. */
export interface Deeds {
  /** Trees planted by hand. */
  planted: number;
  /** Day on which a tree was last felled. */
  felledOn: number;
  /** How many had ever died when the last great raid began; null once its outcome is known. */
  greatRaid: number | null;
  /** Loaded from before there were achievements, and not looked over yet. */
  fromBefore: boolean;
}

/** Steps of research, see RESEARCH. */
export type ResearchKind =
  | 'stoves' | 'insulation' | 'tallPylons' | 'bankedFires' | 'steelPicks' | 'sledges' | 'longBarrels' | 'blastShells' | 'piercingBolts' | 'stoneWalls' | 'platedWalls'
  | 'kitchens' | 'stormglass' | 'winches' | 'borers' | 'growLamps' | 'doubleGlass' | 'synthesis' | 'cobbles' | 'lamplight' | 'causeways' | 'skyways' | 'breastplates' | 'heavyWalkers' | 'furCoats' | 'dressings'
  | 'nightStoves' | 'steamMains' | 'nursing' | 'braces' | 'hotWalls' | 'searchlights';
export type ResearchLine = 'homes' | 'heat' | 'streets' | 'domes' | 'digging' | 'mines' | 'guns' | 'walls' | 'arms' | 'care';
export interface ResearchState {
  /** 0..1 for every step begun, which is to say paid for; at 1 it is known for good. */
  steps: Partial<Record<ResearchKind, number>>;
  /** What to study, the first of them now. */
  queue: ResearchKind[];
}

export interface Vec2 { x: number; z: number }

/** Kinds of work villagers find for themselves. */
export type JobKind = ResourceKind | 'building' | 'study';
/** 1 is done first, 4 last, 0 never. */
export type Priority = 0 | 1 | 2 | 3 | 4;

export type Sex = 'female' | 'male';
export type SkillKind = 'labour' | 'building' | 'farming' | 'shooting' | 'learning';
export type TraitKind =
  | 'hardy' | 'frail' | 'thickBlooded' | 'coldSensitive' | 'swift' | 'greenThumb' | 'deadeye'
  | 'tireless' | 'cheerful' | 'gloomy' | 'brave' | 'quickLearner';

/** Indices are into the palettes in config.APPEARANCE; `hairStyle` is 0..HAIR_STYLES-1. */
export interface Appearance { skin: number; hair: number; hairStyle: number; coat: number }

export interface Person {
  first: string;
  last: string;
  sex: Sex;
  look: Appearance;
  /** One sentence of past, e.g. "Kept the lights on at a polar relay for nine winters." */
  story: string;
  /** 0..10, fractional; grows with practice. */
  skills: Record<SkillKind, number>;
  traits: TraitKind[];
  /** 0..100. Scales work and combat, see MORALE. */
  morale: number;
  /** Short first-person reasons for the current morale, strongest first, at most 4. */
  thoughts: { text: string; effect: number }[];
  /** Unit id. Only adults who arrived in the hold pair up; people raised here never do. */
  partnerId: number | null;
  parentIds: number[];
  /** Habitat this person lives in. */
  homeId: number | null;
  /** 0..1 for a child growing up; 1 for adults. */
  growth: number;
  kills: number;
  /** Day they joined the hold or were born. */
  since: number;
  /** Years; see LIFE. Children are aged by `growth` until they come of age. Stands still when ageing is off. */
  age: number;
}

/** Someone who could join: a founder to pick, or a passenger in orbit. */
export interface Candidate { id: number; person: Person }

export interface Fallen { id: number; person: Person; outfit: UnitKind; day: number; cause: 'frozen' | 'killed' | 'sickness' | 'age' }

export type UnitActivity =
  | 'idle' | 'moving' | 'gathering' | 'hauling' | 'building' | 'farming'
  | 'attacking'
  | 'warming' // auto-retreated to a warm spot
  | 'resting' // at home
  | 'arming' // changing outfit at a building
  | 'tending' // reviving a downed person
  | 'playing' // children
  | 'collapsed' // passed out in the warm for want of sleep
  | 'downed';

export interface Unit {
  id: number;
  kind: UnitKind;
  person: Person;
  /** Habitat they are inside, standing or lying at a HOME_SLOTS position, else null. */
  insideId: number | null;
  /** Seconds left to be saved while downed, else null. */
  downed: number | null;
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
  /** What they do when nobody has told them otherwise. Riflemen and pyros follow them by day, see `guard`. */
  priorities: Record<JobKind, Priority>;
  /** The job they have found for themselves, or null while idle or following an order from the player. */
  job: JobKind | null;
  /** Told to stay where they are, so not looking for work: after a move or stop order, or an errand in the wilds. */
  waiting: boolean;
  /**
   * Armed people. `post` is where they stand at night and whenever they are on duty: the last place the player sent
   * them, or null for near the Core. `always`: on duty by day too, and never off working. Walkers always are.
   */
  guard: { post: Vec2 | null; always: boolean };
  /** The stretch of wall they are standing on top of, if any. */
  onWall: number | null;
  /** 0..1 while ill, 1 being the worst; null when well. The sick work slowly and get better by resting somewhere warm. */
  sick: number | null;
  /** 100 (well rested) .. 0, when they pass out; see REST. */
  rest: number;
  /** In bed for want of sleep, or on the way there, whatever the hour. */
  asleep: boolean;
}

export interface Enemy {
  /** 1..0 while climbing out of a burrow, when it cannot move or strike but can be hurt; 0 from then on. */
  emerging: number;
  /** Asleep in the wilds until someone comes near or hurts it. Not part of any wave. */
  dormant: boolean;
  id: number;
  kind: EnemyKind;
  x: number; z: number;
  prevX: number; prevZ: number;
  heading: number;
  hp: number;
  attacking: boolean;
  /** Tougher raiders, sent instead of ever more of them: 1 scarred, 2 a champion. 3 is the Hollow King alone. See RANKS. */
  rank: 0 | 1 | 2 | 3;
  /** On its way back to a burrow, for good: with something of the hold's in its arms, or because the sun is up. */
  leaving: boolean;
  loot?: { kind: ResourceKind; amount: number } | null;
}
/** Dropped by a thief that was brought down. A villager fetches it, unless the snow covers it first. */
export interface Load { id: number; x: number; z: number; kind: ResourceKind; amount: number; until: number }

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
  /** People changing outfit here, first in line first; only that one's `progress` (0..1) advances. */
  outfitting: { unitId: number; outfit: Outfit; progress: number }[];
  /** Habitats: unit ids that live here (at most BuildingDef.beds). */
  residentIds: number[];
  /** People currently at work in a dome or mine, see BuildingDef.farmSlots. */
  workerIds: number[];
  /** Synthesisers: turning food and coal into wood, for as long as there is plenty of both. */
  pressing: boolean;
  /** Habitats with night stoves: 0..1 of a night's warmth put by, see NIGHT_STOVES. */
  banked: number;
  /** Nothing else keeps that home warm just now. */
  onStove: boolean;
  /** Walls whose walkway the player moved to the other side: bits SWAPPED_X and SWAPPED_Z in walls.ts. */
  swapped?: number;
}

export interface ResourceNode {
  id: number;
  kind: NodeKind;
  x: number; z: number;
  amount: number;
  maxAmount: number;
  /** Trees still growing: `amount` rises to `maxAmount`. Nobody fells them unasked, and buildings may stand in their place. */
  young: boolean;
  /** Trees the player wants cleared for good. */
  marked: boolean;
}

/** Where a tree stood. Another comes up from the roots while the woods around it live, see WOODS. */
export interface Stump { x: number; z: number; /** Seconds of good conditions still needed. */ wait: number }

export interface WaveInfo {
  /** Number of the next (or, while `active`, current) wave, starting at 1. */
  number: number;
  active: boolean;
  /** Seconds until the next wave spawns. */
  timeUntil: number;
  /** World positions where the next/current wave arrives. Known in advance so the UI can warn. */
  entries: Vec2[];
  enemiesRemaining: number;
  /** What tonight (or, by night, this night) brings; known from dawn. 'none' on quiet nights, when `entries` is empty. */
  scale: 'none' | 'small' | 'raid' | 'great';
}

export interface Weather {
  /** 0..1 position in the day: 0 = dawn, NIGHT_START..1 = night. */
  timeOfDay: number;
  /** 1-based. */
  day: number;
  /** Where in today night falls: NIGHT_START, or much sooner on the day of a long dark. */
  duskAt: number;
  /** Whether a long dark comes tomorrow. */
  darkTomorrow: boolean;
  isNight: boolean;
  /** 0 calm .. 1 full blizzard, smoothly ramped. */
  storm: number;
  /** Seconds until the next blizzard begins; 0 while one rages. */
  timeUntilStorm: number;
  /** Outside air temperature in °C. */
  ambient: number;
}

export interface Season {
  kind: SeasonKind;
  /** 1-based day within the season, and how many it has. */
  day: number;
  length: number;
  next: SeasonKind;
  /** 1-based. A year is one round of the seasons. */
  year: number;
}

export type HappeningKind = 'trader' | 'refugees' | 'sickness' | 'lostExpedition' | 'wedding' | 'quest';

/**
 * Something the hold has taken on. hunt: a pack to put down. convoy: a lost load to bring in, with company.
 * burrow: one to collapse for the sake of others. grove: trees to plant.
 */
export type QuestKind = 'hunt' | 'convoy' | 'burrow' | 'grove';
/** One at a time, offered as a happening. Failing costs nothing but the reward. */
export interface Quest {
  id: number;
  kind: QuestKind;
  title: string;
  /** What there is to do, in a sentence. */
  task: string;
  at: Vec2 | null;
  done: number;
  needed: number;
  /** Seconds left. */
  eta: number;
  reward: Cost;
}

/** What lies below and sends the raiders, see DEEP. */
export interface DeepState {
  /** Burrows brought down so far. */
  collapsed: number;
  /** The Hollow King, while it is above ground. */
  kingId: number | null;
  /** 0..1: what is left of the harm done to it before it went back down; heals slowly. */
  wounds: number;
  beaten: boolean;
  /** The player's choice once it is beaten, to be changed at will: no more raids, or everything as before. */
  sealed: boolean;
}

/** Something that comes up and asks for a decision. Time runs on; it settles itself with `fallback` when `eta` runs out. */
export interface Happening {
  id: number;
  kind: HappeningKind;
  title: string;
  /** A finished short paragraph naming the people involved. */
  text: string;
  personIds: number[];
  /** Newcomers it would bring, to show their faces. */
  strangers: Candidate[];
  at: Vec2 | null;
  choices: { id: string; label: string; /** What it costs and brings, in plain words. */ detail: string; cost: Cost; refusal: string | null }[];
  fallback: string;
  /** Seconds left to choose. */
  eta: number;
}

export interface Goal {
  /** 0..1 */
  progress: number;
  /** Day it was reached, else null. */
  reached: number | null;
}

/** The Great Hearth: placed once as a building at the last age, then raised in HEARTH.stages. */
export interface HearthState {
  /** Stages finished; 0 until the foundations are done, which are stage 1. */
  stage: number;
  /** 0..1 for the next stage while it is being built, else null. */
  raising: number | null;
}

export interface PowerState { cooldown: number; active: number }

/**
 * Places out in the wilds worth the walk.
 * shelter: an old stove to relight, giving a warm stop for good. supplies: a crate for the stock.
 * survivor: someone stranded who joins the hold. mast: reveals the land around it.
 * den: a rich wreck with a sleeping pack around it.
 * tower: an old heat tower to relight, which brings spring to the land around it. See SPRING.
 */
export type SiteKind = 'shelter' | 'supplies' | 'survivor' | 'mast' | 'den' | 'tower';

export interface Site {
  id: number;
  kind: SiteKind;
  x: number; z: number;
  /** Seen by someone; views and input ignore sites that are not. */
  found: boolean;
  /** 0..1 while people search it; 1 is done for good. */
  progress: number;
  /** Shown when it is done: what is inside, or null until then. */
  loot: Partial<Stockpile> | null;
  /** survivor sites, until rescued. */
  person: Person | null;
  /** Towers: stages of the Great Hearth needed before it can be relit; 0 for all else. */
  needsHearth: number;
  /** Towers: 0..1, how far the thaw has spread since it was relit. */
  thaw: number;
}

/** A hole in the frozen ground that raiders climb out of. It cannot be built on or paved over, but can be brought down for a while. */
export interface Burrow {
  id: number;
  x: number; z: number;
  /** Raiders are coming out tonight: from shortly before nightfall until the last of them is out. */
  stirring: boolean;
  /** Seconds until it is dug open again: 0 while open, Infinity while sealed. Nothing comes out of it meanwhile. */
  closed: number;
  /** People at work on it, to collapse it or, if `deep`, to draw up what is at the bottom. Undone at nightfall. */
  work: { deep: boolean; /** 0..1 */ progress: number } | null;
}

export type ChapterKind =
  | 'founding' | 'arrival' | 'birth' | 'grownUp' | 'pairing' | 'death' | 'rescue'
  | 'raid' | 'raidWon' | 'quietNight' | 'season' | 'goal' | 'wedding' | 'visitor' | 'sickness' | 'storm' | 'age' | 'building' | 'discovery' | 'hardship' | 'quest' | 'deep' | 'achievement' | 'ending';

/** One line of the hold's story, written as it happens. */
export interface Entry {
  id: number;
  day: number;
  time: number;
  kind: ChapterKind;
  /** A finished sentence or two, naming people as they were then. */
  text: string;
  /** Those it is about, who may since have died: look them up in `units`, then `fallen`. */
  personIds: number[];
  at: Vec2 | null;
  /** Turning points, shown larger. */
  major: boolean;
}

/** A see-through outline of something to build later. Costs nothing, blocks nothing. */
export interface Plan {
  id: number;
  /** Paving and saplings take one tile and are paid for as they are laid or planted. */
  kind: BuildingKind | 'paving' | 'sapling';
  tx: number; ty: number;
  /**
   * False: only an idea, never built by itself. True: approved, and started as soon as the stock can pay
   * and someone is free, oldest approval first.
   */
  approved: boolean;
}

/** Calling new people down from orbit. */
export interface PodState {
  /** Seconds until another call may be made. */
  cooldown: number;
  /** Passengers to choose one from after a call, else null. */
  offer: Candidate[] | null;
  /** A chosen passenger on the way down. */
  incoming: { candidate: Candidate; at: Vec2; eta: number } | null;
}

export interface GameState {
  time: number;
  /** Non-null until the founders are chosen; the world stands still meanwhile and `units` is empty. */
  founding: Candidate[] | null;
  pod: PodState;
  /** Everyone lost, oldest first. */
  fallen: Fallen[];
  /** While true, workers without orders given that night go home from dusk to dawn. */
  curfew: boolean;
  status: 'playing' | 'lost';
  mode: GameMode;
  /** One life: a single save, always written over, that ends with the hold. */
  oneFire: boolean;
  /** Whether people grow old. */
  ageing: boolean;
  season: Season;
  happening: Happening | null;
  quest: Quest | null;
  deep: DeepState;
  goals: Record<GoalKind, Goal>;
  achieved: Partial<Record<AchievementKind, Achieved>>;
  deeds: Deeds;
  research: ResearchState;
  hearth: HearthState;
  /** 0 snow .. 255 spring, row-major like `heat`: land won back by relit towers. */
  thaw: Uint8Array;
  thawVersion: number;
  tier: Tier;
  /** 0..1 while the core is upgrading, else null. */
  tierProgress: number | null;
  stock: Stockpile;
  /** Everyone alive, children included. */
  population: number;
  /** Beds in operational habitats. */
  beds: number;
  /** Net coal burn per second at present. */
  coalBurn: number;
  /** Coal the present fires will burn through the coming Deep Winter, or through the rest of this one. */
  winterCoal: number;
  /** Days of thriving so far, up to THRIVING.days; slips back slowly while something is missing. */
  thrivingDays: number;
  /** 1 while there is coal; once it runs out, fades to 0 as the Core's fire dies down, see EMBERS. */
  embers: number;
  units: Map<number, Unit>;
  enemies: Map<number, Enemy>;
  buildings: Map<number, Building>;
  nodes: Map<number, ResourceNode>;
  /** By tile, [ty * MAP_SIZE + tx]. */
  stumps: Map<number, Stump>;
  /** °C added above ambient per tile, row-major [ty * MAP_SIZE + tx]; negative in the deep wilds, see WILDS. Temperature = ambient + heat. */
  heat: Float32Array;
  /** Increments whenever `heat` changes, so the renderer can re-upload lazily. */
  heatVersion: number;
  /** 1 where someone has been close enough to see, row-major like `heat`. Never goes back to 0. */
  explored: Uint8Array;
  exploredVersion: number;
  /** 1 where paving is laid, row-major like `heat`. Its looks and bonuses follow the research into streets, see `streetGrade`. */
  paved: Uint8Array;
  pavedVersion: number;
  sites: Map<number, Site>;
  loads: Map<number, Load>;
  plans: Map<number, Plan>;
  burrows: Map<number, Burrow>;
  /** The story book, oldest first. */
  story: Entry[];
  /** Stock to keep in hand, null for no target. While short, suitable villagers put that work first. */
  targets: Record<ResourceKind, number | null>;
  weather: Weather;
  wave: WaveInfo;
  powers: Record<PowerKind, PowerState>;
  kills: number;
  lost: number;
}

export type Command =
  | { type: 'move'; unitIds: number[]; x: number; z: number; attackMove?: boolean }
  /** Context order on an entity: gather a node, build/repair/farm a building, search a site, collapse a burrow, or attack an enemy. */
  | { type: 'interact'; unitIds: number[]; targetId: number }
  | { type: 'stop'; unitIds: number[] }
  /** Changes only the jobs given. Those who were waiting go back to finding work. */
  | { type: 'prioritise'; unitIds: number[]; priorities: Partial<Record<JobKind, Priority>> }
  /** Drops any order and goes back to finding work. */
  | { type: 'resumeWork'; unitIds: number[] }
  /** Whether armed people keep guard by day as well, or help with the work until dusk. */
  | { type: 'guardDuty'; unitIds: number[]; always: boolean }
  | { type: 'target'; resource: ResourceKind; amount: number | null }
  /**
   * Marks every legal tile given as an approved paving plan, for villagers to lay; `unitIds`, if any, go and start at once.
   * `lift` takes laid paving up for a refund, and marks off, both at once and without workers.
   */
  | { type: 'pave'; tiles: { tx: number; ty: number }[]; lift: boolean; unitIds?: number[] }
  /** Marks trees to be cleared, roots and all, or lets them stand; `unitIds`, if any, go and start at once. */
  | { type: 'fell'; nodeIds: number[]; marked: boolean; unitIds?: number[] }
  /** Marks every legal tile given as an approved sapling, for villagers to plant; `unitIds`, if any, go and start at once. */
  | { type: 'replant'; tiles: { tx: number; ty: number }[]; unitIds?: number[] }
  /** Outlines each legal spot given, partial success being fine. Works for ages not reached yet. */
  | { type: 'plan'; kind: Plan['kind']; at: { tx: number; ty: number }[] }
  /** `workerIds` go and build what they can afford at once; empty leaves it to whoever is free. */
  | { type: 'approve'; planIds: number[]; approved: boolean; workerIds: number[] }
  | { type: 'unplan'; planIds: number[] }
  | { type: 'build'; kind: BuildingKind; tx: number; ty: number; workerIds: number[] }
  | { type: 'demolish'; buildingId: number }
  /** Exactly FOUNDERS ids from state.founding. `guardId`, one of them, lands already armed as a rifleman at no cost. */
  | { type: 'settle'; candidateIds: number[]; guardId: number | null; mode?: GameMode; ageing?: boolean; oneFire?: boolean }
  | { type: 'rerollFounders' }
  /** null leaves home. Partners and their children move together when there is room. */
  | { type: 'assignHome'; unitIds: number[]; buildingId: number | null }
  /** Walk to the nearest building offering the outfit (or `buildingId`), pay for it and change. 'worker' stands down for a refund. */
  | { type: 'equip'; unitIds: number[]; outfit: Outfit; buildingId?: number }
  | { type: 'callPod' }
  | { type: 'acceptPod'; candidateId: number }
  | { type: 'curfew'; on: boolean }
  /** Puts a step last in line to be studied, or first with `next`; `on: false` takes it out again. What was begun keeps. */
  | { type: 'research'; kind: ResearchKind; on: boolean; next?: boolean }
  /** Hangs a gate in a stretch of wall, or walls one up again. */
  | { type: 'gate'; buildingId: number; on: boolean }
  /** Moves the walkway of a wall, and of the straight run it is part of, to the other side. */
  | { type: 'swapSide'; buildingId: number }
  | { type: 'upgradeTier' }
  /** Pays for the next stage of the Great Hearth; people with building work raise it. A great raid comes that night. */
  | { type: 'raiseHearth' }
  | { type: 'choose'; happeningId: number; choiceId: string }
  /** Goes to a burrow to draw up what sends the raiders, and fight it. */
  | { type: 'challenge'; unitIds: number[]; burrowId: number }
  /** Only once the Hollow King is beaten. */
  | { type: 'sealBurrows'; sealed: boolean }
  | { type: 'ageing'; on: boolean }
  | { type: 'power'; power: PowerKind; x: number; z: number };

/** `reason` is short player-facing text, e.g. "Not enough steel". */
export type CommandResult = { ok: true } | { ok: false; reason: string };

export type GameEvent =
  | { type: 'shot'; from: Vec2; to: Vec2; shooter: UnitKind | 'turret'; }
  | { type: 'melee'; at: Vec2 }
  /** `name` is set for people; `rank`, and `by` if it was one of the hold's people who did it, for the frozen. */
  | { type: 'death'; entity: UnitKind | EnemyKind; at: Vec2; name?: string; rank?: Enemy['rank']; by?: number }
  | { type: 'buildingPlaced' | 'buildingComplete' | 'buildingDestroyed'; kind: BuildingKind; at: Vec2 }
  | { type: 'equipped'; unitId: number; unit: Outfit; at: Vec2 }
  | { type: 'arrived'; unitId: number; at: Vec2 }
  | { type: 'siteFound'; siteId: number; at: Vec2 }
  | { type: 'siteDone'; siteId: number; at: Vec2 }
  /** A sleeping pack has noticed someone. */
  | { type: 'packWoken'; at: Vec2 }
  | { type: 'paired'; unitIds: [number, number]; at: Vec2 }
  | { type: 'born'; unitId: number; at: Vec2 }
  | { type: 'grownUp'; unitId: number; at: Vec2 }
  | { type: 'downed' | 'revived'; unitId: number; at: Vec2 }
  /** About to drop for want of sleep; or has, somewhere warm. In the cold that is `downed`. */
  | { type: 'exhausted' | 'passedOut'; unitId: number; at: Vec2 }
  | { type: 'skillUp'; unitId: number; skill: SkillKind; level: number }
  | { type: 'waveIncoming'; number: number; entries: Vec2[] }
  /** A raider has begun climbing out. */
  | { type: 'emerged'; enemyId: number; burrowId: number; at: Vec2 }
  | { type: 'burrowStirring'; burrowId: number; at: Vec2 }
  | { type: 'burrowClosed' | 'burrowOpened'; burrowId: number; at: Vec2 }
  | { type: 'burrowsSealed'; sealed: boolean }
  /** What sends the raiders has come up, has gone back down, or is dead. */
  | { type: 'kingRisen' | 'kingGone' | 'kingSlain'; at: Vec2 }
  | { type: 'questBegun' | 'questDone' | 'questFailed'; kind: QuestKind; title: string }
  | { type: 'paved'; at: Vec2 }
  | { type: 'planted'; at: Vec2 }
  | { type: 'storyWritten'; entryId: number }
  | { type: 'waveCleared'; number: number }
  /** A thief has got its arms full. */
  | { type: 'stolen'; kind: ResourceKind; amount: number; at: Vec2 }
  /** Someone has picked up what a thief dropped. */
  | { type: 'fetched'; unitId: number; at: Vec2 }
  /** At dawn after a raid. `fled` were still there when the sun came up, `quiet` nights are to come. */
  | { type: 'aftermath'; day: number; fled: number; killed: number; razed: number; taken: Stockpile; quiet: number }
  /** A long dark was seen coming at dawn: the day before, or on the day. */
  | { type: 'darkness'; tomorrow: boolean }
  | { type: 'stormWarning' | 'stormStart' | 'stormEnd' }
  | { type: 'nightfall' | 'dawn'; day: number }
  | { type: 'underAttack'; at: Vec2 }
  | { type: 'freezing'; unitId: number; at: Vec2 }
  | { type: 'outOfCoal' }
  /** Once per threshold in EMBERS.warnings each time the stock falls that low, and at dusk if it will not last the night. */
  | { type: 'coalLow'; secondsLeft: number; tonight: boolean }
  | { type: 'relit' }
  /** A stretch of wall that would have shut people in or out went up as a gate. */
  | { type: 'gateLeft'; at: Vec2 }
  | { type: 'researched'; kind: ResearchKind; at: Vec2 }
  | { type: 'tierUp'; tier: Tier }
  | { type: 'hearthRaised'; stage: number; at: Vec2 }
  | { type: 'towerRelit'; siteId: number; at: Vec2 }
  | { type: 'goalReached'; goal: GoalKind }
  /** For the first time in this hold; the player may have done it before in another. */
  | { type: 'achieved'; kind: AchievementKind; unitIds: number[] }
  | { type: 'seasonChanged'; season: SeasonKind }
  | { type: 'quietNight'; day: number }
  | { type: 'happening'; id: number }
  | { type: 'happeningOver'; id: number; choiceId: string; outcome: string }
  | { type: 'fellSick' | 'recovered'; unitId: number; at: Vec2 }
  | { type: 'power'; power: PowerKind; at: Vec2 }
  | { type: 'gameOver' };

/** What the renderer and UI may see of the simulation. State is read-only outside src/sim. */
export interface GamePort {
  readonly state: Readonly<GameState>;
  dispatch(command: Command): CommandResult;
  /** Placement legality only (terrain, overlap, map bounds, tier); affordability is reported by dispatch. */
  canPlace(kind: BuildingKind, tx: number, ty: number): CommandResult;
  /** Whether paving may be laid on the tile: explored, in bounds, not under a resource or building, not paved yet. */
  canPave(tx: number, ty: number): CommandResult;
  /** Whether a sapling may be planted on the tile. */
  canReplant(tx: number, ty: number): CommandResult;
  /** As canPlace, canPave or canReplant, but ignoring the age and refusing overlap with other plans. */
  canPlan(kind: Plan['kind'], tx: number, ty: number): CommandResult;
  /** Which of a run of wall, built in that order, would go up as gates because they would otherwise shut people in or out. */
  gatesAmong(tiles: readonly { tx: number; ty: number }[]): boolean[];
  /** 0..COMFORT.most: how pleasant the surroundings of a point are at the current age. */
  comfortAt(x: number, z: number): number;
}
