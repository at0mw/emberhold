import { POWERS, TIERS } from '../shared/config';
import type { PowerKind } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, h, setClass, setText, setVar } from './dom';
import { icon } from './icons';

export function createPowers({ state, session, controller, tooltips }: HudContext): Component {
  const powers = (Object.keys(POWERS) as PowerKind[]).map((kind) => {
    const def = POWERS[kind];
    const left = h('b');
    const node = button({ class: `power power--${kind}`, label: def.name, onclick: () => controller.usePower(kind) },
      h('span', { class: 'power-face' }, icon(kind)), left, h('kbd', {}, def.hotkey));
    const lockedBy = () => (def.tier > state.tier ? `Requires the ${TIERS[def.tier as 2 | 3].name}` : null);
    tooltips.attach(node, () => ({
      title: def.name, hotkey: def.hotkey, body: def.description, facts: [`${def.cooldown}s cooldown`],
      warning: lockedBy() ?? (state.powers[kind].cooldown > 0 ? `Ready in ${Math.ceil(state.powers[kind].cooldown)}s` : null),
    }));
    const setLeft = setText(left);
    const setSweep = setVar(node, '--sweep');
    const flags = { locked: setClass(node, 'is-locked'), cooling: setClass(node, 'is-cooling'), active: setClass(node, 'is-active') };
    const update = () => {
      const { cooldown, active } = state.powers[kind];
      setSweep(Math.min(1, cooldown / def.cooldown));
      setLeft(active > 0 ? Math.ceil(active) : cooldown > 0 ? Math.ceil(cooldown) : '');
      flags.locked(lockedBy() !== null);
      flags.cooling(cooldown > 0 && active <= 0);
      flags.active(active > 0 || session.targeting?.power === kind);
    };
    return { node, update };
  });
  return {
    element: h('section', { class: 'powers', label: 'Core powers' }, ...powers.map(({ node }) => node)),
    update() { for (const { update } of powers) update(); },
  };
}
