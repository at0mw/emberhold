import { isWarm } from '../input/entities';
import type { Component, HudContext } from './context';
import { h, setVar } from './dom';

const WIDTH = 1280;
const HEIGHT = 720;

/** Ice ferns creeping in from the rim of the glass. Painted once; only the opacity moves. */
function paint(canvas: HTMLCanvasElement) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';

  const fern = (x: number, y: number, angle: number, length: number, depth: number) => {
    const steps = Math.max(3, Math.floor(length / 7));
    const step = length / steps;
    for (let i = 0; i < steps; i++) {
      const fade = 1 - i / steps;
      const nx = x + Math.cos(angle) * step;
      const ny = y + Math.sin(angle) * step;
      ctx.strokeStyle = `rgba(206,233,255,${(0.08 + 0.3 * fade) / (depth * 0.6 + 1)})`;
      ctx.lineWidth = Math.max(0.4, (2.1 - depth * 0.6) * fade);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      if (depth < 2) for (const side of [-1, 1]) if (Math.random() < 0.85) fern(nx, ny, angle + side * (0.95 + Math.random() * 0.2), length * 0.36 * fade, depth + 1);
      x = nx;
      y = ny;
      angle += (Math.random() - 0.5) * 0.14;
    }
  };

  const perimeter = 2 * (WIDTH + HEIGHT);
  for (let d = 0; d < perimeter; d += 16 + Math.random() * 20) {
    const [x, y, inward] = d < WIDTH ? [d, 0, Math.PI / 2]
      : d < WIDTH + HEIGHT ? [WIDTH, d - WIDTH, Math.PI]
        : d < 2 * WIDTH + HEIGHT ? [d - WIDTH - HEIGHT, HEIGHT, -Math.PI / 2] : [0, d - 2 * WIDTH - HEIGHT, 0];
    // Thicker in the corners, as real frost is.
    const corner = Math.hypot((x - WIDTH / 2) / (WIDTH / 2), (y - HEIGHT / 2) / (HEIGHT / 2)) - 1;
    fern(x, y, inward + (Math.random() - 0.5) * 1.1, 26 + 130 * corner ** 1.5 + Math.random() * 36, 0);
  }
}

/** The colder the place you are watching, the more the screen ices over. */
export function createFrost({ state, stage }: HudContext): Component {
  const canvas = h('canvas');
  paint(canvas);
  const element = h('div', { class: 'frost' }, canvas);
  element.setAttribute('aria-hidden', 'true');
  const setOpacity = setVar(element, '--frost');
  let level = 0.4;
  return {
    element,
    update({ dt }) {
      const { storm, isNight } = state.weather;
      const target = Math.min(1, (isWarm(state, stage.target) ? 0.08 : 0.42) + storm * 0.5 + (isNight ? 0.12 : 0));
      level += (target - level) * Math.min(1, dt * 0.7);
      setOpacity(level.toFixed(2));
    },
  };
}
