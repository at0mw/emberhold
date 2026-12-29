import type { Sex } from '../shared/types';
import { distance } from './geometry';
import { COURTSHIP, COURTSHIP_RADIUS } from './tuning';
import { remember } from './morale';
import type { SimUnit, World } from './world';

const keyOf = (a: SimUnit, b: SimUnit) => (a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`);

/** Only adults who came to the hold from elsewhere, are single and are not in mourning. */
const isAvailable = (w: World, u: SimUnit, sex: Sex) =>
  u.person.sex === sex && u.kind !== 'child' && u.person.parentIds.length === 0 && u.person.partnerId === null
  && u.downed === null && w.state.time >= u.mourningUntil;

/** Sharing a home or working side by side brings people together. Call once a second. */
export function updateCourtship(w: World) {
  const people = [...w.state.units.values()];
  const men = people.filter((u) => isAvailable(w, u, 'male'));
  for (const woman of people.filter((u) => isAvailable(w, u, 'female'))) {
    for (const man of men) {
      if (man.person.partnerId !== null) continue;
      const together = woman.person.homeId !== null && woman.person.homeId === man.person.homeId;
      const housed = woman.person.homeId !== null && man.person.homeId !== null;
      const nearby = distance(woman, man) < COURTSHIP_RADIUS;
      if (!together && !nearby) continue;
      if (bringCloser(w, woman, man, (together ? 0.6 : 0) + (nearby ? 0.6 : 0)) >= COURTSHIP && housed) {
        pair(w, woman, man);
        break;
      }
    }
  }
}

/** Not everyone clicks: each pair warms to one another at its own pace. */
export function bringCloser(w: World, a: SimUnit, b: SimUnit, amount: number) {
  const key = keyOf(a, b);
  const chemistry = 0.6 + ((a.id * 31 + b.id * 17) % 9) * 0.1;
  const closeness = (w.closeness.get(key) ?? 0) + amount * chemistry;
  w.closeness.set(key, closeness);
  return closeness;
}

function pair(w: World, a: SimUnit, b: SimUnit) {
  a.person.partnerId = b.id;
  b.person.partnerId = a.id;
  remember(w, a, `${b.person.first} said yes. I had a whole speech ready.`, 15, 1.5);
  remember(w, b, `${a.person.first} and I. Imagine that, out here.`, 15, 1.5);
  w.events.push({ type: 'paired', unitIds: [a.id, b.id], at: { x: a.x, z: a.z } });
}
