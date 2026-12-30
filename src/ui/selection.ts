import { KINDS, sum, whereGoodsLie } from '../shared/stores';
import { ageNeeds, ageRefusal, hearthRefusal } from '../shared/ages';
import { BUILDINGS, BURROWS, COMFORT, craftOf, DEEP, ENEMIES, HEARTH as GREAT, NODES, RANKS, SITES, SKILLS, TIERS, UNITS, isWall, buildingHp, wallGrade, WALL_MADE_OF, knows, NIGHT_STOVES } from '../shared/config';
import type { NextTier, Building, Burrow, Cost, Outfit, Plan, Site, Unit, UnitKind } from '../shared/types';
import { buildingCentre, costEntries, findEntity, isWarm, maxHp, nameOf, temperatureAt, type Entity } from '../input/entities';
import { studyStatus, underStudy } from './research';
import { canAct, countUnits, farmersOf, freeBeds, freePlots, fullHealth } from '../input/people';
import { answerTo, BURROW_NAME, burrowNotes, canChallenge, canCollapse } from '../input/burrows';
import { hearthCost, raidWarning, stageWarmth } from '../input/hearth';
import { isAmenity, isLivedIn, ratingOf } from '../input/comfort';
import { planCost, planName, planStatus, totalCost, planIcon } from '../input/plans';
import { distance, HEARTH, siteNotes } from '../input/wilds';
import { createActions } from './actions';
import { createBar } from './bar';
import type { Component, HudContext } from './context';
import { button, compass, degrees, h, setClass, setHidden, setText, setVar } from './dom';
import { ageGifts } from './growth';
import { icon } from './icons';
import { createJobRow } from './jobs';
import { createPersonLink, doingText, householdStory, LOW_WARMTH } from './people';
import { drawPerson } from './person';
import { createFace } from './portrait';

const MAX_TILES = 24;
const COMFORT_REFRESH_MS = 400;

interface Drawing { nodes: HTMLElement[]; update(): void }

export function createSelection(context: HudContext): Component {
  const { state, session, controller, tooltips } = context;
  const element = h('section', { class: 'panel selection', label: 'Selection' });
  const hide = setHidden(element);
  let signature = '';
  let drawing: Drawing | null = null;

  /** Anything that changes which nodes exist belongs here; everything else is a cheap value update. */
  function signatureOf(entities: Entity[]): string {
    if (entities.length !== 1) return entities.map((entity) => (entity.type === 'unit' ? `${entity.value.id}${entity.value.kind}` : entity.value.id)).join();
    const [entity] = entities;
    if (entity.type === 'unit') return `${entity.value.id}|${entity.value.kind === 'child'}`;
    if (entity.type === 'plan') return `plan${entity.value.id}|${state.tier}`;
    if (entity.type === 'site') return `${entity.value.id}|${entity.value.progress >= 1}|${entity.value.needsHearth > state.hearth.stage}`;
    if (entity.type === 'burrow') return `${entity.value.id}|${canCollapse(state, entity.value)}|${canChallenge(state)}|${state.deep.beaten}|${state.deep.sealed}`;
    if (entity.type !== 'building') return String(entity.value.id);
    const { id, progress, kind, residentIds, outfitting } = entity.value;
    return [id, progress < 1, kind === 'core' && `${state.tier}${state.tierProgress !== null}`, kind === 'hearth' && `${state.hearth.stage}${state.hearth.raising !== null}`, residentIds.join(), BUILDINGS[kind].farmSlots ? farmersOf(state, entity.value).map((unit) => unit.id).join() : '', kind === 'study' && underStudy(state)?.name, outfitting.map(({ unitId, outfit }) => unitId + outfit).join(), BUILDINGS[kind].outfits ? comingToChange(id).map(({ unitId, outfit }) => unitId + outfit).join() : ''].join('|');
  }

  /** A hole in the ground, what is known of it, and what can be done about it. */
  function drawBurrow(burrow: Burrow): Drawing {
    const status = h('p'), danger = h('p', { class: 'site-danger' }), where = h('p');
    const setStatus = setText(status), setDanger = setText(danger), setWhere = setText(where), quiet = setHidden(danger);
    const digging = createBar('progress', 'Work');
    const idle = setHidden(digging.node);
    const updates: (() => void)[] = [];
    const goers = () => controller.party().flatMap((id) => state.units.get(id) ?? []);
    const act = (label: string, mark: string, cost: Cost, body: string, run: () => void) => {
      const go = button({ class: 'plan-go', onclick: run }, icon(mark), label);
      const who = h('small');
      const setWho = setText(who);
      const prices = costEntries(cost).map(([kind, amount]) => ({ kind, amount, node: h('span', { class: `cost res-${kind}` }, icon(kind), String(amount)) }));
      tooltips.attach(go, () => ({ title: label, body, warning: goers().length < answerTo(state).rifles ? 'That is not many for it' : null }));
      updates.push(() => {
        const party = goers();
        setWho(party.length ? `${party.length === 1 ? party[0].person.first : `${party.length} people`} would go. Select others first to send them instead` : 'Nobody is armed. Select people first');
        for (const { kind, amount, node } of prices) node.classList.toggle('is-missing', state.stock[kind] < amount);
      });
      return h('div', { class: 'burrow-act' }, go, prices.length > 0 && h('div', { class: 'costs' }, ...prices.map(({ node }) => node)), who);
    };
    const { deep } = state;
    const acts = [
      canCollapse(state, burrow) && act('Collapse it', 'hammer', BURROWS.collapse.cost, `Shuts it for ${BURROWS.collapse.nights} nights. The others send a few more meanwhile.`, () => controller.sendBelow(burrow.id, false)),
      canCollapse(state, burrow) && canChallenge(state) && act(`Call up the ${DEEP.name}`, 'king', DEEP.cost, 'It comes up angry and fights at the mouth. Bring everything you have.', () => controller.sendBelow(burrow.id, true)),
    ].filter((node) => node !== false);
    const seal = deep.beaten && h('div', { class: 'burrow-act' }, button({ class: 'plan-go', onclick: () => controller.sealBurrows(!deep.sealed) }, icon(deep.sealed ? 'burrow' : 'calm'), deep.sealed ? 'Open all burrows' : 'Seal all burrows'),
      h('small', {}, deep.sealed ? 'There will be raids again.' : 'No more raids, until you open them again.'));
    return {
      nodes: [h('div', { class: 'portrait portrait--site' }, icon('burrow')), h('div', { class: 'details details--site' }, h('h2', {}, BURROW_NAME), status, danger, where, digging.node), (acts.length > 0 || seal) && h('div', { class: 'burrow-acts' }, ...acts, seal)].filter((node) => node !== false),
      update() {
        const notes = burrowNotes(state, burrow);
        setStatus(notes.status);
        setDanger(notes.danger ?? '');
        quiet(notes.danger === null);
        setWhere(`${Math.round(distance(burrow, HEARTH))} tiles ${compass(burrow.x - HEARTH.x, burrow.z - HEARTH.z)} of the Core, ${degrees(temperatureAt(state, burrow))} there`);
        idle(!burrow.work);
        if (burrow.work) digging.set(burrow.work.progress, `${Math.floor(burrow.work.progress * 100)}%`);
        for (const update of updates) update();
      },
    };
  }

  function drawThing(entity: Exclude<Entity, { type: 'unit' | 'site' | 'plan' | 'burrow' }>): Drawing {
    const { id } = entity.value;
    const statusNode = h('p');
    const setStatus = setText(statusNode);
    const portrait = h('div', { class: `portrait portrait--${entity.type}` }, icon(entity.value.kind));
    const cold = setClass(portrait, 'is-cold');
    const hp = createBar(entity.type === 'node' ? 'amount' : 'hp', entity.type === 'node' ? 'Remaining' : 'Health');
    const building = entity.type === 'building' ? entity.value : null;
    const work = building && (building.progress < 1 || (building.kind === 'core' && state.tierProgress !== null) || (building.kind === 'hearth' && state.hearth.raising !== null))
      ? createBar('progress', building.progress < 1 ? 'Construction' : building.kind === 'hearth' ? `Stage ${state.hearth.stage + 1}` : 'Advancing') : null;
    const subject = building?.kind === 'study' && building.progress >= 1 ? underStudy(state) : null;
    const learning = subject && createBar('progress', subject.name);
    const surroundings = building && (isLivedIn(building.kind) || isAmenity(building.kind)) ? drawComfort(building) : null;
    const extra = building && building.progress >= 1 ? (building.kind === 'hearth' ? drawStages() : BUILDINGS[building.kind].beds ? drawBeds(building) : BUILDINGS[building.kind].farmSlots ? drawPlots(building) : building.outfitting.length || comingToChange(id).length ? drawOutfitting(building) : building.kind === 'core' ? drawNextAge() : null) : null;

    return {
      nodes: [portrait, h('div', { class: `details${learning ? ' details--study' : ''}` }, h('h2', {}, nameOf(entity, state)), statusNode, learning?.node, hp.node, work?.node, surroundings?.node), ...(extra ? extra.nodes : [])],
      update() {
        const now = findEntity(state, id);
        if (!now || now.type === 'unit' || now.type === 'site' || now.type === 'plan' || now.type === 'burrow') return;
        const amount = now.type === 'node' ? now.value.amount : now.value.hp;
        hp.set(amount / maxHp(now, state), `${Math.ceil(amount)} / ${Math.round(maxHp(now, state))}`, now.type !== 'node' && amount / maxHp(now, state) < 0.35);
        setStatus(statusOf(now));
        if (now.type !== 'building') return;
        cold(!now.value.operational);
        const progress = now.value.progress < 1 ? now.value.progress : (now.value.kind === 'hearth' ? state.hearth.raising : state.tierProgress) ?? 0;
        work?.set(progress, `${Math.floor(progress * 100)}%`);
        const studied = underStudy(state)?.progress ?? 0;
        learning?.set(studied, `${Math.floor(studied * 100)}%`);
        surroundings?.update();
        extra?.update();
      },
    };
  }

  /** How pleasant it is around a building, and what would make it more so. */
  function drawComfort(building: Building) {
    const bar = createBar('comfort', 'Surroundings');
    const at = buildingCentre(building);
    const read = () => controller.game.comfortAt(at.x, at.z);
    tooltips.attach(bar.node, () => {
      const comfort = read();
      return {
        title: `Surroundings: ${ratingOf(comfort).toLowerCase()}`, body: 'People who live and work somewhere pleasant are happier, and so work faster and fight harder.',
        facts: [`Comfort ${Math.round(comfort)} of ${COMFORT.most}`, comfort >= COMFORT.most * 0.9 ? 'As nice as it gets' : 'Add a park, lantern trees or paving close by'],
      };
    });
    let refreshAt = 0;
    return {
      node: bar.node,
      update() {
        if (performance.now() < refreshAt) return;
        refreshAt = performance.now() + COMFORT_REFRESH_MS;
        const comfort = read();
        bar.set(comfort / COMFORT.most, ratingOf(comfort));
      },
    };
  }

  /** One outline or many: what they are, what they wait for and what they will cost. */
  function drawPlans(plans: Plan[]): Drawing {
    const [first] = plans;
    const counts = new Map<string, number>();
    for (const { kind } of plans) { const name = planName(kind, state); counts.set(name, (counts.get(name) ?? 0) + 1); }
    const status = h('p');
    const setStatus = setText(status);
    const cost = costEntries(plans.length > 1 ? totalCost(plans) : planCost(first.kind));
    return {
      nodes: [h('div', { class: 'portrait portrait--plan' }, icon(planIcon(first.kind))),
        h('div', { class: 'details' }, h('h2', {}, plans.length > 1 ? `${plans.length} outlines` : planName(first.kind, state)), status,
          plans.length > 1 && h('p', {}, [...counts].map(([name, count]) => `${count} × ${name}`).join(', ')),
          h('div', { class: 'costs' }, ...cost.map(([kind, amount]) => h('span', { class: `cost res-${kind}` }, icon(kind), String(amount)))))],
      update() {
        const now = plans.map(({ id }) => state.plans.get(id)).filter((plan) => plan !== undefined);
        const approved = now.filter((plan) => plan.approved).length;
        setStatus(now.length === 1 ? planStatus(state, now[0]) : `${approved ? `${approved} approved` : 'None approved yet'}${approved && approved < now.length ? `, ${now.length - approved} only ideas` : ''}`);
      },
    };
  }

  /** On their way here for an outfit, but not in line yet. */
  function comingToChange(buildingId: number): { unitId: number; outfit: Outfit }[] {
    return [...state.units.values()].flatMap((unit) => {
      const outfit = unit.targetId === buildingId ? controller.headingOf(unit)?.outfit : undefined;
      return outfit ? [{ unitId: unit.id, outfit }] : [];
    });
  }

  /** The people changing at this building, first in line first, and then those still on their way. */
  function drawOutfitting(building: Building): Drawing {
    const line = [...building.outfitting, ...comingToChange(building.id)];
    const people = line.slice(0, 6).map(({ unitId, outfit }, index) => {
      const link = createPersonLink(`${state.units.get(unitId)?.person.first ?? 'Someone'}, becoming ${UNITS[outfit].name}`, () => controller.visit(unitId));
      const setProgress = setVar(link.node, '--level');
      link.node.append(h('span', {}, h('b', {}, state.units.get(unitId)?.person.first ?? ''), h('small', {}, index < building.outfitting.length ? UNITS[outfit].name : 'On the way')), h('i', { class: 'fill' }));
      return () => {
        const unit = state.units.get(unitId);
        // Shown as they will be, so the change is something to look forward to.
        if (unit) link.set({ ...unit, kind: outfit });
        setProgress(index === 0 && building.outfitting[0]?.unitId === unitId ? building.outfitting[0]?.progress ?? 0 : 0);
        return link.node;
      };
    });
    const more = line.length - people.length;
    return {
      nodes: [h('div', { class: 'outfitting', label: 'Changing outfit' }, ...people.map((draw) => draw()), more > 0 && h('b', {}, `+${more}`))],
      update: () => { for (const draw of people) draw(); },
    };
  }

  /** What the next age would bring, for anyone wondering whether to pay for it. */
  function drawNextAge(): Drawing | null {
    const gifts = ageGifts(state.tier);
    if (!gifts.length) return null;
    const next = (state.tier + 1) as NextTier;
    const waiting = state.tierProgress === null;
    const prices = costEntries(TIERS[next].cost).map(([kind, amount]) => ({ kind, amount, node: h('span', { class: `cost res-${kind}` }, icon(kind), String(amount)) }));
    const advance = button({ class: 'plan-go hearth-raise', onclick: () => controller.upgradeTier() }, icon('upgrade'), 'Advance', h('kbd', {}, 'T'));
    const { studies, deeds } = ageNeeds(state, next);
    const line = () => { const mark = h('span', { class: 'need-mark' }), text = h('span', {}), node = h('li', {}, mark, text); return { node, met: setClass(node, 'is-met'), setMark: setText(mark), say: setText(text) }; };
    const study = line(), feats = deeds.map(line);
    const needs = waiting && (studies.wanted > 0 || deeds.length > 0) && h('div', { class: 'age-needs' }, h('h3', {}, 'It asks for'), h('ul', {}, study.node), h('p', {}, 'And any one of these'), h('ul', {}, ...feats.map(({ node }) => node)));
    return {
      nodes: [...(needs ? [needs] : []), h('div', { class: 'age-gifts' }, h('h3', {}, waiting ? `The ${TIERS[next].name} brings` : `On its way with the ${TIERS[next].name}`), h('ul', {}, ...gifts.map((gift) => h('li', {}, icon(gift.icon), gift.text))),
        waiting && h('div', { class: 'hearth-next' }, h('div', { class: 'costs' }, ...prices.map(({ node }) => node)), advance))],
      update() {
        const poor = prices.filter(({ kind, amount }) => state.stock[kind] < amount);
        for (const price of prices) price.node.classList.toggle('is-missing', poor.includes(price));
        advance.classList.toggle('is-poor', poor.length > 0 || ageRefusal(state, next) !== null);
        const now = ageNeeds(state, next);
        const show = (to: ReturnType<typeof line>, text: string, have: number, wanted: number) => { to.met(have >= wanted); to.setMark(have >= wanted ? '✓' : ''); to.say(wanted > 1 && have < wanted ? `${text}: ${have} so far` : text); };
        show(study, `Study ${now.studies.wanted} things`, now.studies.have, now.studies.wanted);
        now.deeds.forEach(({ text, have, wanted }, i) => show(feats[i], text, have, wanted));
      },
    };
  }

  /** The Great Hearth, stage by stage, and what the next one asks. */
  function drawStages(): Drawing {
    const { stage, raising } = state.hearth;
    const cost = raising === null ? hearthCost(state) : null;
    const steps = Array.from({ length: GREAT.stages }, (_, i) => {
      const { heat, radius } = stageWarmth(i + 1);
      const node = h('li', { class: i < stage ? 'is-done' : i === stage && raising !== null ? 'is-now' : '' }, icon('hearth'), h('b', {}, `+${heat}°`), h('small', {}, `${radius} tiles`));
      tooltips.attach(node, () => ({ title: `Stage ${i + 1}`, body: `Keeps ${radius} tiles around it warm, up to ${heat}° beside it. It burns no coal, and goes on when the Core is out.` }));
      return node;
    });
    const prices = costEntries(cost ?? {}).map(([kind, amount]) => ({ kind, amount, node: h('span', { class: `cost res-${kind}` }, icon(kind), String(amount)) }));
    const raise = cost && button({ class: 'plan-go hearth-raise', onclick: () => controller.raiseHearth() }, icon('upgrade'), `Raise stage ${stage + 1}`, h('kbd', {}, 'T'));
    const warning = h('p', { class: 'site-danger' });
    const setWarning = setText(warning);
    return {
      nodes: [h('div', { class: 'hearth-stages' }, h('ol', { label: 'Stages' }, ...steps), cost && h('div', { class: 'hearth-next' }, h('div', { class: 'costs' }, ...prices.map(({ node }) => node)), raise), cost && warning)],
      update() {
        for (const { kind, amount, node } of prices) node.classList.toggle('is-missing', state.stock[kind] < amount);
        raise?.classList.toggle('is-poor', prices.some(({ kind, amount }) => state.stock[kind] < amount));
        setWarning(hearthRefusal(state) ?? raidWarning(state) ?? '');
      },
    };
  }

  function drawBeds(building: Building): Drawing {
    const { beds = 0 } = BUILDINGS[building.kind];
    const updates: (() => void)[] = [];
    const slots = Array.from({ length: beds }, (_, i) => {
      const id = building.residentIds[i];
      if (id === undefined) {
        const empty = button({ class: 'bed bed--empty', label: 'Empty bed. Assign someone', onclick: () => controller.pick({ buildingId: building.id }) }, h('span', { class: 'bed-face' }, icon('plus')), h('b', {}, 'Empty'), h('small', {}, 'Assign'));
        const picking = setClass(empty, 'is-active');
        updates.push(() => picking(controller.picking?.buildingId === building.id));
        return empty;
      }
      const link = createPersonLink('', () => controller.visit(id));
      const name = h('b');
      const role = h('small');
      const setName = setText(name);
      const setRole = setText(role);
      const cold = setClass(link.node, 'is-cold');
      link.node.className = 'bed';
      link.node.append(name, role);
      updates.push(() => {
        const unit = state.units.get(id);
        if (!unit) return;
        link.set(unit);
        link.node.setAttribute('aria-label', `${unit.person.first}, resident`);
        setName(unit.person.first);
        setRole(unit.insideId === building.id ? 'At home' : unit.kind === 'child' ? 'Playing' : 'Out');
        cold(unit.warmth < LOW_WARMTH);
      });
      const leave = button({ class: 'bed-leave', label: 'Move out', onclick: () => controller.assignHome([id], null) }, icon('close'));
      tooltips.attach(leave, () => ({ title: 'Move out', body: `${state.units.get(id)?.person.first ?? 'They'} will need a bed somewhere else.` }));
      return h('div', { class: 'bed-slot' }, link.node, leave);
    });
    return { nodes: [h('div', { class: 'beds', label: 'Beds' }, ...slots)], update: () => { for (const update of updates) update(); } };
  }

  /** The dome's places, filled first, in the manner of a habitat's beds. */
  function drawPlots(dome: Building): Drawing {
    const farmers = farmersOf(state, dome), craft = craftOf(dome.kind);
    const updates: (() => void)[] = [];
    const slots = Array.from({ length: BUILDINGS[dome.kind].farmSlots ?? 0 }, (_, i) => {
      const farmer = farmers[i];
      if (!farmer) {
        const empty = button({ class: 'bed bed--empty', label: 'Empty place. Assign someone', onclick: () => controller.pick({ buildingId: dome.id }) }, h('span', { class: 'bed-face' }, icon('plus')), h('b', {}, 'Empty'), h('small', {}, 'Assign'));
        const picking = setClass(empty, 'is-active');
        updates.push(() => picking(controller.picking?.buildingId === dome.id));
        return empty;
      }
      const { id, person } = farmer;
      const link = createPersonLink('', () => controller.visit(id));
      const level = h('span', { class: 'bed-skill' });
      const doing = h('small');
      const setLevel = setText(level);
      const setDoing = setText(doing);
      const cold = setClass(link.node, 'is-cold');
      const gifted = setClass(level, 'is-strong');
      link.node.className = 'bed';
      link.node.append(level, h('b', {}, person.first), doing);
      tooltips.attach(link.node, () => {
        const now = state.units.get(id);
        return now ? { title: person.first, body: doingText(now, controller), facts: [`${SKILLS[craft].name} ${Math.floor(person.skills[craft])}`, 'Click to select'] } : null;
      });
      updates.push(() => {
        const unit = state.units.get(id);
        if (!unit) return;
        link.set(unit);
        const skill = Math.floor(person.skills[craft]);
        link.node.setAttribute('aria-label', `${person.first}, ${SKILLS[craft].name.toLowerCase()} ${skill}`);
        setLevel(skill);
        gifted(skill >= 6);
        setDoing(unit.activity === 'farming' ? (BUILDINGS[dome.kind].grows === 'food' ? 'Farming' : 'At work') : unit.activity === 'warming' ? 'Warming up' : 'On the way');
        cold(unit.warmth < LOW_WARMTH);
      });
      const leave = button({ class: 'bed-leave', label: `Send ${person.first} away`, onclick: () => { controller.send({ type: 'stop', unitIds: [id] }); } }, icon('close'));
      tooltips.attach(leave, () => ({ title: BUILDINGS[dome.kind].grows === 'food' ? 'Stop farming' : 'Send away', body: `${person.first} will wait for something else to do.` }));
      return h('div', { class: 'bed-slot' }, link.node, leave);
    });
    return { nodes: [h('div', { class: 'beds beds--plots', label: dome.kind === 'mine' ? 'Places in the mine' : dome.kind === 'study' ? 'Desks' : 'Places in the dome' }, ...slots)], update: () => { for (const update of updates) update(); } };
  }

  /** A place in the wilds: what it is, what it takes, and what might be waiting. */
  function drawSite(site: Site): Drawing {
    const { name, description } = SITES[site.kind];
    const done = site.progress >= 1;
    const status = h('p');
    const danger = h('p', { class: 'site-danger' });
    const where = h('p');
    const setStatus = setText(status);
    const setDanger = setText(danger);
    const setWhere = setText(where);
    const quiet = setHidden(danger);
    const search = done ? null : createBar('progress', site.kind === 'tower' ? 'Relit' : 'Searched');
    const portrait = h('div', { class: `portrait portrait--site${done ? ' is-done' : ''}` }, icon(site.kind));
    return {
      nodes: [portrait, h('div', { class: 'details details--site' }, h('h2', {}, name), !(done && site.kind === 'tower') && h('p', { class: 'site-about' }, description), status, danger, where, search?.node,
        done || site.needsHearth > state.hearth.stage ? null : h('p', { class: 'site-order' }, 'Select people, then right-click it to send them.'))],
      update() {
        const now = state.sites.get(site.id);
        if (!now) return;
        const notes = siteNotes(state, now);
        setStatus(notes.status);
        setDanger(notes.danger ?? '');
        quiet(notes.danger === null);
        setWhere(`${Math.round(distance(now, HEARTH))} tiles ${compass(now.x - HEARTH.x, now.z - HEARTH.z)} of the Core, ${degrees(temperatureAt(state, now))} there`);
        search?.set(now.progress, `${Math.floor(now.progress * 100)}%`);
      },
    };
  }

  function drawPeople(units: Unit[]): Drawing {
    const tiles = units.slice(0, MAX_TILES).map(({ id, person }) => {
      const frame = createFace();
      const node = button({ class: 'mate', label: person.first, onclick: (event) => controller.select([id], event.shiftKey) }, frame.node, h('span', {}, person.first), h('i', { class: 'mate-hp' }), h('i', { class: 'mate-warmth' }));
      const setHp = setVar(node, '--hp');
      const setWarmth = setVar(node, '--warmth');
      const cold = setClass(node, 'is-cold');
      const down = setClass(node, 'is-down');
      node.addEventListener('dblclick', () => controller.visit(id));
      tooltips.attach(node, () => {
        const now = state.units.get(id);
        return now ? { title: person.first, body: 'Click to select. Shift-click to leave out.', facts: [doingText(now, controller), `${Math.round(now.warmth)}% warmth`, `Morale ${Math.round(person.morale)}`] } : null;
      });
      return {
        node,
        update() {
          const now = state.units.get(id);
          if (!now) return;
          frame.set(person, now.kind);
          setHp(now.hp / fullHealth(now));
          setWarmth(now.warmth / 100);
          cold(now.warmth < LOW_WARMTH);
          down(now.activity === 'downed');
        },
      };
    });
    const counts = new Map<UnitKind, number>();
    for (const { kind } of units) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const more = units.length - tiles.length;
    const actions = createActions(context);
    const jobs = createJobRow(context, () => units.flatMap(({ id }) => state.units.get(id) ?? []));
    return {
      nodes: [h('div', { class: 'many' }, h('h2', {}, [...counts].map(([kind, count]) => countUnits(kind, count)).join(' · ')),
        h('div', { class: 'mates' }, ...tiles.map(({ node }) => node), more > 0 && h('b', {}, `+${more}`)), units.some(canAct) && jobs.node, units.some(canAct) && actions.node)],
      update() { for (const { update } of tiles) update(); jobs.update(); actions.update(); },
    };
  }

  function drawThings(things: Entity[]): Drawing {
    const entities = things.filter((entity) => entity.type !== 'plan' && entity.type !== 'burrow');
    const shown = entities.slice(0, MAX_TILES).map((entity) => {
      const { id } = entity.value;
      const node = button({ class: 'tile', label: nameOf(entity, state), onclick: (event) => controller.select([id], event.shiftKey) }, icon(entity.value.kind));
      const setHp = setVar(node, '--level');
      const cold = setClass(node, 'is-cold');
      tooltips.attach(node, () => ({ title: nameOf(entity, state), body: 'Click to select. Shift-click to remove from the group.' }));
      return {
        node,
        update() {
          const now = findEntity(state, id);
          if (now?.type !== 'building') return;
          setHp(now.value.hp / maxHp(now, state));
          cold(!now.value.operational);
        },
      };
    });
    const counts = new Map<string, number>();
    for (const entity of entities) counts.set(nameOf(entity, state), (counts.get(nameOf(entity, state)) ?? 0) + 1);
    const summary = [...counts].map(([name, count]) => `${count} ${count > 1 ? plural(name) : name}`).join(' · ');
    const more = entities.length - shown.length;
    return {
      nodes: [h('div', { class: 'many' }, h('h2', {}, summary), h('div', { class: 'tiles' }, ...shown.map(({ node }) => node), more > 0 && h('b', {}, `+${more}`)))],
      update() { for (const { update } of shown) update(); },
    };
  }

  function statusOf(entity: Exclude<Entity, { type: 'unit' | 'site' | 'plan' | 'burrow' }>): string {
    switch (entity.type) {
      case 'building': return buildingStatus(entity.value);
      case 'node': {
        const { kind, young, marked, amount, maxAmount } = entity.value;
        return marked ? 'To be cleared, roots and all' : young ? `${Math.floor((amount / maxAmount) * 100)}% grown. Villagers leave it be` : kind === 'pine' ? 'Yields wood. May grow back while others stand near' : kind === 'ironVein' ? 'Steel for good, once a Mine stands on it' : `Yields ${NODES[kind].yields}`;
      }
      case 'enemy': return entity.value.dormant ? 'Asleep, until someone comes near' : entity.value.rank ? `${RANKS[entity.value.rank].hp} times as tough as most` : ENEMIES[entity.value.kind].siege > 1 ? 'Tears buildings apart' : 'Drawn to warmth';
    }
  }

  function buildingStatus(building: Building): string {
    const def = BUILDINGS[building.kind];
    if (controller.demolishArmed === building.id) return 'Press again to demolish. Escape keeps it';
    if (building.progress < 1) return 'Under construction';
    if (building.kind === 'hearth') {
      const { stage, raising } = state.hearth;
      return raising !== null ? `Stage ${stage + 1} is going up` : stage >= GREAT.stages ? 'Finished. It burns for good' : `Stage ${stage} of ${GREAT.stages}. It needs no coal`;
    }
    if (!building.operational) {
      if (def.needsHeat && !isWarm(state, buildingCentre(building))) return def.beds ? 'Too cold to live in. Bring heat closer' : 'Too cold to run. Bring heat closer';
      if (def.heat) return 'Dark. It needs coal';
      return 'Not running';
    }
    if (def.farmSlots) {
      const free = freePlots(state, building);
      if (def.grows === 'wood' && building.workerIds.length) {
        return building.pressing ? 'Pressing wood from food and coal to spare' : knows(state, 'synthesis') ? 'Growing. It presses wood once food and coal are plentiful' : 'Growing slow, steady wood';
      }
      if (building.kind === 'mine') return building.workerIds.length ? `Bringing up steel. ${free ? `Room for ${free} more` : 'Every place is taken'}` : free === def.farmSlots ? 'Nobody is digging. It wants miners' : 'The miners are away';
      if (building.kind === 'study') return studyStatus(state, building);
      return free ? `Room for ${free === def.farmSlots ? free : `${free} more`}. Good growers ${def.grows === 'wood' ? 'bring in more wood' : 'feed more people'}` : 'Every place is taken';
    }
    if (building.kind === 'sickbay') {
      const patients = [...state.units.values()].filter(({ insideId }) => insideId === building.id).map(({ person }) => person.first);
      return patients.length ? `Looking after ${patients.join(', ')}` : 'Clean beds, and nobody in them';
    }
    if (building.onStove) return `Living on its night stove. About ${Math.ceil(building.banked * NIGHT_STOVES.lasts)}s of warmth left`;
    if (def.beds) {
      const residents = building.residentIds.map((id) => state.units.get(id)).filter((unit) => unit !== undefined);
      return householdStory(residents, state, freeBeds(building));
    }
    if (isWall(building.kind)) return building.hp < buildingHp(state, building.kind) * 0.99 ? 'Damaged. Builders mend it once it is quiet' : building.kind === 'gate' ? 'Opens for your people, and only for them' : `${WALL_MADE_OF[wallGrade(state)]}. Nobody gets through, not even your own`;
    if (building.kind === 'depot') {
      const { store, room, yard } = whereGoodsLie(state), held = Math.round(sum(store)), kinds = KINDS.filter((kind) => store[kind] >= 1);
      return `Holds ${held} of ${room}${kinds.length ? `: ${kinds.map((kind) => `${Math.round(store[kind])} ${kind}`).join(', ')}` : ''}.${sum(yard) >= 1 ? ` ${Math.round(sum(yard))} more lie in the open by the Core` : ''}`;
    }
    if (building.kind === 'park') return 'Somewhere to sit under the lanterns';
    if (building.kind === 'tree') return 'Lit from dusk to dawn';
    if (building.outfitting.length) return `Fitting out ${state.units.get(building.outfitting[0].unitId)?.person.first ?? 'someone'}`;
    if (def.heat) return 'Burning bright';
    return def.outfits ? 'Ready to arm your people' : def.needsHeat ? 'Warm and running' : 'Ready';
  }

  function draw(entities: Entity[]): Drawing {
    const [first] = entities;
    if (first.type === 'plan') return drawPlans(entities.map((entity) => entity.value as Plan));
    if (entities.length > 1) return first.type === 'unit' ? drawPeople(entities.map((entity) => entity.value as Unit)) : drawThings(entities);
    if (first.type === 'site') return drawSite(first.value);
    if (first.type === 'burrow') return drawBurrow(first.value);
    return first.type === 'unit' ? drawPerson(context, first.value) : drawThing(first);
  }

  return {
    element,
    update() {
      const entities = [...session.selection].map((id) => findEntity(state, id)).filter((entity) => entity !== null);
      hide(entities.length === 0);
      if (!entities.length) { signature = ''; drawing = null; return; }
      const next = signatureOf(entities);
      if (next !== signature) {
        signature = next;
        drawing = draw(entities);
        element.classList.toggle('selection--person', entities.length === 1 && entities[0].type === 'unit');
        element.replaceChildren(...drawing.nodes);
      }
      drawing?.update();
    },
  };
}

const plural = (name: string) => (name.endsWith('s') ? name : `${name}s`);

/** Numbered chips for control groups that still have living members. */
export function createGroups({ controller, session }: HudContext): Component {
  const chips = Array.from({ length: 9 }, (_, i) => {
    const count = h('small');
    const node = button({ class: 'group', label: `Control group ${i + 1}`, hidden: true, onclick: () => controller.recallGroup(i + 1, false) }, h('b', {}, String(i + 1)), count);
    node.addEventListener('dblclick', () => controller.recallGroup(i + 1, true));
    return { node, setCount: setText(count), hide: setHidden(node), active: setClass(node, 'is-active') };
  });
  return {
    element: h('div', { class: 'groups', label: 'Control groups' }, ...chips.map(({ node }) => node)),
    update() {
      chips.forEach(({ setCount, hide, active }, i) => {
        const group = controller.groups.get(i + 1);
        hide(!group?.size);
        if (!group?.size) return;
        setCount(group.size);
        active(group.size === session.selection.size && [...group].every((id) => session.selection.has(id)));
      });
    },
  };
}
