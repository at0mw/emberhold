import type { Fallen } from '../shared/types';
import { fullName, isSoldier } from '../input/people';
import type { Component, HudContext } from './context';
import { h } from './dom';
import { icon } from './icons';
import { face } from './portrait';

const SECONDS = 5.5;
/** When many fall together each still gets a turn, only a shorter one. */
const SECONDS_WHEN_MANY = 3;

export const epitaph = ({ cause, day, outfit, person }: Fallen) => (cause === 'age' ? `Fell asleep on day ${day}, at ${Math.floor(person.age)}, and did not wake. A long life, for here`
  : `${cause === 'sickness' ? 'Taken by the fever' : cause === 'frozen' ? 'Taken by the cold' : isSoldier({ kind: outfit }) ? 'Fell defending the hold' : 'Killed by the frozen'}, day ${day}`);

/** A quiet word for each person lost, one at a time. */
export function createMemorial({ state, actions }: HudContext): Component {
  const element = h('div', { class: 'memorial', role: 'status', hidden: true });
  /** Those already mourned before a loaded game was left are not mourned again. */
  let seen = actions.resumed ? state.fallen.length : 0;
  let left = 0;
  return {
    element,
    update({ dt }) {
      if (left > 0 && (left -= dt) > 0) return;
      const fallen = state.fallen[seen];
      if (!fallen) { if (!element.hidden) element.hidden = true; return; }
      seen++;
      const { person, outfit, cause } = fallen;
      left = state.fallen.length > seen + 1 ? SECONDS_WHEN_MANY : cause === 'age' ? SECONDS * 1.4 : SECONDS;
      element.style.setProperty('--seconds', `${left}s`);
      const card = h('div', { class: `memorial-card${cause === 'age' ? ' is-peaceful' : ''}` }, face(person, outfit, 'face--mourned'),
        h('div', {}, h('small', {}, icon('candle'), cause === 'age' ? 'Goodnight' : 'In memory of'), h('strong', {}, fullName(person)), h('span', {}, epitaph(fallen))));
      element.replaceChildren(card);
      element.hidden = false;
    },
  };
}
