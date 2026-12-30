import { Vector2 } from 'three';
import { setListener } from '../audio';
import { BURROWS, ENEMIES, SITES } from '../shared/config';
import type { Session } from '../shared/session';
import type { GamePort, Vec2 } from '../shared/types';
import type { EntityLayer, Frame, InputController, Stage } from '../shared/view';
import { chooseSquad, unitsInRect } from './boxSelect';
import { createCameraControl, type Pointer } from './camera';
import { getController } from './controller';
import { CURSORS } from './cursors';
import { costEntries, enemyName, findEntity, isExplored, positionOf } from './entities';
import { BURROW_NAME, burrowNear, burrowNotes, canChallenge, canCollapse } from './burrows';
import { bindHotkeys } from './hotkeys';
import { attackMove, giveOrder, intentFor } from './orders';
import { createMarks } from './marks';
import { createOverlay, type Hint } from './overlay';
import { canAct, freeBeds, habitatAt, nameList } from './people';
import { createPaving } from './paving';
import { createWoodcraft } from './woods';
import { createPlacement, SPACING } from './placement';
import { planAt, planCost, planName, plansInRect, planStatus } from './plans';
import { cameraAxes, toNdc, toScreen } from './projection';
import { forecast, isOutInWilds, siteNear, siteNotes } from './wilds';

const DRAG_PX = 6;
/** Tiles around a site's centre that count as pointing at it. */
const SITE_REACH = 2;
const DOUBLE_CLICK_MS = 350;
const MAC = /Mac/.test(navigator.platform);

type Gesture = { type: 'box' | 'pan' | 'rotate' | 'wall' | 'pave'; startX: number; startY: number; moved: boolean };

export function createInput(
  canvas: HTMLCanvasElement, game: GamePort, session: Session, stage: Stage, entities: EntityLayer,
): InputController {
  const controller = getController(game, session, stage);
  const pointer: Pointer & { overWorld: boolean } = { x: innerWidth / 2, y: innerHeight / 2, inside: false, overWorld: false };
  const held = new Set<string>();
  const camera = createCameraControl(stage, pointer, held);
  const placement = createPlacement(controller);
  const paving = createPaving(controller);
  const woodcraft = createWoodcraft(controller);
  /** What is in hand for dragging over the ground, if anything. */
  const tool = () => (session.paving ? paving : session.woods ? woodcraft : null);
  const letGo = () => { paving.release(); woodcraft.release(); };
  /** Modifiers held right now; keys alone may change what is about to happen. */
  const modifiers = { shift: false, alt: false };
  const overlay = createOverlay(canvas, stage, pointer);
  controller.feedback = overlay.feedback;
  const marks = createMarks(overlay.ground, controller, stage);
  bindHotkeys(controller, held);

  const ndc = new Vector2();
  let gesture: Gesture | null = null;
  let lastClick = { at: 0, id: -1 };
  /** What was set down with Shift held, and is put away when Shift is let go. */
  let keptInHand: Session['placing'] = null;
  let frameCount = 0;
  let cursor = '';
  let hint: Hint | null = null;

  const groundUnder = (): Vec2 | null => stage.groundAt(toNdc(pointer.x, pointer.y, ndc));
  /** Whatever stands under the pointer, as far as anyone has seen it. */
  function pickUnder(): number | null {
    const { state } = game;
    const id = entities.pick(toNdc(pointer.x, pointer.y, ndc), stage.camera);
    const entity = findEntity(state, id);
    if (entity && isExplored(state, positionOf(entity))) return id;
    const ground = groundUnder();
    return planAt(state, ground)?.id ?? siteNear(state, ground, SITE_REACH)?.id ?? burrowNear(state, ground)?.id ?? null;
  }

  function boxRect(g: Gesture) {
    return {
      left: Math.min(g.startX, pointer.x), top: Math.min(g.startY, pointer.y),
      width: Math.abs(pointer.x - g.startX), height: Math.abs(pointer.y - g.startY),
    };
  }

  /** While planning a box gathers outlines, unless there are only people in it. */
  function squadInBox(g: Gesture): number[] {
    const plans = session.planning ? plansInRect(game.state, stage, boxRect(g)) : [];
    return plans.length ? plans : chooseSquad(unitsInRect(game.state, stage, boxRect(g)));
  }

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
    const own = target.type === 'unit' || target.type === 'building' || target.type === 'plan';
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
    if (button === 0 && altKey && !tool()) { begin('rotate'); return; }
    if (button === 2 || (button === 0 && MAC && event.ctrlKey)) {
      const dragging = paving.dragging || woodcraft.dragging;
      gesture = null;
      letGo();
      // The first right click only drops a stretch being dragged; the tool stays in hand.
      if (dragging) return;
      if (!controller.cancelMode()) giveOrder(controller, pickUnder(), groundUnder(), shiftKey);
      return;
    }
    if (button !== 0) return;
    if (tool()) {
      tool()!.press(groundUnder());
      begin('pave');
    } else if (session.placing) {
      placement.press(groundUnder());
      if (SPACING[session.placing.kind]) begin('wall');
      else {
        placement.track(groundUnder());
        keptInHand = placement.commit(shiftKey) && shiftKey && !session.planning ? session.placing : null;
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
    Object.assign(modifiers, { shift: event.shiftKey, alt: event.altKey });
    if (gesture && Math.hypot(clientX - gesture.startX, clientY - gesture.startY) > DRAG_PX) gesture.moved = true;
  }

  addEventListener('pointermove', movePointer);
  addEventListener('pointerup', (event) => {
    if (!gesture) return;
    const finished = gesture;
    gesture = null;
    if (!controller.isPlaying()) return;
    if (finished.type === 'pave') {
      tool()?.track(groundUnder(), modifiers);
      tool()?.commit();
    } else if (finished.type === 'wall') {
      placement.track(groundUnder());
      keptInHand = placement.commit(event.shiftKey) && event.shiftKey && !session.planning ? session.placing : null;
    } else if (finished.type === 'box') {
      if (finished.moved) selectBox(finished, event.shiftKey);
      else click(event.shiftKey);
    }
  });
  addEventListener('pointercancel', () => { gesture = null; letGo(); });
  for (const type of ['keydown', 'keyup'] as const) addEventListener(type, (event) => { Object.assign(modifiers, { shift: event.shiftKey, alt: event.altKey }); });
  document.documentElement.addEventListener('pointerleave', () => { pointer.inside = false; });
  addEventListener('blur', () => { pointer.inside = false; gesture = null; letGo(); Object.assign(modifiers, { shift: false, alt: false }); });
  addEventListener('keyup', (event) => {
    if (event.key !== 'Shift' || !keptInHand) return;
    // Something else may have been picked up since with Shift and a number.
    if (session.placing === keptInHand) session.placing = null;
    keptInHand = null;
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
    if (session.placing || tool()) return CURSORS.build;
    const intent = intentFor(controller, session.hoverId, groundUnder());
    if (intent === 'collapse') return CURSORS.attack;
    if (intent === 'search' || intent === 'explore' || intent === 'gather' || intent === 'build' || intent === 'attack' || intent === 'home' || intent === 'tend' || intent === 'guard') return CURSORS[intent];
    return session.hoverId === null ? CURSORS.idle : CURSORS.hover;
  }

  /** What clicking a habitat would mean for the people selected. */
  function homeHint(): Hint | null {
    if (!pointer.overWorld || session.placing || tool() || gesture) return null;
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

  /** Why anyone would climb a wall. */
  function wallHint(): Hint | null {
    if (!pointer.overWorld || session.placing || tool() || gesture || controller.assigningHome || controller.attackMoveArmed || intentFor(controller, session.hoverId) !== 'guard') return null;
    return { text: 'Right-click to stand guard on top. They shoot further, and only stalkers can climb up to them', bad: false };
  }

  /** What is known about a place, and what the cold would do to whoever is sent to it. */
  function wildsHint(): Hint | null {
    if (!pointer.overWorld || session.placing || tool() || session.targeting || controller.attackMoveArmed || controller.assigningHome || gesture?.moved) return null;
    const { state } = game;
    const people = controller.selectedUnits().map((id) => state.units.get(id)!);
    const hovered = findEntity(state, session.hoverId);
    if (hovered?.type === 'plan') {
      const { kind } = hovered.value;
      const hands = controller.selectedUnits('hands').length;
      return {
        title: planName(kind, state.tier), text: planStatus(state, hovered.value), bad: false,
        notes: [{ text: costEntries(planCost(kind)).map(([resource, amount]) => `${amount} ${resource}`).join(', ') },
          { text: hands ? 'Right-click to build it now' : 'Click to select', action: true }],
      };
    }
    if (hovered?.type === 'site') {
      const site = hovered.value;
      const { name, description, searchTime } = SITES[site.kind];
      const { status, danger } = siteNotes(state, site);
      const cold = site.progress < 1 ? forecast(state, people, site, searchTime) : null;
      return {
        title: name, text: site.progress < 1 ? description : status, bad: false,
        notes: site.progress < 1 ? [{ text: status }, ...(danger ? [{ text: danger, bad: true }] : []), ...(cold ? [cold] : []),
          { text: people.length ? 'Right-click to search' : 'Select people, then right-click here', action: true }] : danger ? [{ text: danger, bad: true }] : [],
      };
    }
    if (hovered?.type === 'enemy' && hovered.value.dormant) return { text: people.length ? 'Asleep. An attack would wake them all' : 'Asleep. Let it lie', bad: true };
    if (hovered?.type === 'enemy') {
      const { rank, kind } = hovered.value;
      return { title: enemyName(hovered.value), text: rank === 3 ? 'It sends the rest. Keep your distance, and all aim at it' : rank === 2 ? 'The worst of them. Aim together' : rank ? 'Has seen fire before, and hits harder' : ENEMIES[kind].siege > 1 ? 'Tears buildings apart' : 'Drawn to warmth', bad: rank === 2 };
    }
    const ground = groundUnder();
    if (hovered?.type === 'burrow') {
      const burrow = hovered.value, { status, danger } = burrowNotes(state, burrow);
      const open = canCollapse(state, burrow), cold = open ? forecast(state, people, burrow, BURROWS.collapse.time / Math.max(1, people.length * 0.6)) : null;
      return {
        title: BURROW_NAME, text: status, bad: false,
        notes: [...(danger ? [{ text: danger, bad: true }] : []), ...(open && cold ? [cold] : []),
          ...(open ? [{ text: people.length ? `Right-click to collapse it, for ${costEntries(BURROWS.collapse.cost).map(([kind, amount]) => `${amount} ${kind}`).join(' and ')}` : 'Click to see what can be done', action: true }] : []),
          ...(open && people.length && canChallenge(state) ? [{ text: 'Shift and right-click to call up the Hollow King', action: true }] : [])],
      };
    }
    if (!ground || !people.length || hovered) return null;
    const cold = forecast(state, people, ground);
    if (!isExplored(state, ground)) return { text: 'Unexplored', bad: false, notes: cold ? [cold] : [] };
    return cold?.bad && isOutInWilds(state, ground) ? cold : null;
  }

  return {
    update(frame: Frame) {
      controller.prune();
      const playing = controller.isPlaying();
      if (playing) camera.update(frame.dt, gesture === null);
      else { held.clear(); gesture = null; }

      const ground = playing && pointer.overWorld ? groundUnder() : null;
      placement.track(ground);
      paving.track(ground, modifiers);
      woodcraft.track(ground, modifiers);
      if (session.targeting && ground) Object.assign(session.targeting, ground);

      // Picking is a raycast; every third frame is imperceptible.
      if (frameCount++ % 3 === 0) {
        const busy = session.placing || tool() || session.targeting || gesture?.moved;
        session.hoverId = playing && pointer.overWorld && !busy ? pickUnder() : null;
        const next = wantedCursor();
        if (next !== cursor) canvas.style.cursor = cursor = next;
        hint = playing ? placement.hint() ?? paving.hint() ?? woodcraft.hint() ?? homeHint() ?? wallHint() ?? wildsHint() : null;
      }

      const dragged = gesture?.type === 'box' && gesture.moved ? gesture : null;
      session.boxed = new Set(dragged ? squadInBox(dragged) : []);
      overlay.box(dragged && boxRect(dragged));
      overlay.hint(hint);
      marks.update();
      overlay.update(frame.dt);

      const { rx, rz } = cameraAxes(stage);
      setListener(stage.target.x, stage.target.z, rx, rz);
    },
  };
}

