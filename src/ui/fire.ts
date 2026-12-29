import { emberSeconds, isDying, knownSeams } from '../input/fuel';
import type { Component, HudContext } from './context';
import { button, h, setClass, setHidden, setText, setVar } from './dom';
import { icon } from './icons';

/** Stands under the dial from the last coal until the fire is lit again: how long the heat still lasts, and the way out. */
export function createFireWarning({ state }: HudContext, dig: () => void): Component {
  const title = h('strong', { role: 'alert' });
  const left = h('b');
  const bar = h('i');
  const send = button({ class: 'fire-send', onclick: dig }, icon('coal'), 'Send people to coal');
  const lost = h('p', { class: 'fire-lost' }, 'No safe seam is known. Send someone out to look');
  const element = h('section', { class: 'fire', label: 'The fire', hidden: true },
    icon('overdrive'), h('div', { class: 'fire-words' }, h('div', {}, title, left), h('div', { class: 'fire-bar' }, bar)),
    send, lost);
  const hide = setHidden(element);
  const setTitle = setText(title);
  const setLeft = setText(left);
  const setBar = setVar(bar, '--value');
  const noSend = setHidden(send);
  const noLost = setHidden(lost);
  /** Looking over the whole land is worth it once a second at most. */
  let looked = -Infinity;
  const out = setClass(element, 'is-out');
  return {
    element,
    update() {
      const dying = isDying(state);
      hide(!dying);
      if (!dying) return;
      if (Math.abs(state.time - looked) >= 1) {
        looked = state.time;
        const known = knownSeams(state).length > 0;
        noSend(!known);
        noLost(known);
      }
      const seconds = Math.ceil(emberSeconds(state));
      out(seconds <= 0);
      setTitle(seconds > 0 ? 'The fire is dying' : 'The fire is out');
      setLeft(seconds > 0 ? `Out in ${seconds}s` : 'Coal relights it');
      setBar(state.embers.toFixed(3));
    },
  };
}
