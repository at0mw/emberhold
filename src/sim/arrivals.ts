import { FOUNDERS, MODES, POD } from '../shared/config';
import type { GameMode, Vec2 } from '../shared/types';
import { updateClimate } from './climate';
import { CENTRE, tileCentre } from './geometry';
import { remember } from './morale';
import { createFounders, createPassengers, forget } from './people/generate';
import { tellFounding } from './story';
import { chooseMode } from './waves';
import { guardTowers } from './wildgen';
import { addPerson, credit, DT, fullName, missingResource, room, type World } from './world';

const LANDING_RADIUS = { min: 5, max: 7 };

export function rerollFounders(w: World) {
  if (w.state.founding) forget(w, w.state.founding);
  w.state.founding = createFounders(w);
}

/** Starts the game with the chosen founders, one of whom may land with a rifle in hand. Returns null on success or a player-facing reason. */
export function settle(w: World, ids: number[], guardId: number | null, mode: GameMode = 'endless', ageing = true, oneFire = false): string | null {
  const { founding } = w.state;
  if (!founding) return 'The hold is already founded';
  const chosen = founding.filter((c) => ids.includes(c.id));
  if (chosen.length !== FOUNDERS || ids.length !== FOUNDERS) return `Choose exactly ${FOUNDERS} founders`;
  if (guardId !== null && !ids.includes(guardId)) return 'The guard must be one of the founders';
  if (!Object.hasOwn(MODES, mode)) return 'There is no such way to play';
  w.state.founding = null;
  w.state.ageing = !!ageing;
  w.state.oneFire = !!oneFire;
  chooseMode(w, mode);
  updateClimate(w);
  guardTowers(w);
  const founders = chosen.map(({ id, person }, i) => {
    const angle = ((i - (FOUNDERS - 1) / 2) / FOUNDERS) * 1.6;
    const isGuard = id === guardId;
    const u = addPerson(w, person, isGuard ? 'rifleman' : 'worker', { x: CENTRE.x + Math.sin(angle) * 4.2, z: CENTRE.z + Math.cos(angle) * 4.2 }, id);
    u.freeKit = isGuard;
    remember(w, u, 'We made it down in one piece. Mostly.', 12, 1.5);
    return u;
  });
  tellFounding(w, founders);
  return null;
}

export function callPod(w: World): string | null {
  const { pod } = w.state;
  if (pod.offer) return 'Choose a passenger first';
  if (pod.incoming) return 'A pod is already on its way';
  if (pod.cooldown > 0) return `No pod in range for ${Math.ceil(pod.cooldown)}s`;
  if (room(w) <= 0) return 'The hold cannot take anyone else';
  const missing = missingResource(w, POD.cost);
  if (missing) return `Not enough ${missing}`;
  credit(w, POD.cost, -1);
  pod.cooldown = POD.cooldown;
  pod.offer = createPassengers(w, POD.passengers);
  return null;
}

export function acceptPod(w: World, candidateId: number): string | null {
  const { pod } = w.state;
  if (!pod.offer) return 'No pod is waiting';
  const candidate = pod.offer.find((c) => c.id === candidateId);
  if (!candidate) return 'That passenger is not aboard';
  pod.offer = null;
  const angle = w.peopleRng.range(0, Math.PI * 2), reach = w.peopleRng.range(LANDING_RADIUS.min, LANDING_RADIUS.max);
  pod.incoming = {
    candidate, eta: POD.eta, at: openGround(w, { x: CENTRE.x + Math.sin(angle) * reach, z: CENTRE.z + Math.cos(angle) * reach }),
  };
  return null;
}

function openGround(w: World, near: Vec2): Vec2 {
  const tile = w.nav.nearestFree('unit', near.x, near.z);
  return tile === null ? near : tileCentre(tile);
}

export function updatePod(w: World) {
  const { pod } = w.state;
  pod.cooldown = Math.max(0, pod.cooldown - DT);
  if (!pod.incoming) return;
  pod.incoming.eta = Math.max(0, pod.incoming.eta - DT);
  if (pod.incoming.eta > 0) return;
  const { candidate, at } = pod.incoming;
  pod.incoming = null;
  // Something may have been built on the landing site meanwhile.
  const u = addPerson(w, { ...candidate.person, since: w.state.weather.day }, 'worker', openGround(w, at), candidate.id);
  remember(w, u, 'Solid ground. I kissed it. My lips stuck.', 10, 1.5);
  for (const o of w.state.units.values()) {
    if (o !== u) remember(w, o, `A new face! ${fullName(u.person)} even brought news.`, 3, 0.7);
  }
  w.events.push({ type: 'arrived', unitId: u.id, at: { x: u.x, z: u.z } });
}
