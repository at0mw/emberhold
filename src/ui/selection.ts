import { BUILDINGS, ENEMIES, NODES, UNITS } from '../shared/config';
import type { Building, Unit, UnitKind } from '../shared/types';
import { buildingCentre, findEntity, isWarm, maxHp, nameOf, type Entity } from '../input/entities';
import { canAct, countUnits, freeBeds, fullHealth } from '../input/people';
import { createActions } from './actions';
import { createBar } from './bar';
import type { Component, HudContext } from './context';
import { button, h, setClass, setHidden, setText, setVar } from './dom';
import { icon } from './icons';
import { ACTIVITY, createPersonLink, householdStory, LOW_WARMTH } from './people';
import { drawPerson } from './person';
import { createFace } from './portrait';

const MAX_TILES = 24;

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
    if (entity.type !== 'building') return String(entity.value.id);
    const { id, progress, kind, residentIds, outfitting } = entity.value;
    return [id, progress < 1, kind === 'core' && state.tierProgress !== null, residentIds.join(), outfitting.map(({ unitId, outfit }) => unitId + outfit).join()].join('|');
  }

  function drawThing(entity: Exclude<Entity, { type: 'unit' }>): Drawing {
    const { id } = entity.value;
    const statusNode = h('p');
    const setStatus = setText(statusNode);
    const portrait = h('div', { class: `portrait portrait--${entity.type}` }, icon(entity.value.kind));
    const cold = setClass(portrait, 'is-cold');
    const hp = createBar(entity.type === 'node' ? 'amount' : 'hp', entity.type === 'node' ? 'Remaining' : 'Health');
    const building = entity.type === 'building' ? entity.value : null;
    const work = building && (building.progress < 1 || (building.kind === 'core' && state.tierProgress !== null))
      ? createBar('progress', building.progress < 1 ? 'Construction' : 'Advancing') : null;
    const extra = building && building.progress >= 1 ? (BUILDINGS[building.kind].beds ? drawBeds(building) : building.outfitting.length ? drawOutfitting(building) : null) : null;

    return {
      nodes: [portrait, h('div', { class: 'details' }, h('h2', {}, nameOf(entity)), statusNode, hp.node, work?.node), ...(extra ? extra.nodes : [])],
      update() {
        const now = findEntity(state, id);
        if (!now || now.type === 'unit') return;
        const amount = now.type === 'node' ? now.value.amount : now.value.hp;
        hp.set(amount / maxHp(now), `${Math.ceil(amount)} / ${maxHp(now)}`, now.type !== 'node' && amount / maxHp(now) < 0.35);
        setStatus(statusOf(now));
        if (now.type !== 'building') return;
        cold(!now.value.operational);
        const progress = now.value.progress < 1 ? now.value.progress : state.tierProgress ?? 0;
        work?.set(progress, `${Math.floor(progress * 100)}%`);
        extra?.update();
      },
    };
  }

  /** The people changing at this building, first in line first. */
  function drawOutfitting(building: Building): Drawing {
    const people = building.outfitting.slice(0, 6).map(({ unitId, outfit }, index) => {
      const link = createPersonLink(`${state.units.get(unitId)?.person.first ?? 'Someone'}, becoming ${UNITS[outfit].name}`, () => controller.visit(unitId));
      const setProgress = setVar(link.node, '--level');
      link.node.append(h('span', {}, h('b', {}, state.units.get(unitId)?.person.first ?? ''), h('small', {}, UNITS[outfit].name)), h('i', { class: 'fill' }));
      return () => {
        const unit = state.units.get(unitId);
        // Shown as they will be, so the change is something to look forward to.
        if (unit) link.set({ ...unit, kind: outfit });
        setProgress(index === 0 ? building.outfitting[0]?.progress ?? 0 : 0);
        return link.node;
      };
    });
    const more = building.outfitting.length - people.length;
    return {
      nodes: [h('div', { class: 'outfitting', label: 'Changing outfit' }, ...people.map((draw) => draw()), more > 0 && h('b', {}, `+${more}`))],
      update: () => { for (const draw of people) draw(); },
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
        return now ? { title: person.first, body: 'Click to select. Shift-click to leave out.', facts: [ACTIVITY[now.activity], `${Math.round(now.warmth)}% warmth`, `Morale ${Math.round(person.morale)}`] } : null;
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
    return {
      nodes: [h('div', { class: 'many' }, h('h2', {}, [...counts].map(([kind, count]) => countUnits(kind, count)).join(' · ')),
        h('div', { class: 'mates' }, ...tiles.map(({ node }) => node), more > 0 && h('b', {}, `+${more}`)), units.some(canAct) && actions.node)],
      update() { for (const { update } of tiles) update(); actions.update(); },
    };
  }

  function drawThings(entities: Entity[]): Drawing {
    const shown = entities.slice(0, MAX_TILES).map((entity) => {
      const { id } = entity.value;
      const node = button({ class: 'tile', label: nameOf(entity), onclick: (event) => controller.select([id], event.shiftKey) }, icon(entity.value.kind));
      const setHp = setVar(node, '--level');
      const cold = setClass(node, 'is-cold');
      tooltips.attach(node, () => ({ title: nameOf(entity), body: 'Click to select. Shift-click to remove from the group.' }));
      return {
        node,
        update() {
          const now = findEntity(state, id);
          if (now?.type !== 'building') return;
          setHp(now.value.hp / maxHp(now));
          cold(!now.value.operational);
        },
      };
    });
    const counts = new Map<string, number>();
    for (const entity of entities) counts.set(nameOf(entity), (counts.get(nameOf(entity)) ?? 0) + 1);
    const summary = [...counts].map(([name, count]) => `${count} ${count > 1 ? plural(name) : name}`).join(' · ');
    const more = entities.length - shown.length;
    return {
      nodes: [h('div', { class: 'many' }, h('h2', {}, summary), h('div', { class: 'tiles' }, ...shown.map(({ node }) => node), more > 0 && h('b', {}, `+${more}`)))],
      update() { for (const { update } of shown) update(); },
    };
  }

  function statusOf(entity: Exclude<Entity, { type: 'unit' }>): string {
    switch (entity.type) {
      case 'building': return buildingStatus(entity.value);
      case 'node': return `Yields ${NODES[entity.value.kind].yields}`;
      case 'enemy': return ENEMIES[entity.value.kind].siege > 1 ? 'Tears buildings apart' : 'Drawn to warmth';
    }
  }

  function buildingStatus(building: Building): string {
    const def = BUILDINGS[building.kind];
    if (controller.demolishArmed === building.id) return 'Press again to demolish. Escape keeps it';
    if (building.progress < 1) return 'Under construction';
    if (!building.operational) {
      if (def.needsHeat && !isWarm(state, buildingCentre(building))) return def.beds ? 'Too cold to live in. Bring heat closer' : 'Too cold to run. Bring heat closer';
      if (def.heat) return 'Dark. It needs coal';
      return 'Not running';
    }
    if (def.farmSlots) return building.workerIds.length ? `${building.workerIds.length} of ${def.farmSlots} workers tending` : 'Right-click with workers to farm';
    if (def.beds) {
      const residents = building.residentIds.map((id) => state.units.get(id)).filter((unit) => unit !== undefined);
      return householdStory(residents, state, freeBeds(building));
    }
    if (building.outfitting.length) return `Fitting out ${state.units.get(building.outfitting[0].unitId)?.person.first ?? 'someone'}`;
    if (def.heat) return 'Burning bright';
    return def.outfits ? 'Ready to arm your people' : def.needsHeat ? 'Warm and running' : 'Ready';
  }

  function draw(entities: Entity[]): Drawing {
    const [first] = entities;
    if (entities.length > 1) return first.type === 'unit' ? drawPeople(entities.map((entity) => entity.value as Unit)) : drawThings(entities);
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
