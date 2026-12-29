import { Vector2 } from 'three';
import { setListener } from '../audio';
import type { Session } from '../shared/session';
import type { GamePort, Vec2 } from '../shared/types';
import type { EntityLayer, Frame, InputController, Stage } from '../shared/view';
import { chooseSquad, unitsInRect } from './boxSelect';
import { createCameraControl, type Pointer } from './camera';
import { getController } from './controller';
import { CURSORS } from './cursors';
import { findEntity } from './entities';
import { bindHotkeys } from './hotkeys';
import { attackMove, giveOrder, intentFor } from './orders';
import { createOverlay } from './overlay';
import { canAct, freeBeds, habitatAt, nameList } from './people';
import { createPlacement } from './placement';
import { cameraAxes, toNdc, toScreen } from './projection';

const DRAG_PX = 6;
const DOUBLE_CLICK_MS = 350;
const MAC = /Mac/.test(navigator.platform);

type Gesture = { type: 'box' | 'pan' | 'rotate' | 'wall'; startX: number; startY: number; moved: boolean };

export function createInput(
  canvas: HTMLCanvasElement, game: GamePort, session: Session, stage: Stage, entities: EntityLayer,
): InputController {
  const controller = getController(game, session, stage);
  const pointer: Pointer & { overWorld: boolean } = { x: innerWidth / 2, y: innerHeight / 2, inside: false, overWorld: false };
  const held = new Set<string>();
  const camera = createCameraControl(stage, pointer, held);
  const placement = createPlacement(controller);
  const overlay = createOverlay(canvas, stage, pointer);
  controller.feedback = overlay.feedback;
  bindHotkeys(controller, held);

  const ndc = new Vector2();
  let gesture: Gesture | null = null;
  let lastClick = { at: 0, id: -1 };
  let placedWithShift = false;
  let frameCount = 0;
  let cursor = '';

  const groundUnder = (): Vec2 | null => stage.groundAt(toNdc(pointer.x, pointer.y, ndc));
  const pickUnder = () => entities.pick(toNdc(pointer.x, pointer.y, ndc), stage.camera);

  function boxRect(g: Gesture) {
    return {
      left: Math.min(g.startX, pointer.x), top: Math.min(g.startY, pointer.y),
      width: Math.abs(pointer.x - g.startX), height: Math.abs(pointer.y - g.startY),
    };
  }

  const squadInBox = (g: Gesture) => chooseSquad(unitsInRect(game.state, stage, boxRect(g)));

  function selectBox(g: Gesture, additive: boolean) {
    const ids = squadInBox(g);
    if (ids.length || !additive) controller.select(ids, additive);
  }

  function click(shift: boolean) {
    const id = pickUnder();
    const target = findEntity(game.state, id);
    const now = performance.now();
    const again = target !== null && lastClick.id === id && now - lastClick.at < DOUBLE_CLICK_MS;
    lastClick = { at: now, id: id ?? -1 };
    if (!target || id === null) { if (!shift) controller.select([]); return; }
    if (again && target.type === 'unit' && !canAct(target.value)) { stage.focus(target.value); return; }
    if (again && (target.type === 'unit' || target.type === 'building')) {
      const { kind } = target.value;
      const all = target.type === 'unit'
        ? [...game.state.units.values()].filter((u) => u.kind === kind && canAct(u) && toScreen(stage, u).visible)
        : [...game.state.buildings.values()].filter((b) => b.kind === kind && toScreen(stage, { x: b.tx + 0.5, z: b.ty + 0.5 }).visible);
      controller.select(all.map((entity) => entity.id), shift);
      return;
    }
    const own = target.type === 'unit' || target.type === 'building';
    controller.select([id], shift && own);
  }

  canvas.addEventListener('pointerdown', (event) => {
    movePointer(event);
    if (!controller.isPlaying()) return;
    const { button, altKey, shiftKey } = event;
    const begin = (type: Gesture['type']) => {
      gesture = { type, startX: event.clientX, startY: event.clientY, moved: false };
      canvas.setPointerCapture(event.pointerId);
    };
    if (button === 1) { event.preventDefault(); begin('pan'); return; }
    if (button === 0 && altKey) { begin('rotate'); return; }
    if (button === 2 || (button === 0 && MAC && event.ctrlKey)) {
      gesture = null;
      if (!controller.cancelMode()) giveOrder(controller, pickUnder(), groundUnder());
      return;
    }
    if (button !== 0) return;
    if (session.placing) {
      placement.press(groundUnder());
      if (session.placing.kind === 'barrier') begin('wall');
      else {
        placement.track(groundUnder());
        placedWithShift = placement.commit(shiftKey) && shiftKey;
      }
    } else if (session.targeting) {
      const ground = groundUnder();
      if (ground && controller.send({ type: 'power', power: session.targeting.power, ...ground })) {
        controller.feedback.ping(ground, 'attack');
        session.targeting = null;
      }
    } else if (controller.assigningHome) {
      const home = habitatAt(game.state, pickUnder(), groundUnder());
      if (!home) controller.feedback.fail('Click a habitat. Escape cancels');
      else if (controller.assignHome(controller.selectedUnits(), home)) controller.assigningHome = false;
    } else if (controller.attackMoveArmed) {
      attackMove(controller, pickUnder(), groundUnder());
    } else begin('box');
  });

  function movePointer(event: PointerEvent) {
    const { clientX, clientY } = event;
    if (gesture?.type === 'pan') camera.dragPan(pointer.x, pointer.y, clientX, clientY);
    if (gesture?.type === 'rotate') camera.dragRotate(clientX - pointer.x);
    pointer.x = clientX;
    pointer.y = clientY;
    pointer.inside = true;
    pointer.overWorld = event.target === canvas;
    if (gesture && Math.hypot(clientX - gesture.startX, clientY - gesture.startY) > DRAG_PX) gesture.moved = true;
  }

  addEventListener('pointermove', movePointer);
  addEventListener('pointerup', (event) => {
    if (!gesture) return;
    const finished = gesture;
    gesture = null;
    if (!controller.isPlaying()) return;
    if (finished.type === 'wall') {
      placement.track(groundUnder());
      placedWithShift = placement.commit(event.shiftKey) && event.shiftKey;
    } else if (finished.type === 'box') {
      if (finished.moved) selectBox(finished, event.shiftKey);
      else click(event.shiftKey);
    }
  });
  addEventListener('pointercancel', () => { gesture = null; });
  document.documentElement.addEventListener('pointerleave', () => { pointer.inside = false; });
  addEventListener('blur', () => { pointer.inside = false; gesture = null; });
  addEventListener('keyup', (event) => {
    if (event.key !== 'Shift' || !placedWithShift) return;
    placedWithShift = false;
    session.placing = null;
  });

  addEventListener('contextmenu', (event) => event.preventDefault());
  addEventListener('gesturestart', (event) => event.preventDefault());
  addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.target === canvas) event.preventDefault();
    if (event.target === canvas && controller.isPlaying()) camera.wheel(event);
  }, { passive: false });

  function wantedCursor(): string {
    if (!controller.isPlaying()) return CURSORS.idle;
    if (gesture?.type === 'pan' || gesture?.type === 'rotate') return CURSORS.drag;
    if (controller.attackMoveArmed) return CURSORS.attack;
    if (controller.assigningHome) return CURSORS.home;
    if (session.targeting) return CURSORS.target;
    if (session.placing) return CURSORS.build;
    const intent = intentFor(controller, session.hoverId);
    if (intent === 'gather' || intent === 'build' || intent === 'attack' || intent === 'home' || intent === 'tend') return CURSORS[intent];
    return session.hoverId === null ? CURSORS.idle : CURSORS.hover;
  }

  /** What clicking a habitat would mean for the people selected. */
  function homeHint(): { text: string; bad: boolean } | null {
    if (!pointer.overWorld || session.placing || gesture) return null;
    const { state } = game;
    const home = habitatAt(state, session.hoverId, null);
    const people = controller.selectedUnits();
    if (!controller.assigningHome && (!home || intentFor(controller, session.hoverId) !== 'home')) return null;
    const who = nameList(people.map((id) => state.units.get(id)!.person));
    if (!home) return { text: `Click a habitat for ${who}. Escape cancels`, bad: false };
    if (people.some((id) => home.residentIds.includes(id))) return { text: controller.assigningHome ? 'Already home' : 'Right-click to go home', bad: false };
    const free = freeBeds(home);
    if (free <= 0) return { text: 'Every bed here is taken', bad: true };
    return { text: `${controller.assigningHome ? 'Move' : 'Right-click to move'} ${who} in. ${free} of ${home.residentIds.length + free} beds free`, bad: false };
  }

  return {
    update(frame: Frame) {
      controller.prune();
      const playing = controller.isPlaying();
      if (playing) camera.update(frame.dt, gesture === null);
      else { held.clear(); gesture = null; }

      const ground = playing && pointer.overWorld ? groundUnder() : null;
      placement.track(ground);
      if (session.targeting && ground) Object.assign(session.targeting, ground);

      // Picking is a raycast; every third frame is imperceptible.
      if (frameCount++ % 3 === 0) {
        const busy = session.placing || session.targeting || gesture?.moved;
        session.hoverId = playing && pointer.overWorld && !busy ? pickUnder() : null;
        const next = wantedCursor();
        if (next !== cursor) canvas.style.cursor = cursor = next;
      }

      const dragged = gesture?.type === 'box' && gesture.moved ? gesture : null;
      session.boxed = new Set(dragged ? squadInBox(dragged) : []);
      overlay.box(dragged && boxRect(dragged));
      overlay.hint(playing ? placement.hint() ?? homeHint() : null);
      overlay.update(frame.dt);

      const { rx, rz } = cameraAxes(stage);
      setListener(stage.target.x, stage.target.z, rx, rz);
    },
  };
}

