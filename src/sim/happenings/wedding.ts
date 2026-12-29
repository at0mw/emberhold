import type { Happening } from '../../shared/types';
import { buildingCentre, CENTRE } from '../geometry';
import { homeOf } from '../homes';
import { remember } from '../morale';
import { tellWedding } from '../story';
import type { SimUnit, World } from '../world';
import { option, type Tale } from './index';

/** Morale of a couple who feel like it. */
const HAPPY = 58;
const FEAST = { base: 25, perPerson: 5 };

/** A couple who came down together or met here, both well and in good heart. */
function findCouple(w: World): [SimUnit, SimUnit] | null {
  for (const a of w.state.units.values()) {
    const b = a.person.partnerId === null || a.wed ? undefined : w.state.units.get(a.person.partnerId);
    if (b && !b.wed && isReady(w, a) && isReady(w, b)) return [a, b];
  }
  return null;
}
const isReady = (w: World, u: SimUnit) => u.downed === null && u.sick === null && u.person.morale >= HAPPY && w.state.time >= u.mourningUntil;

const coupleOf = (w: World, h: Happening) => h.personIds.map((id) => w.state.units.get(id)).filter((u): u is SimUnit => u !== undefined && u.downed === null);

export const wedding: Tale = {
  weight: (w) => (findCouple(w) ? 1.6 : 0),

  begin(w) {
    const couple = findCouple(w);
    if (!couple) return null;
    const [a, b] = couple.map((u) => u.person), home = homeOf(w, couple[0]);
    const food = FEAST.base + w.state.population * FEAST.perPerson;
    const text = [
      `${a.first} and ${b.first} want to be married, properly, with everybody there. ${b.first} has been practising a speech at the coal seam, where nobody was supposed to hear it.`,
      `${a.first} has cut two rings out of a hull plate, and ${b.first} has said yes to both. They would like a day for it. They would settle for an evening.`,
      `It turns out ${a.first} ${a.last} and ${b.first} ${b.last} have been engaged since the week they met and thought we all knew. We did. The question is how much of a party the larder can stand.`,
    ][w.peopleRng.int(3)];
    return {
      title: `${a.first} and ${b.first}`, text, personIds: couple.map((u) => u.id), strangers: [], at: home ? buildingCentre(home) : { ...CENTRE },
      choices: [
        option('feast', 'A feast for everyone', `Costs ${food} food. Lifts the whole hold for days.`, { food }),
        option('words', 'A few words by the Core', 'Costs nothing. The two of them will be happy enough.'),
        option('wait', 'Not while things are like this', 'They will wait, and try not to mind.'),
      ],
      fallback: 'words',
    };
  },

  holds: (w, h) => coupleOf(w, h).length === 2,

  settle(w, h, choiceId) {
    const couple = coupleOf(w, h), [a, b] = couple.map((u) => u.person);
    const feel = (ours: string, effect: number, days: number, theirs: string, lift: number, length: number) => {
      for (const u of w.state.units.values()) {
        if (couple.includes(u)) remember(w, u, ours, effect, days);
        else if (lift > 0) remember(w, u, theirs, lift, length);
      }
    };
    if (choiceId === 'wait') {
      feel('We will do it when the weather turns. Everyone says that.', -6, 1.5, '', 0, 0);
      return `${a.first} and ${b.first} put the rings back in the tin.`;
    }
    for (const u of couple) u.wed = true;
    if (choiceId === 'feast') feel('We danced on the warm stones until the lamps went down.', 22, 3, `I ate too much and danced with everyone. ${a.first} cried first.`, 13, 2.2);
    else feel('It took five minutes, and I remember all of it.', 13, 2, `${a.first} and ${b.first} said it out loud by the Core.`, 3, 1);
    tellWedding(w, choiceId === 'feast', couple);
    return choiceId === 'feast' ? `${a.first} and ${b.first} are married, and there is not a crumb left.` : `${a.first} and ${b.first} are married. It was over before the tea was.`;
  },
};
