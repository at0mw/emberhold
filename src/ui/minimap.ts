import { isExplored } from '../input/entities';
import { attackMove, giveOrder } from '../input/orders';
import { cameraAxes } from '../input/projection';
import { distance, forecast, HEARTH, siteNotes } from '../input/wilds';
import { planSize } from '../input/plans';
import { BUILDINGS, CLIMATE, MAP_SIZE, NODES, SITES, WAVE_RADIUS } from '../shared/config';
import { BURROW_NAME, burrowNotes } from '../input/burrows';
import type { BuildingKind, Burrow, ResourceKind, ResourceNode, Site, SiteKind, Vec2 } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, compass, h, reducedMotion, setClass } from './dom';
import { icon, SITE_PATHS } from './icons';

const REDRAW_SECONDS = 0.08;
const HEAT_SECONDS = 0.5;
/** Share of the radius taken by the map; the rest is the bezel. */
const INNER = 0.92;
/** Tiles from the middle of the map to its rim close to home: just enough to see an attack gather. */
const NEAR_REACH = WAVE_RADIUS + 6;
/** The view may stray this far from the middle before the map moves along with it. */
const SLACK = 24;
/** At its widest the map shows all that has been explored, between these limits. */
const WIDEST = 128;
const MARGIN = 10;
/** How quickly the map settles after a change of scale or place, per second. */
const SETTLE = 9;
/** Radius in map units within which the pointer is on a site. */
const SITE_REACH = 9;
const NODE_COLOUR: Record<ResourceKind, string> = { wood: '#5f8f86', coal: '#11161d', steel: '#c3d3e2', food: '#a8d66a' };
/** Trees still growing, and those marked to be cleared. */
const YOUNG = '#8fd0a4', MARKED = '#ff9d52';
const GREENERY: ReadonlySet<BuildingKind> = new Set(['park', 'tree', 'arboretum']);
const UNSEEN = [6, 12, 20];
const PAVED = [176, 156, 128];
const GREEN = [104, 158, 84];
const SITE_COLOUR: Record<SiteKind, string> = { shelter: '#ffc46b', supplies: '#b9e07c', survivor: '#ffd9e6', mast: '#9fd6ff', den: '#ff8d75', tower: '#8fe08a' };
const SITE_MARKS = Object.fromEntries(Object.entries(SITE_PATHS).map(([kind, path]) => [kind, new Path2D(path)])) as Record<SiteKind, Path2D>;

/** A brass compass: the map turns with the camera, so up is always where you are looking. */
export function createMinimap({ state, session, stage, controller, beacons, tooltips }: HudContext): Component {
  const canvas = h('canvas', { label: 'Minimap. Click to move the view, right-click to order, scroll to see further.', role: 'img' });
  const reachButton = button({ class: 'map-reach', role: 'switch', label: 'Show all the land known', onclick: () => { controller.atlasOpen = !controller.atlasOpen; } }, icon('wilds'));
  const element = h('section', { class: 'minimap', label: 'Map' }, canvas, reachButton);
  const wide = setClass(reachButton, 'is-on');
  const ctx = canvas.getContext('2d')!;
  const land = document.createElement('canvas');
  land.width = land.height = MAP_SIZE;
  const landCtx = land.getContext('2d')!;
  const pixels = landCtx.createImageData(MAP_SIZE, MAP_SIZE);

  let size = 0;
  let scale = 1;
  let axes = { fx: 0, fz: -1, rx: 1, rz: 0 };
  const still = reducedMotion();
  let sinceDraw = Infinity;
  let sinceLand = Infinity;
  let drawnLand = '';
  /** What the map shows: its middle, and tiles from there to the rim. */
  const shown = { ...HEARTH, reach: NEAR_REACH };
  let known = NEAR_REACH;
  let hovered: Site | null = null;
  let burrow: Burrow | null = null;

  const observer = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    size = Math.round(canvas.clientWidth * ratio);
    canvas.width = canvas.height = size;
    sinceDraw = Infinity;
  });
  observer.observe(canvas);

  const project = (x: number, z: number): [number, number] => {
    const dx = x - shown.x;
    const dz = z - shown.z;
    return [size / 2 + (dx * axes.rx + dz * axes.rz) * scale, size / 2 - (dx * axes.fx + dz * axes.fz) * scale];
  };

  function unproject(event: PointerEvent): Vec2 {
    const rect = canvas.getBoundingClientRect();
    let u = ((event.clientX - rect.left) / rect.width - 0.5) * size / scale;
    let v = -((event.clientY - rect.top) / rect.height - 0.5) * size / scale;
    // The bezel stands for the rim of the map beneath it.
    const beyond = Math.max(1, Math.hypot(u, v) / shown.reach);
    u /= beyond;
    v /= beyond;
    const clamp = (value: number) => Math.min(MAP_SIZE - 0.5, Math.max(0.5, value));
    return { x: clamp(shown.x + u * axes.rx + v * axes.fx), z: clamp(shown.z + u * axes.rz + v * axes.fz) };
  }

  /** The nearest of the places shown to the pointer, if it is on one. */
  function under<T extends Vec2>(event: PointerEvent, places: Iterable<T>, isShown: (place: T) => boolean): T | null {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * size;
    const py = ((event.clientY - rect.top) / rect.height) * size;
    let best: T | null = null;
    let nearest = (SITE_REACH * size) / 200;
    for (const place of places) {
      if (!isShown(place) || distance(place, shown) > shown.reach) continue;
      const [sx, sy] = project(place.x, place.z);
      const d = Math.hypot(sx - px, sy - py);
      if (d < nearest) { nearest = d; best = place; }
    }
    return best;
  }
  const siteUnder = (event: PointerEvent) => under(event, state.sites.values(), (site) => site.found);
  const burrowUnder = (event: PointerEvent) => under(event, state.burrows.values(), (hole) => isExplored(state, hole));

  /** Orders given from afar skip the hint at the cursor, so say afterwards what it would have said. */
  function order(target: Site | Burrow | null, point: Vec2) {
    const people = controller.selectedUnits().map((id) => state.units.get(id)!);
    giveOrder(controller, target?.id ?? null, point);
    const cold = forecast(state, people, target ?? point, target && 'kind' in target ? SITES[target.kind].searchTime : 0);
    if (cold?.bad) controller.feedback.fail(cold.text);
  }

  let dragging = false;
  canvas.addEventListener('pointerdown', (event) => {
    if (!controller.isPlaying()) return;
    event.preventDefault();
    const site = siteUnder(event) ?? burrowUnder(event);
    const point = site ? { x: site.x, z: site.z } : unproject(event);
    if (event.button === 2 || event.ctrlKey) {
      if (!controller.cancelMode()) order(site, point);
    } else if (event.button === 0) {
      if (controller.attackMoveArmed) return attackMove(controller, null, point);
      if (session.targeting) {
        if (controller.send({ type: 'power', power: session.targeting.power, ...point })) session.targeting = null;
        return;
      }
      dragging = true;
      canvas.setPointerCapture(event.pointerId);
      stage.focus(point);
    }
  });
  canvas.addEventListener('pointermove', (event) => { hovered = siteUnder(event); burrow = hovered ? null : burrowUnder(event); if (dragging) stage.focus(unproject(event)); });
  canvas.addEventListener('pointerleave', () => { hovered = burrow = null; });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => { dragging = false; });
  canvas.addEventListener('wheel', (event) => { if (event.deltaY) controller.atlasOpen = event.deltaY > 0; }, { passive: true });

  tooltips.attach(canvas, () => {
    if (dragging) return null;
    if (burrow) {
      const { status, danger } = burrowNotes(state, burrow);
      return { title: BURROW_NAME, body: `${status}.`, facts: [`${Math.round(distance(burrow, HEARTH))} tiles from the Core`], warning: danger };
    }
    if (!hovered) return null;
    const { status, danger } = siteNotes(state, hovered);
    const { name, description } = SITES[hovered.kind];
    return { title: name, body: hovered.progress < 1 ? description : status, facts: [`${Math.round(distance(hovered, HEARTH))} tiles from the Core`, ...(hovered.progress < 1 ? [status, ...(hovered.needsHearth > state.hearth.stage ? [] : ['Right-click to send people'])] : [])], warning: danger };
  });
  tooltips.attach(reachButton, () => ({
    title: controller.atlasOpen ? 'Back to the land around' : 'All the land known', hotkey: 'Shift M', body: 'Scrolling over the map does the same.',
  }));

  function paintLand() {
    const signature = `${state.heatVersion}|${state.exploredVersion}|${state.pavedVersion}|${state.thawVersion}|${Math.round(state.weather.ambient * 2)}`;
    if (signature === drawnLand) return;
    drawnLand = signature;
    const { data } = pixels;
    const { ambient } = state.weather;
    const paint = (i: number, r: number, g: number, b: number) => { data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255; };
    let furthest = 0;
    for (let i = 0; i < state.heat.length; i++) {
      if (!state.explored[i]) { paint(i, UNSEEN[0], UNSEEN[1], UNSEEN[2]); continue; }
      const dx = (i % MAP_SIZE) + 0.5 - HEARTH.x;
      const dz = Math.floor(i / MAP_SIZE) + 0.5 - HEARTH.z;
      furthest = Math.max(furthest, dx * dx + dz * dz);
      const temperature = ambient + state.heat[i] - CLIMATE.comfort;
      // Warm ground glows; a narrow band below comfort shows where thaw is creeping.
      const warm = Math.min(1, Math.max(0, temperature / 30));
      const inside = temperature >= 0;
      const near = Math.max(0, 1 + temperature / 12);
      const colour = [inside ? 150 + 95 * warm : 36 + 40 * near, inside ? 84 + 74 * warm : 60 + 22 * near, inside ? 40 + 36 * warm : 90 + 4 * near];
      const thawed = (state.thaw[i] / 255) * 0.78;
      if (thawed) for (let channel = 0; channel < 3; channel++) colour[channel] += (GREEN[channel] - colour[channel]) * thawed;
      const [r, g, b] = state.paved[i] ? colour.map((value, channel) => value * 0.5 + PAVED[channel] * 0.5) : colour;
      paint(i, r, g, b);
    }
    known = Math.min(WIDEST, Math.max(NEAR_REACH + MARGIN, Math.sqrt(furthest) + MARGIN));
    landCtx.putImageData(pixels, 0, 0);
  }

  /** Home stays put while the view is over it, and the map comes along once the view leaves. */
  function follow(dt: number) {
    const { atlasOpen } = controller;
    const out = distance(stage.target, HEARTH);
    const pull = atlasOpen ? 0 : Math.max(0, 1 - SLACK / Math.max(SLACK, out));
    const goal = { x: HEARTH.x + (stage.target.x - HEARTH.x) * pull, z: HEARTH.z + (stage.target.z - HEARTH.z) * pull, reach: atlasOpen ? known : NEAR_REACH };
    // Moving the map under a pointer that is dragging over it would run away with the view.
    if (!dragging) {
      const blend = 1 - Math.exp(-dt * SETTLE);
      shown.x += (goal.x - shown.x) * blend;
      shown.z += (goal.z - shown.z) * blend;
      shown.reach += (goal.reach - shown.reach) * blend;
    }
    scale = (size * INNER) / 2 / shown.reach;
    wide(atlasOpen);
  }

  function draw(now: number) {
    const unit = size / 200;
    const inTiles = () => ctx.setTransform(scale * axes.rx, -scale * axes.fx, scale * axes.rz, -scale * axes.fz, size / 2, size / 2);
    const dot = (x: number, z: number, radius: number, colour: string) => {
      const [sx, sy] = project(x, z);
      ctx.fillStyle = colour;
      ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
    };
    const inView = (point: Vec2) => distance(point, shown) < shown.reach + 2;
    const detail = Math.min(1, NEAR_REACH / shown.reach);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, (size / 2) * INNER, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = `rgb(${UNSEEN.join()})`;
    ctx.fillRect(0, 0, size, size);
    inTiles();
    ctx.drawImage(land, -shown.x, -shown.z);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const colourOf = (node: ResourceNode) => (node.marked ? MARKED : node.young ? YOUNG : NODE_COLOUR[NODES[node.kind].yields]);
    for (const node of state.nodes.values()) if (inView(node) && isExplored(state, node)) dot(node.x, node.z, (node.kind === 'pine' ? 0.8 : 1.7) * unit * (0.4 + 0.6 * detail), colourOf(node));

    inTiles();
    for (const building of state.buildings.values()) {
      const { size: tiles } = BUILDINGS[building.kind];
      ctx.fillStyle = building.kind === 'barrier' ? '#7fd4ff' : building.kind === 'wall' ? '#c9b8a4' : building.kind === 'gate' ? '#ffb45c' : GREENERY.has(building.kind) && (building.kind !== 'arboretum' || building.operational) ? '#8fcf8a' : building.operational ? '#ffe2ad' : '#8ba3b8';
      if (session.selection.has(building.id)) ctx.fillStyle = '#ffffff';
      ctx.fillRect(building.tx - shown.x, building.ty - shown.z, tiles, tiles);
    }
    if (session.planning) for (const plan of state.plans.values()) {
      ctx.fillStyle = plan.approved ? 'rgba(255,196,107,0.75)' : 'rgba(159,214,255,0.6)';
      ctx.fillRect(plan.tx - shown.x, plan.ty - shown.z, planSize(plan.kind), planSize(plan.kind));
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawBurrows(unit, now);
    drawSites(unit);

    for (const enemy of state.enemies.values()) if (isExplored(state, enemy)) dot(enemy.x, enemy.z, (enemy.kind === 'breaker' ? 2.6 : 1.7) * (1 + enemy.rank * 0.25) * unit, enemy.dormant ? '#7f93b8' : '#ff4b36');

    for (const beacon of beacons) {
      if (beacon.kind === 'wave' || beacon.kind === 'burrow') continue;
      const [sx, sy] = project(beacon.point.x, beacon.point.z);
      const pulse = (now * 1.4) % 1;
      ctx.strokeStyle = `rgba(${beacon.kind === 'cold' || beacon.kind === 'site' ? '150,215,255' : beacon.kind === 'pod' ? '255,214,140' : '255,75,54'},${1 - pulse})`;
      ctx.lineWidth = 2 * unit;
      ctx.beginPath();
      ctx.arc(sx, sy, (3 + pulse * 14) * unit, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawView(unit);
    ctx.restore();

    // People are never lost from the map: those beyond its edge wait on the rim.
    for (const u of state.units.values()) {
      const [sx, sy] = project(u.x, u.z);
      const out = Math.max(1, Math.hypot(sx - size / 2, sy - size / 2) / ((size / 2) * (INNER - 0.02)));
      const radius = (out > 1 ? 2 : 1.3) * unit;
      ctx.fillStyle = session.selection.has(u.id) ? '#ffffff' : u.activity === 'downed' ? '#ff5b42' : u.kind === 'worker' ? '#ffd27d' : u.kind === 'child' ? '#ffb3d1' : '#8df0c2';
      ctx.fillRect(size / 2 + (sx - size / 2) / out - radius, size / 2 + (sy - size / 2) / out - radius, radius * 2, radius * 2);
    }
    drawEntries(unit, now);
    drawNorth(unit);
  }

  /** Holes in the ground, breathing cold light when something is on its way up. */
  function drawBurrows(unit: number, now: number) {
    for (const hole of state.burrows.values()) {
      if (!isExplored(state, hole) || distance(hole, shown) > shown.reach) continue;
      const [sx, sy] = project(hole.x, hole.z);
      const pulse = still ? 0.6 : (now * 0.7 + hole.id * 0.37) % 1;
      const circle = (radius: number) => { ctx.beginPath(); ctx.arc(sx, sy, radius * unit, 0, Math.PI * 2); };
      const ring = (radius: number, colour: string, width: number) => { ctx.strokeStyle = colour; ctx.lineWidth = width * unit; circle(radius); ctx.stroke(); };
      if (hole.stirring) {
        ring(4 + pulse * 11, `rgba(95,224,214,${(1 - pulse) * 0.95})`, 1.8);
        ctx.fillStyle = 'rgba(95,224,214,0.28)';
        circle(7);
        ctx.fill();
      }
      const shut = hole.closed > 0;
      ctx.globalAlpha = shut && hole !== burrow ? 0.55 : 1;
      ctx.fillStyle = shut ? '#4b5d6b' : '#04090f';
      circle(4.2);
      ctx.fill();
      if (shut) { ctx.strokeStyle = '#c3d1dc'; ctx.lineWidth = 1.2 * unit; ctx.beginPath(); ctx.moveTo(sx - 2.4 * unit, sy); ctx.lineTo(sx + 2.4 * unit, sy); ctx.stroke(); }
      ring(4.2, session.selection.has(hole.id) || hole === burrow ? '#ffffff' : hole.stirring ? '#8ff5ec' : '#6fbfc2', 1.6);
      ctx.globalAlpha = 1;
    }
  }

  function drawSites(unit: number) {
    const across = 13 * unit;
    for (const site of state.sites.values()) {
      if (!site.found || distance(site, shown) > shown.reach) continue;
      const [sx, sy] = project(site.x, site.z);
      const done = site.progress >= 1;
      const lasts = site.kind === 'shelter' || site.kind === 'tower';
      // A lit shelter or tower goes on being useful; everything else is only history.
      ctx.globalAlpha = done && !lasts ? 0.35 : 1;
      ctx.fillStyle = 'rgba(5,11,19,0.82)';
      ctx.beginPath();
      ctx.arc(sx, sy, across * 0.72, 0, Math.PI * 2);
      ctx.fill();
      if (session.selection.has(site.id) || site === hovered) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2 * unit; ctx.stroke(); }
      ctx.save();
      ctx.translate(sx - across / 2, sy - across / 2);
      ctx.scale(across / 24, across / 24);
      ctx.fillStyle = done && !lasts ? '#9fb2c3' : site.kind === 'tower' && !done ? (site.needsHearth > state.hearth.stage ? '#7f93b8' : '#ffc46b') : SITE_COLOUR[site.kind];
      ctx.fill(SITE_MARKS[site.kind], 'evenodd');
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  function drawView(unit: number) {
    const corners = stage.viewCorners();
    if (!corners.length) return;
    ctx.beginPath();
    for (const corner of corners) ctx.lineTo(...project(corner.x, corner.z));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,222,0.9)';
    ctx.lineWidth = 1.3 * unit;
    ctx.stroke();
  }

  /** An arrow where each wave gathers, or on the rim when that is off the map, pointing the way it will walk. */
  function drawEntries(unit: number, now: number) {
    const { wave } = state;
    const urgent = wave.active || wave.timeUntil < 25;
    const sway = urgent ? 2.5 * Math.abs(Math.sin(now * 4)) : 0;
    const [hx, hy] = project(HEARTH.x, HEARTH.z);
    for (const entry of wave.entries) {
      const [ex, ey] = project(entry.x, entry.z);
      const out = Math.max(1, Math.hypot(ex - size / 2, ey - size / 2) / (size / 2 - 7 * unit));
      const x = size / 2 + (ex - size / 2) / out;
      const y = size / 2 + (ey - size / 2) / out;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(y - hy, x - hx));
      ctx.translate(6 * unit - sway * unit, 0);
      ctx.beginPath();
      ctx.moveTo(-13 * unit, 0);
      ctx.lineTo(0, -7 * unit);
      ctx.lineTo(-3 * unit, 0);
      ctx.lineTo(0, 7 * unit);
      ctx.closePath();
      ctx.fillStyle = urgent ? '#ff4b36' : '#c2524b';
      ctx.strokeStyle = 'rgba(5,11,19,0.8)';
      ctx.lineWidth = 1.2 * unit;
      ctx.stroke();
      ctx.shadowColor = '#ff4b36';
      ctx.shadowBlur = urgent ? 8 * unit : 0;
      ctx.fill();
      ctx.restore();
    }
  }

  function drawNorth(unit: number) {
    const angle = Math.atan2(-axes.rz, axes.fz * -1) - Math.PI / 2;
    ctx.save();
    ctx.translate(size / 2 + Math.cos(angle) * (size / 2 - 8 * unit), size / 2 + Math.sin(angle) * (size / 2 - 8 * unit));
    ctx.fillStyle = '#cfe6f7';
    ctx.font = `700 ${9 * unit}px "Avenir Next Condensed", "Bahnschrift", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, 0);
    ctx.restore();
  }

  return {
    element,
    update({ dt, elapsed }) {
      sinceDraw += dt;
      sinceLand += dt;
      if (!size || sinceDraw < REDRAW_SECONDS) return;
      const step = Math.min(sinceDraw, 1);
      sinceDraw = 0;
      axes = cameraAxes(stage);
      if (sinceLand >= HEAT_SECONDS) { sinceLand = 0; paintLand(); }
      follow(step);
      draw(elapsed);
    },
  };
}

/** "the north-east", or "the north and west", for a set of wave entries. */
export function describeEntries(entries: readonly Vec2[]): string {
  const names = [...new Set(entries.map((entry) => compass(entry.x - HEARTH.x, entry.z - HEARTH.z)))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return list ? `the ${list}` : 'the dark';
}
