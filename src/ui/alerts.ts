import { toScreen, cameraAxes } from '../input/projection';
import { BUILDINGS, CLIMATE, FINAL_WAVE, TIERS } from '../shared/config';
import type { GameEvent, SkillKind, Unit, Vec2 } from '../shared/types';
import type { Beacon, Component, HudContext } from './context';
import { button, degrees, h, setText } from './dom';
import { icon } from './icons';
import { MILESTONES } from './milestones';
import { describeEntries } from './minimap';
import { face } from './portrait';

type Tone = 'warm' | 'cold' | 'danger';
interface ToastOptions { icon: string; text: string; tone: Tone; point?: Vec2; key: string; quietFor?: number; people?: Unit[]; onclick?: () => void; urgent?: boolean }

const TOAST_SECONDS = 6;
const MAX_TOASTS = 4;
const BEACON_SECONDS = 9;
/** Alerts this close together are one event. */
const MERGE_DISTANCE = 12;
/** Founders arrive together with the game itself; only later arrivals are news. */
const OPENING_SECONDS = 3;
const CRAFT: Record<SkillKind, string> = { labour: 'labourer', building: 'builder', farming: 'farmer', shooting: 'shot' };

export function createToasts({ stage }: HudContext) {
  const element = h('section', { class: 'toasts', label: 'Alerts', live: 'polite' });
  const lastShown = new Map<string, number>();
  const live: { node: HTMLElement; left: number }[] = [];
  let now = 0;

  const remove = (index: number) => {
    const [{ node }] = live.splice(index, 1);
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 260);
  };

  return {
    element,
    show({ icon: glyph, text, tone, point, key, quietFor = 0, people = [], onclick, urgent }: ToastOptions) {
      if (now - (lastShown.get(key) ?? -Infinity) < quietFor) return;
      lastShown.set(key, now);
      const content = [...(people.length ? people.map((unit) => face(unit.person, unit.kind)) : [icon(glyph)]), h('span', {}, text)];
      const look = onclick ?? (point && (() => stage.focus(point)));
      const style = `toast toast--${tone}${people.length ? ' toast--people' : ''}${urgent ? ' is-urgent' : ''}`;
      const node = look ? button({ class: style, onclick: look }, ...content, h('small', {}, 'View')) : h('div', { class: style }, ...content);
      element.prepend(node);
      live.push({ node, left: TOAST_SECONDS });
      if (live.length > MAX_TOASTS) remove(0);
    },
    update(dt: number) {
      now += dt;
      for (let i = live.length - 1; i >= 0; i--) if ((live[i].left -= dt) <= 0) remove(i);
    },
  };
}

interface Banner { key: string; title: string; subtitle: string; tone: Tone; seconds?: number }

/** Large, brief, cinematic type. One at a time. */
export function createBanners() {
  const title = h('strong');
  const subtitle = h('span');
  const element = h('div', { class: 'banner', role: 'status', hidden: true }, title, h('i'), subtitle);
  const queue: Banner[] = [];
  let current: Banner | null = null;
  let left = 0;

  const draw = (banner: Banner) => {
    current = banner;
    title.textContent = banner.title;
    subtitle.textContent = banner.subtitle;
    element.className = `banner banner--${banner.tone}`;
    element.hidden = false;
  };
  return {
    element,
    show(banner: Banner) {
      // Nightfall and its wave arrive together: the later, richer text replaces the earlier.
      if (current?.key === banner.key) return draw(banner);
      const waiting = queue.findIndex((queued) => queued.key === banner.key);
      if (waiting >= 0) queue[waiting] = banner;
      else if (queue.length < 2) queue.push(banner);
    },
    update(dt: number) {
      if (current && (left -= dt) <= 0) { current = null; element.hidden = true; }
      const next = current ? undefined : queue.shift();
      if (next) { left = next.seconds ?? 4; draw(next); }
    },
  };
}

/** Arrows at the edge of the view for beacons that are out of sight. */
const EDGE_ICON: Record<Beacon['kind'], string> = { attack: 'attack', cold: 'snow', wave: 'husk', downed: 'help', pod: 'pod' };

function createEdgeMarkers({ beacons, stage, state, controller }: HudContext) {
  const element = h('div', { class: 'edge-markers' });
  const nodes = new Map<Beacon, { node: HTMLElement; setLeft(text: string): void }>();

  /** Panels a marker must not hide under, tallest first so that a sideways step comes before a downward one. */
  let obstacles: DOMRect[] = [];
  const under = (rect: DOMRect, { x, y }: { x: number; y: number }, margin: number) => x > rect.left - margin && x < rect.right + margin && y > rect.top - margin && y < rect.bottom + margin;

  function place(node: HTMLElement, beacon: Beacon) {
    const at = toScreen(stage, beacon.point);
    const em = parseFloat(getComputedStyle(element).fontSize);
    const bounds = { left: 3 * em, right: innerWidth - 3 * em, top: 9.5 * em, bottom: innerHeight - 3 * em };
    const seen = at.visible && at.x > bounds.left && at.x < bounds.right && at.y > bounds.top && at.y < bounds.bottom && !obstacles.some((rect) => under(rect, at, 0));
    node.classList.toggle('is-seen', seen);
    let { x, y } = at;
    if (!seen) {
      // Work on the ground plane: screen projection flips for points behind the camera.
      const { rx, rz, fx, fz } = cameraAxes(stage);
      const dx = beacon.point.x - stage.target.x;
      const dz = beacon.point.z - stage.target.z;
      const angle = Math.atan2(-(dx * fx + dz * fz), dx * rx + dz * rz);
      const cx = (bounds.left + bounds.right) / 2;
      const cy = (bounds.top + bounds.bottom) / 2;
      const reach = Math.min((bounds.right - cx) / Math.max(1e-6, Math.abs(Math.cos(angle))), (bounds.bottom - cy) / Math.max(1e-6, Math.abs(Math.sin(angle))));
      x = cx + Math.cos(angle) * reach;
      y = cy + Math.sin(angle) * reach;
      // Slide out from beneath whatever panel is there, towards the open view.
      for (const rect of obstacles) {
        if (!under(rect, { x, y }, 2.2 * em)) continue;
        if (rect.bottom > innerHeight - 2 * em) y = rect.top - 3.4 * em;
        else if (rect.right > innerWidth - 2 * em && rect.height > rect.width) x = rect.left - 2.4 * em;
        else y = rect.bottom + 2.4 * em;
      }
      node.style.setProperty('--angle', `${angle.toFixed(3)}rad`);
    }
    node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  return {
    element,
    update() {
      for (const [beacon, { node }] of nodes) if (!beacons.includes(beacon)) { node.remove(); nodes.delete(beacon); }
      if (!beacons.length) return;
      obstacles = [...element.closest('.play')!.querySelectorAll<HTMLElement>('.roster, .toasts, .dock, .compass')].map((panel) => panel.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0);
      for (const beacon of beacons) {
        const person = state.units.get(beacon.unitId ?? -1);
        let marker = nodes.get(beacon);
        if (!marker) {
          const left = h('b');
          const look = () => (beacon.unitId === undefined ? stage.focus(beacon.point) : controller.visit(beacon.unitId));
          const node = button({ class: `edge edge--${beacon.kind}`, label: `${beacon.label}. Jump there`, onclick: look },
            h('span', { class: 'edge-arrow' }), h('span', { class: 'edge-face' }, person ? face(person.person, person.kind) : icon(EDGE_ICON[beacon.kind])), left);
          marker = { node, setLeft: setText(left) };
          nodes.set(beacon, marker);
          element.append(node);
        }
        if (person?.downed != null) marker.setLeft(String(Math.ceil(person.downed)));
        else if (beacon.kind === 'pod' && state.pod.incoming) marker.setLeft(String(Math.ceil(state.pod.incoming.eta)));
        place(marker.node, beacon);
      }
    },
  };
}

/** Turns simulation events into toasts, banners and beacons. */
export function createAlerts(context: HudContext): Component {
  const { state, beacons, controller } = context;
  const toasts = createToasts(context);
  const banners = createBanners();
  const edges = createEdgeMarkers(context);
  let clockSeconds = 0;
  let podBeacon: Beacon | null = null;

  const peopleOf = (...ids: number[]) => ids.map((id) => state.units.get(id)).filter((unit) => unit !== undefined);

  /** News about someone, with their face; clicking goes to them. */
  function tell(ids: number[], text: (names: string[]) => string, tone: Tone = 'warm', urgent = false) {
    const people = peopleOf(...ids);
    if (!people.length) return;
    toasts.show({ icon: 'population', text: text(people.map(({ person }) => person.first)), tone, key: ids.join(), people, urgent, onclick: () => controller.visit(ids[0]) });
  }

  /** Beacons tied to something that moves or may end early. */
  function track() {
    for (const beacon of beacons) {
      if (beacon.unitId === undefined) continue;
      const unit = state.units.get(beacon.unitId);
      if (unit?.activity !== 'downed') { beacon.expires = 0; continue; }
      beacon.expires = clockSeconds + 1;
      Object.assign(beacon.point, { x: unit.x, z: unit.z });
    }
    const { incoming } = state.pod;
    if (incoming && !podBeacon) {
      podBeacon = { point: { ...incoming.at }, kind: 'pod', label: `${incoming.candidate.person.first} is landing here`, expires: Infinity };
      beacons.push(podBeacon);
    } else if (!incoming && podBeacon) { podBeacon.expires = 0; podBeacon = null; }
  }

  function raise(point: Vec2, kind: Beacon['kind'], label: string, seconds = BEACON_SECONDS): boolean {
    const near = beacons.find((b) => b.kind === kind && Math.hypot(b.point.x - point.x, b.point.z - point.z) < MERGE_DISTANCE);
    if (near) { near.expires = clockSeconds + seconds; return false; }
    beacons.push({ point: { ...point }, kind, label, expires: clockSeconds + seconds });
    return true;
  }

  function handle(event: GameEvent) {
    switch (event.type) {
      case 'nightfall':
        return banners.show({ key: 'night', title: 'Night falls', subtitle: 'Keep the fire fed', tone: 'cold' });
      case 'waveIncoming': {
        const from = describeEntries(event.entries);
        banners.show({ key: 'night', title: event.number === FINAL_WAVE ? 'The last night' : 'Night falls', subtitle: `Wave ${event.number} walks in from ${from}`, tone: 'danger' });
        for (const entry of event.entries) raise(entry, 'wave', `Wave ${event.number}`, 16);
        if (event.entries[0]) controller.lastAlert = { point: event.entries[0], at: performance.now() };
        return;
      }
      case 'waveCleared':
        for (const beacon of beacons) if (beacon.kind === 'wave') beacon.expires = 0;
        return banners.show({ key: 'cleared', title: 'The hold stands', subtitle: `Wave ${event.number} broken`, tone: 'warm' });
      case 'dawn':
        return banners.show({ key: 'dawn', title: `Day ${event.day}`, subtitle: `${degrees(state.weather.ambient)} outside, and falling`, tone: 'warm', seconds: 3 });
      case 'stormWarning':
        return toasts.show({ icon: 'snow', text: `Blizzard in ${CLIMATE.stormWarning} seconds. Bring your people in`, tone: 'cold', key: 'storm' });
      case 'stormStart':
        return banners.show({ key: 'storm', title: 'Blizzard', subtitle: 'The warm ground is shrinking', tone: 'cold' });
      case 'stormEnd':
        return toasts.show({ icon: 'snow', text: 'The blizzard has passed', tone: 'cold', key: 'storm' });
      case 'underAttack':
        controller.lastAlert = { point: event.at, at: performance.now() };
        if (raise(event.at, 'attack', 'Under attack')) toasts.show({ icon: 'attack', text: 'We are under attack', tone: 'danger', point: event.at, key: 'attack', quietFor: 8 });
        return;
      case 'freezing':
        raise(event.at, 'cold', 'Someone is freezing', 6);
        return tell([event.unitId], ([name]) => `${name} is freezing`, 'cold');
      case 'downed': {
        const [unit] = peopleOf(event.unitId);
        if (!unit) return;
        beacons.push({ point: { ...event.at }, kind: 'downed', label: `${unit.person.first} is down`, expires: clockSeconds + 1, unitId: unit.id });
        controller.lastAlert = { point: { ...event.at }, at: performance.now() };
        return tell([unit.id], ([name]) => `${name} is down! Send someone to help`, 'danger', true);
      }
      case 'revived': return tell([event.unitId], ([name]) => `${name} is back up`);
      case 'arrived':
        if (state.time > OPENING_SECONDS) tell([event.unitId], ([name]) => `${name} has come down from orbit`);
        return;
      case 'paired': return tell(event.unitIds, (names) => `${names.join(' and ')} are together now`);
      case 'born': {
        const parents = peopleOf(...(state.units.get(event.unitId)?.person.parentIds ?? [])).map(({ person }) => person.first);
        return tell([event.unitId], ([name]) => `${name} is born${parents.length ? ` to ${parents.join(' and ')}` : ''}`);
      }
      case 'grownUp': return tell([event.unitId], ([name]) => `${name} has grown up and is ready to work`);
      case 'skillUp':
        if (MILESTONES[event.level]) tell([event.unitId], ([name]) => `${name} is now ${article(MILESTONES[event.level])} ${CRAFT[event.skill]}`);
        return;
      case 'outOfCoal':
        return toasts.show({ icon: 'coal', text: 'Out of coal. The fires are dying', tone: 'danger', key: 'coal', quietFor: 15 });
      case 'buildingDestroyed':
        return toasts.show({ icon: event.kind, text: `${BUILDINGS[event.kind].name} lost`, tone: 'danger', point: event.at, key: `lost-${event.kind}`, quietFor: event.kind === 'barrier' ? 10 : 0 });
      case 'buildingComplete':
        if (event.kind === 'barrier') return;
        return toasts.show({ icon: event.kind, text: `${BUILDINGS[event.kind].name} complete`, tone: 'warm', point: event.at, key: `built-${event.kind}`, quietFor: 3 });
      case 'tierUp':
        if (event.tier > 1) banners.show({ key: 'tier', title: TIERS[event.tier as 2 | 3].name, subtitle: 'The Core burns hotter', tone: 'warm' });
        return;
      default:
    }
  }

  return {
    element: h('div', { class: 'alerts' }, edges.element, toasts.element, banners.element),
    update({ dt, events }) {
      clockSeconds += dt;
      for (const event of events) handle(event);
      track();
      for (let i = beacons.length - 1; i >= 0; i--) if (beacons[i].expires <= clockSeconds) beacons.splice(i, 1);
      toasts.update(dt);
      banners.update(dt);
      edges.update();
    },
  };
}

const article = (word: string) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
