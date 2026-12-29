import { attackMove, giveOrder } from '../input/orders';
import { cameraAxes } from '../input/projection';
import { BUILDINGS, CLIMATE, MAP_SIZE, NODES } from '../shared/config';
import type { ResourceKind, Vec2 } from '../shared/types';
import type { Component, HudContext } from './context';
import { compass, h } from './dom';

const REDRAW_SECONDS = 0.08;
const HEAT_SECONDS = 0.5;
/** Share of the radius taken by the map; the rest is the bezel where wave arrows ride. */
const INNER = 0.92;
const HALF = MAP_SIZE / 2;
const NODE_COLOUR: Record<ResourceKind, string> = { wood: '#5f8f86', coal: '#11161d', steel: '#c3d3e2', food: '#a8d66a' };

/** A brass compass: the map turns with the camera, so up is always where you are looking. */
export function createMinimap({ state, session, stage, controller, beacons }: HudContext): Component {
  const canvas = h('canvas', { label: 'Minimap. Click to move the view, right-click to order.', role: 'img' });
  const element = h('section', { class: 'minimap', label: 'Map' }, canvas);
  const ctx = canvas.getContext('2d')!;
  const heat = document.createElement('canvas');
  heat.width = heat.height = MAP_SIZE;
  const heatCtx = heat.getContext('2d')!;
  const pixels = heatCtx.createImageData(MAP_SIZE, MAP_SIZE);

  let size = 0;
  let scale = 1;
  let axes = { fx: 0, fz: -1, rx: 1, rz: 0 };
  let sinceDraw = Infinity;
  let sinceHeat = Infinity;
  let drawnHeat = '';

  const observer = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    size = Math.round(canvas.clientWidth * ratio);
    canvas.width = canvas.height = size;
    scale = (size * INNER * Math.SQRT1_2) / MAP_SIZE;
    sinceDraw = Infinity;
  });
  observer.observe(canvas);

  const project = (x: number, z: number): [number, number] => {
    const dx = x - HALF;
    const dz = z - HALF;
    return [size / 2 + (dx * axes.rx + dz * axes.rz) * scale, size / 2 - (dx * axes.fx + dz * axes.fz) * scale];
  };

  function unproject(event: PointerEvent): Vec2 {
    const rect = canvas.getBoundingClientRect();
    const u = ((event.clientX - rect.left) / rect.width - 0.5) * size / scale;
    const v = -((event.clientY - rect.top) / rect.height - 0.5) * size / scale;
    const clamp = (value: number) => Math.min(MAP_SIZE - 0.5, Math.max(0.5, value));
    return { x: clamp(HALF + u * axes.rx + v * axes.fx), z: clamp(HALF + u * axes.rz + v * axes.fz) };
  }

  let dragging = false;
  canvas.addEventListener('pointerdown', (event) => {
    if (!controller.isPlaying()) return;
    event.preventDefault();
    const point = unproject(event);
    if (event.button === 2 || event.ctrlKey) {
      if (!controller.cancelMode()) giveOrder(controller, null, point);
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
  canvas.addEventListener('pointermove', (event) => { if (dragging) stage.focus(unproject(event)); });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => { dragging = false; });

  function paintHeat() {
    const signature = `${state.heatVersion}|${Math.round(state.weather.ambient * 2)}`;
    if (signature === drawnHeat) return;
    drawnHeat = signature;
    const { data } = pixels;
    const { ambient } = state.weather;
    for (let i = 0; i < state.heat.length; i++) {
      const temperature = ambient + state.heat[i] - CLIMATE.comfort;
      // Warm ground glows; a narrow band below comfort shows where thaw is creeping.
      const warm = Math.min(1, Math.max(0, temperature / 30));
      const inside = temperature >= 0;
      const near = Math.max(0, 1 + temperature / 12);
      data[i * 4] = inside ? 150 + 95 * warm : 34 + 40 * near;
      data[i * 4 + 1] = inside ? 84 + 74 * warm : 56 + 22 * near;
      data[i * 4 + 2] = inside ? 40 + 36 * warm : 84 + 4 * near;
      data[i * 4 + 3] = 255;
    }
    heatCtx.putImageData(pixels, 0, 0);
  }

  function draw(now: number) {
    const unit = size / 200;
    const dot = (x: number, z: number, radius: number, colour: string) => {
      const [sx, sy] = project(x, z);
      ctx.fillStyle = colour;
      ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);

    ctx.setTransform(scale * axes.rx, -scale * axes.fx, scale * axes.rz, -scale * axes.fz, size / 2, size / 2);
    ctx.drawImage(heat, -HALF, -HALF);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    for (const node of state.nodes.values()) dot(node.x, node.z, (node.kind === 'pine' ? 0.8 : 1.7) * unit, NODE_COLOUR[NODES[node.kind].yields]);

    ctx.save();
    ctx.setTransform(scale * axes.rx, -scale * axes.fx, scale * axes.rz, -scale * axes.fz, size / 2, size / 2);
    for (const building of state.buildings.values()) {
      const { size: tiles } = BUILDINGS[building.kind];
      ctx.fillStyle = building.kind === 'barrier' ? '#7fd4ff' : building.operational ? '#ffe2ad' : '#8ba3b8';
      if (session.selection.has(building.id)) ctx.fillStyle = '#ffffff';
      ctx.fillRect(building.tx - HALF, building.ty - HALF, tiles, tiles);
    }
    ctx.restore();

    for (const u of state.units.values()) dot(u.x, u.z, 1.3 * unit, session.selection.has(u.id) ? '#ffffff' : u.activity === 'downed' ? '#ff5b42' : u.kind === 'worker' ? '#ffd27d' : u.kind === 'child' ? '#ffb3d1' : '#8df0c2');
    for (const enemy of state.enemies.values()) dot(enemy.x, enemy.z, (enemy.kind === 'breaker' ? 2.6 : 1.7) * unit, '#ff4b36');

    for (const beacon of beacons) {
      if (beacon.kind === 'wave') continue;
      const [sx, sy] = project(beacon.point.x, beacon.point.z);
      const pulse = (now * 1.4) % 1;
      ctx.strokeStyle = `rgba(${beacon.kind === 'cold' ? '150,215,255' : beacon.kind === 'pod' ? '255,214,140' : '255,75,54'},${1 - pulse})`;
      ctx.lineWidth = 2 * unit;
      ctx.beginPath();
      ctx.arc(sx, sy, (3 + pulse * 14) * unit, 0, Math.PI * 2);
      ctx.stroke();
    }

    drawView(unit);
    drawEntries(unit, now);
    drawNorth(unit);
  }

  function drawView(unit: number) {
    const corners = stage.viewCorners();
    if (!corners.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, (size / 2) * INNER, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    for (const corner of corners) ctx.lineTo(...project(corner.x, corner.z));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,222,0.9)';
    ctx.lineWidth = 1.3 * unit;
    ctx.stroke();
    ctx.restore();
  }

  /** Angle on screen from the map centre to a world point. */
  const bearing = (point: Vec2) => {
    const [sx, sy] = project(point.x, point.z);
    return Math.atan2(sy - size / 2, sx - size / 2);
  };

  function drawEntries(unit: number, now: number) {
    const { wave } = state;
    const urgent = wave.active || wave.timeUntil < 25;
    const reach = urgent ? 2.5 * Math.abs(Math.sin(now * 4)) : 0;
    for (const entry of wave.entries) {
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.rotate(bearing(entry));
      ctx.translate(size / 2 - (2 + reach) * unit, 0);
      ctx.beginPath();
      ctx.moveTo(-13 * unit, 0);
      ctx.lineTo(0, -7 * unit);
      ctx.lineTo(-3 * unit, 0);
      ctx.lineTo(0, 7 * unit);
      ctx.closePath();
      ctx.fillStyle = urgent ? '#ff4b36' : '#a34b46';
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
      sinceHeat += dt;
      if (!size || sinceDraw < REDRAW_SECONDS) return;
      sinceDraw = 0;
      axes = cameraAxes(stage);
      if (sinceHeat >= HEAT_SECONDS) { sinceHeat = 0; paintHeat(); }
      draw(elapsed);
    },
  };
}

/** "the north-east", or "the north and west", for a set of wave entries. */
export function describeEntries(entries: readonly Vec2[]): string {
  const names = [...new Set(entries.map((entry) => compass(entry.x - HALF, entry.z - HALF)))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return list ? `the ${list}` : 'the dark';
}
