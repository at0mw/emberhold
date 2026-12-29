import type { Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';
import type { Feedback, PingKind } from './controller';
import './overlay.css';
import { toScreen } from './projection';

export interface Hint {
  text: string;
  bad: boolean;
  title?: string;
  notes?: { text: string; bad?: boolean; action?: boolean }[];
}

const PING_SECONDS = 0.65;
const MESSAGE_SECONDS = 1.7;

/** Everything drawn at the pointer: selection box, ground pings, placement hints and refusals. */
export function createOverlay(canvas: HTMLCanvasElement, stage: Stage, pointer: { x: number; y: number }) {
  const element = (className: string, parent: HTMLElement) => {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  };
  // Below the HUD for things in the world, above it for text at the cursor.
  const ground = document.createElement('div');
  ground.className = 'pointer-layer';
  canvas.after(ground);
  const top = element('pointer-layer pointer-layer--top', document.body);

  const box = element('select-box', ground);
  const hint = element('cursor-hint', top);
  const message = element('cursor-message', top);
  message.setAttribute('role', 'status');

  const pings: { node: HTMLElement; point: Vec2; age: number }[] = [];
  let messageLeft = 0;
  let drawnHint = '';

  const place = (node: HTMLElement, x: number, y: number) => { node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
  const beside = (node: HTMLElement, x: number, y: number) => {
    const flip = x + 22 + node.offsetWidth > innerWidth;
    place(node, flip ? x - 12 - node.offsetWidth : x + 22, Math.min(Math.max(y + 14, 4), innerHeight - node.offsetHeight - 6));
  };

  const feedback: Feedback = {
    fail(reason) {
      message.textContent = reason;
      messageLeft = MESSAGE_SECONDS;
      message.classList.remove('is-shown');
      void message.offsetWidth; // Restart the shake when the same refusal repeats.
      message.classList.add('is-shown');
      beside(message, pointer.x, pointer.y - 44);
    },
    ping(point, kind: PingKind) {
      const node = element(`ping ping--${kind}`, ground);
      node.append(document.createElement('i'), document.createElement('i'));
      pings.push({ node, point, age: 0 });
      const at = toScreen(stage, point);
      place(node, at.x, at.y);
    },
  };

  return {
    ground,
    feedback,
    box(rect: { left: number; top: number; width: number; height: number } | null) {
      box.classList.toggle('is-shown', rect !== null);
      if (!rect) return;
      place(box, rect.left, rect.top);
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
    },
    hint(content: Hint | null) {
      const signature = content ? JSON.stringify(content) : '';
      if (signature !== drawnHint) {
        drawnHint = signature;
        const line = (tag: 'strong' | 'p', text: string, className = '') => {
          const node = document.createElement(tag);
          node.className = className;
          node.textContent = text;
          return node;
        };
        hint.replaceChildren(...(content ? [
          ...(content.title ? [line('strong', content.title)] : []), line('p', content.text),
          ...(content.notes ?? []).map(({ text, bad, action }) => line('p', text, bad ? 'is-bad' : action ? 'is-action' : 'is-note')),
        ] : []));
        hint.classList.toggle('is-shown', content !== null);
        hint.classList.toggle('is-bad', content?.bad ?? false);
      }
      if (content) beside(hint, pointer.x, pointer.y);
    },
    update(dt: number) {
      if (messageLeft > 0 && (messageLeft -= dt) <= 0) message.classList.remove('is-shown');
      for (let i = pings.length - 1; i >= 0; i--) {
        const ping = pings[i];
        ping.age += dt;
        if (ping.age > PING_SECONDS) { ping.node.remove(); pings.splice(i, 1); continue; }
        const at = toScreen(stage, ping.point);
        place(ping.node, at.x, at.y);
      }
    },
  };
}
