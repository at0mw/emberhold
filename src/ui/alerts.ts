import { toScreen, cameraAxes } from '../input/projection';
import { BUILDINGS, CLIMATE, FINAL_WAVE, TIERS } from '../shared/config';
import type { GameEvent, Vec2 } from '../shared/types';
import type { Beacon, Component, HudContext } from './context';
import { button, degrees, h } from './dom';
import { icon } from './icons';
import { describeEntries } from './minimap';

type Tone = 'warm' | 'cold' | 'danger';
interface ToastOptions { icon: string; text: string; tone: Tone; point?: Vec2; key: string; quietFor?: number }

const TOAST_SECONDS = 6;
const MAX_TOASTS = 4;
const BEACON_SECONDS = 9;
/** Alerts this close together are one event. */
const MERGE_DISTANCE = 12;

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
    show({ icon: glyph, text, tone, point, key, quietFor = 0 }: ToastOptions) {
      if (now - (lastShown.get(key) ?? -Infinity) < quietFor) return;
      lastShown.set(key, now);
      const content = [icon(glyph), h('span', {}, text)];
      const node = point
        ? button({ class: `toast toast--${tone}`, onclick: () => stage.focus(point) }, ...content, h('small', {}, 'View'))
        : h('div', { class: `toast toast--${tone}` }, ...content);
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
function createEdgeMarkers({ beacons, stage }: HudContext) {
  const element = h('div', { class: 'edge-markers' });
  const nodes = new Map<Beacon, HTMLElement>();

  function place(node: HTMLElement, beacon: Beacon) {
    const at = toScreen(stage, beacon.point);
    const em = parseFloat(getComputedStyle(element).fontSize);
    const bounds = { left: 3 * em, right: innerWidth - 3 * em, top: 9.5 * em, bottom: innerHeight - 3 * em };
    /** The bottom corners belong to the dock and the compass. */
    const covered = (x: number, y: number) => y > innerHeight - 18 * em && (x < 48 * em || x > innerWidth - 25 * em);
    const seen = at.visible && at.x > bounds.left && at.x < bounds.right && at.y > bounds.top && at.y < bounds.bottom && !covered(at.x, at.y);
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
      if (covered(x, y)) y = innerHeight - 19 * em;
      node.style.setProperty('--angle', `${angle.toFixed(3)}rad`);
    }
    node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  return {
    element,
    update() {
      for (const [beacon, node] of nodes) if (!beacons.includes(beacon)) { node.remove(); nodes.delete(beacon); }
      for (const beacon of beacons) {
        let node = nodes.get(beacon);
        if (!node) {
          node = button({ class: `edge edge--${beacon.kind}`, label: `${beacon.label}. Jump there`, onclick: () => stage.focus(beacon.point) },
            h('span', { class: 'edge-arrow' }), h('span', { class: 'edge-face' }, icon(beacon.kind === 'cold' ? 'snow' : beacon.kind === 'wave' ? 'husk' : 'attack')));
          nodes.set(beacon, node);
          element.append(node);
        }
        place(node, beacon);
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
        return toasts.show({ icon: 'snow', text: 'Someone is freezing outside', tone: 'cold', point: event.at, key: 'freezing', quietFor: 12 });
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
      for (let i = beacons.length - 1; i >= 0; i--) if (beacons[i].expires <= clockSeconds) beacons.splice(i, 1);
      toasts.update(dt);
      banners.update(dt);
      edges.update();
    },
  };
}
