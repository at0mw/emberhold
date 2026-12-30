import { DAY_LENGTH, MORALE, REST, WARMTH } from '../shared/config';
import type { Person } from '../shared/types';
import { surroundings, type ComfortSource } from './comfort';
import { buildingCentre } from './geometry';
import { homeOf } from './homes';
import { MORALE_DRIFT } from './tuning';
import type { SimUnit, World } from './world';

type Thought = Person['thoughts'][number];

/** Seconds between updates of one person's morale. */
export const MORALE_INTERVAL = 1;
const MAX_THOUGHTS = 4;
/** How much of the comfort around their home, and around wherever they are, people feel. */
const COMFORT_FELT = { home: 0.6, here: 0.4 };
const PLEASURES: Record<ComfortSource, string[]> = {
  park: ['I took my boots off in the park. Only for a second.', 'Someone saved me a seat by the ferns.', 'There is a green bit now. I walk past it on purpose.'],
  tree: ['The lights in our tree were on when I got up.', 'I counted the lanterns twice. All still glowing.', 'It smells of pine and warm wax out there.'],
  arboretum: ['The big trees under the glass still have birds in them. I heard one.', 'I ate my lunch under a real oak.', 'It smells of leaves by the Arboretum. Actual leaves.'],
  paving: ['No more mud on my boots.', 'I can hear people coming home now. Proper footsteps.', 'I walked the whole street without falling over.'],
};

const has = (u: SimUnit, trait: Person['traits'][number]) => u.person.traits.includes(trait);

/** A steady choice for each person, so thoughts do not flicker. */
const voice = (u: SimUnit, lines: string[]) => lines[u.id % lines.length];

/** Remembering the same thing again renews it rather than doubling it. */
export function remember(w: World, u: SimUnit, text: string, effect: number, days: number) {
  if (effect < 0 && has(u, 'brave')) return;
  const from = w.state.time;
  u.memories = u.memories.filter((m) => m.text !== text && m.until > from);
  u.memories.push({ text, effect, from, until: from + days * DAY_LENGTH });
}

export function mourn(w: World, lost: SimUnit) {
  const { first } = lost.person;
  for (const u of w.state.units.values()) {
    if (u === lost) continue;
    const { person: p } = u;
    if (p.partnerId === lost.id) remember(w, u, `${first} is gone. I still set out two cups.`, -40, 2);
    else if (lost.person.parentIds.includes(u.id)) remember(w, u, `${first} was my child. There is nothing else to say.`, -45, 2.2);
    else if (p.parentIds.includes(lost.id)) remember(w, u, `I keep listening for ${first} at the door.`, -38, 2);
    else if (p.parentIds.some((id) => lost.person.parentIds.includes(id))) remember(w, u, `${first} would have laughed at me for crying.`, -30, 2);
    else {
      remember(w, u, voice(u, [
        `We lost ${first}. Nobody has touched their mug.`, `${first} still owed me a card game.`,
        `I keep saving a place for ${first}.`, `${first} deserved to see the thaw.`,
      ]), u.person.homeId !== null && u.person.homeId === lost.person.homeId ? -14 : -9, 1.6);
    }
  }
}

/** For someone who died old and in bed: sad, but not a wound. */
export function sayGoodbye(w: World, gone: SimUnit) {
  const { first } = gone.person;
  for (const u of w.state.units.values()) {
    if (u === gone) continue;
    const { person: p } = u;
    if (p.partnerId === gone.id) remember(w, u, `${first} went in the night, holding my hand. We had all that time.`, -16, 1.5);
    else if (p.parentIds.includes(gone.id)) remember(w, u, `I have ${first}'s old scarf on today.`, -11, 1.5);
    else remember(w, u, voice(u, [`Old ${first} would have had something to say about this.`, `${first} got to be old. Imagine that.`, `We told stories about ${first} until late.`]), -3, 1);
  }
}

export function updateMorale(w: World, u: SimUnit) {
  const thoughts = [...circumstances(w, u), ...memories(w, u)];
  const target = Math.max(0, Math.min(100, thoughts.reduce((sum, t) => sum + t.effect, MORALE.base)));
  const { person: p } = u;
  const step = MORALE_DRIFT * MORALE_INTERVAL;
  p.morale += Math.max(-step, Math.min(step, target - p.morale));
  p.thoughts = thoughts.map((t) => ({ text: t.text, effect: Math.round(t.effect) })).filter((t) => t.effect !== 0)
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, MAX_THOUGHTS);
}

function memories(w: World, u: SimUnit): Thought[] {
  const { time } = w.state;
  return u.memories.filter((m) => m.until > time)
    .map((m) => ({ text: m.text, effect: (m.effect * (m.until - time)) / (m.until - m.from) }));
}

function circumstances(w: World, u: SimUnit): Thought[] {
  const { person: p } = u;
  const { units } = w.state;
  const thoughts: Thought[] = [];
  const feel = (effect: number, ...lines: string[]) => thoughts.push({ text: voice(u, lines), effect });

  if (has(u, 'cheerful')) feel(15, 'It could be worse. It could be Tuesday.', 'Something good is bound to turn up.', 'I taught the kettle to whistle in tune.');
  if (has(u, 'gloomy')) feel(-12, 'The sun is only visiting.', 'I give the roof a week.', 'Everyone is being very brave. It is exhausting.');

  const home = homeOf(w, u);
  if (!home) feel(-10, 'I sleep by the Core with my boots on.', 'A door of my own would be nice. Or a wall.', 'My pillow is a sack of bolts.');
  else if (!home.operational) feel(-12, 'There is ice on the inside of our window.', 'The heating is off and so is the milk.', 'I wore every sock I own to bed.');
  else feel(8, 'Warm bed, warm floor, warm feet.', 'The windows glow when I walk home.', 'Our door sticks, but it is our door.');

  const around = surroundings(w, u), atHome = home && surroundings(w, buildingCentre(home));
  const pleasure = around.comfort * COMFORT_FELT.here + (atHome?.comfort ?? 0) * COMFORT_FELT.home;
  const source = atHome?.best ?? around.best;
  if (source) feel(pleasure, ...PLEASURES[source]);

  const partner = p.partnerId === null ? undefined : units.get(p.partnerId);
  if (partner) {
    const { first } = partner.person;
    if (partner.downed !== null) feel(-20, `${first} is hurt. Please, somebody.`);
    else if (home && partner.person.homeId === home.id) feel(10, `${first} warms my side of the bed first.`, `${first} snores. I would not change it.`, `${first} saved me the good spoon.`);
    else feel(4, `I look for ${first} in every crowd.`);
  }
  const child = [...units.values()].find((o) => o.kind === 'child' && o.person.parentIds.includes(u.id));
  if (child) feel(6, `${child.person.first} asked me what grass was.`, `${child.person.first} drew me with six arms. Accurate.`, `${child.person.first} has my ears, poor thing.`);

  if (u.kind === 'child') feel(10, 'I made a snow husk. He is friendly.', 'I found a very good stick.', 'I am nearly as tall as the door handle.');
  if (u.warmth < WARMTH.retreatAt) feel(-14, 'I cannot feel my hands.', 'My eyelashes froze together.', 'Even my thoughts are cold.');
  else if (u.warmth < 50) feel(-4, 'It is a two-scarf sort of day.', 'My nose left some time ago.');
  if (u.sick !== null) feel(-6 - u.sick * 8, 'My head is full of hot sand.', 'I coughed so hard I saw the summer.', 'I am fine. Stop looking at me.');
  if (u.rest < REST.tired && !u.asleep) feel(-8, 'My eyes keep closing without asking me.', 'I put salt in the tea and drank it anyway.', 'I leaned on the shovel and woke up later.');
  if (w.hungry) feel(-14, 'Supper was hot water with ambitions.', 'I dreamt about toast again.', 'My stomach is writing letters of complaint.');
  if (!w.fuelled) feel(-15, 'The Core has gone quiet. I hate the quiet.', 'We are burning nothing, and it shows.');
  return thoughts;
}
