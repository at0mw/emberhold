import { playSfx } from '../audio';
import { KINDS } from '../shared/stores';
import { toScreen, cameraAxes } from '../input/projection';
import { ageName, newStudies } from '../shared/ages';
import { costEntries } from '../input/entities';
import { canAct, isSoldier, listWords, nameList } from '../input/people';
import { preferences } from '../input/preferences';
import { burrowNear } from '../input/burrows';
import { distance } from '../input/wilds';
import { BUILDINGS, BURROWS, CLIMATE, DAY_LENGTH, DEEP, EMBERS, HEARTH, SEASONS, SITES, TIERS, RESEARCH, isWall } from '../shared/config';
import type { AchievementKind, NextTier, GameEvent, ResearchKind, SeasonKind, Site, SkillKind, Unit, Vec2 } from '../shared/types';
import { createFireWarning } from './fire';
import { hasPlayed, load, save } from './storage';
import { fuelLeft, knownSeams } from '../input/fuel';
import type { Beacon, Component, HudContext } from './context';
import { button, clock, degrees, h, setText } from './dom';
import { icon } from './icons';
import { ACHIEVEMENTS } from '../shared/achievements';
import { keepHonours } from '../storage';
import { MILESTONES } from './milestones';
import { describeEntries } from './minimap';
import { bestShot } from './people';
import { count, isOmen } from './times';
import { HAPPENING_ICON } from './happenings';
import { face } from './portrait';

type Tone = 'warm' | 'cold' | 'danger' | 'feat';
interface ToastOptions { icon: string; text: string; /** Stands above the text, larger. */ title?: string; tone: Tone; point?: Vec2; key: string; quietFor?: number; people?: Unit[]; onclick?: () => void; urgent?: boolean; seconds?: number; action?: string; /** Takes the place of earlier news with the same key. */ replaces?: boolean }

const TOAST_SECONDS = 6;
const MAX_TOASTS = 4;
const BEACON_SECONDS = 9;
/** Alerts this close together are one event. */
const MERGE_DISTANCE = 12;
/** Founders arrive together with the game itself; only later arrivals are news. */
const OPENING_SECONDS = 3;
/** Seconds before the first attack at which the player hears of it, and at which it becomes pressing to be unarmed. */
const FIRST_WARNING = 66;
const LAST_WARNING = 28;
/** A rescued person appears within this many tiles of the wreck they were in. */
const RESCUE_REACH = 6;
const CRAFT: Record<SkillKind, string> = { labour: 'labourer', building: 'builder', farming: 'farmer', shooting: 'shot', learning: 'scholar' };

/** What stops time by itself, for those who asked for it. */
const TURNING: Record<SeasonKind, string> = {
  mild: 'The worst is over for a while. Time to build', cold: 'The air sharpens. Lay in coal and food', deepWinter: 'Short days and long storms. Keep everyone close to the fire',
};
const ALARMING: ReadonlySet<GameEvent['type']> = new Set(['downed', 'waveIncoming', 'packWoken', 'burrowStirring', 'outOfCoal']);

export function createToasts({ stage }: HudContext) {
  const element = h('section', { class: 'toasts', label: 'Alerts', live: 'polite' });
  const lastShown = new Map<string, number>();
  const live: { node: HTMLElement; left: number; key: string }[] = [];
  let now = 0;

  const remove = (index: number) => {
    const [{ node }] = live.splice(index, 1);
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 260);
  };

  return {
    element,
    show({ icon: glyph, text, title, tone, point, key, quietFor = 0, people = [], onclick, urgent, seconds = TOAST_SECONDS, action, replaces }: ToastOptions) {
      if (now - (lastShown.get(key) ?? -Infinity) < quietFor) return;
      lastShown.set(key, now);
      if (replaces) this.clear(key);
      const content = [...(people.length ? people.map((unit) => face(unit.person, unit.kind)) : [icon(glyph)]), h('span', {}, title && h('b', {}, title), text)];
      const look = onclick ?? (point && (() => stage.focus(point)));
      const style = `toast toast--${tone}${people.length ? ' toast--people' : ''}${urgent ? ' is-urgent' : ''}`;
      const node = look ? button({ class: style, onclick: look }, ...content, action ? h('b', { class: 'toast-do' }, action) : h('small', {}, 'View')) : h('div', { class: style }, ...content);
      element.prepend(node);
      live.push({ node, left: seconds, key });
      if (live.length > MAX_TOASTS) remove(0);
    },
    /** Take back what is no longer so. */
    clear(key: string) { for (let i = live.length - 1; i >= 0; i--) if (live[i].key === key) remove(i); },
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
const EDGE_ICON: Record<Beacon['kind'], string> = { attack: 'attack', cold: 'snow', wave: 'husk', downed: 'help', pod: 'pod', site: 'wilds', pack: 'stalker', burrow: 'burrow' };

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
      obstacles = [...element.closest('.play')!.querySelectorAll<HTMLElement>('.objective, .goal-chip, .goals, .happening, .happening-tab, .plan-bar, .fire, .roster, .toasts, .dock, .compass')].map((panel) => panel.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0);
      for (const beacon of beacons) {
        const person = state.units.get(beacon.unitId ?? -1);
        let marker = nodes.get(beacon);
        if (!marker) {
          const left = h('b');
          const look = () => (beacon.unitId === undefined ? stage.focus(beacon.point) : controller.visit(beacon.unitId));
          const node = button({ class: `edge edge--${beacon.kind}`, label: `${beacon.label}. Jump there`, onclick: look },
            h('span', { class: 'edge-arrow' }), h('span', { class: 'edge-face' }, person ? face(person.person, person.kind) : icon(beacon.icon ?? EDGE_ICON[beacon.kind])), left);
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
export function createAlerts(context: HudContext, showAchievements: () => void): Component {
  const { state, session, beacons, controller } = context;
  const toasts = createToasts(context);
  const banners = createBanners();
  const edges = createEdgeMarkers(context);
  const fire = createFireWarning(context, dig);
  let clockSeconds = 0;
  let podBeacon: Beacon | null = null;
  let warnings = 0;
  let settled = false;
  let scale: typeof state.wave.scale | null = null;
  let asked: string = 'visitor';

  const peopleOf = (...ids: number[]) => ids.map((id) => state.units.get(id)).filter((unit) => unit !== undefined);

  /** News about someone, with their face; clicking goes to them. */
  function tell(ids: number[], text: (names: string[]) => string, tone: Tone = 'warm', urgent = false) {
    const people = peopleOf(...ids);
    if (!people.length) return;
    toasts.show({ icon: 'population', text: text(people.map(({ person }) => person.first)), tone, key: ids.join(), people, urgent, onclick: () => controller.visit(ids[0]) });
  }

  /** On the first day, well before dusk: where the attack comes from and who will meet it. Louder if nobody will. */
  function forewarn() {
    const { wave } = state;
    if (wave.number !== 1 || wave.active || !wave.entries.length || wave.timeUntil > (warnings ? LAST_WARNING : FIRST_WARNING) || warnings > 1) return;
    const guards = [...state.units.values()].filter(isSoldier);
    const first = !warnings;
    warnings = wave.timeUntil <= LAST_WARNING ? 2 : 1;
    if (!first && guards.length) return;
    const from = describeEntries(wave.entries);
    for (const entry of wave.entries) raise(entry, 'wave', 'The first raiders come up here', 14);
    if (guards.length) {
      const names = guards.map(({ person }) => person.first);
      toasts.show({ icon: 'rifleman', text: `The first raiders climb out at dusk, in ${from}. ${listWords(names)} ${names.length > 1 ? 'are' : 'is'} armed`, tone: 'warm', key: 'dusk', people: guards.slice(0, 3), point: wave.entries[0], seconds: 14 });
      return;
    }
    const able = [...state.units.values()].filter(canAct);
    toasts.show({
      icon: 'attack', text: `${first ? 'The first raiders climb out at dusk' : `Attack in ${Math.ceil(wave.timeUntil)} seconds`}, in ${from}, and nobody is armed`, tone: 'danger', key: 'dusk', urgent: true, seconds: 16,
      action: 'Pick your best shot', onclick: () => { const best = bestShot(able); if (best && state.units.has(best.id)) controller.visit(best.id); },
    });
  }

  /** A great raid is called out the moment it is certain: at dawn, or when a raised hearth has woken them. */
  function foresee() {
    const { wave, weather } = state;
    const before = scale;
    scale = wave.scale;
    if (before === null || before === scale || scale !== 'great' || wave.active || weather.isNight) return;
    toasts.show({ icon: 'warn', text: `A great raid comes tonight, in ${describeEntries(wave.entries)}. Arm whoever can hold a rifle`, tone: 'danger', key: 'great', urgent: true, seconds: 16, point: wave.entries[0], replaces: true });
  }

  /** The person found in a wreck, who arrives in the same breath as it is opened. */
  const rescuedAt = (at: Vec2) => [...state.units.values()].filter((unit) => distance(unit, at) < RESCUE_REACH && unit.person.since === state.weather.day).sort((a, b) => b.id - a.id)[0];

  function discover(sites: Site[]) {
    if (!sites.length) return;
    for (const site of sites) beacons.push({ point: { x: site.x, z: site.z }, kind: 'site', icon: site.kind, label: SITES[site.kind].name, expires: clockSeconds + 8 });
    const [site] = sites;
    // A mast shows many at once: one line for all of them.
    if (sites.length > 1) toasts.show({ icon: 'wilds', text: `${sites.length} places found out in the wilds`, tone: 'warm', key: 'found-many', seconds: 9 });
    else toasts.show({ icon: site.kind, text: `Found: ${SITES[site.kind].name.toLowerCase()}. ${SITES[site.kind].description}`, tone: site.kind === 'den' ? 'danger' : 'warm', key: `found-${site.id}`, point: site, seconds: 9 });
  }

  /** Several may stir in one breath: one line for all, and a mark at each. */
  function stir(at: Vec2[]) {
    if (!at.length) return;
    for (const point of at) raise(point, 'burrow', 'They are coming up here', BURROWS.warning);
    controller.lastAlert = { point: { ...at[0] }, at: performance.now() };
    toasts.show({ icon: 'burrow', text: `They are coming up in ${describeEntries(at)}`, tone: 'danger', key: 'burrow', point: at[0], seconds: 14 });
  }

  /** Whoever can be spared goes, and the player hears who. */
  function dig() {
    const party = controller.sendForCoal();
    if (party.length) toasts.show({ icon: 'coal', text: `${nameList(party.map(({ person }) => person))} ${party.length > 1 ? 'are' : 'is'} off to dig coal`, tone: 'warm', key: 'coal', people: party, replaces: true, onclick: () => controller.visit(party[0].id) });
  }

  function warnOfCoal(secondsLeft: number, tonight: boolean) {
    const critical = secondsLeft <= EMBERS.warnings[1];
    const text = tonight ? 'Not enough coal to last the night' : `Coal for ${Math.round(secondsLeft)} seconds`;
    const way = knownSeams(state).length ? { onclick: dig, action: 'Send people to coal' } : {};
    toasts.show({ icon: 'coal', text: way.onclick ? text : `${text}, and no safe seam is known. Send someone out to look`, tone: critical ? 'danger' : 'warm', urgent: critical, key: 'coal', seconds: critical ? 20 : 14, replaces: true, ...way });
    if (load('knowsCoal')) return;
    save('knowsCoal', '1');
    toasts.show({ icon: 'overdrive', text: 'The Core and every pylon burn coal, day and night. Each new pylon burns more', tone: 'warm', key: 'coal-hint', seconds: 16 });
  }

  function finish(site: Site, rescued: Unit | undefined) {
    const { name } = SITES[site.kind];
    if (site.kind === 'survivor' && rescued) return tell([rescued.id], ([first]) => `${first} was still alive in the wreck, and is one of us now`);
    const loot = costEntries(site.loot ?? {}).filter(([, amount]) => amount > 0).map(([kind, amount]) => `+${Math.round(amount)} ${kind}`).join(', ');
    const text = site.kind === 'shelter' ? 'The old stove is lit. A warm stop, for good' : site.kind === 'tower' ? 'The tower burns again. Spring is coming to the land around it' : site.kind === 'mast' ? 'From the mast the land lies open for miles' : `${name} emptied`;
    toasts.show({ icon: site.kind, text: loot ? `${text}: ${loot}` : text, tone: 'warm', key: `done-${site.id}`, point: site, seconds: 9 });
    const isFirst = [...state.sites.values()].filter(({ kind, progress }) => kind === site.kind && progress >= 1).length === 1;
    for (const kind of isFirst ? (Object.keys(RESEARCH) as ResearchKind[]).filter((k) => RESEARCH[k].plans === site.kind) : []) {
      const age = RESEARCH[kind].tier > state.tier ? ageName(RESEARCH[kind].tier) : null;
      toasts.show({ icon: 'study', text: `Old plans, brought home: ${RESEARCH[kind].name} can be studied${age ? ` once the hold reaches the ${age}` : ' now'}`, tone: 'warm', key: `plans-${kind}`, seconds: 14 });
    }
  }

  /** Fever goes round, so all who fell ill together are one line, and what helps with it. */
  function ail(ids: number[]) {
    const people = peopleOf(...ids);
    if (!people.length) return;
    toasts.show({ icon: 'sick', text: `${nameList(people.map(({ person }) => person))} ${people.length > 1 ? 'have' : 'has'} the fever. A warm bed is what helps`, tone: 'cold', key: 'sick', people: people.slice(0, 3), seconds: 10, onclick: () => controller.visit(people[0].id) });
  }

  /** Beacons tied to something that moves or may end early. */
  function track() {
    if (!settled) {
      settled = true;
      if (load('speedKeys') === null) {
        save('speedKeys', '1');
        if (hasPlayed) toasts.show({ icon: 'keys', text: 'New keys: 1, 2 and 3 now set the speed. To build, press Shift and the number. Alt and a number calls up a group', tone: 'warm', key: 'keys', seconds: 20 });
      }
      // A game may be loaded with someone already on the ground.
      for (const unit of state.units.values()) if (unit.activity === 'downed' && !beacons.some(({ unitId }) => unitId === unit.id)) beacons.push({ point: { x: unit.x, z: unit.z }, kind: 'downed', label: `${unit.person.first} is down`, expires: clockSeconds + 1, unitId: unit.id });
    }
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

  /** What the night came to, and what comes of it. Nothing to tell of a clean one but the calm to come. */
  function tellMorning({ fled, killed, razed, taken, quiet }: Extract<GameEvent, { type: 'aftermath' }>) {
    const lost = KINDS.filter((kind) => taken[kind] >= 1).map((kind) => `${Math.round(taken[kind])} ${kind}`);
    const cost = [...(killed ? [`${killed} dead`] : []), ...(razed ? [`${count(razed, 'building')} down`] : []), ...(lost.length ? [`${lost.join(', ')} gone`] : [])];
    const news = [
      cost.length ? `The night cost us: ${cost.join(', ')}` : fled ? 'We held until dawn and lost nothing' : '',
      quiet && cost.length ? `They have had their fill. ${quiet === 1 ? 'Tonight' : `The next ${quiet} nights`} should be calmer` : '',
    ].filter(Boolean);
    if (news.length) toasts.show({ icon: cost.length ? 'warn' : 'calm', text: news.join('. '), tone: cost.length ? 'danger' : 'warm', key: 'morning', seconds: 14 });
  }

  /** Only what nobody had done in any hold before is news. */
  function honour(kinds: AchievementKind[]) {
    if (!kinds.length) return;
    const at = Date.now(), fresh = keepHonours(Object.fromEntries(kinds.map((kind) => [kind, { at, ...state.achieved[kind]! }])));
    if (!fresh.length) return;
    playSfx('skillUp');
    const more = { tone: 'feat' as const, seconds: 11, action: 'See them all', onclick: showAchievements };
    // A game from before there were any has a good deal to catch up on.
    if (fresh.length > 2) return toasts.show({ ...more, icon: 'medal', title: `${fresh.length} achievements`, text: listWords(fresh.map((kind) => ACHIEVEMENTS[kind].name)), key: 'achieved' });
    for (const kind of fresh) toasts.show({ ...more, icon: ACHIEVEMENTS[kind].icon, title: ACHIEVEMENTS[kind].name, text: ['Achieved', listWords(state.achieved[kind]!.names)].filter(Boolean).join(' by '), key: `achieved-${kind}` });
  }

  function handle(event: GameEvent, rescued: ReadonlySet<number>) {
    switch (event.type) {
      case 'nightfall':
        return banners.show({ key: 'night', title: 'Night falls', subtitle: 'Keep the fire fed', tone: 'cold' });
      case 'waveIncoming': {
        const from = describeEntries(event.entries);
        const great = state.wave.scale === 'great';
        banners.show({
          key: 'night', title: great ? 'A great raid' : 'Night falls', tone: 'danger',
          subtitle: `${great ? 'All of them climb' : state.wave.scale === 'small' ? 'A few of them climb' : 'They climb'} out in ${from}`,
        });
        for (const entry of event.entries) raise(entry, 'wave', 'They climb out here', 16);
        if (event.entries[0]) controller.lastAlert = { point: event.entries[0], at: performance.now() };
        return;
      }
      case 'waveCleared':
        for (const beacon of beacons) if (beacon.kind === 'wave') beacon.expires = 0;
        return banners.show({ key: 'cleared', title: 'The hold stands', subtitle: state.weather.isNight ? 'The raid is broken' : 'The sun has seen them off', tone: 'warm' });
      case 'dawn':
        if (event.day > 1 && state.season.day === 1) return banners.show({ key: 'dawn', title: SEASONS[state.season.kind].name, subtitle: TURNING[state.season.kind], tone: state.season.kind === 'mild' ? 'warm' : 'cold', seconds: 4.5 });
        return banners.show({ key: 'dawn', title: `Day ${event.day}`, subtitle: `${degrees(state.weather.ambient)} outside`, tone: 'warm', seconds: 3 });
      case 'aftermath': return tellMorning(event);
      case 'darkness':
        return toasts.show(event.tomorrow
          ? { icon: 'moon', text: 'The sun will hardly rise tomorrow. Night falls long before its time', tone: 'danger', key: 'dark', seconds: 16, action: 'Long dark tomorrow' }
          : { icon: 'moon', text: `A long dark. Night falls in ${clock((state.weather.duskAt - state.weather.timeOfDay) * DAY_LENGTH)}`, tone: 'danger', key: 'dark', seconds: 12, replaces: true });
      case 'stolen':
        controller.lastAlert = { point: event.at, at: performance.now() };
        return toasts.show({ icon: event.kind, text: `A thief is off with ${Math.round(event.amount)} ${event.kind}! Bring it down and it drops the lot`, tone: 'danger', point: event.at, key: 'stolen', quietFor: 12 });
      case 'quietNight':
        return banners.show({ key: 'night', title: 'A quiet night', subtitle: 'Nothing stirs in the burrows', tone: 'cold' });
      case 'hearthRaised':
        // The last stage is a celebration of its own.
        if (event.stage < HEARTH.stages) banners.show({ key: 'hearth', title: event.stage === 1 ? 'The Great Hearth is lit' : 'The Great Hearth rises', subtitle: `Stage ${event.stage} of ${HEARTH.stages}. Its warmth reaches ${HEARTH.radius[event.stage]} tiles`, tone: 'warm' });
        return;
      case 'happening': {
        const { happening } = state;
        if (happening) asked = HAPPENING_ICON[happening.kind];
        return;
      }
      case 'happeningOver':
        return toasts.show({ icon: asked, text: event.outcome, tone: 'warm', key: 'happening', seconds: 12 });
      case 'recovered': return tell([event.unitId], ([name]) => `${name} is well again`);
      case 'storyWritten': {
        const entry = state.story.find(({ id }) => id === event.entryId);
        // Signs of a great raid tomorrow are written the morning before.
        if (entry && isOmen(entry) && state.mode === 'endless') toasts.show({ icon: 'warn', text: entry.text, tone: 'danger', key: 'omen', seconds: 16, action: 'Great raid tomorrow', onclick: () => controller.setBook(true) });
        return;
      }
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
      case 'exhausted': return tell([event.unitId], ([name]) => `${name} is about to drop. Let them sleep`, 'cold');
      case 'passedOut': return tell([event.unitId], ([name]) => `${name} has passed out, and will sleep it off`, 'cold');
      case 'revived': return tell([event.unitId], ([name]) => `${name} is back up`);
      case 'arrived':
        if (state.time > OPENING_SECONDS && !rescued.has(event.unitId)) tell([event.unitId], ([name]) => `${name} has come down from orbit`);
        return;
      case 'packWoken':
        controller.lastAlert = { point: { ...event.at }, at: performance.now() };
        if (burrowNear(state, event.at)) {
          if (raise(event.at, 'burrow', 'They are coming up', 12)) toasts.show({ icon: 'burrow', text: 'They have heard you, and are coming up to stop it. The work goes on once they are dealt with', tone: 'danger', point: event.at, key: 'pack', urgent: true, seconds: 9 });
          return;
        }
        if (raise(event.at, 'pack', 'A pack has woken', 12)) toasts.show({ icon: 'stalker', text: 'A sleeping pack has woken. Run, or stand and fight', tone: 'danger', point: event.at, key: 'pack', urgent: true, seconds: 9 });
        return;
      case 'burrowClosed':
        return toasts.show({ icon: 'burrow', text: `The burrow in ${describeEntries([event.at])} is down, for ${BURROWS.collapse.nights} nights. The others will send a few more`, tone: 'warm', point: event.at, key: `burrow-${event.burrowId}`, seconds: 11 });
      case 'burrowOpened':
        return toasts.show({ icon: 'burrow', text: `They have dug the burrow in ${describeEntries([event.at])} open again`, tone: 'danger', point: event.at, key: `burrow-${event.burrowId}`, seconds: 9 });
      case 'burrowsSealed':
        return banners.show(event.sealed ? { key: 'sealed', title: 'The burrows are sealed', subtitle: 'No more raids. You can open them again whenever you like', tone: 'warm', seconds: 5 }
          : { key: 'sealed', title: 'The burrows are open', subtitle: 'They will find their way up again before long', tone: 'danger', seconds: 5 });
      case 'kingRisen':
        controller.lastAlert = { point: { ...event.at }, at: performance.now() };
        raise(event.at, 'burrow', `The ${DEEP.name}`, 20);
        return banners.show({ key: 'king', title: `The ${DEEP.name}`, subtitle: 'It has come up to see who is asking', tone: 'danger', seconds: 5 });
      case 'kingGone':
        return toasts.show({ icon: 'king', text: `The ${DEEP.name} has gone back down. It is hurt, and will need days to heal`, tone: 'cold', point: event.at, key: 'king', seconds: 14 });
      case 'questDone': return toasts.show({ icon: 'quest', text: `Done as promised: ${event.title.toLowerCase()}`, tone: 'warm', key: 'quest', seconds: 10 });
      case 'questFailed': return toasts.show({ icon: 'quest', text: `Time has run out: ${event.title.toLowerCase()}`, tone: 'cold', key: 'quest', seconds: 10 });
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
        return toasts.clear('coal');
      case 'coalLow': return warnOfCoal(event.secondsLeft, event.tonight);
      case 'relit':
        toasts.clear('coal');
        return banners.show({ key: 'fire', title: 'The fire burns again', subtitle: Number.isFinite(fuelLeft(state)) ? `Coal for ${Math.round(fuelLeft(state))} seconds. Keep it coming` : 'Keep the coal coming', tone: 'warm' });
      case 'buildingDestroyed':
        return toasts.show({ icon: event.kind, text: `${BUILDINGS[event.kind].name} lost`, tone: 'danger', point: event.at, key: `lost-${event.kind}`, quietFor: event.kind === 'barrier' || event.kind === 'tree' || isWall(event.kind) ? 10 : 0 });
      case 'buildingComplete':
        if (event.kind === 'barrier' || event.kind === 'tree' || isWall(event.kind)) return;
        
        if (event.kind === 'hearth') return;
        return toasts.show({ icon: event.kind, text: `${BUILDINGS[event.kind].name} complete`, tone: 'warm', point: event.at, key: `built-${event.kind}`, quietFor: 3 });
      case 'gateLeft':
        return toasts.show({ icon: 'gate', text: 'A gate went into the wall, so that nobody is shut in', tone: 'warm', point: event.at, key: 'gate-left', quietFor: 5 });
      case 'researched':
        return banners.show({ key: 'research', title: RESEARCH[event.kind].name, subtitle: RESEARCH[event.kind].description, tone: 'warm', seconds: 5 });
      case 'tierUp':
        if (event.tier > 1) {
          const { name, brings } = TIERS[event.tier as NextTier];
          banners.show({ key: 'tier', title: name, subtitle: brings, tone: 'warm' });
          toasts.show({ icon: 'study', text: `New to study: ${newStudies(event.tier).map((kind) => RESEARCH[kind].name).join(', ')}`, tone: 'warm', key: 'tier', seconds: 14 });
        }
        return;
      default:
    }
  }

  return {
    element: h('div', { class: 'alerts' }, edges.element, toasts.element, fire.element, banners.element),
    update(frame) {
      const { dt, events } = frame;
      clockSeconds += dt;
      const finished = events.flatMap((event) => (event.type === 'siteDone' ? state.sites.get(event.siteId) ?? [] : [])).map((site) => ({ site, rescued: site.kind === 'survivor' ? rescuedAt(site) : undefined }));
      const rescued = new Set(finished.flatMap((done) => done.rescued?.id ?? []));
      for (const event of events) handle(event, rescued);
      for (const done of finished) finish(done.site, done.rescued);
      discover(events.flatMap((event) => (event.type === 'siteFound' ? state.sites.get(event.siteId) ?? [] : [])));
      stir(events.flatMap((event) => (event.type === 'burrowStirring' ? [event.at] : [])));
      ail(events.flatMap((event) => (event.type === 'fellSick' ? [event.unitId] : [])));
      honour(events.flatMap((event) => (event.type === 'achieved' ? [event.kind] : [])));
      forewarn();
      foresee();
      for (const { icon: glyph, text } of controller.notices.splice(0)) toasts.show({ icon: glyph, text, tone: 'danger', key: text, seconds: 10, replaces: true });
      if (preferences.autoFreeze && !session.frozen && events.some(({ type }) => ALARMING.has(type))) controller.toggleFreeze();
      if (preferences.askFreeze && !session.frozen && events.some(({ type }) => type === 'happening')) controller.toggleFreeze();
      track();
      for (let i = beacons.length - 1; i >= 0; i--) if (beacons[i].expires <= clockSeconds) beacons.splice(i, 1);
      toasts.update(dt);
      banners.update(dt);
      fire.update(frame);
      edges.update();
    },
  };
}

const article = (word: string) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
