import { playSfx } from '../audio';
import { lastSave } from '../storage';
import type { Component } from './context';
import { h, setText } from './dom';
import { icon } from './icons';

const SECONDS = 2.6;
/** Bad news is told once, and long enough to be read. */
const FAILED_SECONDS = 9;

/** A whisper in the corner whenever the game has been kept, and an honest word the first time it could not be. */
export function createSavedNote(): Component & { say(words: string, ok?: boolean): void } {
  const text = h('span');
  const setLabel = setText(text);
  const element = h('div', { class: 'saved', role: 'status' }, icon('save'), text);
  let seen = lastSave();
  let warned = false;
  let left = 0;
  function say(words: string, ok = true) {
    setLabel(words);
    element.classList.toggle('is-bad', !ok);
    element.classList.add('is-shown');
    left = ok ? SECONDS : FAILED_SECONDS;
    if (ok) playSfx('saved');
  }
  return {
    element, say,
    update({ dt }) {
      const save = lastSave();
      if (left > 0 && (left -= dt) <= 0) element.classList.remove('is-shown');
      if (!save || save === seen) return;
      seen = save;
      if (!save.ok && warned) return;
      warned ||= !save.ok;
      say(save.ok ? 'Saved' : 'Not saved. This browser will not let the game keep anything', save.ok);
    },
  };
}

/** "just now", "12 minutes ago", "yesterday at 21:40". */
export function since(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const then = new Date(at);
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const time = then.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (at >= midnight.getTime()) return `today at ${time}`;
  if (at >= midnight.getTime() - 86_400_000) return `yesterday at ${time}`;
  return `on ${then.toLocaleDateString([], { day: 'numeric', month: 'long' })}`;
}
