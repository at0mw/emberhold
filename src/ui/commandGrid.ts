import { commandsFor, runCommand, type CommandSpec } from '../input/commands';
import type { Component, HudContext } from './context';
import { button, h, setClass, setHidden } from './dom';
import { icon } from './icons';

const SLOTS = 12;
const COLUMNS = 4;
const REFRESH_SECONDS = 0.12;

export function createCommandGrid({ session, controller, tooltips }: HudContext): Component {
  const slots = Array.from({ length: SLOTS }, () => {
    let command: CommandSpec | null = null;
    let drawn = '';
    const key = h('kbd');
    const art = h('span', { class: 'art' });
    const node = button({ class: 'command', onclick: (event) => { if (command) runCommand(controller, command, event.shiftKey); } }, art, key);
    const collapse = setHidden(node);
    const flags = (['is-locked', 'is-poor', 'is-active', 'is-danger', 'is-tier', 'is-empty'] as const).map((name) => setClass(node, name));
    tooltips.attach(node, () => command && {
      title: command.label, hotkey: command.hotkey, body: command.description, facts: command.facts,
      cost: command.cost, missing: command.missing, warning: command.locked,
    });
    return {
      node, collapse,
      show(next: CommandSpec | null) {
        command = next;
        const signature = next ? `${next.id}|${next.label}` : '';
        if (signature !== drawn) {
          drawn = signature;
          art.replaceChildren(...(next ? [icon(next.icon)] : []));
          key.textContent = next?.hotkey ?? '';
          node.disabled = !next;
          if (next) node.setAttribute('aria-label', next.label); else node.removeAttribute('aria-label');
        }
        const states = [Boolean(next?.locked), Boolean(next?.missing.length), Boolean(next?.active), next?.tone === 'danger', next?.tone === 'tier', !next];
        flags.forEach((set, i) => set(states[i]));
      },
    };
  });

  const element = h('section', { class: 'panel commands', label: 'Commands' }, ...slots.map((slot) => slot.node));
  const hide = setHidden(element);
  let elapsed = Infinity;
  let selection = '';

  return {
    element,
    update({ dt }) {
      elapsed += dt;
      const current = [...session.selection].join();
      if (elapsed < REFRESH_SECONDS && current === selection) return;
      elapsed = 0;
      selection = current;
      const commands = commandsFor(controller).filter((command) => command.slot !== null);
      hide(commands.length === 0);
      // Only as many rows as are in use: the world matters more than an empty grid.
      const used = Math.ceil((Math.max(-1, ...commands.map((command) => command.slot!)) + 1) / COLUMNS) * COLUMNS;
      slots.forEach((slot, i) => slot.collapse(i >= used));
      slots.forEach((slot, i) => slot.show(commands.find((command) => command.slot === i) ?? null));
    },
  };
}
