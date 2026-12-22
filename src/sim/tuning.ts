/** Simulation-only feel and AI constants. Player-visible balance lives in src/shared/config.ts. */
export const RELIGHT_SECONDS = 8;
export const MIN_RELIGHT_COAL = 5;

export const WORK_REACH = 0.6;
/** Workers jostled by a crowd may keep working from this far. */
export const WORK_REACH_CROWDED = 1.4;
export const NODE_SEARCH_RADIUS = 18;
export const DEPOT_GATHER_RADIUS = 12;
export const MAX_QUEUE = 8;

/** Retreating workers prefer tiles this many °C above comfort so dusk does not chase them out again. */
export const WARM_MARGIN = 4;
export const RETREAT_RETRY_SECONDS = 3;
/** Wounds close slowly on warm ground once out of combat. */
export const REGEN_PER_SECOND = 1.5;
export const REGEN_DELAY = 6;

/** Extra distance beyond weapon range at which idle or attack-moving troops engage. */
export const ENGAGE_MARGIN = 4;
export const LEASH = 9;
/** How far behind a barrier defenders stand. */
export const WALL_STANDOFF = 1.1;
export const TURRET_TURN_SPEED = 5;

export const PATH_BUDGET = 12000;
export const EVICT_SPEED = 8;
export const TURN_SPEED = 12;

export const STORM_RAMP = 7;
export const UNDER_ATTACK_THROTTLE = 8;
export const FREEZING_THROTTLE = 4;
