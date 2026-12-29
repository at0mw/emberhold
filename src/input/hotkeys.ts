import { PAVING, POWERS } from '../shared/config';
import type { PowerKind } from '../shared/types';
import { isMuted, setMuted } from '../audio';
import type { Controller } from './controller';
import { commandsFor, runCommand } from './commands';

const DOUBLE_TAP_MS = 350;
const HELD_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Comma', 'Slash', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);

/** Keyboard to controller. `held` collects camera keys for the per-frame camera update. */
export function bindHotkeys(controller: Controller, held: Set<string>): void {
  const { session } = controller;
  const lastTap = { index: -1, at: 0 };
  const lastForce = { letter: '', at: 0 };

  function press(hotkey: string, shift: boolean) {
    const command = commandsFor(controller).find((candidate) => candidate.hotkey === hotkey);
    if (command) runCommand(controller, command, shift);
  }

  function onKeyDown(event: KeyboardEvent) {
    const { code, key, shiftKey, repeat } = event;
    const { status } = controller.game.state;

    if (code === 'Escape' && session.started && status === 'playing') {
      event.preventDefault();
      if (repeat) return;
      if (session.paused) session.paused = false;
      else if (controller.cancelMode()) return;
      else if (controller.jobsOpen) controller.jobsOpen = false;
      else session.paused = true;
      return;
    }
    if (!controller.isPlaying()) return;

    const digit = /^Digit([0-9])$/.exec(code)?.[1];
    if (digit) {
      const index = Number(digit);
      const chord = event.ctrlKey || event.metaKey || event.altKey;
      // There is no tenth group, and ctrl+0 belongs to the browser.
      if (index === 0 && (chord || shiftKey)) return;
      event.preventDefault();
      if (repeat) return;
      if (chord) return controller.assignGroup(index);
      if (!shiftKey) return press(digit, false);
      const now = performance.now();
      controller.recallGroup(index, lastTap.index === index && now - lastTap.at < DOUBLE_TAP_MS);
      lastTap.index = index;
      lastTap.at = now;
      return;
    }
    // On its own Alt would open the browser's menu bar; here it lifts paving.
    if (key === 'Alt' && session.paving) return event.preventDefault();
    // Leave browser shortcuts such as cmd+R alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (HELD_CODES.has(code)) { event.preventDefault(); held.add(code); return; }
    switch (code) {
      case 'Tab': event.preventDefault(); if (!repeat) session.heatOverlay = !session.heatOverlay; return;
      case 'Space': event.preventDefault(); if (!repeat) controller.toggleFreeze(); return;
      case 'Period': event.preventDefault(); controller.cycleIdle(shiftKey); return;
      case 'Delete': case 'Backspace': event.preventDefault(); if (!repeat) controller.requestDemolish(); return;
      case 'Equal': case 'NumpadAdd': session.speed = Math.min(3, session.speed + 1) as 1 | 2 | 3; return;
      case 'Minus': case 'NumpadSubtract': session.speed = Math.max(1, session.speed - 1) as 1 | 2 | 3; return;
    }

    const letter = key.toUpperCase();
    if (repeat && !shiftKey) return;
    if (letter === 'V' || letter === 'B') {
      if (repeat) return;
      const now = performance.now();
      const again = lastForce.letter === letter && now - lastForce.at < DOUBLE_TAP_MS;
      Object.assign(lastForce, { letter, at: now });
      return controller.selectForce(letter === 'V' ? 'worker' : 'military', again, shiftKey);
    }
    if (letter === 'P') { session.paused = true; return; }
    if (letter === 'N' && shiftKey) { if (!repeat) controller.jobsOpen = !controller.jobsOpen; return; }
    if (letter === 'J' && shiftKey) { if (!repeat) controller.setBook(true); return; }
    if (letter === 'N') { controller.rosterOpen = !controller.rosterOpen; return; }
    if (repeat && (letter === PAVING.hotkey || letter === 'F' || letter === 'K')) return;
    if (letter === PAVING.hotkey) return controller.pave(session.paving ? !session.paving.lift : false);
    if (letter === 'F') return controller.setPlanning(!session.planning);
    if (letter === 'K') return controller.focusAlertOrCore();
    if (letter === 'M' && shiftKey) { controller.atlasOpen = !controller.atlasOpen; return; }
    if (letter === 'O') return controller.callPod();
    if (letter === 'L') return controller.toggleCurfew();
    if (letter === 'M') { setMuted(!isMuted()); return; }
    for (const power of Object.keys(POWERS) as PowerKind[]) {
      if (POWERS[power].hotkey === letter) return controller.usePower(power);
    }
    press(letter, shiftKey);
  }

  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', (event) => {
    held.delete(event.code);
    // macOS swallows keyups while cmd is held.
    if (event.key === 'Meta') held.clear();
  });
  addEventListener('blur', () => held.clear());
}
