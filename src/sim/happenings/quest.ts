import { BURROWS, QUEST, WOODS } from '../../shared/config';
import type { Cost, QuestKind, ResourceKind, Vec2 } from '../../shared/types';
import { shutCount } from '../below';
import { reveal } from '../exploration';
import { CENTRE, distance } from '../geometry';
import { packOf } from '../packs';
import { TRADITIONS } from '../people/names';
import { beginQuest } from '../quests';
import { bearing, list, number } from '../story/words';
import { bed } from '../wildgen';
import { addSite, isArmed, type SimQuest, type World } from '../world';
import { findPlace, isOpenGround } from './expedition';
import { option, type Tale } from './index';

const FROM_DAY = 5;
/** Rifles without which nobody asks a hold to go anywhere near the frozen. */
const GUNS = { hunt: 2, convoy: 2, burrow: 3 };
const FURTHEST_DEN = 80, SIGHT = 7;
/** Goods on the lost sledges, and what lies around them. */
const LOAD = { food: 70, coal: 90, steel: 60 }, COMPANY = 4;
const REWARDS: Record<QuestKind, Cost> = {
  hunt: { steel: 70, coal: 60 }, convoy: { steel: 40 }, burrow: { coal: 100, steel: 60 }, grove: { food: 90 },
};
/** Holds that are doing well are thanked accordingly. */
const thanks = (kind: QuestKind, day: number): Cost => Object.fromEntries((Object.entries(REWARDS[kind]) as [ResourceKind, number][])
  .map(([k, n]) => [k, Math.round((n * Math.min(2, 1 + day / 40)) / 5) * 5]));

interface Lead { targetId: number; at: Vec2 | null; needed: number }

/** Something there is to do of each kind, if there is. */
const LEADS: Record<QuestKind, (w: World) => Lead | null> = {
  hunt(w) {
    const [den] = [...w.state.sites.values()].filter((s) => s.kind === 'den' && distance(s, CENTRE) < FURTHEST_DEN && packOf(w, s.id).length > 0)
      .sort((a, b) => distance(a, CENTRE) - distance(b, CENTRE));
    return den ? { targetId: den.id, at: { x: den.x, z: den.z }, needed: packOf(w, den.id).length } : null;
  },
  convoy(w) {
    const at = findPlace(w);
    return at && { targetId: -1, at, needed: 1 };
  },
  burrow(w) {
    if (w.state.mode === 'peaceful' || w.state.deep.sealed || shutCount(w) >= BURROWS.collapse.most) return null;
    const open = [...w.state.burrows.values()].filter((b) => b.closed === 0);
    const b = open[w.rng.int(open.length)];
    return { targetId: b.id, at: { x: b.x, z: b.z }, needed: 1 };
  },
  grove: () => ({ targetId: -1, at: null, needed: QUEST.saplings }),
};
const KINDS = Object.keys(LEADS) as QuestKind[];

export const quest: Tale = {
  weight: ({ state: { quest: taken, weather, population } }) => (taken || weather.day < FROM_DAY || population < 7 ? 0 : 1.3),

  begin(w) {
    const { rng, state } = w;
    const guns = [...state.units.values()].filter((u) => isArmed(u) && u.downed === null).length;
    const kinds = KINDS.filter((kind) => kind === 'grove' || guns >= GUNS[kind]);
    // Not the same favour twice running, if there is another to ask.
    const others = kinds.filter((kind) => kind !== w.fate.asked?.kind);
    const pool = others.length > 0 ? others : kinds, kind = pool[rng.int(pool.length)];
    const lead = LEADS[kind](w);
    if (!lead) return null;
    const people = TRADITIONS[w.peopleRng.int(TRADITIONS.length)], sex = w.peopleRng.next() < 0.5 ? 'female' : 'male';
    const giver = `${people[sex][w.peopleRng.int(people[sex].length)]} ${people.last[w.peopleRng.int(people.last.length)]}`;
    const reward = thanks(kind, state.weather.day), where = lead.at ? bearing(lead.at) : '';
    const promised = list((Object.keys(reward) as ResourceKind[]).map((k) => `${reward[k]} ${k}`));
    const { title, text, task } = asking(kind, giver, where, lead.needed);
    w.fate.asked = { id: w.nextId++, kind, title, task, at: lead.at, targetId: lead.targetId, done: 0, needed: lead.needed, eta: 0, until: 0, reward, giver };
    return {
      title, text, personIds: [], strangers: [], at: lead.at,
      choices: [
        option('take', 'We will do it', `${task} There are ${number(QUEST.days)} days for it, and ${promised} in thanks.`),
        option('pass', 'Not this time', 'Nobody will hold it against us.'),
      ],
      fallback: 'pass',
    };
  },

  holds: (w) => w.fate.asked !== null && isThere(w, w.fate.asked),

  settle(w, _h, choiceId) {
    const asked = w.fate.asked!;
    if (choiceId !== 'take') return `${asked.giver} said it was only a question, and wished us a warm night.`;
    if (asked.kind === 'convoy') asked.targetId = leaveLoad(w, asked.at!);
    const site = w.state.sites.get(asked.targetId);
    if (site && !site.found) {
      site.found = true;
      w.events.push({ type: 'siteFound', siteId: site.id, at: { x: site.x, z: site.z } });
    }
    if (asked.at) reveal(w, asked.at, SIGHT);
    beginQuest(w, asked);
    return `We gave ${asked.giver} our word. ${asked.task}`;
  },
};

function isThere(w: World, { kind, targetId, at }: SimQuest) {
  switch (kind) {
    case 'hunt': return packOf(w, targetId).length > 0;
    case 'convoy': return isOpenGround(w, at!);
    case 'burrow': return !w.state.deep.sealed && w.state.burrows.get(targetId)?.closed === 0;
    case 'grove': return true;
  }
}

/** The sledges, and those who found them first. */
function leaveLoad(w: World, at: Vec2) {
  const site = addSite(w, { kind: 'supplies', x: at.x, z: at.z, contents: { ...LOAD }, person: null });
  const turn = w.rng.range(0, Math.PI * 2);
  for (let i = 0; i < COMPANY; i++) {
    const angle = turn + (i / COMPANY) * Math.PI * 2;
    const tile = { x: at.x + Math.sin(angle) * 3.4, z: at.z + Math.cos(angle) * 3.4 };
    if (w.nav.isFreeAt('enemy', tile.x, tile.z)) bed(w, i === 3 ? 'stalker' : 'husk', site.id, tile);
  }
  return site.id;
}

function asking(kind: QuestKind, giver: string, where: string, needed: number): { title: string; text: string; task: string } {
  switch (kind) {
    case 'hunt': return {
      title: 'The pack on the road', task: `Clear out the den to the ${where}.`,
      text: `${giver} runs the mail between the last fires, and has lost two dogs to whatever sleeps to the ${where}. "There were ${number(needed)} of them when I stopped counting. You have rifles. I have a whistle."`,
    };
    case 'convoy': return {
      title: 'The lost sledges', task: `Bring in the load to the ${where}. Something is asleep beside it.`,
      text: `${giver} came in on foot, which is not how anybody sets out. The sledges are still to the ${where}, loaded, with something curled up in the snow around them. Whoever fetches the load can keep it.`,
    };
    case 'burrow': return {
      title: 'A neighbour below the hill', task: `Collapse the burrow to the ${where}.`,
      text: `The radio found a voice this morning: ${giver}, from a hold with nine people and one gun. What comes out of the burrow to the ${where} goes to them when it does not come to us. They cannot reach it. We can.`,
    };
    case 'grove': return {
      title: 'Seeds in a tin', task: `Plant ${number(needed)} saplings, anywhere at all (${WOODS.hotkey}).`,
      text: `${giver} has carried a tin of pine seed for six winters, looking for ground worth putting it in, and thinks this may be it. "I do not want to see them grown. I would like to see them planted."`,
    };
  }
}
