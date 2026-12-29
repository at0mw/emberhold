import { costEntries } from '../input/entities';
import type { Cost, ResourceKind } from '../shared/types';
import { h } from './dom';
import { icon } from './icons';

export interface TooltipContent {
  title: string;
  hotkey?: string;
  body?: string;
  facts?: string[];
  cost?: Cost;
  missing?: ResourceKind[];
  warning?: string | null;
}

const REFRESH_MS = 250;

/** One tooltip for the whole HUD. Content is pulled on hover and refreshed while shown. */
export function createTooltips(root: HTMLElement) {
  const tip = h('div', { class: 'tooltip', role: 'tooltip', hidden: true });
  root.append(tip);
  let owner: HTMLElement | null = null;
  let source: (() => TooltipContent | null) | null = null;
  let signature = '';
  let refreshedAt = 0;

  function render() {
    const content = source?.() ?? null;
    if (!owner?.isConnected) return hide();
    // The map has something to say only over some of its places.
    if (!content) { tip.hidden = true; signature = ''; return; }
    const next = JSON.stringify(content);
    if (next !== signature) {
      signature = next;
      const { title, hotkey, body, facts, cost, missing = [], warning } = content;
      const costs = cost ? costEntries(cost) : [];
      tip.replaceChildren(
        h('header', {}, h('strong', {}, title), hotkey ? h('kbd', {}, hotkey.replace('⇧', 'Shift ')) : null),
        ...(costs.length ? [h('div', { class: 'costs' }, ...costs.map(([kind, amount]) =>
          h('span', { class: `cost res-${kind}${missing.includes(kind) ? ' is-missing' : ''}` }, icon(kind), String(amount))))] : []),
        ...(body ? [h('p', {}, body)] : []),
        ...(facts?.length ? [h('ul', {}, ...facts.map((fact) => h('li', {}, fact)))] : []),
        ...(warning ? [h('p', { class: 'warning' }, warning)] : []),
      );
      tip.hidden = false;
      position(owner);
    }
  }

  function position(anchor: HTMLElement) {
    const a = anchor.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    // Beside a list, so the rows above and below stay readable.
    const list = anchor.closest('.roster')?.getBoundingClientRect();
    if (list) {
      tip.style.transform = `translate(${Math.round(list.left - width - 8)}px, ${Math.round(Math.min(a.top, innerHeight - height - 8))}px)`;
      return;
    }
    const above = a.top - height - 10;
    const x = Math.min(Math.max(8, a.left + a.width / 2 - width / 2), innerWidth - width - 8);
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(above > 8 && a.top > innerHeight / 3 ? above : a.bottom + 10)}px)`;
  }

  function hide() {
    owner = null;
    source = null;
    signature = '';
    tip.hidden = true;
  }

  return {
    attach(node: HTMLElement, content: () => TooltipContent | null) {
      const show = () => { owner = node; source = content; signature = ''; render(); };
      node.addEventListener('pointerenter', show);
      node.addEventListener('focus', () => { if (node.matches(':focus-visible')) show(); });
      for (const type of ['pointerleave', 'blur'] as const) node.addEventListener(type, () => { if (owner === node) hide(); });
    },
    update(now: number) {
      if (!owner || now - refreshedAt < REFRESH_MS) return;
      refreshedAt = now;
      render();
    },
  };
}

export type Tooltips = ReturnType<typeof createTooltips>;
