import { PAVING, POWERS } from '../shared/config';
import type { PowerKind } from '../shared/types';
import { isMuted, setMuted } from '../audio';
import type { Controller } from './controller';
import { buildCommands, commandsFor, digitKey, runCommand } from './commands';

const DOUBLE_TAP_MS = 350;
const isSpeed = (digit: number): digit is 1 | 2 | 3 => digit >= 1 && digit <= 3;
const HELD_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Comma', 'Slash', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);

/** Keyboard to controller. `held` collects camera keys for the per-frame camera update. */
export function bindHotkeys(controller: Controller, held: Set<string>): void {
  const { session } = controller;
  const lastTap = { index: -1, at: 0 };
  const lastForce = { force: '', at: 0 };

  /** False when nothing on offer answers to that key. */
  function press(hotkey: string, shift = false): boolean {
    const command = commandsFor(controller).find((candidate) => candidate.hotkey === hotkey)
      // Building needs neither the menu open nor anyone selected.
      ?? (session.paving || session.woods ? undefined : buildCommands(controller).find((candidate) => candidate.hotkey === hotkey));
    if (command) runCommand(controller, command, shift);
    return command !== undefined;
  }

  /** Alone 1 to 3 are the speeds and the rest build; Shift always builds, Ctrl or Cmd sets a group, Alt recalls it. */
  function pressDigit(digit: number, { ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent) {
    if (ctrlKey || metaKey) return controller.assignGroup(digit);
    if (altKey) {
      if (digit === 0) return;
      const now = performance.now();
      controller.recallGroup(digit, lastTap.index === digit && now - lastTap.at < DOUBLE_TAP_MS);
      Object.assign(lastTap, { index: digit, at: now });
      return;
    }
    if (!shiftKey && isSpeed(digit)) return controller.setSpeed(digit);
    press(digitKey(String(digit)));
  }

  function onKeyDown(event: KeyboardEvent) {
    const { code, key, shiftKey, repeat } = event;
    const { status } = controller.game.state;

    if (code === 'Escape' && session.started && status === 'playing') {
      event.preventDefault();
      if (repeat) return;
      if (session.paused) session.paused = false;
      else if (controller.cancelMode()) return;
      else if (controller.buildOpen) controller.showBuild(false);
      else if (controller.researchOpen) controller.showResearch(false);
      else if (controller.jobsOpen) controller.jobsOpen = false;
      else if (controller.goalsOpen) controller.goalsOpen = false;
      else session.paused = true;
      return;
    }
    if (!controller.isPlaying()) return;

    // By where the key is, not what it types: Option and other layouts turn digits into something else.
    const digit = /^Digit([0-9])$/.exec(code)?.[1];
    if (digit) {
      // There is no tenth group, and ctrl+0 belongs to the browser.
      if (digit === '0' && (event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (!repeat) pressDigit(Number(digit), event);
      return;
    }
    // On its own Alt would open the browser's menu bar; here it lifts paving.
    if (key === 'Alt' && (session.paving || session.woods)) return event.preventDefault();
    // Leave browser shortcuts such as cmd+R alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Not while something is being placed: Shift is held for that, and S still moves the view. Nor when S was down before Shift.
    if (code === 'KeyS' && shiftKey && !repeat && !session.placing && !session.paving && !session.woods) { event.preventDefault(); controller.saveWanted = true; return; }
    if (code === 'KeyL' && shiftKey) { event.preventDefault(); if (!repeat) controller.savesWanted = true; return; }
    if (HELD_CODES.has(code)) { event.preventDefault(); held.add(code); return; }
    const pad = Number(/^Numpad([1-3])$/.exec(code)?.[1]);
    if (isSpeed(pad)) { event.preventDefault(); if (!repeat) controller.setSpeed(pad); return; }
    switch (code) {
      case 'Tab':
        // Inside a panel it moves on as usual, and an open list of goals is entered by it.
        if (document.activeElement?.closest('.goals, .happening, .research')) return;
        event.preventDefault();
        if (controller.goalsOpen) return document.querySelector<HTMLElement>('.goals button:not([hidden])')?.focus();
        if (controller.researchOpen) return document.querySelector<HTMLElement>('.research button')?.focus();
        if (!repeat) session.heatOverlay = !session.heatOverlay;
        return;
      case 'Space': event.preventDefault(); if (!repeat) controller.toggleFreeze(); return;
      case 'BracketLeft': case 'BracketRight': event.preventDefault(); controller.leaf(code === 'BracketLeft' ? -1 : 1); return;
      case 'Period': event.preventDefault(); controller.cycleIdle(shiftKey); return;
      case 'Delete': case 'Backspace': event.preventDefault(); if (!repeat) controller.requestDemolish(); return;
      case 'Equal': case 'NumpadAdd': session.speed = Math.min(3, session.speed + 1) as 1 | 2 | 3; return;
      case 'Minus': case 'NumpadSubtract': session.speed = Math.max(1, session.speed - 1) as 1 | 2 | 3; return;
    }

    const letter = key.toUpperCase();
    if (repeat && !shiftKey) return;
    if (letter === 'B' && !shiftKey) { if (!session.planning) controller.showBuild(!controller.buildOpen); return; }
    if (letter === 'V') {
      if (repeat) return;
      const force = shiftKey ? 'military' : 'worker';
      const now = performance.now();
      const again = lastForce.force === force && now - lastForce.at < DOUBLE_TAP_MS;
      Object.assign(lastForce, { force, at: now });
      return controller.selectForce(force, again, false);
    }
    if (letter === 'P') { session.paused = true; return; }
    if (letter === 'G' && shiftKey) { if (!repeat) controller.goalsOpen = !controller.goalsOpen; return; }
    if (letter === 'R' && shiftKey) { if (!repeat) controller.showResearch(!controller.researchOpen); return; }
    if (letter === 'Y' && shiftKey) { if (!repeat) controller.showHappening(!controller.happeningOpen, true); return; }
    // The Great Hearth, the woods and the Arboretum: the letters alone are taken.
    if (shiftKey && press(`⇧${letter}`)) return;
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
