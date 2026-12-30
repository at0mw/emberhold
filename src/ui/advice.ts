import { playSfx } from '../audio';
import { findCore, missingFor } from '../input/entities';
import { bareVeins, RUNS_DEEP } from '../input/supplies';
import { distance, HEARTH } from '../input/wilds';
import { ageRefusal, nextTier } from '../shared/ages';
import { BUILDINGS, DAY_LENGTH, MAX_POPULATION, POD, RESEARCH, researchRefusal, TIERS } from '../shared/config';
import type { ResearchKind, ResourceKind } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, h, setHidden, setText } from './dom';
import { moreHands } from './growth';
import { icon } from './icons';
import { seasonLeft } from './times';

interface Hint { id: string; icon: string; text: string; action?: { label: string; run(): void } }

/** Seconds of game time: how long one stays, the breath between two, and how long the same subject then rests. */
const STAY = 75, BREATH = 50, REST = DAY_LENGTH * 2;
/** Days ahead at which something running out is worth a word. */
const SOON = 4;
const SHORT_OF_STEEL = 60;
const KINDS = Object.keys(RESEARCH) as ResearchKind[];
/** What people go and fetch from the ground around the hold. */
const PLACES: Partial<Record<ResourceKind, { name: string; icon: string }>> = { coal: { name: 'coal seams', icon: 'coal' }, steel: { name: 'wrecks', icon: 'steel' }, wood: { name: 'trees', icon: 'wood' } };
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const spell = (n: number) => WORDS[n] ?? String(n);

/** Everything worth saying as things stand, the most pressing first. */
function hints({ state, controller, supplies }: HudContext): Hint[] {
  const { season, stock, tier, population, beds, pod } = state;
  const found: Hint[] = [];
  const left = seasonLeft(season);

  if (season.next === 'deepWinter' && left <= SOON && state.coalBurn > 0) {
    const short = Math.ceil((state.winterCoal - stock.coal) / 50) * 50;
    if (short > 0) found.push({ id: 'winter', icon: 'deepWinter', text: `Deep Winter ${left <= 1 ? 'tomorrow' : `in ${left} days`}: about ${short} more coal would see you through it without digging.` });
  }
  const [vein] = bareVeins(state);
  if (vein && stock.steel < SHORT_OF_STEEL && !missingFor(stock, BUILDINGS.mine.cost).length && ![...state.buildings.values()].some(({ kind }) => kind === 'mine')) {
    found.push({ id: 'mine', icon: 'mine', text: 'Steel is short. A Mine takes only wood, and on an iron vein it never runs out.', action: { label: 'Build a Mine', run: () => { controller.layOut('mine'); controller.visit(vein.id); } } });
  }
  for (const [kind, { name, icon: mark }] of Object.entries(PLACES) as [ResourceKind, { name: string; icon: string }][]) {
    const days = supplies.daysLeft(kind);
    if (days === null || days >= SOON) continue;
    const time = days < 1.5 ? 'about a day' : `about ${Math.round(days)} days`;
    found.push({ id: `near-${kind}`, icon: mark, text: RUNS_DEEP[kind] ? `At this pace the ${name} near home last ${time} more. ${tier > 1 ? 'A Storehouse beside one digs deeper, and it never runs out.' : 'The Furnace Age brings tools to dig deeper, and there are more further out.'}` : `At this pace the ${name} near home last ${time} more. ${kind === 'steel' ? 'A Mine on an iron vein never runs out.' : kind === 'wood' ? 'They grow back where some are left standing, and Shift F plants new ones.' : 'There are more further out.'}` });
  }
  const { research } = state, study = [...state.buildings.values()].find(({ kind }) => kind === 'study');
  if (!study && population >= 6 && stock.wood >= BUILDINGS.study.cost.wood! + (tier === 1 && state.tierProgress === null ? TIERS[2].cost.wood! * 1.5 : 60)) {
    found.push({ id: 'study', icon: 'study', text: 'There is wood to spare for a Study. A few people at desks work out better stoves, tools and guns for the whole hold.', action: { label: 'Build a Study', run: () => controller.layOut('study') } });
  }
  if (study && study.progress >= 1 && !research.queue.length && !controller.researchOpen && KINDS.some((kind) => researchRefusal(state, kind) === null)) {
    found.push({ id: 'studies', icon: 'study', text: 'The desks in the Study are empty. There is more to work out.', action: { label: 'Choose what', run: () => controller.showResearch(true) } });
  }
  const room = beds - population;
  const more = moreHands(population);
  const why = more ? ` With ${more.people} people, ${more.allows}.` : '';
  if (room > 0 && !pod.offer && !pod.incoming && pod.cooldown <= 0 && !missingFor(stock, POD.cost).length) {
    found.push({ id: 'pod', icon: 'pod', text: `${spell(room)} ${room === 1 ? 'bed is' : 'beds are'} free. Call a pod, and someone will come down to you.${why}`, action: { label: 'Call a pod', run: () => controller.callPod() } });
  }
  const after = nextTier(tier);
  if (after !== null && state.tierProgress === null && ageRefusal(state, after) === null) {
    const next = TIERS[after];
    const core = findCore(state);
    if (!missingFor(stock, next.cost).length && core) found.push({ id: 'age', icon: 'upgrade', text: `You have what the ${next.name} takes: a hotter Core, better roads and more to build.`, action: { label: 'See what it brings', run: () => controller.visit(core.id) } });
  }
  if (room <= 0 && population < MAX_POPULATION && !missingFor(stock, BUILDINGS.habitat.cost).length && ![...state.buildings.values()].some(({ kind, progress }) => kind === 'habitat' && progress < 1)) {
    found.push({ id: 'beds', icon: 'habitat', text: `Every bed is taken. Another habitat makes room for ${BUILDINGS.habitat.beds}.${why}`, action: { label: 'Build a habitat', run: () => controller.layOut('habitat') } });
  }
  const people = [...state.units.values()];
  if (people.length && people.reduce((sum, { person }) => sum + person.morale, 0) / people.length < 48 && !missingFor(stock, BUILDINGS.park.cost).length) {
    found.push({ id: 'spirits', icon: 'park', text: 'Spirits are low, and low spirits work slowly. A park or a few lantern trees by the homes would help.', action: { label: 'Build a park', run: () => controller.layOut('park') } });
  }
  const tower = [...state.sites.values()].filter((site) => site.kind === 'tower' && site.found && site.progress < 1 && site.needsHearth <= state.hearth.stage).sort((a, b) => distance(a, HEARTH) - distance(b, HEARTH))[0];
  if (tower && population >= 8 && !state.weather.isNight) found.push({ id: 'tower', icon: 'tower', text: 'One of the old heat towers can be relit. Spring would come back to the land around it.', action: { label: 'Show me', run: () => controller.visit(tower.id) } });
  if (tier >= BUILDINGS.hearth.tier && state.hearth.stage === 0 && !controller.goalsOpen && !people.some(({ activity }) => activity === 'downed')) {
    if (!missingFor(stock, BUILDINGS.hearth.cost).length && ![...state.buildings.values()].some(({ kind }) => kind === 'hearth')) found.push({ id: 'hearth', icon: 'hearth', text: 'There is enough in store to lay the foundations of a Great Hearth, a fire that needs no coal.', action: { label: 'Tell me more', run: () => { controller.goalsOpen = true; } } });
  }
  return found;
}

/** After the guide: one quiet suggestion at a time, fitting the moment, and none at all when there is a fight on. */
export function createAdvice(context: HudContext, guide: { readonly enabled: boolean; readonly finished: boolean }): Component {
  const { state, session } = context;
  const rested = new Map<string, number>();
  let current: Hint | null = null;
  let since = 0;
  let quietUntil = state.time + BREATH;

  const mark = h('span', { class: 'advice-mark' });
  const text = h('p');
  const act = button({ class: 'link', onclick: () => { const run = current?.action?.run; leave(); run?.(); } });
  const setLine = setText(text);
  const setAct = setText(act);
  const noAct = setHidden(act);
  const element = h('section', { class: 'suggestion', label: 'Suggestion', hidden: true }, mark, h('div', {}, text, act),
    button({ class: 'close', label: 'Not now', onclick: () => { playSfx('click'); leave(); } }, icon('close')));
  const hide = setHidden(element);

  function leave() {
    if (current) rested.set(current.id, state.time + REST);
    current = null;
    quietUntil = state.time + BREATH;
    if (element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
  let elapsed = 0;
  return {
    element,
    update({ dt }) {
      const welcome = guide.enabled && guide.finished && !session.planning && !state.wave.active && !state.happening && !state.pod.offer;
      hide(!welcome || !current);
      if (!welcome || (elapsed += dt) < 0.5) return;
      elapsed = 0;
      if (current && state.time - since > STAY) leave();
      if (!current && state.time < quietUntil) return;
      const now = hints(context).filter(({ id }) => (rested.get(id) ?? 0) <= state.time);
      const same = current && now.find(({ id }) => id === current!.id);
      // Dealt with, or no longer true: it goes without a word.
      if (current && !same) return leave();
      const next = same ?? now[0];
      if (!next) return;
      if (!same) { since = state.time; mark.replaceChildren(icon(next.icon)); }
      current = next;
      setLine(next.text);
      setAct(next.action?.label ?? '');
      noAct(!next.action);
    },
  };
}
