import { playSfx } from '../audio';
import { buildingCentre, costEntries, isExplored, missingFor } from '../input/entities';
import { findHearth, hearthCost, raidWarning, stageWarmth } from '../input/hearth';
import { answerTo, deepNeeds } from '../input/burrows';
import { distance, HEARTH as CORE } from '../input/wilds';
import { ageName, nextTier, hearthRefusal } from '../shared/ages';
import { BUILDINGS, BURROWS, DEEP, HEARTH, SEASONS, SPRING, THRIVING, TIERS } from '../shared/config';
import type { Cost, GameState, GoalKind, Site } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, compass, h, setClass, setContent, setHidden, setText, setVar } from './dom';
import { moreHands, thriving } from './growth';
import { icon } from './icons';
import { seasonLeft } from './times';

type State = Readonly<GameState>;

export const GOALS: Record<GoalKind, { name: string; icon: string; about: string }> = {
  winter: { name: 'The first Deep Winter', icon: 'deepWinter', about: 'The cold most holds never came out of. See it through once, and you know you can.' },
  thriving: { name: 'A hold that thrives', icon: 'heart', about: `Somewhere people would choose to live. All of this at once, for ${THRIVING.days} days on end.` },
  hearth: { name: 'The Great Hearth', icon: 'hearth', about: 'A fire that needs no coal, for everyone who kept the small one. Each stage warms more land.' },
  spring: { name: 'Bring back spring', icon: 'tower', about: 'Eight old heat towers stand dead out in the wilds. Relight them, and the land around them thaws for good.' },
  deep: { name: 'What lies below', icon: 'king', about: 'Something sends them, night after night. Find out what, and call it up into the light. Whether raids end after that is for you to say.' },
};
const ORDER: readonly GoalKind[] = ['winter', 'thriving', 'hearth', 'spring', 'deep'];
/** Nothing sends raiders where there are none. */
const isMeant = (state: Readonly<GameState>, kind: GoalKind) => kind !== 'deep' || state.mode !== 'peaceful';

interface Step { text: string; cost?: Cost; warning?: string; action?: { label: string; run(): void } }

const towers = (state: State) => [...state.sites.values()].filter(({ kind }) => kind === 'tower').sort((a, b) => a.needsHearth - b.needsHearth || distance(a, CORE) - distance(b, CORE));
const isLit = ({ progress }: Site) => progress >= 1;

const YEAR = Object.values(SEASONS).reduce((sum, { days }) => sum + days, 0);
function winterStep({ season, winterCoal, stock }: State): Step {
  const { days, ambient, name } = SEASONS.deepWinter;
  if (season.kind === 'deepWinter') return { text: `Day ${season.day} of ${season.length}. Keep the fire fed and everyone close.` };
  const left = seasonLeft(season) + (season.next === 'deepWinter' ? 0 : SEASONS[season.next].days);
  const need = Math.ceil(winterCoal / 50) * 50;
  return { text: `${name} comes ${left <= 1 ? 'tomorrow' : `in ${left} days`}. It is ${-ambient}° colder and lasts ${days} days. ${need ? `The fires you have now will burn about ${need} coal in that time, and you have ${Math.floor(stock.coal)}.` : ''}` };
}

function deepStep({ state, controller, stage }: HudContext): Step {
  const { deep, weather } = state;
  if (deep.beaten) {
    return deep.sealed ? { text: 'The burrows are sealed, and nights are for sleeping. Open them, and there will be raids again.', action: { label: 'Open the burrows', run: () => controller.sealBurrows(false) } }
      : { text: 'It is dead, but plenty is left down there that knows the way up. Seal the burrows for peace, or leave them open and keep fighting. You can change your mind either way.', action: { label: 'Seal the burrows', run: () => controller.sealBurrows(true) } };
  }
  const king = state.enemies.get(deep.kingId ?? -1);
  if (king) return { text: 'It is up here, now.', action: { label: 'Go there', run: () => stage.focus(king) } };
  const open = [...state.burrows.values()].filter((burrow) => burrow.closed === 0 && isExplored(state, burrow) && !state.wave.entries.some(({ x, z }) => x === burrow.x && z === burrow.z))
    .sort((a, b) => distance(a, CORE) - distance(b, CORE))[0];
  const action = open ? { label: 'Show me one', run: () => controller.visit(open.id) } : undefined;
  if (deep.collapsed < DEEP.needs) {
    return { text: `${deepNeeds(state)}. Send ${answerTo(state).rifles} rifles or more by day, and right-click it. It stays shut for ${BURROWS.collapse.nights} nights.`, cost: BURROWS.collapse.cost, action };
  }
  const needs = deepNeeds(state);
  if (needs) return { text: `${needs}. Collapsing burrows keeps them quiet meanwhile.`, action };
  return {
    text: `Select a burrow by day and call up the ${DEEP.name}. It fights at the mouth, and calls others to its side.${deep.wounds > 0.05 ? ` It still carries ${Math.round(deep.wounds * 100)}% of the harm done to it.` : ''}`,
    cost: DEEP.cost, warning: weather.isNight ? 'Not by night' : 'Bring a dozen soldiers, with Walkers in front', action,
  };
}

/** What stands between the hold and a goal just now, and the way there. */
function nextStep(context: HudContext, kind: GoalKind): Step {
  const { state, controller, stage } = context;
  if (kind === 'deep') return deepStep(context);
  if (kind === 'winter') return winterStep(state);
  if (kind === 'thriving') {
    const more = moreHands(state.population);
    return { text: state.population < THRIVING.people ? `More beds, then more people: by pod, by birth, or found out in the wilds.${more && more.people < THRIVING.people ? ` With ${more.people}, ${more.allows}.` : ''}` : `Enough people are here. Keep everything above in good order: ${Math.floor(state.thrivingDays)} of ${THRIVING.days} days so far.` };
  }
  if (kind === 'spring') {
    const all = towers(state);
    const dark = all.filter((site) => !isLit(site));
    const known = dark.filter((site) => site.found);
    const ready = known.find((site) => site.needsHearth <= state.hearth.stage);
    const go = (site: Site) => ({ label: 'Show me', run: () => { controller.visit(site.id); } });
    if (!dark.length) return { text: 'Every tower burns. Spring is spreading over the last of the land.' };
    if (ready) return { text: `A tower can be relit in the ${compass(ready.x - CORE.x, ready.z - CORE.z)}, ${Math.round(distance(ready, CORE))} tiles out. Send a few people by day, and soldiers if something sleeps there.`, cost: SPRING.cost, action: go(ready) };
    if (known.length) return { text: `The next tower you know of stands too deep in the cold until the Great Hearth reaches stage ${known[0].needsHearth}.`, action: go(known[0]) };
    return { text: `${dark.length === 1 ? 'The last tower has' : `${dark.length} towers have`} not been found yet. Send people out by day, or climb a radio mast to see further.` };
  }
  const hearth = findHearth(state);
  const { stage: reached, raising } = state.hearth;
  if (!hearth) {
    const next = nextTier(state.tier);
    if (state.tier < BUILDINGS.hearth.tier && next !== null) {
      const core = [...state.buildings.values()].find((building) => building.kind === 'core');
      return { text: `It takes the craft of the ${ageName(BUILDINGS.hearth.tier)}. ${state.tierProgress === null ? `Advance the Core to the ${TIERS[next].name} first.` : 'The Core is advancing already.'}`, cost: state.tierProgress === null ? TIERS[next].cost : undefined, action: core && { label: 'Go to the Core', run: () => controller.visit(core.id) } };
    }
    return { text: `Lay the foundations on open ground, ${BUILDINGS.hearth.size} tiles across. That is the first stage.`, cost: BUILDINGS.hearth.cost, warning: raidWarning(state) ?? undefined, action: { label: 'Choose a place', run: () => controller.layOut('hearth') } };
  }
  const look = { label: 'Go there', run: () => { controller.select([hearth.id]); stage.focus(buildingCentre(hearth)); } };
  if (hearth.progress < 1) return { text: `The foundations are ${Math.floor(hearth.progress * 100)}% done. The more builders, the sooner.`, action: look };
  if (raising !== null) return { text: `Stage ${reached + 1} is ${Math.floor(raising * 100)}% done. Anyone with building work helps.`, action: look };
  if (reached >= HEARTH.stages) return { text: 'It burns for good.', action: look };
  const { radius } = stageWarmth(reached + 1), early = hearthRefusal(state);
  if (early) return { text: `${early}. Its warmth will reach ${radius} tiles.`, action: look };
  return { text: `Raise stage ${reached + 1} of ${HEARTH.stages}. Its warmth will reach ${radius} tiles.`, cost: hearthCost(state) ?? undefined, warning: raidWarning(state) ?? undefined, action: look };
}

function pips(state: State, kind: GoalKind): ('done' | 'now' | '')[] {
  if (kind === 'hearth') return Array.from({ length: HEARTH.stages }, (_, i) => (i < state.hearth.stage ? 'done' : i === state.hearth.stage && (state.hearth.raising !== null || (i === 0 && findHearth(state))) ? 'now' : ''));
  if (kind === 'spring') return towers(state).sort((a, b) => b.thaw - a.thaw).map((site) => (site.thaw >= 1 ? 'done' : isLit(site) ? 'now' : ''));
  const { reached } = state.goals[kind];
  if (kind === 'deep') return [...Array.from({ length: DEEP.needs }, (_, i) => (i < state.deep.collapsed ? 'done' as const : '' as const)), reached !== null ? 'done' : state.deep.wounds > 0 ? 'now' : ''];
  if (kind === 'winter') return Array.from({ length: YEAR }, (_, i) => (reached !== null || i < state.weather.day - 1 ? 'done' : i === state.weather.day - 1 ? 'now' : ''));
  return reached !== null ? Array.from({ length: THRIVING.days }, () => 'done' as const) : [];
}

/** What there is to hope for: a small mark that can be ignored, and a calm panel behind it. */
export function createGoals(context: HudContext): Component & { panel: HTMLElement } {
  const { state, controller, tooltips } = context;
  const marks = ORDER.map((kind) => {
    const node = h('span', { class: 'goal-mark' }, h('i'), icon(GOALS[kind].icon));
    const fill = setVar(node, '--level');
    const done = setClass(node, 'is-reached');
    const absent = setHidden(node);
    return { node, update() { absent(!isMeant(state, kind)); fill(state.goals[kind].progress); done(state.goals[kind].reached !== null); } };
  });
  const element = button({ class: 'goal-chip', label: 'Great goals', onclick: () => { controller.goalsOpen = !controller.goalsOpen; playSfx('open'); } }, ...marks.map(({ node }) => node), h('span', {}, 'Great goals'));
  tooltips.attach(element, () => ({
    title: 'Great goals', hotkey: 'Shift G', body: 'Something to hope for, whenever you are ready. Nothing is lost by leaving them be.',
    facts: ORDER.filter((kind) => isMeant(state, kind)).map((kind) => `${GOALS[kind].name}: ${state.goals[kind].reached === null ? `${Math.floor(state.goals[kind].progress * 100)}%` : 'done'}`),
  }));
  const open = setClass(element, 'is-on');

  const rows = ORDER.map((kind) => {
    const about = h('p', { class: 'goal-about' }, GOALS[kind].about);
    const track = h('div', { class: 'goal-pips' });
    const status = h('small');
    const checks = h('ul', { class: 'goal-checks', hidden: kind !== 'thriving' });
    const setChecks = setContent(checks);
    const text = h('p', { class: 'goal-next' });
    const cost = h('div', { class: 'costs' });
    const warning = h('p', { class: 'goal-warning' });
    let step: Step = { text: '' };
    const act = button({ class: 'ghost', onclick: () => { controller.goalsOpen = false; step.action?.run(); } });
    const setTrack = setContent(track);
    const setStatus = setText(status);
    const setNext = setText(text);
    const setCost = setContent(cost);
    const setWarning = setText(warning);
    const setAct = setText(act);
    const noWarning = setHidden(warning);
    const noAct = setHidden(act);
    const node = h('article', { class: `goal goal--${kind}` }, h('div', { class: 'goal-crest' }, icon(GOALS[kind].icon)),
      h('div', {}, h('header', {}, h('h3', {}, GOALS[kind].name), status), about, checks, track, text, warning, h('footer', {}, cost, act)));
    const reached = setClass(node, 'is-reached');
    const absent = setHidden(node);
    return { node, update() {
      absent(!isMeant(state, kind));
      const { progress, reached: day } = state.goals[kind];
      reached(day !== null);
      setStatus(day === null ? `${Math.floor(progress * 100)}%` : `Done on day ${day}`);
      const list = pips(state, kind);
      setTrack(list.join(), () => list.map((mark) => h('i', { class: mark && `is-${mark}` })));
      step = day !== null && kind === 'winter' ? { text: 'Behind you. The next one will find you ready.' } : day !== null && kind === 'thriving' ? { text: 'It was so, and it is written down. Nobody can take that back.' } : nextStep(context, kind);
      if (kind === 'thriving' && day === null) {
        const conditions = thriving(state);
        setChecks(JSON.stringify(conditions), () => conditions.map(({ name, value, met }) => h('li', { class: met ? 'is-met' : '', label: `${name}: ${value}${met ? '' : ', not yet'}` }, icon(met ? 'check' : 'plus'), h('span', {}, name), h('b', {}, value))));
      }
      setNext(step.text);
      const missing = step.cost ? missingFor(state.stock, step.cost) : [];
      setCost(JSON.stringify([step.cost ?? null, missing]), () => costEntries(step.cost ?? {}).map(([resource, amount]) => h('span', { class: `cost res-${resource}${missing.includes(resource) ? ' is-missing' : ''}` }, icon(resource), String(amount))));
      setWarning(step.warning ?? '');
      noWarning(!step.warning);
      setAct(step.action?.label ?? '');
      noAct(!step.action);
    } };
  });
  const shut = button({ class: 'close', label: 'Close', onclick: () => { controller.goalsOpen = false; } }, icon('close'));
  const panel = h('section', { class: 'panel goals', label: 'Great goals', hidden: true }, h('header', {}, icon('goal'), h('h2', {}, 'Great goals'), h('kbd', {}, 'Shift G'), shut),
    h('p', { class: 'goals-word' }, 'No hurry, and no end to the game. Life goes on after each of them.'), h('div', { class: 'goals-list' }, ...rows.map(({ node }) => node)));
  const hidePanel = setHidden(panel);
  let shown = false;
  let elapsed = Infinity;

  return {
    element, panel,
    update({ dt }) {
      open(controller.goalsOpen);
      if (controller.goalsOpen !== shown) { shown = controller.goalsOpen; elapsed = Infinity; if (!shown && panel.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); }
      hidePanel(!shown);
      if ((elapsed += dt) < 0.25) return;
      elapsed = 0;
      for (const { update } of marks) update();
      if (shown) for (const { update } of rows) update();
    },
  };
}

const PRAISE: Record<GoalKind, { title: string; line: string }> = {
  winter: { title: 'Deep Winter is behind you', line: 'The worst the year has came, and went, and the fire is still here.' },
  thriving: { title: 'A hold that thrives', line: 'Everyone has a bed, a meal and somebody to share it with. It was never only about staying alive.' },
  hearth: { title: 'The Great Hearth burns', line: 'It will burn when everyone who built it is a story. Nobody here need fear the dark again.' },
  deep: { title: 'The Hollow King is dead', line: 'What sent them is gone. What happens to the burrows is for you to say.' },
  spring: { title: 'Spring', line: 'There is water running somewhere, and nobody has to boil it first.' },
};

/** A warm moment across the whole view. The game goes on behind it and after it. */
export function createCelebration({ state, controller }: HudContext): Component {
  const element = h('section', { class: 'celebration', role: 'status', hidden: true });
  const queue: GoalKind[] = [];
  let current: GoalKind | null = null;
  function next() {
    current = queue.shift() ?? null;
    if (!current) { element.hidden = true; element.replaceChildren(); return; }
    // The story says it better, being about these people.
    const told = state.story.filter(({ kind }) => kind === 'goal').at(-1 - queue.length)?.text;
    const { title, line } = PRAISE[current];
    element.replaceChildren(h('div', { class: 'celebration-glow' }), h('div', { class: 'celebration-crest' }, icon(GOALS[current].icon)), h('small', {}, `Day ${state.goals[current].reached ?? state.weather.day}`), h('h2', {}, title),
      h('p', {}, told ?? line), current === 'deep' ? h('div', { class: 'celebration-choice' },
        button({ class: 'cta', onclick: () => { controller.sealBurrows(true); next(); } }, 'Seal the burrows for peace'),
        button({ class: 'cta', onclick: () => { playSfx('click'); next(); } }, 'Leave them open')) : button({ class: 'cta', onclick: () => { playSfx('click'); next(); } }, 'Carry on'),
      ...(current === 'deep' ? [h('small', {}, 'You can change this at any time under Great goals')] : []));
    element.hidden = false;
  }
  return {
    element,
    update({ events }) {
      if (state.status !== 'playing') { if (current) { queue.length = 0; next(); } return; }
      for (const event of events) if (event.type === 'goalReached') queue.push(event.goal);
      if (!current && queue.length) next();
    },
  };
}
