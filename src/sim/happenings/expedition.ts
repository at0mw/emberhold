import { DAY_LENGTH } from '../../shared/config';
import type { Vec2 } from '../../shared/types';
import { isAtBurrow } from '../burrows';
import { reveal } from '../exploration';
import { CENTRE, distance, eachTile, inBounds, siteRect, tileAt } from '../geometry';
import { remember } from '../morale';
import { createPassengers, forget } from '../people/generate';
import { orderSearch } from '../sites';
import { tellVisit } from '../story';
import { bearing } from '../story/words';
import { addSite, isAdult, isArmed, room, type SimUnit, type World } from '../world';
import { option, type Tale } from './index';

/** Out in the wilds, but there and back in a day. */
const REACH = { near: 44, far: 68 };
/** Days somebody lasts out there. */
const PATIENCE = 1.3;
const SIGHT = 6;

export const expedition: Tale = {
  weight: (w) => (room(w) <= 0 || w.state.population < 5 || w.state.weather.storm > 0 ? 0 : 0.9),

  begin(w) {
    const at = findPlace(w), volunteer = findVolunteer(w);
    if (!at || !volunteer) return null;
    const strangers = createPassengers(w, 1), [{ person }] = strangers;
    const { first } = volunteer.person, where = bearing(at);
    w.fate.volunteerId = volunteer.id;
    const text = [
      `The radio has not said anything for weeks. This morning it said "${person.first} ${person.last}", twice, and then where: out to the ${where}, with a broken sledge and one day of stove oil. ${first} already has both boots on.`,
      `There is a light to the ${where} that was not there yesterday, going on and off in threes. ${first} says it is the party from the coast that never arrived, or what is left of it, and wants to go and look.`,
      `${first} found a flare burning down in the snow to the ${where}, and a note under it with a name, ${person.first} ${person.last}, and an arrow. Whoever wrote it cannot have much fire left.`,
    ][w.peopleRng.int(3)];
    return {
      title: 'A light in the wilds', text, personIds: [volunteer.id], strangers, at,
      choices: [
        option('send', `Let ${first} go`, `${first} sets out at once and alone. It is a long, cold way.`),
        option('mark', 'Mark the place', 'Nobody goes until you send them. There is a day or so before the stove out there is cold.'),
        option('leave', 'It is too far', `Nobody goes. ${first} will not take it well, and neither will the rest.`),
      ],
      fallback: 'leave',
    };
  },

  holds: (w, h) => h.at !== null && isOpenGround(w, h.at),

  refusal(w, _h, id) {
    if (id === 'leave') return null;
    if (room(w) <= 0) return 'The hold cannot take anyone else';
    const u = id === 'send' ? w.state.units.get(w.fate.volunteerId ?? -1) : null;
    return u === null ? null : !u ? 'There is nobody left to go' : u.downed !== null || u.sick !== null ? `${u.person.first} is in no state to go` : null;
  },

  settle(w, h, choiceId) {
    const [stranger] = h.strangers, { person } = stranger, at = h.at!, where = bearing(at);
    const u = w.state.units.get(w.fate.volunteerId ?? -1);
    w.fate.volunteerId = null;
    if (choiceId === 'leave') {
      forget(w, h.strangers);
      for (const o of w.state.units.values()) remember(w, o, 'There was a light out there, and we left it there.', o === u ? -14 : -5, 1.5);
      tellVisit(w, 'leave', { name: person.first, helper: u?.person.first, where }, at, u ? [u] : []);
      return `The light to the ${where} went out some time after dark.`;
    }
    const site = addSite(w, {
      kind: 'survivor', x: at.x, z: at.z, contents: { steel: 40, food: 20 }, person, until: w.state.time + PATIENCE * DAY_LENGTH,
      // The way there was told, whether or not anyone has been.
      found: true,
    });
    w.events.push({ type: 'siteFound', siteId: site.id, at });
    reveal(w, at, SIGHT);
    if (choiceId === 'send' && u && orderSearch(w, u, site) === null) {
      u.waiting = false;
      u.orderedAt = w.state.time;
      remember(w, u, `Somebody has to go and get ${person.first}. It may as well be me.`, 8, 1.5);
      tellVisit(w, 'send', { name: person.first, helper: u.person.first, where }, at, [u]);
      return `${u.person.first} is on the way ${where}, with a rope, a flask and no patience at all.`;
    }
    return `The place is marked on the map to the ${where}. ${person.first} can hold out until tomorrow, not longer.`;
  },
};

/** Whoever has the best chance of coming back: armed for choice, hale, and not in the middle of anything grave. */
function findVolunteer(w: World): SimUnit | null {
  const fit = [...w.state.units.values()].filter((u) => isAdult(u) && u.kind !== 'walker' && u.downed === null && u.sick === null && !u.tending
    && u.warmth > 55 && u.hp > 30 && u.person.age < 60 && u.order.type !== 'equip');
  const worth = (u: SimUnit) => (isArmed(u) ? 5 : 0) + u.person.skills.shooting + u.speed * 2 + (u.person.traits.includes('thickBlooded') ? 3 : 0);
  return fit.sort((a, b) => worth(b) - worth(a) || a.id - b.id)[0] ?? null;
}

export function findPlace(w: World): Vec2 | null {
  for (let i = 0; i < 60; i++) {
    const angle = w.rng.range(0, Math.PI * 2), reach = w.rng.range(REACH.near, REACH.far);
    const at = { x: Math.round(CENTRE.x + Math.sin(angle) * reach), z: Math.round(CENTRE.z + Math.cos(angle) * reach) };
    if (isOpenGround(w, at) && w.nav.canReachRect(tileAt(CENTRE.x, CENTRE.z + 7), siteRect(at)) && !isAtBurrow(w, at, 2)
      && [...w.state.sites.values()].every((s) => distance(s, at) > 9) && [...w.state.enemies.values()].every((e) => distance(e, at) > 13)) return at;
  }
  return null;
}

export function isOpenGround(w: World, at: Vec2) {
  let isFree = true;
  const { x0, y0, x1, y1 } = siteRect(at);
  eachTile({ x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 }, (t) => { isFree &&= w.nav.occupantAt(t) === 0; });
  return isFree && inBounds(x0 - 2, y0 - 2) && inBounds(x1 + 2, y1 + 2);
}
