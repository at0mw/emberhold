import type { Cost, ResourceKind, Vec2 } from '../../shared/types';
import { reveal } from '../exploration';
import { CENTRE, distance, tileCentre } from '../geometry';
import { remember } from '../morale';
import { TRADITIONS } from '../people/names';
import { tellVisit } from '../story';
import { bearing, list } from '../story/words';
import type { World } from '../world';
import { option, type Tale } from './index';

/** Worth of one of each, and how much of anything a hold of so many likes to have. */
const WORTH: Record<ResourceKind, number> = { food: 1, wood: 0.8, coal: 0.9, steel: 1.5 };
const COMFORTABLE: Record<ResourceKind, (people: number) => number> = {
  food: (n) => 80 + n * 10, wood: () => 200, coal: (n) => 200 + n * 6, steel: () => 200,
};
/** What changes hands, by the size of the hold; the trader has to live too. */
const SIZE = { base: 60, perPerson: 5, most: 300 }, SHARE = 0.85;
const CHART = { food: 30, radius: 9 };

const KINDS = Object.keys(WORTH) as ResourceKind[];
const amounts = (cost: Cost) => list((Object.keys(cost) as ResourceKind[]).map((k) => `${cost[k]} ${k}`));
const inTens = (n: number) => Math.max(10, Math.round(n / 10) * 10);

export const unknownSite = (w: World) => [...w.state.sites.values()].filter((s) => !s.found)
  .sort((a, b) => distance(a, CENTRE) - distance(b, CENTRE))[0];

export const trader: Tale = {
  weight: ({ state: { stock } }) => (!KINDS.some((k) => stock[k] > 90) ? 0 : Math.min(stock.coal, stock.food * 1.5) < 120 ? 2.5 : 1),

  begin(w) {
    const { stock, population } = w.state;
    const rng = w.peopleRng;
    const plenty = (k: ResourceKind) => stock[k] / COMFORTABLE[k](population);
    const [poorest, poor, rich, richest] = [...KINDS].sort((a, b) => plenty(a) - plenty(b));
    const size = Math.min(SIZE.most, SIZE.base + population * SIZE.perPerson);
    const deal = (id: string, give: ResourceKind, get: ResourceKind) => {
      const worth = Math.min(size, Math.max(size / 3, stock[give] * 0.6 * WORTH[give]));
      return { id, give: { [give]: inTens(worth / WORTH[give]) } as Cost, get: { [get]: inTens((worth * SHARE) / WORTH[get]) } as Cost };
    };
    w.fate.deals = [deal('first', richest, poorest), deal('second', rich, poor)];
    const people = TRADITIONS[rng.int(TRADITIONS.length)], sex = rng.next() < 0.5 ? 'female' : 'male';
    const name = `${people[sex][rng.int(people[sex].length)]} ${people.last[rng.int(people.last.length)]}`;
    w.fate.trader = name;
    const stranger = unknownSite(w);
    const text = [
      `${name} has pulled a sledge in out of the white and is stamping both boots by the Core. ${sex === 'female' ? 'She' : 'He'} is short of ${richest} and long on ${poorest}, and would like to be gone before dusk.`,
      `A bell rang to the ${bearing({ x: CENTRE.x + rng.range(-9, 9), z: CENTRE.z + rng.range(-9, 9) })} and turned out to be hung on a sledge. ${name} buys, sells and complains about the weather, in that order.`,
      `${name} has walked between the last fires for eleven winters and says ours is the best kept. That may be the opening of a bargain: there is ${poorest} on the sledge, and ${sex === 'female' ? 'she' : 'he'} keeps looking at our ${richest}.`,
    ][rng.int(3)];
    return {
      title: 'A trader at the gate', text, personIds: [], strangers: [], at: gate(w),
      choices: [
        ...w.fate.deals.map(({ id, give, get }) => option(id, `Take the ${Object.keys(get)[0]}`, `Give ${amounts(give)}, get ${amounts(get)}.`, give)),
        ...(stranger ? [option('chart', 'Share a meal and the news', `Costs ${CHART.food} food. Marks something out in the wilds on our map.`, { food: CHART.food })] : []),
        option('pass', 'Send the trader on', 'Costs nothing and brings nothing.'),
      ],
      fallback: 'pass',
    };
  },

  settle(w, h, choiceId) {
    const { trader: name } = w.fate;
    const deal = w.fate.deals.find((d) => d.id === choiceId);
    if (deal) {
      for (const k of Object.keys(deal.get) as ResourceKind[]) w.state.stock[k] += deal.get[k]!;
      tellVisit(w, 'trade', { name, give: Object.keys(deal.give)[0], get: Object.keys(deal.get)[0] }, h.at);
      return `${name} took ${amounts(deal.give)} and left ${amounts(deal.get)}.`;
    }
    if (choiceId === 'chart') {
      const site = unknownSite(w);
      if (site) reveal(w, site, CHART.radius);
      const where = site ? bearing(site) : 'north';
      for (const u of w.state.units.values()) remember(w, u, 'We had company for supper, and news from somewhere else.', 5, 1);
      tellVisit(w, 'chart', { name, where }, h.at);
      return `${name} ate for two and drew us something worth a look to the ${where}.`;
    }
    return `${name} shrugged, tightened the ropes and walked on.`;
  },
};

/** Open ground a little way from the Core. */
function gate(w: World): Vec2 | null {
  const angle = w.peopleRng.range(0, Math.PI * 2);
  const tile = w.nav.nearestFree('unit', CENTRE.x + Math.sin(angle) * 8, CENTRE.z + Math.cos(angle) * 8);
  return tile === null ? null : tileCentre(tile);
}
