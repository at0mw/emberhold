import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import type { Part } from '../core/parts';
import { part } from './model';

const scaffold = (size: number): Part => part((s) => {
  // Unit height; scaled to the building. Poles and braces at the footprint's edge.
  const e = size / 2 - 0.1, n = Math.max(1, Math.round(size / 1.4));
  s.ring(4, () => {
    for (let i = 0; i < n; i++) {
      const x = -e + (i / n) * e * 2, x2 = x + (e * 2) / n;
      s.cyl(0.035, 0.035, 1.05, 5, C.timberLight, { x, y: 0.5, z: e });
      s.rod([x, 0.05, e], [x2, 0.5, e], 0.018, C.timber).rod([x2, 0.5, e], [x, 0.95, e], 0.018, C.timber);
    }
    // Walkways would hide a one-tile building entirely.
    if (size > 1) for (const y of [0.34, 0.7]) s.box(e * 2.05, 0.03, 0.2, C.plank, { y, z: e - 0.04 });
    s.box(e * 2.1, 0.02, 0.04, C.mustard, { y: 1.0, z: e });
  });
});

/** Shared bits that are neither buildings nor creatures. */
export const props: Record<string, Part> = {
  scaffold1: scaffold(1), scaffold2: scaffold(2), scaffold3: scaffold(3), scaffold4: scaffold(4),
  flag: part((s) => {
    s.cyl(0.14, 0.18, 0.08, 6, C.iron, { y: 0.04 }).cyl(0.022, 0.03, 1.5, 6, C.brass, { y: 0.78 }).ball(0.05, C.lamp, { y: 1.56, glow: 2.6 }, 1);
  }),
  pennant: part((s) => { for (let i = 0; i < 4; i++) s.box(0.15, 0.32 - i * 0.07, 0.02, C.orange, { x: 0.09 + i * 0.14, z: Math.sin(i * 1.5) * 0.03, ry: Math.cos(i * 1.5) * 0.3, glow: 0.5 }); }),
  // Tumbling debris, tinted by the instance.
  iceChunk: part((s) => s.block(1, 1.3, 0.8, 0xffffff, { rough: 0.35, tinted: true, taper: 0.6 }, 0.2)),
  rubble: part((s) => s.block(1, 0.5, 0.8, 0xffffff, { rough: 0.25, tinted: true, ry: hash(3) }, 0.1)),
};
