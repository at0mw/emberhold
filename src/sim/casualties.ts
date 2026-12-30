import { DAY_LENGTH, DOWNED, REST, armourOf, lastsDowned, tendTime } from '../shared/config';
import type { Fallen } from '../shared/types';
import { buildingRect, distance, nodeRect, tileAt, type TileRect } from './geometry';
import { homeOf, moveOut } from './homes';
import { mourn, remember, sayGoodbye } from './morale';
import { approach, clearGoal, faceToward } from './movement';
import { bringCloser } from './romance';
import { DANGER_RADIUS, EJECT_HEALTH, EJECT_SAFE_SECONDS, HELP_RADIUS, HOME_HELP_RADIUS, MOURNING_DAYS } from './tuning';
import { maxHp } from './people/skills';
import { comeRound, startle } from './sleep';
import { tellDeath, tellRescue } from './story';
import { goIdle } from './workers';
import { alertAttack, changeKind, DT, fullName, isAdult, isWarmAt, leaveShelter, type SimUnit, type World } from './world';

const RESCUE_WARMTH = 60;
/** Fraction of the usual time left to someone who fell less than a day ago. */
const WEAKENED_TIME = 0.5;
/** How much faster time runs out for someone lying in the snow. */
const SNOW_HASTE = 1.75;

export function hurtUnit(w: World, u: SimUnit, damage: number, cause: Fallen['cause'] = 'killed') {
  if (u.hp <= 0 || w.state.time < u.safeUntil) return;
  u.hp -= cause === 'killed' ? damage * armourOf(w.state, u.kind) : damage;
  if (cause === 'killed') {
    u.lastHurt = w.state.time;
    startle(u);
    alertAttack(w, { x: u.x, z: u.z });
  }
  if (u.hp > 0) return;
  if (u.kind === 'walker') bailOut(w, u);
  else goDown(w, u, cause);
}

/** The walker is lost, but its pilot is thrown clear. */
function bailOut(w: World, u: SimUnit) {
  w.events.push({ type: 'death', entity: 'walker', at: { x: u.x, z: u.z } });
  changeKind(u, 'worker');
  goIdle(u);
  u.waiting = false;
  u.hp = maxHp(u.person, 'worker') * EJECT_HEALTH;
  u.warmth = 100;
  u.safeUntil = w.state.time + EJECT_SAFE_SECONDS;
}

export function goDown(w: World, u: SimUnit, cause: Fallen['cause']) {
  u.hp = 0;
  // A second fall so soon after the last leaves less time.
  u.downed = lastsDowned(w.state) * (w.state.time < u.weakUntil ? WEAKENED_TIME : 1);
  u.weakUntil = w.state.time + DAY_LENGTH;
  u.downedBy = cause;
  u.tended = 0;
  u.activity = 'downed';
  u.targetId = null;
  u.tending = null;
  u.retreating = false;
  u.planted = false;
  u.onWall = null;
  clearGoal(u);
  w.events.push({ type: 'downed', unitId: u.id, at: { x: u.x, z: u.z } });
}

/** Runs after everyone has acted, so care given this tick counts. */
export function updateDowned(w: World) {
  for (const u of w.state.units.values()) {
    if (u.downed === null) continue;
    if (u.attendedAt === w.state.time) {
      u.tended += DT;
      if (u.tended >= tendTime(w.state)) getUp(w, u);
      continue;
    }
    u.tended = 0;
    u.downed -= DT * (isWarmAt(w, u.x, u.z) ? 1 : SNOW_HASTE);
    if (u.downed <= 0) die(w, u, u.downedBy);
  }
}

function getUp(w: World, u: SimUnit) {
  u.downed = null;
  u.hp = maxHp(u.person, u.kind) * DOWNED.reviveHealth;
  u.warmth = Math.max(u.warmth, RESCUE_WARMTH);
  u.activity = 'idle';
  if (u.rest < REST.tired) comeRound(w, u);
  w.events.push({ type: 'revived', unitId: u.id, at: { x: u.x, z: u.z } });
  const helpers = [...w.state.units.values()].filter((o) => o.tending?.patientId === u.id);
  tellRescue(w, u, helpers);
  for (const helper of helpers) {
    helper.tending = null;
    helper.planted = false;
    remember(w, u, `${helper.person.first} came back for me.`, 12, 1.5);
    remember(w, helper, `${u.person.first} is alive because I ran.`, 10, 1);
    bringCloser(w, u, helper, 40);
  }
}

export function die(w: World, u: SimUnit, cause: Fallen['cause']) {
  const { state } = w;
  tellDeath(w, u, cause);
  if (cause === 'age') sayGoodbye(w, u);
  else mourn(w, u);
  for (const o of state.units.values()) {
    if (o.person.partnerId !== u.id) continue;
    o.person.partnerId = null;
    o.mourningUntil = state.time + MOURNING_DAYS * DAY_LENGTH;
  }
  u.person.thoughts = [];
  for (const key of w.closeness.keys()) if (key.split(':').includes(`${u.id}`)) w.closeness.delete(key);
  if (homeOf(w, u)) moveOut(w, u);
  leaveShelter(u);
  u.downed = null;
  state.units.delete(u.id);
  state.population = state.units.size;
  state.lost++;
  state.fallen.push({ id: u.id, person: u.person, outfit: u.kind, day: state.weather.day, cause });
  w.events.push({ type: 'death', entity: u.kind, at: { x: u.x, z: u.z }, name: fullName(u.person) });
}

const inDanger = (w: World, u: SimUnit) => w.enemyHash.nearest(u.x, u.z, DANGER_RADIUS) !== null;

/** Whoever can get there soonest goes to help, once the coast is clear. */
export function sendHelp(w: World) {
  const people = [...w.state.units.values()];
  for (const patient of people) {
    if (patient.downed === null || inDanger(w, patient)) continue;
    if (people.some((u) => u.downed === null && u.tending?.patientId === patient.id)) continue;
    const rect = bedside(w, patient);
    const helper = people.filter((u) => canHelp(w, u, patient) && w.nav.canReachRect(tileAt(u.x, u.z), rect))
      .sort((a, b) => distance(a, patient) - distance(b, patient))[0];
    if (helper) startTending(helper, patient, false);
  }
}

function canHelp(w: World, u: SimUnit, patient: SimUnit) {
  if (!isAdult(u) || u.downed !== null || u.activity === 'collapsed' || u.rest < REST.exhausted || u.tending || u.retreating || u.kind === 'walker' || u.warmth < 40) return false;
  if (u.order.type === 'equip' || u.activity === 'attacking' || inDanger(w, u)) return false;
  const free = u.order.type === 'idle' || u.job !== null || u.activity === 'resting';
  const reach = Math.min(free ? HOME_HELP_RADIUS : HELP_RADIUS, u.speed * patient.downed! * 0.7);
  return distance(u, patient) <= reach;
}

export function startTending(u: SimUnit, patient: SimUnit, ordered: boolean) {
  u.tending = { patientId: patient.id, ordered };
  u.targetId = patient.id;
  u.activity = 'moving';
  u.resting = false;
  leaveShelter(u);
  clearGoal(u);
}

/** Kneels by someone who is down. Returns false once there is nothing more to do for them. */
export function tend(w: World, u: SimUnit): boolean {
  const { patientId, ordered } = u.tending!;
  const patient = w.state.units.get(patientId);
  if (!patient || patient.downed === null || u.unreachable || (!ordered && inDanger(w, patient))) {
    u.tending = null;
    u.planted = false;
    u.activity = 'idle';
    clearGoal(u);
    return false;
  }
  u.targetId = patientId;
  if (!approach(w, u, bedside(w, patient))) {
    u.activity = 'moving';
    return true;
  }
  u.activity = 'tending';
  faceToward(u, patient);
  patient.attendedAt = w.state.time;
  return true;
}

/** What a helper has to get next to: the patient's tile, or all of whatever they lie in. */
export function bedside(w: World, patient: SimUnit): TileRect {
  const tile = tileAt(patient.x, patient.z);
  const occupant = w.nav.isFree('unit', tile) ? 0 : w.nav.occupantAt(tile);
  const building = w.state.buildings.get(occupant);
  if (building) return buildingRect(building);
  const node = w.state.nodes.get(occupant);
  if (node) return nodeRect(node);
  const x = Math.floor(patient.x), y = Math.floor(patient.z);
  return { x0: x, y0: y, x1: x, y1: y };
}
