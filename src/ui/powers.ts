import { POD_TEXT } from '../input/commands';
import { missingFor } from '../input/entities';
import { POD, POWERS, TIERS } from '../shared/config';
import type { NextTier, PowerKind } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, h, setClass, setText, setVar } from './dom';
import { icon } from './icons';

/** Orbit answers from the same rail as the Core's own powers. */
function createPodButton({ state, controller, tooltips }: HudContext) {
  const left = h('b');
  const node = button({ class: 'power power--pod', label: 'Call a pod', onclick: () => controller.callPod() }, h('span', { class: 'power-face' }, icon('pod')), left, h('kbd', {}, 'O'));
  tooltips.attach(node, () => {
    const { offer, incoming, cooldown } = state.pod;
    if (offer) return { title: 'Three are waiting', hotkey: 'O', body: 'Choose who comes down. There is no hurry.' };
    if (incoming) return { title: `${incoming.candidate.person.first} is on the way`, body: `Landing in ${Math.ceil(incoming.eta)}s, near the Core.` };
    return { title: 'Call a pod', hotkey: 'O', body: POD_TEXT, cost: POD.cost, missing: missingFor(state.stock, POD.cost), facts: [`${POD.cooldown}s cooldown`], warning: cooldown > 0 ? `Ready in ${Math.ceil(cooldown)}s` : null };
  });
  const setLeft = setText(left);
  const setSweep = setVar(node, '--sweep');
  const flags = { poor: setClass(node, 'is-poor'), cooling: setClass(node, 'is-cooling'), active: setClass(node, 'is-active') };
  const update = () => {
    const { offer, incoming, cooldown } = state.pod;
    setSweep(offer ? 0 : incoming ? incoming.eta / POD.eta : Math.min(1, cooldown / POD.cooldown));
    setLeft(offer ? '' : incoming ? Math.ceil(incoming.eta) : cooldown > 0 ? Math.ceil(cooldown) : '');
    flags.active(offer !== null || incoming !== null);
    flags.cooling(!offer && !incoming && cooldown > 0);
    flags.poor(!offer && !incoming && missingFor(state.stock, POD.cost).length > 0);
  };
  return { node, update };
}

export function createPowers(context: HudContext): Component {
  const { state, session, controller, tooltips } = context;
  const powers = (Object.keys(POWERS) as PowerKind[]).map((kind) => {
    const def = POWERS[kind];
    const left = h('b');
    const node = button({ class: `power power--${kind}`, label: def.name, onclick: () => controller.usePower(kind) },
      h('span', { class: 'power-face' }, icon(kind)), left, h('kbd', {}, def.hotkey));
    const lockedBy = () => (def.tier > state.tier ? `Requires the ${TIERS[def.tier as NextTier].name}` : null);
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
  powers.unshift(createPodButton(context));
  return {
    element: h('section', { class: 'powers', label: 'Orbit and Core powers' }, ...powers.map(({ node }) => node)),
    update() { for (const { update } of powers) update(); },
  };
}
