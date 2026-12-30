import { Color } from 'three';
import { APPEARANCE, HAIR_STYLES } from '../../../shared/config';
import type { Person } from '../../../shared/types';
import type { RGB } from '../core/fx';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { hash, type Sculpt } from '../core/sculpt';
import { part } from './model';

/** Everything about a person's looks that a model needs, resolved to colours and part names. */
export interface Who {
  female: boolean;
  skin: RGB; hair: RGB; coat: RGB;
  /** Hi-vis work coat. */
  parka: RGB;
  /** Bare-headed; append `.under` beneath any headgear. */
  hairPart: string;
  /** Wears a knitted hat in their coat colour when out and about. */
  hat: boolean;
  /** Body scale; people differ a little. */
  size: number;
}

const linear = (hex: number): RGB => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const palette = (list: readonly number[]) => { const all = list.map(linear); return (i: number): RGB => all[((i % all.length) + all.length) % all.length]; };
const skins = palette(APPEARANCE.skin), hairs = palette(APPEARANCE.hair), coats = palette(APPEARANCE.coat);
export const coatColour = coats;

/** Work coats: bright hi-vis yellows, so villagers never pass for the dark-armoured soldiers. */
const PARKAS: readonly RGB[] = [[0.95, 0.62, 0.05], [0.98, 0.68, 0.08], [0.9, 0.55, 0.04], [1, 0.73, 0.14]];

const mixed = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Just on the warm side of grey. */
const GREY: RGB = [0.56, 0.54, 0.51], ASHEN: RGB = [0.5, 0.58, 0.46];

/** `sick` drains the colour from their face. */
export function lookOf(person: Person, id: number, sick = 0): Who {
  const female = person.sex === 'female', { look } = person;
  const own = look.hairStyle % HAIR_STYLES;
  // Boys wear the same cut as they will when grown, minus the whiskers; nobody is born bald.
  const style = female || person.growth >= 1 ? own : ['0', '1.boy', '2.boy', '3', '0'][own];
  return {
    female, skin: mixed(skins(look.skin), ASHEN, sick * 0.5),
    // Everyone greys in their own time.
    hair: mixed(hairs(look.hair), GREY, Math.min(1, Math.max(0, (person.age - 46 - hash(id + 23) * 8) / 18))), coat: coats(look.coat),
    parka: PARKAS[Math.floor(hash(id) * PARKAS.length)],
    hairPart: `hair.${female ? 'f' : 'm'}${style}`,
    hat: hash(id + 17) < 0.4,
    size: (female ? 0.96 : 1.02) + (hash(id + 5) - 0.5) * 0.05,
  };
}

const W = 0xffffff;

/** Skull cap of hair, set back so that the face shows below a natural hairline. */
const cap = (s: Sculpt, r = 0.187, y = 0.034, z = -0.034) => s.ball(r, W, { y, z, tinted: true, sy: 1.04 }, 2);
const brows = (s: Sculpt, w = 0.062) => s.mirror((side) => s.box(w, 0.016, 0.02, 0xd8d8d8, { x: side * 0.063, y: 0.062, z: 0.158, rz: side * -0.1, tinted: true }));

function parting(s: Sculpt, covered: boolean): void {
  cap(s);
  if (!covered) s.block(0.27, 0.1, 0.25, W, { x: 0.03, y: 0.18, z: 0.01, rz: -0.16, rx: -0.08, tinted: true }, 0.045).block(0.17, 0.075, 0.07, W, { x: 0.05, y: 0.135, z: 0.13, rz: -0.25, tinted: true }, 0.03);
}
function shortBack(s: Sculpt, covered: boolean): void {
  cap(s, 0.182);
  if (!covered) s.block(0.25, 0.07, 0.18, W, { y: 0.165, z: 0.03, tinted: true }, 0.03);
}

/** `covered` leaves out whatever a hat, hood or helmet would squash. */
const HAIR: Record<string, (s: Sculpt, covered: boolean) => void> = {
  'm1.boy': (s, covered) => parting(s, covered),
  'm2.boy': (s, covered) => shortBack(s, covered),
  // Long and loose, tucked behind the shoulders.
  f0: (s, covered) => {
    cap(s, covered ? 0.187 : 0.192);
    s.block(0.33, 0.36, 0.13, W, { y: -0.14, z: -0.13, tinted: true, taper: 0.9 }, 0.05);
    s.mirror((side) => s.block(0.07, 0.3, 0.13, W, { x: side * 0.165, y: -0.09, z: -0.02, rz: side * 0.08, tinted: true }, 0.03));
    if (!covered) s.block(0.2, 0.06, 0.07, W, { x: 0.05, y: 0.125, z: 0.115, rz: -0.35, tinted: true }, 0.02);
  },
  // Bun and a neat fringe; worn at the nape under a hat.
  f1: (s, covered) => {
    cap(s);
    if (covered) s.ball(0.08, W, { y: -0.1, z: -0.19, tinted: true }, 1);
    else s.ball(0.092, W, { y: 0.17, z: -0.15, tinted: true }, 1).torus(0.06, 0.02, C.cream, { y: 0.13, z: -0.115, rx: 0.9 }, 9).block(0.25, 0.06, 0.06, W, { y: 0.112, z: 0.128, tinted: true }, 0.02);
  },
  // Ponytail with a tie.
  f2: (s, covered) => {
    cap(s);
    const drop = covered ? -0.09 : 0;
    s.ball(0.05, C.orange, { y: 0.06 + drop, z: -0.22 }, 1).block(0.12, 0.34, 0.11, W, { y: -0.12 + drop, z: -0.26, rx: -0.22, tinted: true, taper: 1.5 }, 0.045);
    if (!covered) s.block(0.16, 0.055, 0.06, W, { x: -0.06, y: 0.122, z: 0.12, rz: 0.4, tinted: true }, 0.02);
  },
  // Full bob to the jaw.
  f3: (s, covered) => {
    cap(s, covered ? 0.187 : 0.2, 0.03, covered ? -0.034 : -0.045);
    s.mirror((side) => s.block(0.075, 0.25, 0.22, W, { x: side * 0.168, y: -0.05, z: -0.03, rz: side * -0.06, tinted: true }, 0.035));
    s.block(0.34, 0.2, 0.1, W, { y: -0.08, z: -0.16, tinted: true }, 0.045);
    if (!covered) s.block(0.27, 0.075, 0.06, W, { y: 0.108, z: 0.133, tinted: true }, 0.025);
  },
  // Cloud of curls.
  f4: (s, covered) => {
    cap(s, covered ? 0.187 : 0.19);
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * Math.PI * 2 * 3, y = 0.17 - (i / 17) * 0.28, r = Math.sqrt(Math.max(0.01, 0.215 ** 2 - (y - 0.03) ** 2)), z = Math.cos(a) * r - 0.05;
      if ((z > 0.06 && y < 0.1) || (covered && y > 0)) continue;
      s.ball(0.082, W, { x: Math.sin(a) * r, y, z, tinted: true }, 1);
    }
  },
  // Close crop.
  m0: (s, covered) => { cap(s, 0.179, 0.036, -0.026); if (!covered) s.block(0.24, 0.035, 0.05, W, { y: 0.115, z: 0.12, tinted: true }, 0.015); },
  // Thick side parting, with a moustache.
  m1: (s, covered) => {
    parting(s, covered);
    s.block(0.11, 0.028, 0.03, W, { y: -0.052, z: 0.165, tinted: true }, 0.012);
  },
  // Short back and sides, full beard.
  m2: (s, covered) => {
    shortBack(s, covered);
    s.block(0.25, 0.13, 0.13, W, { y: -0.125, z: 0.085, tinted: true, taper: 1.2 }, 0.05).block(0.13, 0.03, 0.03, W, { y: -0.047, z: 0.168, tinted: true }, 0.012);
    s.mirror((side) => s.block(0.04, 0.16, 0.09, W, { x: side * 0.152, y: -0.05, z: 0.04, tinted: true }, 0.018));
  },
  // Curly mop.
  m3: (s, covered) => {
    cap(s);
    if (covered) { for (let i = 0; i < 5; i++) s.ball(0.055, W, { x: (i - 2) * 0.07, y: -0.08, z: -0.15 + Math.abs(i - 2) * 0.03, tinted: true }, 1); return; }
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, r = 0.17 * Math.sqrt(i / 13);
      s.ball(0.075, W, { x: Math.sin(a) * r, y: 0.2 - r * 0.55, z: Math.cos(a) * r - 0.015, tinted: true }, 1);
    }
  },
  // Bald, and proud of the beard.
  m4: (s) => {
    s.block(0.28, 0.2, 0.15, W, { y: -0.15, z: 0.08, tinted: true, taper: 1.45 }, 0.06).block(0.16, 0.035, 0.035, W, { y: -0.045, z: 0.168, tinted: true }, 0.014);
    s.mirror((side) => s.block(0.05, 0.15, 0.13, W, { x: side * 0.15, y: -0.03, z: 0.0, tinted: true }, 0.02));
  },
};

function face(s: Sculpt, awake: boolean): void {
  s.ball(0.17, W, { tinted: true, smooth: true, sy: 1.08 }, 3).cyl(0.07, 0.08, 0.14, 8, 0xdddddd, { y: -0.18, z: -0.01, tinted: true });
  s.mirror((side) => {
    s.ball(0.036, W, { x: side * 0.168, y: 0.0, z: -0.005, tinted: true, sx: 0.6 }, 1);
    if (!awake) s.box(0.046, 0.009, 0.012, 0x17120f, { x: side * 0.062, y: 0.004, z: 0.162, ry: side * 0.3 }).box(0.014, 0.009, 0.01, 0x17120f, { x: side * 0.086, y: 0.009, z: 0.153, rz: side * 0.6, ry: side * 0.4 });
    else s.ball(0.021, 0x17120f, { x: side * 0.062, y: 0.012, z: 0.157, sy: 1.35, sz: 0.6, smooth: true }, 1).box(0.009, 0.009, 0.006, 0xffffff, { x: side * 0.062 + 0.008, y: 0.024, z: 0.171 });
    s.ball(0.03, 0xffa58e, { x: side * 0.1, y: -0.042, z: 0.128, tinted: true, sz: 0.4, sy: 0.75, ry: side * 0.6, smooth: true }, 1);
  });
  s.ball(0.026, 0xfff0e6, { y: -0.018, z: 0.172, tinted: true, sy: 0.9 }, 1).box(0.058, 0.012, 0.012, 0x8d4a44, { y: -0.08, z: 0.153, tinted: true }).mirror((side) => s.box(0.024, 0.011, 0.012, 0x8d4a44, { x: side * 0.037, y: -0.075, z: 0.15, rz: side * 0.55, tinted: true }));
}

/** Torso in three padded tiers. Origin at the hips. */
function torso(s: Sculpt, female: boolean): void {
  const [hem, waist, chest] = female ? [0.43, 0.36, 0.405] : [0.43, 0.43, 0.475];
  s.block(hem, 0.18, 0.34, W, { y: 0.03, tinted: true, taper: female ? 0.88 : 1 }, 0.06).block(waist, 0.16, 0.31, W, { y: 0.18, tinted: true }, 0.06).block(chest, 0.18, 0.33, W, { y: 0.325, tinted: true, taper: 0.93 }, 0.075);
  // Reflective tape, belt, zip.
  s.block(hem * 0.96, 0.035, 0.345, 0xe8eef0, { y: 0.0, glow: 0.18 }, 0.01).block(waist + 0.02, 0.045, 0.325, C.glove, { y: 0.115 }, 0.015).box(0.07, 0.05, 0.02, C.brass, { y: 0.115, z: 0.165 });
  s.mirror((side) => s.box(0.045, 0.2, 0.345, 0xe8eef0, { x: side * chest * 0.3, y: 0.29, glow: 0.18 }));
  s.box(0.016, 0.24, 0.02, C.glove, { y: 0.27, z: 0.165 });
}

function leg(s: Sculpt): void {
  s.block(0.17, 0.28, 0.19, 0x4a4038, { y: -0.12 }, 0.05).block(0.18, 0.15, 0.27, C.glove, { y: -0.32, z: 0.03 }, 0.05).block(0.185, 0.045, 0.2, C.fur, { y: -0.235 }, 0.02);
}

function sleeve(s: Sculpt): void {
  s.block(0.145, 0.3, 0.165, W, { y: -0.12, tinted: true }, 0.05).block(0.15, 0.03, 0.17, 0xe8eef0, { y: -0.17, glow: 0.18 }, 0.01).block(0.15, 0.12, 0.16, C.glove, { y: -0.3 }, 0.05);
}

/** Knitted jumper for indoors: ribbed hem and collar, a pale band across the chest. */
function jumper(s: Sculpt, female: boolean): void {
  const [hem, waist, chest] = female ? [0.35, 0.325, 0.37] : [0.38, 0.385, 0.43];
  s.block(hem + 0.01, 0.1, 0.28, 0x4a4038, { y: -0.01 }, 0.04).block(hem + 0.02, 0.05, 0.29, 0xbdbdbd, { y: 0.055, tinted: true }, 0.02);
  s.block(waist, 0.17, 0.27, W, { y: 0.15, tinted: true }, 0.055).block(chest, 0.2, 0.29, W, { y: 0.315, tinted: true, taper: 0.9 }, 0.075);
  s.block(chest * 0.985, 0.04, 0.292, C.cream, { y: 0.3 }, 0.015).block(chest * 0.99, 0.018, 0.293, C.cream, { y: 0.255 }, 0.006).torus(0.085, 0.032, 0xc4c4c4, { y: 0.415, rx: Math.PI / 2, tinted: true }, 12);
}

/** Tools, held at the end of an arm that hangs from the origin. */
function pick(s: Sculpt): void {
  s.rod([0, -0.32, -0.1], [0, -0.36, 0.52], 0.024, C.timberLight);
  s.block(0.07, 0.36, 0.07, C.steelLight, { y: -0.36, z: 0.5, rx: 0.05 }, 0.02).cone(0.045, 0.14, 5, C.steelLight, { y: -0.6, z: 0.51, rx: Math.PI });
}
function hammer(s: Sculpt): void {
  s.rod([0, -0.32, -0.06], [0, -0.34, 0.36], 0.024, C.timberLight).block(0.13, 0.24, 0.13, C.steelLight, { y: -0.35, z: 0.38 }, 0.03);
}

/** Pieces shared by everyone, whatever they are wearing over them. */
export const peopleParts: Record<string, Part> = {
  head: part((s) => face(s, true)),
  'head.asleep': part((s) => face(s, false)),
  ...Object.fromEntries(Object.entries(HAIR).flatMap(([key, sculptHair]) => [false, true].map((covered) => [
    `hair.${key}${covered ? '.under' : ''}`, part((s) => { sculptHair(s, covered); brows(s, key[0] === 'f' ? 0.05 : 0.066); }),
  ]))),
  leg: part(leg),
  'body.f': part((s) => torso(s, true)),
  'body.m': part((s) => torso(s, false)),
  arm: part(sleeve),
  'jumper.f': part((s) => jumper(s, true)),
  'jumper.m': part((s) => jumper(s, false)),
  'jumper.arm': part((s) => s.block(0.12, 0.27, 0.135, W, { y: -0.105, tinted: true }, 0.05).block(0.125, 0.04, 0.14, 0xbdbdbd, { y: -0.235, tinted: true }, 0.015)),
  hand: part((s) => s.ball(0.055, W, { y: -0.29, tinted: true, sy: 1.15 }, 1)),
  'arm.pick': part((s) => { sleeve(s); pick(s); }),
  'arm.hammer': part((s) => { sleeve(s); hammer(s); }),
  // Polished steel over the old heads, once the hold can make it.
  // Origin at the neck.
  fur: part((s) => { for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; s.ball(0.075, 0xf0e4cf, { x: Math.cos(a) * 0.175, y: (i % 2) * 0.012, z: Math.sin(a) * 0.145, rough: 0.02 }, 0); } }),
  satchel: part((s) => { s.block(0.09, 0.17, 0.2, 0xf4efe4, { x: 0.285, y: 0.02, z: 0.02 }, 0.03).box(0.012, 0.09, 0.03, C.crimson, { x: 0.334, y: 0.02, z: 0.02 }).box(0.012, 0.03, 0.09, C.crimson, { x: 0.334, y: 0.02, z: 0.02 }).rod([0.27, 0.1, 0.08], [-0.16, 0.42, 0.13], 0.014, 0xf4efe4, {}, 4); }),
  'bright.pick': part((s) => { s.block(0.085, 0.42, 0.085, 0xe6f2fa, { y: -0.36, z: 0.5, rx: 0.05, glow: 0.35 }, 0.02).cone(0.055, 0.17, 5, 0xe6f2fa, { y: -0.63, z: 0.51, rx: Math.PI, glow: 0.35 }).box(0.095, 0.05, 0.095, C.brass, { y: -0.36, z: 0.5 }); }),
  'bright.hammer': part((s) => { s.block(0.15, 0.26, 0.15, 0xe6f2fa, { y: -0.35, z: 0.38, glow: 0.35 }, 0.03).box(0.16, 0.05, 0.16, C.brass, { y: -0.35, z: 0.38 }); }),
  // For arms that are not in a sleeve.
  'tool.pick': part(pick),
  'tool.hammer': part(hammer),
  // Accents in the person's own colour. Origins: neck, and centre of the head.
  scarf: part((s) => {
    s.torus(0.118, 0.05, W, { rx: Math.PI / 2, tinted: true, sz: 1.15 }, 12).torus(0.135, 0.035, 0xd0d0d0, { y: -0.035, rx: Math.PI / 2, tinted: true }, 12);
    s.block(0.09, 0.24, 0.035, W, { x: 0.075, y: -0.14, z: 0.175, rz: 0.12, rx: -0.06, tinted: true }, 0.012).box(0.092, 0.025, 0.04, C.cream, { x: 0.088, y: -0.235, z: 0.182, rz: 0.12 });
  }),
  hat: part((s) => {
    s.ball(0.2, W, { y: 0.095, z: -0.03, tinted: true, sy: 0.95 }, 2).torus(0.175, 0.036, 0xd4d4d4, { y: 0.1, z: -0.022, rx: Math.PI / 2 - 0.1, tinted: true }, 14).ball(0.055, C.cream, { y: 0.31, z: -0.05 }, 1);
  }),
  // A child's hat is mostly bobble.
  'hat.big': part((s) => {
    s.ball(0.225, W, { y: 0.1, z: -0.035, tinted: true, sy: 1.05 }, 2).torus(0.195, 0.05, C.cream, { y: 0.1, z: -0.02, rx: Math.PI / 2 - 0.1 }, 14).ball(0.1, C.cream, { y: 0.38, z: -0.06, rough: 0.02 }, 1);
    s.mirror((side) => s.block(0.06, 0.17, 0.09, W, { x: side * 0.185, y: -0.02, z: -0.01, tinted: true }, 0.025).ball(0.035, C.cream, { x: side * 0.19, y: -0.13 }, 1));
  }),
  hood: part((s) => {
    s.ball(0.24, W, { y: 0.01, z: -0.092, tinted: true, sy: 1.06 }, 2).torus(0.172, 0.052, C.fur, { y: -0.005, z: 0.082, sy: 1.08, rough: 0.012 }, 14);
  }),
  hoodDown: part((s) => {
    s.ball(0.15, W, { y: 0.42, z: -0.16, tinted: true, sy: 0.55, sx: 1.15 }, 1).torus(0.125, 0.042, C.fur, { y: 0.445, z: -0.12, rx: Math.PI / 2 - 0.35 }, 11);
  }),
  pack: part((s) => {
    s.block(0.3, 0.3, 0.15, C.timber, { y: 0.21, z: -0.235 }, 0.05).cyl(0.068, 0.068, 0.36, 7, C.canvas, { y: 0.375, z: -0.27, rz: Math.PI / 2 });
    s.rod([0.17, 0.2, -0.27], [0.29, 0.88, -0.27], 0.018, C.timberDark).rod([0.29, 0.88, -0.27], [0.35, 0.9, -0.07], 0.015, C.timberDark);
    s.cyl(0.055, 0.065, 0.12, 6, C.lamp, { x: 0.35, y: 0.77, z: -0.07, glow: 3 }).cone(0.09, 0.06, 6, C.iron, { x: 0.35, y: 0.86, z: -0.07 });
  }),
  // Held at the top, in a fist.
  stick: part((s) => s.rod([0, -0.5, 0], [0, 0.07, 0], 0.02, C.timber).rod([0, 0.07, -0.05], [0, 0.07, 0.07], 0.026, C.timberDark)),
  mug: part((s) => s.cyl(0.04, 0.036, 0.075, 8, C.rust).torus(0.026, 0.009, C.rust, { x: 0.045, sx: 0.8 }, 8).cyl(0.034, 0.034, 0.01, 8, 0x5a3018, { y: 0.036 })),
  // Origins at the handle, spout forward.
  can: part((s) => {
    s.cyl(0.06, 0.075, 0.14, 9, 0x4f8fa8, { y: -0.1, z: 0.02 }).torus(0.05, 0.01, 0x3d7488, { y: -0.03, z: 0.01, ry: Math.PI / 2 }, 8, Math.PI);
    s.rod([0, -0.13, 0.08], [0, 0.0, 0.24], 0.013, 0x4f8fa8).cone(0.032, 0.035, 8, C.brass, { y: 0.012, z: 0.255, rx: -0.9 });
  }),
  basket: part((s) => {
    s.cyl(0.13, 0.1, 0.11, 10, C.timberLight, { y: -0.02 }).torus(0.13, 0.014, C.timber, { y: 0.035, rx: Math.PI / 2 }, 12);
    for (let i = 0; i < 7; i++) s.ball(0.042, [C.tomato, C.leafLight, 0xf0c050][i % 3], { x: Math.cos(i * 2.4) * 0.07 * Math.min(1, i), y: 0.045, z: Math.sin(i * 2.4) * 0.07 * Math.min(1, i), glow: 0.08 }, 1);
  }),
  snowball: part((s) => s.ball(0.07, C.snow, { rough: 0.015 }, 1)),
};

/** Height of the head's centre above the hips. */
export const HEAD = 0.605;

/** Eyes shut for a moment every few seconds. */
export const blinking = (t: number, seed: number): boolean => (t * 0.27 + seed * 9) % 1 < 0.035;

/** Head, hair and headgear. Leave the pen at the hips first. */
export function drawHead(pen: Pen, who: Who, wear: 'bare' | 'hat' | 'hat.big' | 'hood' | 'helmet', nod = 0, turn = 0, size = 1, asleep = false): void {
  pen.save().move(0, HEAD - 0.13, 0).rotY(turn).rotX(nod).move(0, 0.13 * size, 0.012);
  if (size !== 1) pen.scale(size);
  pen.tint(who.skin).draw(asleep ? 'head.asleep' : 'head').tint(who.hair).draw(wear === 'bare' ? who.hairPart : `${who.hairPart}.under`);
  if (wear === 'hood') pen.tint(who.parka).draw('hood');
  else if (wear === 'hat' || wear === 'hat.big') pen.tint(who.coat).draw(wear);
  pen.restore();
}

export function drawScarf(pen: Pen, who: Who): void {
  pen.save().move(0, 0.43, 0.005).tint(who.coat).draw('scarf').restore();
}
