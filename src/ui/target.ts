import type { ResourceKind } from '../shared/types';
import type { HudContext } from './context';
import { button, h, setHidden, setText } from './dom';
import { icon } from './icons';

const STEP = 50;
const MOST = 2000;
const QUICK = [100, 200, 400, 800];

/** "Keep at least so much": the small sheet under a resource. */
export function createTargetSheet({ state, controller }: HudContext, kind: ResourceKind, name: string) {
  const amount = h('b', { live: 'polite' });
  const setAmount = setText(amount);
  const now = () => state.targets[kind];
  const set = (value: number) => controller.setTarget(kind, value > 0 ? Math.min(MOST, value) : null);
  const less = button({ label: `${STEP} less`, onclick: () => set(Math.ceil((now() ?? 0) / STEP - 1) * STEP) }, '−');
  const more = button({ label: `${STEP} more`, onclick: () => set(Math.floor((now() ?? 0) / STEP + 1) * STEP) }, '+');
  const quick = QUICK.map((value) => ({ value, node: button({ onclick: () => set(value) }, String(value)) }));
  const clear = button({ class: 'link', onclick: () => controller.setTarget(kind, null) }, icon('close'), 'No target');
  const element = h('div', { class: 'panel target-sheet', role: 'dialog', label: `Keep ${name.toLowerCase()} in stock`, hidden: true },
    h('p', {}, `Keep at least this much ${name.toLowerCase()}`),
    h('div', { class: 'target-step' }, less, amount, more), h('div', { class: 'target-quick' }, ...quick.map(({ node }) => node)),
    h('small', {}, 'While short, villagers suited to it switch over. Anyone set to never stays out of it.'), clear);
  const hide = setHidden(element);
  let open = false;
  element.addEventListener('keydown', (event) => {
    const change = { ArrowUp: more, ArrowRight: more, ArrowDown: less, ArrowLeft: less }[event.key];
    if (!change) return;
    change.click();
    event.preventDefault();
    event.stopPropagation();
  });
  addEventListener('pointerdown', (event) => { if (open && !element.parentElement?.contains(event.target as Node)) controller.settingTarget = null; });

  return {
    element,
    update() {
      const next = controller.settingTarget === kind;
      if (open && !next && element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      const opening = next && !open;
      open = next;
      hide(!open);
      if (!open) return;
      const value = now();
      setAmount(value ?? 'None');
      less.disabled = value === null;
      more.disabled = value !== null && value >= MOST;
      clear.disabled = value === null;
      for (const { value: step, node } of quick) node.setAttribute('aria-pressed', String(step === value));
      if (opening) more.focus({ preventScroll: true });
    },
  };
}
