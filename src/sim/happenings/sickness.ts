import { DAY_LENGTH, SICKBAY } from '../../shared/config';
import { hurtUnit } from '../casualties';
import { buildingCentre } from '../geometry';
import { careFor, homeOf, isInSickbay, sickbayFor, wake } from '../homes';
import { remember } from '../morale';
import { maxHp } from '../people/skills';
import { tellSickness } from '../story';
import { names } from '../story/words';
import { goIdle } from '../workers';
import { isAdult, isArmed, isWarmAt, type SimUnit, type World } from '../world';
import type { Care } from './fate';
import { option, type Tale } from './index';

const LEAST_PEOPLE = 6;
const ONSET = 0.35;
/** Days to get well from the worst of it in bed, by how people are looked after, and on their feet in the warm; and to get there out in the cold. */
const MEND: Record<Care, number> = { quarantine: 1.5, treat: 0.7, carryOn: 1.5 }, ON_FEET = 3.2, WORSEN = 1.6;
/** Chance a second of passing it to each housemate or neighbour under the same roof. */
const SPREAD: Record<Care, number> = { quarantine: 0.0003, treat: 0.0004, carryOn: 0.0014 };
/** The very ill take to bed by themselves until they are this much better. */
const TAKE_TO_BED = 0.7, GET_UP = 0.4;
/** Those who collapse and are brought round. */
const AFTER_COLLAPSE = 0.6;
/** Never more than this share of the hold at once. */
const MOST_ILL = 0.34;
const IMMUNE_DAYS = 9;

const sickOf = (w: World) => [...w.state.units.values()].filter((u) => u.sick !== null);

export const sickness: Tale = {
  weight(w) {
    const { population, season, beds } = w.state;
    if (population < LEAST_PEOPLE || w.fate.care !== null || sickOf(w).length > 0) return 0;
    return 0.6 + (season.kind === 'mild' ? 0 : 0.3) + (beds < population ? 0.3 : 0) + (w.hungry ? 0.4 : 0);
  },

  begin(w) {
    const { population, weather } = w.state;
    const well = [...w.state.units.values()].filter((u) => canCatch(w, u) && u.downed === null);
    const ill = Array.from({ length: Math.min(well.length, 1 + Math.floor(population / 14)) }, () => well.splice(w.rng.int(well.length), 1)[0]);
    if (ill.length === 0) return null;
    w.fate.care = 'carryOn';
    w.fate.ill = { caught: 0, since: weather.day };
    for (const u of ill) fallIll(w, u);
    const people = ill.map((u) => u.person), who = names(people), one = ill.length === 1;
    const home = homeOf(w, ill[0]);
    const text = [
      `${who} ${one ? 'has' : 'have'} a cough that shakes the crockery, and ${one ? 'a' : 'each a'} forehead you could fry an egg on. ${home ? `Everyone who sleeps under the same roof as ${people[0].first} is watching the ceiling.` : 'Everyone else is standing a little further away than usual.'}`,
      `It started with ${people[0].first} saying it was nothing. ${one ? 'Now there is a bucket by the bed' : `Now ${who} are all saying it is nothing`}, and somebody has to decide whether anyone else goes near.`,
      `${who} did not come to breakfast. It is the grey fever, the one the old holds had a song about. It is mostly over in a few days, if people are allowed to lie down.`,
    ][w.rng.int(3)];
    const n = ill.length;
    return {
      title: 'Fever in the hold', text, personIds: ill.map((u) => u.id), strangers: [], at: home ? buildingCentre(home) : { x: ill[0].x, z: ill[0].z },
      choices: [
        option('quarantine', one ? `Keep ${people[0].first} apart` : 'Keep the sick apart', 'The sick stay in bed until they are well. It hardly spreads, but it takes days.'),
        option('treat', 'Broth and a hot stove', `Costs ${12 * n + 10} food and ${20 * n} coal. They are up again in half the time.`, { food: 12 * n + 10, coal: 20 * n }),
        option('carryOn', 'Everybody carries on', 'Nobody stops work, slow as it is. The cold makes it worse, and it will spread.'),
      ],
      fallback: 'quarantine',
    };
  },

  holds: (w) => sickOf(w).length > 0,

  settle(w, h, choiceId) {
    w.fate.care = choiceId as Care;
    const people = h.personIds.map((id) => w.state.units.get(id)).filter((u): u is SimUnit => u !== undefined);
    const who = names(people.map((u) => u.person));
    tellSickness(w, choiceId as Care, people);
    if (choiceId === 'treat') for (const u of people) remember(w, u, 'Somebody sat up with me and held the spoon.', 8, 1.5);
    updateBeds(w);
    return choiceId === 'treat' ? `The stove is roaring, and ${who} ${people.length === 1 ? 'is' : 'are'} under every blanket we own.`
      : choiceId === 'quarantine' ? `There is a chalk mark on the door, and soup is left outside it for ${who}.` : `${who} went back to work, coughing.`;
  },
};

const canCatch = (w: World, u: SimUnit) => isAdult(u) && u.kind !== 'walker' && u.sick === null && w.state.time >= u.immuneUntil;

function fallIll(w: World, u: SimUnit) {
  u.sick = ONSET;
  w.fate.ill.caught++;
  w.events.push({ type: 'fellSick', unitId: u.id, at: { x: u.x, z: u.z } });
}

/** Runs once a second. */
export function updateSickness(w: World) {
  const { fate, state } = w;
  if (fate.care === null) { updateBeds(w); return; }
  const sick = sickOf(w);
  for (const u of sick) {
    if (u.downed !== null) { u.sick = Math.min(u.sick!, AFTER_COLLAPSE); continue; }
    const isResting = u.activity === 'resting' || u.resting, isWarm = u.insideId !== null || isWarmAt(w, u.x, u.z);
    const change = isWarm ? -careFor(w, u) / ((isResting ? MEND[fate.care] : ON_FEET) * DAY_LENGTH) : 1 / (WORSEN * DAY_LENGTH);
    u.sick = Math.min(1, u.sick! + change);
    if (u.sick <= 0) recover(w, u);
    else if (u.sick >= 1) hurtUnit(w, u, u.hp + 1, 'sickness');
    else pass(w, u, sick.length);
  }
  updateBeds(w);
  if (state.happening?.kind === 'sickness' || sickOf(w).length > 0) return;
  tellSickness(w, 'over', []);
  fate.care = null;
}

function pass(w: World, from: SimUnit, ill: number) {
  const roof = from.insideId ?? (from.sheltered && from.order.type === 'farm' ? from.order.buildingId : null);
  if (roof === null || isInSickbay(w, from) || ill >= w.state.population * MOST_ILL) return;
  for (const u of w.state.units.values()) {
    const isNear = u.insideId === roof || (u.sheltered && u.order.type === 'farm' && u.order.buildingId === roof);
    if (isNear && canCatch(w, u) && w.rng.next() < SPREAD[w.fate.care!]) { fallIll(w, u); return; }
  }
}

function recover(w: World, u: SimUnit) {
  u.sick = null;
  u.immuneUntil = w.state.time + IMMUNE_DAYS * DAY_LENGTH;
  remember(w, u, 'I am on my feet again. Everything tastes of something.', 8, 1);
  w.events.push({ type: 'recovered', unitId: u.id, at: { x: u.x, z: u.z } });
}

/** The badly hurt take to bed only where there is a sickbay for it, and go there only in quiet times with the fires lit. */
function needsNursing(w: World, u: SimUnit) {
  if (!isAdult(u)) return false;
  const health = u.hp / maxHp(u.person, u.kind);
  if (!isInSickbay(w, u)) return health < (u.abed ? SICKBAY.until : SICKBAY.from) && !w.state.wave.active && w.fuelled && sickbayFor(w, u) !== null;
  if (health < SICKBAY.until) return true;
  if (u.weakUntil > w.state.time) {
    u.weakUntil = w.state.time;
    remember(w, u, 'Clean sheets, and somebody who knew what they were doing.', 6, 1);
  }
  return false;
}

/** Who is to stay in bed. An order from the player still gets them up, and so does a raid for those with a rifle. */
function updateBeds(w: World) {
  const { units, wave } = w.state;
  const all = w.fate.care === 'quarantine' || w.fate.care === 'treat';
  for (const u of units.values()) {
    const isIll = u.sick !== null && (all || u.sick >= (u.abed ? GET_UP : TAKE_TO_BED));
    const isDue = u.downed === null && !(isArmed(u) && wave.active) && (isIll || needsNursing(w, u));
    if (isDue === u.abed) continue;
    u.abed = isDue;
    if (isDue && u.job !== null) goIdle(u);
    if (!isDue) wake(u);
  }
}
