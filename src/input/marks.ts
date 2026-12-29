import type { Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';
import type { Controller } from './controller';
import { isSoldier } from './people';
import { toScreen } from './projection';

/** Lines are for a few chosen people, not a whole boxed crowd. */
const MAX_LINES = 16;
/** Closer than this they are as good as there. */
const THERE = 0.9;
/** Posts this close share one flag. */
const TOGETHER = 1.2;
const RING = 0.55;
const SHIELD = 'M0-9l7 2.500v5.500c0 5-3 8-7 9.500c-4-1.500-7-4.500-7-9.500v-5.500z';

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (value: number) => value.toFixed(1);

/** Marks on the ground for the people selected: where soldiers stand guard and, while time is stopped, where everyone is bound. */
export function createMarks(layer: HTMLElement, controller: Controller, stage: Stage) {
  const { session, game: { state } } = controller;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'marks');
  svg.setAttribute('aria-hidden', 'true');
  layer.append(svg);
  let drawn = '';

  /** A ring lying on the ground, as wide and as flat as the camera makes it. */
  function ring(point: Vec2, className: string) {
    const centre = toScreen(stage, point);
    const { x, y } = toScreen(stage, { x: point.x + RING, z: point.z });
    const { x: x2, y: y2 } = toScreen(stage, { x: point.x, z: point.z + RING });
    return `<ellipse class="${className}" cx="${at(centre.x)}" cy="${at(centre.y)}" rx="${at(Math.max(7, Math.hypot(x - centre.x, x2 - centre.x)))}" ry="${at(Math.max(4, Math.hypot(y - centre.y, y2 - centre.y)))}"/>`;
  }

  function line(from: Vec2, to: Vec2, className: string) {
    const a = toScreen(stage, from), b = toScreen(stage, to);
    return a.visible || b.visible ? `<line class="${className}" x1="${at(a.x)}" y1="${at(a.y)}" x2="${at(b.x)}" y2="${at(b.y)}"/>` : '';
  }

  function draw(): string {
    if (!controller.isPlaying()) return '';
    const { selection, frozen } = session;
    // Pointing at a dome also shows who was just sent there.
    const units = [...state.units.values()].filter((unit) => unit.activity !== 'downed'
      && (selection.has(unit.id) || (frozen && unit.activity === 'moving' && unit.targetId !== null && selection.has(unit.targetId)))).slice(0, MAX_LINES);
    const posts: Vec2[] = [];
    let marks = '';
    for (const unit of units) {
      const post = isSoldier(unit) && selection.has(unit.id) ? unit.guard.post : null;
      if (post && !posts.some((other) => apart(other, post) < TOGETHER)) posts.push(post);
      const heading = frozen ? controller.headingOf(unit) : null;
      const isPost = post !== null && (!heading || apart(heading.point, post) < TOGETHER * 2);
      if (heading && !isPost && apart(unit, heading.point) > THERE) marks += line(unit, heading.point, 'mark-way') + ring(heading.point, 'mark-goal');
      if (post && apart(unit, post) > THERE && (isPost || !frozen)) marks += line(unit, post, 'mark-way mark-way--post');
    }
    for (const post of posts) {
      const { x, y, visible } = toScreen(stage, post);
      if (visible) marks += `${ring(post, 'mark-post')}<path class="mark-shield" transform="translate(${at(x)} ${at(y - 14)})" d="${SHIELD}"/>`;
    }
    return marks;
  }

  return {
    update() {
      const next = draw();
      if (next !== drawn) svg.innerHTML = drawn = next;
    },
  };
}
