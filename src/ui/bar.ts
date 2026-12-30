import { h, setClass, setText, setVar } from './dom';

export function createBar(kind: 'hp' | 'warmth' | 'morale' | 'progress' | 'amount' | 'comfort' | 'fever' | 'rest', label: string) {
  const value = h('em');
  const node = h('div', { class: `bar bar--${kind}`, label }, h('i'), h('span', {}, label), value);
  const setLevel = setVar(node, '--level');
  const setValue = setText(value);
  const low = setClass(node, 'is-low');
  return { node, set(level: number, text: string, isLow = false) { setLevel(Math.max(0, Math.min(1, level))); setValue(text); low(isLow); } };
}
