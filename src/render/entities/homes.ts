import { HOME_SLOTS } from '../../shared/config';
import type { Unit, Vec2 } from '../../shared/types';

export type Slot = { kind: 'bed' | 'floor'; index: number };

const SLOTS: { slot: Slot; x: number; z: number }[] = (['beds', 'floor'] as const).flatMap((key) =>
  HOME_SLOTS[key].map(({ x, z }, index) => ({ slot: { kind: key === 'beds' ? 'bed' as const : 'floor' as const, index }, x, z })));

/** Which of a home's places someone is occupying, or null if they are between them. */
export function slotOf(unit: Unit, home: Vec2): Slot | null {
  const dx = unit.x - home.x, dz = unit.z - home.z;
  let best: Slot | null = null, nearest = 0.25;
  for (const { slot, x, z } of SLOTS) {
    const d = Math.hypot(dx - x, dz - z);
    if (d < nearest) { nearest = d; best = slot; }
  }
  return best;
}
