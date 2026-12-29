import type { Candidate, Happening } from '../../shared/types';
import { CENTRE, tileCentre } from '../geometry';
import { remember } from '../morale';
import { createPassengers, forget } from '../people/generate';
import { tellVisit } from '../story';
import { bearing, count, names } from '../story/words';
import { addPerson, fullName, room, type World } from '../world';
import { option, type Tale } from './index';

const MOST = 3;
/** Beyond the lights, and so out of sight of the hold's own arrivals. */
const REACH = 27;
const MEAL = 25, PARCEL = 15;
const COLD = 55;

export const refugees: Tale = {
  // Word gets round that there is room by a fire, most of all when a hold has shrunk.
  weight: (w) => { const { population, stock, beds, weather } = w.state; return (room(w) <= 0 || stock.food < 60 ? 0 : population < 6 && weather.day > 5 ? 3 : beds > population ? 1.2 : 0.7); },

  begin(w) {
    const { population, stock, beds } = w.state;
    const rng = w.peopleRng;
    const wanted = Math.min(room(w), Math.max(1, Math.floor(stock.food / 50)), MOST);
    const strangers = createPassengers(w, 1 + rng.int(wanted));
    const people = strangers.map((c) => c.person), n = people.length;
    const angle = rng.range(0, Math.PI * 2);
    const tile = w.nav.nearestFree('unit', CENTRE.x + Math.sin(angle) * REACH, CENTRE.z + Math.cos(angle) * REACH);
    if (tile === null) { forget(w, strangers); return null; }
    const at = tileCentre(tile);
    const who = people.map(fullName).join(', ').replace(/, ([^,]*)$/, ' and $1');
    const free = Math.max(0, beds - population);
    const text = [
      `${n === 1 ? 'Somebody is' : `${n === 2 ? 'Two' : 'Three'} people are`} standing at the edge of the light to the ${bearing(at)} and will not come closer until asked: ${who}. Their own fire went out four days ago.`,
      `${who} followed our glow in from the ${bearing(at)}. ${n === 1 ? `${people[0].first} has` : 'Between them they have'} one blanket, a tin cup and very good manners.`,
      `The guard on the ${bearing(at)} side thought it was husks. It was ${who}, on foot, out of a hold that is not there any more.`,
    ][rng.int(3)];
    const beddings = free >= n ? `There ${free === 1 ? 'is one bed' : `are ${free} beds`} free.` : free === 0 ? 'There is no bed free, they would sleep by the Core.' : `There ${free === 1 ? 'is only one bed' : `are only ${free} beds`} free.`;
    return {
      title: n === 1 ? 'Someone at the edge of the light' : 'People at the edge of the light', text, personIds: [], strangers, at,
      choices: [
        option('all', n === 1 ? `Take ${people[0].first} in` : 'Take them all in', `${count(n, 'more mouth', 'more mouths').replace(/^./, (c) => c.toUpperCase())} to feed from now on. ${beddings}`, { food: MEAL * n }),
        ...(n > 1 ? [option('one', `Take only ${people[0].first}`, 'The others walk on. People will not forget it soon.', { food: MEAL })] : []),
        option('parcel', 'Give food for the road', 'They walk on with something warm inside them.', { food: PARCEL * n }),
        option('refuse', 'Turn them away', 'Costs nothing but a bad night for everyone who hears of it.'),
      ],
      fallback: 'refuse',
    };
  },

  refusal: (w, h, id) => (id === 'all' && room(w) < h.strangers.length ? 'The hold cannot take so many'
    : id === 'one' && room(w) <= 0 ? 'The hold cannot take anyone else' : null),

  settle(w, h, choiceId) {
    const people = h.strangers.map((c) => c.person);
    const taken = choiceId === 'all' ? h.strangers : choiceId === 'one' ? h.strangers.slice(0, 1) : [];
    const left = h.strangers.filter((c) => !taken.includes(c));
    const everyone = [...w.state.units.values()];
    const feel = (text: string, effect: number, days: number) => { for (const u of everyone) remember(w, u, text, effect, days); };
    const arrived = taken.map((c, i) => welcome(w, h, c, i));
    if (choiceId === 'all') feel(`${people[0].first} thanked me for the soup. It was only soup.`, 4, 1);
    if (choiceId === 'one') feel(`We let ${people[0].first} in and shut the door on the rest.`, -7, 1.5);
    if (choiceId === 'parcel') feel('We sent them on with bread. It was something.', 2, 1);
    if (choiceId === 'refuse') feel('They stood out there for an hour before they left.', -9, 1.5);
    tellVisit(w, choiceId as 'all' | 'one' | 'parcel' | 'refuse', { name: names(people), others: names(left.map((c) => c.person)), full: people.map(fullName), population: w.state.population }, h.at, arrived);
    forget(w, left);
    return choiceId === 'all' ? `${names(people)} ${people.length === 1 ? 'is' : 'are'} coming in out of the cold.`
      : choiceId === 'one' ? `${people[0].first} came in alone. ${names(left.map((c) => c.person))} did not look back.`
        : choiceId === 'parcel' ? `${names(people)} ate standing up, and walked on.` : `${names(people)} stood there a while, and then there was nobody.`;
  },
};

function welcome(w: World, h: Happening, { id, person }: Candidate, i: number) {
  const tile = w.nav.nearestFree('unit', h.at!.x + i * 0.9 - 0.9, h.at!.z);
  const at = tile === null ? h.at! : tileCentre(tile);
  const u = addPerson(w, { ...person, since: w.state.weather.day }, 'worker', at, id);
  u.warmth = COLD;
  u.heading = Math.atan2(CENTRE.x - at.x, CENTRE.z - at.z);
  remember(w, u, 'They opened the door. I had a speech ready and forgot it.', 16, 2.5);
  w.events.push({ type: 'arrived', unitId: u.id, at: { x: u.x, z: u.z } });
  return u;
}

