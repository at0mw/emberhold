import { emitCount, LIGHT, Ring, type RGB } from '../core/fx';
import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import { part, slight, snowdrift, splinter, tremble } from './model';
import type { SiteModel } from './sites';

const TALL = 8.6;
/** How far it leans, dead and once the fire has pulled it straighter. */
const LEAN = 0.15, RIGHTED = 0.06;
const RIBS = [2.6, 3.7, 4.8, 5.9];

/** A dead heat tower: a giant of the old world, dark and locked in ice until somebody lights it again. */
export const towerModel: SiteModel = {
  height: TALL, radius: 1.7,
  parts: {
    'tower.foot': part((s) => {
      s.cyl(1.65, 1.85, 0.4, 8, C.concrete, { y: 0.12, rough: 0.05 }).cyl(1.25, 1.45, 0.3, 8, C.steelDark, { y: 0.42 });
      s.ring(4, () => s.block(0.42, 0.5, 0.9, C.concrete, { y: 0.28, z: 1.55, taper: 0.75, rough: 0.05 }, 0.07), 0.4);
      s.block(1.3, 0.22, 0.7, C.steelLight, { x: 1.9, y: 0.12, z: 0.9, ry: 0.6, rz: 0.12 }, 0.04).block(0.5, 0.16, 0.9, C.rust, { x: -1.7, y: 0.1, z: 1.2, ry: -0.5 }, 0.04);
    }),
    'tower.body': part((s) => {
      s.cyl(0.62, 1.02, 1.9, 10, C.steelDark, { y: 1.3 }).cyl(0.5, 0.6, 4.6, 10, C.iron, { y: 4.4 });
      s.ring(3, () => {
        // Three legs climb it like roots.
        s.rod([0, 0.4, 1.3], [0, 2.4, 0.82], 0.13, C.steel).rod([0, 2.4, 0.82], [0, 6.4, 0.62], 0.1, C.steel).block(0.3, 0.3, 0.3, C.copper, { y: 2.4, z: 0.84 }, 0.06);
        s.block(0.42, 0.62, 0.12, C.rust, { y: 1.3, z: 0.86, rx: -0.2 }, 0.04);
      });
      // Radiator fins around the coils.
      for (const y of RIBS) s.cyl(1.02 - y * 0.03, 0.94 - y * 0.03, 0.12, 12, C.steelLight, { y }).cyl(0.88 - y * 0.03, 0.88 - y * 0.03, 0.2, 12, C.copper, { y: y - 0.16 });
      s.cyl(1.25, 0.55, 0.7, 12, C.steelDark, { y: 7.0 }).torus(1.24, 0.09, C.copper, { y: 7.36, rx: Math.PI / 2 }, 28);
      s.ring(6, (i) => { if (i !== 4) s.rod([0, 7.3, 1.16], [0, 8.3, 1.02], 0.06, C.steel).rod([0, 8.3, 1.02], [0, 8.75, 0.3], 0.05, C.steel); });
      s.cyl(0.34, 0.42, 0.14, 8, C.copper, { y: 8.76 }).cone(0.2, 0.5, 8, C.steelLight, { y: 9.05 });
    }),
    'tower.fire': slight((s) => {
      for (const y of RIBS) s.torus(0.74 - y * 0.02, 0.085, C.ember, { y: y - 0.42, rx: Math.PI / 2, glow: 1.7 }, 20);
      s.ring(3, () => s.box(0.16, 0.4, 0.04, C.amber, { y: 1.3, z: 0.93, rx: -0.2, glow: 1.9 }));
      s.cyl(1.05, 0.95, 0.06, 12, C.ember, { y: 7.36, glow: 1.4 });
    }),
    // Coals of a century ago, still faintly blue with cold.
    'tower.ice': part((s) => {
      s.cyl(1.0, 1.5, 2.2, 7, C.iceDeep, { y: 1.1, rough: 0.34 }).cyl(0.78, 0.96, 2.4, 6, 0x7fb8dc, { y: 3.2, x: 0.1, rough: 0.3 });
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4, r = 1.3 + hash(i) * 0.4;
        splinter(s, 0.17 + hash(i + 2) * 0.17, 0.9 + hash(i + 5) * 1.9, { x: Math.cos(a) * r, y: -0.1, z: Math.sin(a) * r, rx: Math.sin(a) * 0.3, rz: -Math.cos(a) * 0.3 }, [C.iceDeep, C.iceDark, 0x7fb8dc][i % 3]);
      }
      // Great icicles from the crown and every rib, all on the side away from the wind.
      for (let i = 0; i < 16; i++) { const a = 0.3 + i * 0.3, h = 0.8 + hash(i + 9) * 1.7; s.cone(0.13, h, 5, i % 2 ? C.ice : 0x7fb8dc, { x: Math.cos(a) * 1.18, y: 7.3 - h / 2, z: Math.sin(a) * 1.18, rx: Math.PI, rough: 0.04 }); }
      for (const [k, y] of RIBS.entries()) for (let i = 0; i < 6; i++) { const a = 0.4 + i * 0.5 + k, h = 0.35 + hash(i + k * 7) * 0.6; s.cone(0.07, h, 4, C.ice, { x: Math.cos(a) * 0.9, y: y - h / 2, z: Math.sin(a) * 0.9, rx: Math.PI }); }
      s.ball(0.62, C.snow, { y: 7.5, sy: 0.42, sx: 1.7, sz: 1.7 }, 1);
      snowdrift(s, 1.6, { x: -0.9, z: -0.8, sy: 0.5 }); snowdrift(s, 1.1, { x: 1.3, z: -0.3, sy: 0.4 });
    }),
  },
  draw(pen, { t, dt, seed, done, busy, sinceLit }, fx) {
    pen.rotY(seed * 6).draw('tower.foot');
    const heave = done > 0 && done < 1 ? Math.sin(t * 44) * 0.012 * (1 - done) : 0;
    pen.save().rotZ(LEAN + (RIGHTED - LEAN) * done + heave + tremble(t, busy) * 0.4).draw('tower.body');
    const { look } = pen, glow = look.glow, beat = 0.85 + 0.15 * Math.sin(t * 1.3 + seed * 9);
    if (done > 0.02) { look.glow = done * beat; pen.draw('tower.fire'); look.glow = glow; }
    if (done < 0.98) { const melt = look.melt; look.melt = Math.max(melt, done); look.frost = 0; pen.draw('tower.ice'); look.melt = melt; }
    const head = { ...pen.at(0, 7.4, 0) }, mid = { ...pen.at(0, 4, 0) };
    pen.restore();
    if (!fx) return;
    if (done < 0.05) {
      for (let n = emitCount(1.4, dt); n > 0; n--) fx.spawn({ x: mid.x + (Math.random() - 0.5) * 2, y: Math.random() * 6, z: mid.z + (Math.random() - 0.5) * 2, vy: -0.15, life: 3, size: 0.4, grow: 2, color: [0.42, 0.62, 0.78], alpha: 0.12, matter: 1, shape: 1, wind: 0.6 });
      return;
    }
    for (let i = 0; i < 3; i++) fx.flame(head.x + Math.cos(i * 2.1 + t * 0.2) * 0.25, head.y - 0.05, head.z + Math.sin(i * 2.1 + t * 0.2) * 0.25, 0.95 - i * 0.12, (2.9 - i * 0.4) * done, seed + i * 0.31, done * 0.95, 0.85);
    fx.glow(head.x, head.y + 0.9, head.z, 3.4 * beat, LIGHT.ember, 0.2 * done);
    fx.glow(mid.x, mid.y, mid.z, 2.4, LIGHT.ember, 0.08 * done);
    fx.decal(Ring.Pool, head.x, head.z, 7.5, LIGHT.amber, 0.1 * done * beat);
    // A slow pulse of warmth goes out over the land, stronger while the tower is new.
    const fresh = Math.max(0, 1 - sinceLit / 40), k = (t / 5.5 + seed) % 1;
    fx.decal(Ring.Shock, head.x, head.z, 1.5 + k * (12 + fresh * 14), PULSE, (1 - k) ** 2 * (0.13 + fresh * 0.4) * done, 0.35 * (1 - k) + 0.06, 0, 0.09);
    for (let n = emitCount(5 * done, dt); n > 0; n--) fx.spawn({ x: head.x + (Math.random() - 0.5), y: head.y + 0.6, z: head.z + (Math.random() - 0.5), vy: 1.2 + Math.random(), life: 2.6, size: 0.05, color: LIGHT.gold, fade: LIGHT.ember, wind: 0.9, drag: 0.25 });
  },
};

const PULSE: RGB = [2.0, 1.1, 0.35];
