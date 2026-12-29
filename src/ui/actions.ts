import { commandsFor, runCommand, type CommandSpec } from '../input/commands';
import { costEntries } from '../input/entities';
import type { HudContext } from './context';
import { button, h, setClass, setContent } from './dom';
import { icon } from './icons';

const REFRESH_SECONDS = 0.12;

/** What the selected people can be asked to do about themselves: outfits and homes. */
export function createActions({ controller, tooltips }: HudContext) {
  const node = h('div', { class: 'actions' });
  const rebuild = setContent(node);
  let commands: CommandSpec[] = [];
  let flags: ((command: CommandSpec) => void)[] = [];
  let nextRefresh = 0;

  const draw = (command: CommandSpec, index: number) => {
    const current = () => commands[index];
    const cost = costEntries(command.cost ?? {});
    const item = button({ class: 'action', onclick: () => runCommand(controller, current(), false) },
      icon(command.icon), h('kbd', {}, command.hotkey), h('span', {}, command.label),
      cost.length > 0 && h('small', {}, ...cost.map(([kind, amount]) => h('span', { class: `res-${kind}` }, icon(kind), String(amount)))));
    tooltips.attach(item, () => {
      const { label, hotkey, description: body, facts, cost: price, missing, locked } = current();
      return { title: label, hotkey, body, facts, cost: price, missing, warning: locked };
    });
    const locked = setClass(item, 'is-locked');
    const poor = setClass(item, 'is-poor');
    const active = setClass(item, 'is-active');
    flags.push((now) => { locked(now.locked !== null); poor(now.missing.length > 0); active(now.active); });
    return item;
  };

  return {
    node,
    update() {
      const now = performance.now() / 1000;
      if (now < nextRefresh) return;
      nextRefresh = now + REFRESH_SECONDS;
      commands = commandsFor(controller).filter((command) => command.slot === null);
      node.hidden = !commands.length;
      rebuild(commands.map(({ id, cost }) => id + JSON.stringify(cost)).join(), () => { flags = []; return commands.map(draw); });
      flags.forEach((set, i) => set(commands[i]));
    },
  };
}
