import { FAMILY, LIFE, NODES, RESEARCH, REST, skillFactor, SKILLS, TRAITS, knows } from '../shared/config';
import type { Controller } from '../input/controller';
import type { GameState, Person, SkillKind, TraitKind, Unit, UnitActivity } from '../shared/types';
import { fullHealth, isOnWatch, isSoldier } from '../input/people';
import { isWaiting, reasonFor } from '../input/jobs';
import { isOutInWilds, warmthLeft } from '../input/wilds';
import { REASON_TEXT } from './jobs';
import { h, setText, setVar } from './dom';
import { icon } from './icons';
import { createFace, face } from './portrait';
import type { Tooltips } from './tooltip';

export const SKILL_KINDS = Object.keys(SKILLS) as SkillKind[];
export const LOW_WARMTH = 35;
const LOW_HEALTH = 0.4;

const ACTIVITY_ICON: Record<UnitActivity, string> = {
  idle: 'idle', moving: 'walk', gathering: 'labour', hauling: 'walk', building: 'hammer', farming: 'greenhouse', attacking: 'attack',
  warming: 'heat', resting: 'bed', arming: 'barracks', tending: 'help', playing: 'play', downed: 'warn', collapsed: 'moon',
};
export const ACTIVITY: Record<UnitActivity, string> = {
  idle: 'Nothing to do', moving: 'On the move', gathering: 'Gathering', hauling: 'Hauling', building: 'Building',
  farming: 'Tending the dome', attacking: 'Fighting', warming: 'Warming up by the heat', resting: 'Resting at home', arming: 'Changing outfit',
  tending: 'Saving a life', playing: 'Playing', downed: 'Down, and bleeding warmth', collapsed: 'Passed out, worn through',
};

export function activityIcon(unit: Unit, state: Readonly<GameState>): string {
  if (isSearching(unit, state)) return 'search';
  if (isWaiting(unit)) return 'waiting';
  if (unit.activity === 'idle' && isOnWatch(state, unit)) return 'barracks';
  const node = unit.activity === 'gathering' ? state.nodes.get(unit.targetId ?? -1) : undefined;
  if (node) return NODES[node.kind].yields;
  if (unit.activity === 'farming' && isMining(state, unit)) return 'steel';
  if (unit.activity === 'farming' && isStudying(state, unit)) return 'study';
  if (isNursed(state, unit)) return 'sickbay';
  return unit.activity === 'hauling' && unit.carrying ? unit.carrying.kind : ACTIVITY_ICON[unit.activity];
}

export function activityOf(unit: Unit, controller: Controller): string {
  const { state } = controller.game;
  // A road has no entity to aim at, which tells laying one from any other building.
  if (unit.activity === 'building' && state.burrows.has(unit.targetId ?? -1)) return state.burrows.get(unit.targetId!)!.work?.deep ? 'Letting a lamp down the burrow' : 'Bringing down the burrow';
  if (unit.activity === 'building' && unit.targetId === null) return isPlanting(state, unit) ? 'Planting saplings' : 'Laying the road';
  if (unit.activity === 'gathering' && state.nodes.get(unit.targetId ?? -1)?.marked) return 'Clearing trees';
  if (unit.activity === 'farming' && isMining(state, unit)) return 'Mining steel';
  if (unit.activity === 'farming' && isStudying(state, unit)) return state.research.queue.length ? `Studying ${RESEARCH[state.research.queue[0]].name.toLowerCase()}` : 'Reading, for want of anything to study';
  if (unit.activity === 'farming' && isUnderTrees(state, unit)) return knows(state, 'synthesis') ? 'Working the Synthesiser' : 'Tending the Arboretum';
  if (isNursed(state, unit)) return 'In bed in the sickbay';
  if (unit.asleep && unit.activity === 'resting') return 'Asleep';
  if (unit.asleep && unit.activity === 'moving') return 'Off to bed';
  if (unit.asleep && unit.activity === 'warming') return 'Asleep by the fire';
  if (unit.activity === 'idle' && isOnWatch(state, unit)) return 'On watch';
  if (unit.activity !== 'moving') return ACTIVITY[unit.activity];
  return controller.headingOf(unit)?.text ?? (isSoldier(unit) && unit.job === null ? 'Heading to their post' : ACTIVITY.moving);
}

/** Whether the nearest tile marked out within reach is for a tree rather than for a road. */
function isPlanting({ plans }: Readonly<GameState>, { x, z }: Unit): boolean {
  let nearest = 1.7, planting = false;
  for (const { kind, approved, tx, ty } of plans.values()) {
    if (!approved || (kind !== 'paving' && kind !== 'sapling')) continue;
    const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - z);
    if (d < nearest) { nearest = d; planting = kind === 'sapling'; }
  }
  return planting;
}

const isMining = ({ buildings }: Readonly<GameState>, unit: Unit) => buildings.get(unit.targetId ?? -1)?.kind === 'mine';
const isNursed = ({ buildings }: Readonly<GameState>, unit: Unit) => unit.activity === 'resting' && buildings.get(unit.insideId ?? -1)?.kind === 'sickbay';
const isStudying = ({ buildings }: Readonly<GameState>, unit: Unit) => buildings.get(unit.targetId ?? -1)?.kind === 'study';
const isUnderTrees = ({ buildings }: Readonly<GameState>, unit: Unit) => buildings.get(unit.targetId ?? -1)?.kind === 'arboretum';

/** Nobody takes a step while time stands still, whatever they were told. */
export const isHeldUp = (unit: Unit, { session }: Controller) => session.frozen && unit.activity === 'moving';

/** What someone is doing and, when somebody decided it, who. */
export function doingText(unit: Unit, controller: Controller): string {
  if (unit.onWall !== null && unit.activity === 'idle') return 'On guard up on the wall';
  const doing = `${activityOf(unit, controller)}${isHeldUp(unit, controller) ? ', once time runs' : ''}`;
  const why = reasonFor(controller.game.state, unit);
  return why === 'waiting' || why === 'post' ? REASON_TEXT[why] : why ? `${doing} (${REASON_TEXT[why]})` : doing;
}

/** At work on a place in the wilds, rather than still walking to it. */
export const isSearching = (unit: Unit, state: Readonly<GameState>) => unit.activity !== 'moving' && unit.activity !== 'downed' && unit.activity !== 'collapsed' && state.sites.has(unit.targetId ?? -1);

/** Far from any warmth: how long they have, or null for those who are not. */
export function exposureOf(unit: Unit, state: Readonly<GameState>): string | null {
  if (!isOutInWilds(state, unit)) return null;
  const left = warmthLeft(state, unit);
  return left === null ? 'Out in the wilds' : `Out in the wilds, ${Math.ceil(left)}s of warmth left`;
}

/** The most pressing thing about someone, if anything is. */
export function troubleOf(unit: Unit, state: Readonly<GameState>): { icon: string; text: string; urgent: boolean } | null {
  if (unit.activity === 'downed') return { icon: 'warn', text: `Down. ${Math.ceil(unit.downed ?? 0)}s to save them`, urgent: true };
  if (unit.warmth < LOW_WARMTH) return { icon: 'snow', text: unit.warmth <= 0 ? 'Freezing to death' : 'Freezing', urgent: unit.warmth <= 0 };
  if (unit.hp / fullHealth(unit) < LOW_HEALTH) return { icon: 'help', text: 'Badly hurt', urgent: false };
  if (unit.activity === 'collapsed') return { icon: 'moon', text: 'Passed out for want of sleep', urgent: false };
  if (unit.rest < REST.exhausted && !unit.asleep) return { icon: 'moon', text: 'About to drop. Let them sleep', urgent: true };
  if (unit.sick !== null) return { icon: 'sick', text: sickText(unit.sick), urgent: false };
  const exposure = exposureOf(unit, state);
  if (exposure) return { icon: 'wilds', text: exposure, urgent: false };
  if (unit.rest < REST.tired && !unit.asleep) return { icon: 'moon', text: 'Tired, and slow for it', urgent: false };
  if (unit.person.homeId === null) return { icon: 'homeless', text: 'No home', urgent: false };
  return null;
}

export const sickText = (sick: number) => `${sick > 0.7 ? 'Very ill' : 'Ill with fever'}. A warm bed is what helps`;
export const ageOf = ({ age }: Person) => String(Math.floor(age));
/** What the years mean for someone, once they mean anything. */
export const yearsText = ({ age }: Person) => (age >= LIFE.frail ? 'Very old, and tires easily' : age >= LIFE.old ? 'Getting on, and a little slower' : null);

export function createSkills(person: Person, tooltips: Tooltips) {
  const rows = SKILL_KINDS.map((kind) => {
    const level = h('b');
    const node = h('div', { class: 'skill' }, h('span', {}, SKILLS[kind].name), h('i'), level);
    const setLevel = setText(level);
    const setFill = setVar(node, '--level');
    tooltips.attach(node, () => ({ title: SKILLS[kind].name, body: SKILLS[kind].description, facts: ['3 is ordinary, 10 is a master', 'Grows with practice'] }));
    const update = ({ skills }: Person) => {
      // The bar is the exact level, so practice shows as it creeps towards the next whole number.
      setLevel(Math.floor(skills[kind]));
      setFill(skills[kind] / 10);
      node.classList.toggle('is-strong', skills[kind] >= 6);
    };
    update(person);
    return { node, update };
  });
  return { node: h('div', { class: 'skills' }, ...rows.map(({ node }) => node)), update: (now: Person) => { for (const { update } of rows) update(now); } };
}

export function traitChips(traits: readonly TraitKind[], tooltips: Tooltips): HTMLElement {
  return h('div', { class: 'traits' }, ...traits.map((trait) => {
    const { name, description, good } = TRAITS[trait];
    const node = h('span', { class: `trait ${good ? 'is-good' : 'is-bad'}` }, name);
    tooltips.attach(node, () => ({ title: name, body: description }));
    return node;
  }));
}

/** The whole of a stranger on one card, for choosing between them. */
export function introduction(person: Person, tooltips: Tooltips, likeness: HTMLElement = face(person, 'worker')): HTMLElement[] {
  return [
    h('div', { class: 'intro' }, likeness, h('div', {}, h('h3', {}, person.first, ' ', h('span', {}, `${person.last}, ${ageOf(person)}`)), h('p', {}, person.story))),
    createSkills(person, tooltips).node, traitChips(person.traits, tooltips),
  ];
}

/** The same card for those who cannot hover or see it. */
export const describePerson = (person: Person) =>
  [`Aged ${ageOf(person)}`, person.story, ...SKILL_KINDS.map((kind) => `${SKILLS[kind].name} ${Math.floor(person.skills[kind])}`), ...person.traits.map((trait) => `${TRAITS[trait].name}: ${TRAITS[trait].description}`)].join('. ');

/** Someone's face as a button that leads to them. */
export function createPersonLink(label: string, onclick: (event: MouseEvent) => void) {
  const frame = createFace();
  const node = h('button', { class: 'person-link', label, onclick }, frame.node);
  node.type = 'button';
  node.addEventListener('mousedown', (event) => event.preventDefault());
  return { node, set: (unit: Unit) => frame.set(unit.person, unit.kind) };
}

export const childrenOf = (state: Readonly<GameState>, id: number) => [...state.units.values()].filter((unit) => unit.person.parentIds.includes(id));

/** How a household is getting on, in a sentence. */
export function householdStory(residents: readonly Unit[], state: Readonly<GameState>, free: number): string {
  if (!residents.length) return 'Nobody lives here yet';
  const parent = residents.find((unit) => residents.some((other) => other.id === unit.person.partnerId));
  if (!parent) return residents.filter((unit) => unit.kind !== 'child').length > 1 ? 'Housemates. Time may make more of it' : `${residents[0].person.first} has the place to themselves`;
  const partner = residents.find((unit) => unit.id === parent.person.partnerId)!;
  const couple = `${parent.person.first} and ${partner.person.first} are a couple`;
  if (parent.person.sex === partner.person.sex) return couple;
  const children = childrenOf(state, parent.id).length;
  if (children >= FAMILY.maxChildren) return `${couple}, with a full house`;
  if (!free) return `${couple}. A free bed would make room for a child`;
  if (state.stock.food < FAMILY.childFood) return `${couple}. More food would let them raise a child`;
  return `${couple}, hoping for ${children ? 'another' : 'a'} child`;
}

/** How well someone would shoot, traits included. */
const marksmanship = ({ skills, traits }: Person) => skillFactor(skills.shooting) * (traits.includes('deadeye') ? 1.2 : 1);
export const bestShot = <T extends { person: Person }>(people: readonly T[]): T | null =>
  people.reduce<T | null>((best, next) => (!best || marksmanship(next.person) > marksmanship(best.person) ? next : best), null);

export interface TeamReport { best: Record<SkillKind, Person | null>; strong: SkillKind[]; warnings: string[] }

const CAPABLE = 3.5;
const STRONG = 6;
const LACKING: Record<SkillKind, string> = {
  shooting: 'Nobody here is much of a shot. Nights will be long',
  building: 'No real builder, so everything goes up slowly',
  farming: 'No one with a feel for growing food',
  labour: 'Nobody is used to hard labour',
  learning: 'Nobody here has read much',
};

export function teamReport(people: readonly Person[]): TeamReport {
  const best = Object.fromEntries(SKILL_KINDS.map((kind) => [kind, people.reduce<Person | null>((top, p) => (!top || p.skills[kind] > top.skills[kind] ? p : top), null)])) as TeamReport['best'];
  const level = (kind: SkillKind) => best[kind]?.skills[kind] ?? 0;
  const warnings = (['shooting', 'building', 'farming', 'labour'] as const).filter((kind) => level(kind) < CAPABLE).map((kind) => LACKING[kind]);
  if (new Set(people.map((person) => person.sex)).size < 2) warnings.push('Without both a woman and a man, no children until orbit sends someone');
  return { best, strong: SKILL_KINDS.filter((kind) => level(kind) >= STRONG), warnings };
}

/** The most rounded group: every skill covered, a couple possible, good company. */
export function suggestTeam<T extends { person: Person }>(pool: readonly T[], size: number): T[] {
  let winner: T[] = [];
  let top = -Infinity;
  const score = (team: T[]) => {
    const people = team.map(({ person }) => person);
    const { best, warnings } = teamReport(people);
    // A good head is welcome, but nobody is left behind for want of one.
    const cover = SKILL_KINDS.filter((kind) => kind !== 'learning').reduce((sum, kind) => sum + Math.min(8, best[kind]!.skills[kind]) * 2, 0);
    const depth = people.reduce((sum, p) => sum + SKILL_KINDS.reduce((all, kind) => all + p.skills[kind], 0) * 0.25 + p.traits.reduce((all, t) => all + (TRAITS[t].good ? 1.2 : -1.2), 0), 0);
    return cover + depth - warnings.length * 12;
  };
  const search = (from: number, team: T[]) => {
    if (team.length === size) { const value = score(team); if (value > top) { top = value; winner = team; } return; }
    for (let i = from; i <= pool.length - (size - team.length); i++) search(i + 1, [...team, pool[i]]);
  };
  search(0, []);
  return winner;
}

export const groupOf = (unit: Unit) => (unit.kind === 'child' ? 'children' : isSoldier(unit) ? 'soldiers' : 'villagers');
export const skillIcon = (kind: SkillKind) => icon(({ labour: 'labour', building: 'hammer', farming: 'greenhouse', shooting: 'rifleman', learning: 'study' } as const)[kind]);
