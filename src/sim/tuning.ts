/** Simulation-only feel and AI constants. Player-visible balance lives in src/shared/config.ts. */
export const RELIGHT_SECONDS = 8;
export const MIN_RELIGHT_COAL = 5;

export const WORK_REACH = 0.6;
/** Workers jostled by a crowd may keep working from this far. */
export const WORK_REACH_CROWDED = 1.4;
export const NODE_SEARCH_RADIUS = 18;
/** How far builders go looking for the next thing to build. */
export const SITE_SEARCH_RADIUS = 40;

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

export const PATH_BUDGET = 5000;
export const EVICT_SPEED = 8;
export const TURN_SPEED = 12;

export const STORM_RAMP = 7;
export const UNDER_ATTACK_THROTTLE = 8;
export const FREEZING_THROTTLE = 4;

/** Skill points per second of practice for a novice; experts learn more slowly. */
export const PRACTICE_PER_SECOND = 0.014;
/** A minute under fire teaches more than a minute at the coal face. */
export const SHOOTING_PRACTICE = 4;
/** What the depth of winter changes: fires eat more, people eat more, and domes give less in the dark. */
export const WINTER = { fuel: 0.6, appetite: 0.3, harvest: 0.3 };
/** Points of morale regained or lost per second on the way to what circumstances call for. */
export const MORALE_DRIFT = 1.5;

/** People keep this far from an enemy unless ordered closer, whether tending the fallen or waiting unarmed. */
export const DANGER_RADIUS = 5;
/** How far someone already busy will break off to help a person who is down. */
export const HELP_RADIUS = 18;
/** How far someone free will go of their own accord: anywhere around the hold, but not out into the wilds. */
export const HOME_HELP_RADIUS = 46;
export const EJECT_HEALTH = 0.4;
export const EJECT_SAFE_SECONDS = 3;

/** Seconds spent close together before two people become a couple. */
export const COURTSHIP = 190;
export const COURTSHIP_RADIUS = 4;
/** Days before someone widowed may pair up again. */
export const MOURNING_DAYS = 3;
