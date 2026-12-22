import { BUILDINGS, ENEMIES, NODES, UNITS } from '../shared/config';
import type { Building, Unit, UnitActivity } from '../shared/types';
import { buildingCentre, findEntity, isWarm, maxHp, nameOf, type Entity } from '../input/entities';
import type { Component, HudContext } from './context';
import { button, h, setClass, setHidden, setText, setVar } from './dom';
import { icon } from './icons';

const MAX_TILES = 24;
const LOW_WARMTH = 35;

const ACTIVITY: Record<UnitActivity, string> = {
  idle: 'Waiting for orders', moving: 'On the move', gathering: 'Gathering', hauling: 'Hauling', building: 'Building',
  farming: 'Tending the dome', attacking: 'Fighting', warming: 'Warming up by the heat',
};

export function createSelection(context: HudContext): Component {
  const { state, session, controller, tooltips } = context;
  const element = h('section', { class: 'panel selection', label: 'Selection' });
  const hide = setHidden(element);
  let signature = '';
  let refresh: () => void = () => {};

  /** Anything that changes which nodes exist belongs here; everything else is a cheap value update. */
  function signatureOf(entities: Entity[]): string {
    if (entities.length !== 1) return entities.map((entity) => entity.value.id).join();
    const [entity] = entities;
    if (entity.type !== 'building') return String(entity.value.id);
    const { id, queue, progress, kind } = entity.value;
    return [id, queue.join(), progress < 1, kind === 'core' && state.tierProgress !== null].join('|');
  }

  function bar(kind: 'hp' | 'warmth' | 'progress' | 'amount', label: string) {
    const value = h('em');
    const node = h('div', { class: `bar bar--${kind}`, label }, h('i'), h('span', {}, label), value);
    const setLevel = setVar(node, '--level');
    const setValue = setText(value);
    const low = setClass(node, 'is-low');
    return { node, set(level: number, text: string, isLow = false) { setLevel(Math.max(0, Math.min(1, level))); setValue(text); low(isLow); } };
  }

  function drawOne(entity: Entity) {
    const { id } = entity.value;
    const statusNode = h('p');
    const setStatus = setText(statusNode);
    const portrait = h('div', { class: `portrait portrait--${entity.type}` }, icon(entity.value.kind));
    const cold = setClass(portrait, 'is-cold');
    const hp = bar(entity.type === 'node' ? 'amount' : 'hp', entity.type === 'node' ? 'Remaining' : 'Health');
    const warmth = entity.type === 'unit' ? bar('warmth', 'Warmth') : null;
    const building = entity.type === 'building' ? entity.value : null;
    const work = building && (building.progress < 1 || (building.kind === 'core' && state.tierProgress !== null))
      ? bar('progress', building.progress < 1 ? 'Construction' : 'Advancing') : null;
    const queue = building?.queue.length ? drawQueue(building) : null;

    element.replaceChildren(
      portrait,
      h('div', { class: 'details' }, h('h2', {}, nameOf(entity)), statusNode, hp.node, warmth?.node, work?.node),
      ...(queue ? [queue.node] : []),
    );

    refresh = () => {
      const now = findEntity(state, id);
      if (!now) return;
      const amount = now.type === 'node' ? now.value.amount : now.value.hp;
      hp.set(amount / maxHp(now), `${Math.ceil(amount)} / ${maxHp(now)}`, now.type !== 'node' && amount / maxHp(now) < 0.35);
      setStatus(statusOf(now));
      if (now.type === 'unit') {
        warmth?.set(now.value.warmth / 100, `${Math.round(now.value.warmth)}%`, now.value.warmth < LOW_WARMTH);
        cold(now.value.warmth < LOW_WARMTH);
      }
      if (now.type === 'building') {
        cold(!now.value.operational);
        const progress = now.value.progress < 1 ? now.value.progress : state.tierProgress ?? 0;
        work?.set(progress, `${Math.floor(progress * 100)}%`);
        queue?.update(now.value.trainProgress);
      }
    };
  }

  function drawQueue(building: Building) {
    const [first] = building.queue;
    const setProgress: ((value: number) => void)[] = [];
    const items = building.queue.slice(0, 8).map((kind, index) => {
      const node = button({
        class: 'queued', label: `Cancel ${UNITS[kind].name}`,
        onclick: () => controller.send({ type: 'cancelTrain', buildingId: building.id }),
      }, icon(kind), h('span', { class: 'queued-x' }, icon('close')));
      tooltips.attach(node, () => ({ title: UNITS[kind].name, body: 'Click to cancel the last in line for a full refund.' }));
      if (index === 0) setProgress.push(setVar(node, '--level'));
      return node;
    });
    const more = building.queue.length - items.length;
    return {
      node: h('div', { class: 'queue', label: `Training ${UNITS[first].name}` }, ...items, more > 0 && h('b', {}, `+${more}`)),
      update: (value: number) => { for (const set of setProgress) set(value); },
    };
  }

  function drawMany(entities: Entity[]) {
    const shown = entities.slice(0, MAX_TILES).map((entity) => {
      const { id } = entity.value;
      const node = button({
        class: `tile tile--${entity.type}`, label: nameOf(entity),
        onclick: (event) => controller.select([id], event.shiftKey),
      }, icon(entity.value.kind));
      const setHp = setVar(node, '--level');
      const cold = setClass(node, 'is-cold');
      tooltips.attach(node, () => ({ title: nameOf(entity), body: 'Click to select. Shift-click to remove from the group.' }));
      return {
        node,
        update() {
          const now = findEntity(state, id);
          if (!now || now.type === 'node') return;
          setHp(now.value.hp / maxHp(now));
          cold(now.type === 'unit' ? now.value.warmth < LOW_WARMTH : now.type === 'building' && !now.value.operational);
        },
      };
    });
    const counts = new Map<string, number>();
    for (const entity of entities) counts.set(nameOf(entity), (counts.get(nameOf(entity)) ?? 0) + 1);
    const summary = [...counts].map(([name, count]) => `${count} ${count > 1 ? plural(name) : name}`).join(' · ');
    const more = entities.length - shown.length;
    element.replaceChildren(h('div', { class: 'many' }, h('h2', {}, summary), h('div', { class: 'tiles' }, ...shown.map(({ node }) => node), more > 0 && h('b', {}, `+${more}`))));
    refresh = () => { for (const { update } of shown) update(); };
  }

  function statusOf(entity: Entity): string {
    switch (entity.type) {
      case 'unit': return unitStatus(entity.value);
      case 'building': return buildingStatus(entity.value);
      case 'node': return `Yields ${NODES[entity.value.kind].yields}`;
      case 'enemy': return ENEMIES[entity.value.kind].siege > 1 ? 'Tears buildings apart' : 'Drawn to warmth';
    }
  }

  function unitStatus(unit: Unit): string {
    if (unit.warmth <= 0) return 'Freezing to death';
    const target = findEntity(state, unit.targetId);
    const load = unit.carrying && unit.carrying.amount >= 1 ? `, carrying ${Math.floor(unit.carrying.amount)} ${unit.carrying.kind}` : '';
    if (unit.activity === 'gathering' && target?.type === 'node') return `Gathering ${NODES[target.value.kind].yields}${load}`;
    if (unit.activity === 'building' && target?.type === 'building') return `${target.value.progress < 1 ? 'Building' : 'Repairing'} the ${nameOf(target)}`;
    return ACTIVITY[unit.activity] + load;
  }

  function buildingStatus(building: Building): string {
    const def = BUILDINGS[building.kind];
    if (controller.demolishArmed === building.id) return 'Press again to demolish. Escape keeps it';
    if (building.progress < 1) return 'Under construction';
    if (!building.operational) {
      if (def.needsHeat && !isWarm(state, buildingCentre(building))) return 'Too cold to run. Bring heat closer';
      if (def.heat) return 'Dark. It needs coal';
      return 'Not running';
    }
    if (def.farmSlots) return building.workerIds.length ? `${building.workerIds.length} of ${def.farmSlots} workers tending` : 'Right-click with workers to farm';
    if (building.queue.length) return `Training ${UNITS[building.queue[0]].name}`;
    if (def.heat) return 'Burning bright';
    return def.needsHeat ? 'Warm and running' : 'Ready';
  }

  return {
    element,
    update() {
      const entities = [...session.selection].map((id) => findEntity(state, id)).filter((entity) => entity !== null);
      hide(entities.length === 0);
      if (!entities.length) { signature = ''; return; }
      const next = signatureOf(entities);
      if (next !== signature) {
        signature = next;
        if (entities.length === 1) drawOne(entities[0]); else drawMany(entities);
      }
      refresh();
    },
  };
}

const plural = (name: string) => (name.endsWith('man') ? `${name.slice(0, -3)}men` : name.endsWith('s') ? name : `${name}s`);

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
