import { APPEARANCE } from '../shared/config';
import type { Person, UnitKind } from '../shared/types';

/** Mix a palette colour towards black (amount < 0) or white (amount > 0). */
function shade(colour: number, amount: number): string {
  const target = amount < 0 ? 0 : 255;
  const mix = (shift: number) => {
    const channel = (colour >> shift) & 255;
    return Math.round(channel + (target - channel) * Math.abs(amount));
  };
  return `rgb(${mix(16)},${mix(8)},${mix(0)})`;
}

/** Order matches the hair of the figures in the world, facial hair included. */
interface Hair { back: string; front: string }

/** Drawn around a head centred on (50, 45), 38 wide and 46 tall. */
const HAIR: Record<'female' | 'male', readonly Hair[]> = {
  female: [
    // Long and loose
    { back: '<path d="M25 50C22 25 34 14 50 14s28 11 25 36l5 33c-9 5-18 1-20-7H40c-2 8-11 12-20 7z"/>', front: '<path d="M30 48c-3-20 5-30 19-30 15 0 24 10 21 30-2-9-6-15-13-19-6 6-19 7-23 9-2 3-3 6-4 10z"/>' },
    // Bun on top
    { back: '<circle cx="50" cy="13" r="9.500"/><path d="M28 48c-3-22 7-32 22-32s25 10 22 32z"/>', front: '<path d="M30 46c-3-20 7-27 20-27s23 7 20 27c-1-9-5-15-10-18-7 5-21 4-24 6-3 3-5 7-6 12z"/>' },
    // Braid over the shoulder
    { back: '<path d="M28 48c-3-23 7-33 22-33s25 10 22 33z"/>', front: '<path d="M30 47c-3-20 6-29 20-29s23 9 20 29c-2-8-3-12-6-15-5-1-10-4-13-8-3 6-13 9-16 10-3 4-4 8-5 13z"/><path d="M69 42c5 3 6 9 3 12 4 3 5 9 1 12 4 3 4 9 0 12 2 4 1 8-3 11-4-3-5-7-3-11-4-3-4-9 0-12-4-3-3-9 1-12-3-3-3-8 1-12z"/>' },
    // Bob with a fringe
    { back: '<path d="M27 46C25 24 36 15 50 15s25 9 23 31l1 20c-6 5-13 4-15 1H41c-2 3-9 4-15-1z"/>', front: '<path d="M30 45c-2-19 6-27 20-27s22 8 20 27c-2-6-4-9-6-11-9 3-20 2-27-2-3 3-6 7-7 13z"/>' },
    // Curls
    { back: '<g><circle cx="32" cy="29" r="11"/><circle cx="44" cy="19" r="11"/><circle cx="58" cy="19" r="11"/><circle cx="69" cy="30" r="11"/><circle cx="27" cy="43" r="9.500"/><circle cx="73" cy="44" r="9.500"/><circle cx="28" cy="56" r="8"/><circle cx="72" cy="57" r="8"/></g>', front: '<g><circle cx="37" cy="27" r="7"/><circle cx="46" cy="24" r="7"/><circle cx="56" cy="24" r="7"/><circle cx="64" cy="29" r="6.500"/></g>' },
  ],
  male: [
    // Close crop
    { back: '<path d="M30 42c-2-18 7-25 20-25s22 7 20 25z"/>', front: '<path d="M31 42c-3-16 5-24 19-24s22 8 19 24c-2-6-3-9-5-11-8-3-20-3-28 0-2 2-3 5-5 11z"/>' },
    // Swept to one side
    { back: '<path d="M29 44c-2-20 7-28 21-28s23 8 21 28z"/>', front: '<path d="M30 44c-3-11-1-19 4-23 8-8 26-9 34 0 5 6 4 15 2 23-2-6-4-10-6-13-10 2-22 0-27-5 0 6-5 9-7 18z"/>' },
    // Short back and sides
    { back: '<path d="M30 42c-2-18 6-27 20-27s22 9 20 27z"/>', front: '<path d="M31 42c-3-16 3-25 15-26 14-1 26 7 23 26-2-6-3-10-6-13-7 1-15-1-19-4-5 3-10 8-13 17z"/>' },
    // Curls
    { back: '<g><circle cx="33" cy="29" r="9"/><circle cx="43" cy="20" r="9.500"/><circle cx="57" cy="20" r="9.500"/><circle cx="67" cy="29" r="9"/><circle cx="30" cy="39" r="6"/><circle cx="70" cy="39" r="6"/></g>', front: '<g><circle cx="37" cy="27" r="6.500"/><circle cx="46" cy="24" r="6.500"/><circle cx="55" cy="24" r="6.500"/><circle cx="63" cy="28" r="6.500"/></g>' },
    // Bald on top, close at the sides
    { back: '', front: '<path d="M31.500 44c-2.500-5-2-11 1-14 1 4 1.500 8 .5 14zM68.500 44c2.500-5 2-11-1-14-1 4-1.500 8-.5 14z"/>' },
  ],
};

const HAT = (coat: string, dark: string, pale: string) =>
  `<circle cx="50" cy="11" r="7" fill="${pale}"/><path d="M28 36c-1-15 9-23 22-23s23 8 22 23z" fill="${coat}"/><path d="M50 13v22M39 16c-2 5-3 11-3 19M61 16c2 5 3 11 3 19" stroke="${dark}" stroke-width="1.600" fill="none"/><path d="M26 32c15-5 33-5 48 0v8c-15-5-33-5-48 0z" fill="${pale}"/>`;

/** What they wear from the neck down, plus the collar in front of it. */
function outfit(kind: UnitKind, coat: number): { body: string; collar: string } {
  const scarf = shade(coat, 0);
  const fold = shade(coat, -0.32);
  const wrap = `<path d="M32 70c10 7 26 7 36 0 4 4 4 9 1 12-11 7-27 7-38 0-3-3-3-8 1-12z" fill="${scarf}"/><path d="M31 77c12 6 26 6 38 0" stroke="${fold}" stroke-width="2" fill="none"/>`;
  const shoulders = 'M8 102c0-17 11-25 28-28h28c17 3 28 11 28 28z';
  switch (kind) {
    case 'child': return {
      body: `<path d="M16 102c0-16 9-23 22-26h24c13 3 22 10 22 26z" fill="${shade(coat, 0.12)}"/><path d="M50 78v24" stroke="${fold}" stroke-width="2"/><circle cx="55" cy="90" r="1.800" fill="${fold}"/>`,
      collar: `<path d="M33 73c10 6 24 6 34 0l2 8c-11 7-27 7-38 0z" fill="#f3e7d2"/>`,
    };
    case 'worker': return {
      body: `<path d="${shoulders}" fill="#e3a62f"/><path d="M50 78v24" stroke="#a86f17" stroke-width="2.500"/><path d="M22 80l5 22M78 80l-5 22" stroke="#f6efd6" stroke-width="5"/>`,
      collar: `${wrap}<path d="M59 80l8 2 1 15-8-1z" fill="${scarf}"/><path d="M60.500 84l7 1M61 89l6.500 1" stroke="${fold}" stroke-width="1.500"/>`,
    };
    case 'rifleman': return {
      body: `<path d="${shoulders}" fill="#3d5268"/><path d="M4 102c0-16 8-25 24-27l3 10c-9 2-14 8-14 17zM96 102c0-16-8-25-24-27l-3 10c9 2 14 8 14 17z" fill="#b3392c"/><path d="M38 90h24v12H38z" fill="#2a3a4b"/><circle cx="50" cy="95" r="2.600" fill="#ffb347"/>`,
      collar: `${wrap}<path d="M24 66c0 15 11 21 26 21s26-6 26-21l5 3c1 17-12 25-31 25S18 86 19 69z" fill="#8ba2b8"/><path d="M19 69l5-3c0 15 11 21 26 21s26-6 26-21" fill="none" stroke="#d3e2ee" stroke-width="1.600"/>`,
    };
    case 'pyro': return {
      body: `<path d="${shoulders}" fill="#5a2c1c"/><path d="M14 76c-6 2-9 8-9 26h12zM86 76c6 2 9 8 9 26H83z" fill="#c98a2c"/><path d="M36 88h28v14H36z" fill="#2a1712"/><path d="M50 89c4 4 5 6 5 8a5 5 0 0 1-10 0c0-2 1-4 5-8z" fill="#ff8a2a"/>`,
      collar: `${wrap}<path d="M22 64c1 16 12 23 28 23s27-7 28-23l5 5c0 17-13 26-33 26S17 86 17 69z" fill="#b8662a"/><path d="M17 69l5-5c1 16 12 23 28 23s27-7 28-23" fill="none" stroke="#ffc46b" stroke-width="1.600"/>`,
    };
    case 'walker': return {
      body: `<path d="${shoulders}" fill="#2c3a35"/><path d="M27 76l8 26M73 76l-8 26" stroke="#d9912f" stroke-width="5"/><path d="M40 90h20v12H40z" fill="#4b5f57"/>`,
      collar: wrap,
    };
  }
}

/** What stands in front of the hair: a pilot's headset. */
const HEADSET = '<path d="M27 46C25 22 37 12 50 12s25 10 23 34" fill="none" stroke="#1b2530" stroke-width="4.500"/><rect x="22" y="41" width="9" height="15" rx="4" fill="#e39a35"/><rect x="69" y="41" width="9" height="15" rx="4" fill="#e39a35"/><path d="M73 55c0 8-7 11-14 11" fill="none" stroke="#1b2530" stroke-width="2.400"/><circle cx="58" cy="66" r="2.600" fill="#1b2530"/>';

const MOUSTACHE = 'M50 53.500c-4-2.500-9-1-11 3 4 .8 8 .5 11-1.200 3 1.700 7 2 11 1.200-2-4-7-5.500-11-3z';
const BEARD = 'M31.500 45c1 7 4 9 8 8 4-2 17-2 21 0 4 1 7-1 8-8 1.500 15-6 28-18.500 28S30 60 31.500 45z';

/** All of a person that shows in their face. */
type Likeness = Pick<Person, 'sex' | 'look' | 'morale'>;

const mood = ({ morale }: Likeness) => (morale >= 62 ? 'glad' : morale >= 35 ? 'calm' : 'low');
const MOUTH = {
  glad: 'M42 56.500c4 5 12 5 16 0',
  calm: 'M43.500 58c4 1.800 9 1.800 13 0',
  low: 'M43 60c4-3.500 10-3.500 14 0',
};

/** Everything a portrait depends on, so callers can redraw only when it changes. */
export function portraitKey(person: Likeness, kind: UnitKind): string {
  const { skin, hair, hairStyle, coat } = person.look;
  return [person.sex, skin, hair, hairStyle, coat, kind, mood(person)].join();
}

const pick = (palette: readonly number[], index: number) => palette[((index % palette.length) + palette.length) % palette.length];

/** A small painted likeness. A pure function of the person and what they wear. */
export function portraitMarkup(person: Likeness, kind: UnitKind): string {
  const { sex, look } = person;
  const child = kind === 'child';
  const skin = pick(APPEARANCE.skin, look.skin);
  const hairColour = pick(APPEARANCE.hair, look.hair);
  const coat = pick(APPEARANCE.coat, look.coat);
  const styles = HAIR[sex];
  const style = look.hairStyle % styles.length;
  // Nobody is born bald.
  const hair = styles[child && sex === 'male' && style === 4 ? 0 : style];
  const base = shade(skin, 0);
  const shadow = shade(skin, -0.2);
  const line = shade(skin, -0.62);
  const brow = shade(hairColour, hairColour > 0x909090 ? -0.25 : -0.1);
  const dark = shade(hairColour, -0.28);
  const bearded = sex === 'male' && !child && (style === 2 || style === 4);
  const moustache = sex === 'male' && !child && style !== 0 && style !== 3;
  const wearsHat = child && (look.hairStyle + look.coat) % 2 === 0;
  const { body, collar } = outfit(kind, coat);
  const jaw = child ? 'M31 43c0-15 8-22 19-22s19 7 19 22c0 15-8 24-19 24s-19-9-19-24z'
    : sex === 'female' ? 'M31.500 42c0-14 7-21 18.500-21s18.500 7 18.500 21c0 13-9 26-18.500 26S31.500 55 31.500 42z'
      : 'M31 42c0-14 7-21 19-21s19 7 19 21c0 8-1 13-4 18-4 6-9 9-15 9s-11-3-15-9c-3-5-4-10-4-18z';
  const eyeY = child ? 47 : 45;
  const eyeR = child ? 3.1 : 2.5;
  const eye = (x: number) => `<ellipse cx="${x}" cy="${eyeY}" rx="${eyeR}" ry="${eyeR * 1.2}" fill="#1c1a20"/><circle cx="${x + 0.9}" cy="${eyeY - 1.1}" r="${child ? 1.1 : 0.8}" fill="#fff"/>`;
  const lashes = sex === 'female' ? `<path d="M37.500 ${eyeY - 1.500}l-2.500-1.700M62.500 ${eyeY - 1.500}l2.500-1.700" stroke="#1c1a20" stroke-width="1.500" stroke-linecap="round"/>` : '';
  const browTilt = mood(person) === 'low' ? 1.6 : 0;
  const brows = `<path d="M37 ${39.5 + browTilt}c2.500-2 5.500-2 8-${browTilt ? 1.6 : 0.4}M63 ${39.5 + browTilt}c-2.500-2-5.500-2-8-${browTilt ? 1.6 : 0.4}" stroke="${brow}" stroke-width="${sex === 'male' ? 2.6 : 1.9}" fill="none" stroke-linecap="round"/>`;
  const blush = (x: number) => `<ellipse cx="${x}" cy="53" rx="4" ry="2.700" fill="#e2553f" opacity="${skin > 0xb00000 ? 0.26 : 0.16}"/>`;
  const whiskers = shade(hairColour, hairColour > 0x909090 ? -0.12 : 0.04);
  const beard = bearded ? `<path d="${BEARD}" fill="${whiskers}"/>` : '';
  const lip = moustache ? `<path d="${MOUSTACHE}" fill="${brow}"/>` : '';
  const mouth = `<path d="${MOUTH[mood(person)]}" stroke="${bearded ? '#f0c9b4' : line}" stroke-width="2" fill="none" stroke-linecap="round"/>`;

  return `<g fill="${dark}">${wearsHat && !(sex === 'female' && style === 0) ? '' : hair.back}</g>${body}`
    + `<path d="M42 60h16v14c-4 5-12 5-16 0z" fill="${shadow}"/>${collar}`
    + `<circle cx="31" cy="47" r="4.500" fill="${shadow}"/><circle cx="69" cy="47" r="4.500" fill="${shadow}"/>`
    + `<path d="${jaw}" fill="${base}"/><path d="M50 68c9.500 0 18.500-10 19-26 0-14-8-21-19-21 6 5 10 12 10 22s-3 19-10 25z" fill="${shadow}" opacity=".42"/>`
    + `${beard}${blush(37.5)}${blush(62.5)}${eye(42)}${eye(58)}${lashes}${brows}<path d="M50 48.500c1.500 2 1.500 3.500-.8 4" stroke="${line}" stroke-width="1.500" fill="none" stroke-linecap="round" opacity=".7"/>${mouth}${lip}`
    + (wearsHat ? HAT(shade(coat, 0), shade(coat, -0.3), '#f3e7d2') : `<g fill="${shade(hairColour, 0)}">${hair.front}</g>`)
    + (kind === 'walker' ? HEADSET : '');
}

export function portrait(person: Likeness, kind: UnitKind): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'likeness');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = portraitMarkup(person, kind);
  return svg;
}

/** A framed portrait that repaints only when the person's appearance changes. */
export function createFace(className = '') {
  const node = document.createElement('span');
  node.className = `face ${className}`.trim();
  let drawn = '';
  return {
    node,
    set(person: Likeness, kind: UnitKind) {
      const key = portraitKey(person, kind);
      if (key === drawn) return;
      drawn = key;
      node.replaceChildren(portrait(person, kind));
    },
  };
}

/** A portrait that will not change. */
export function face(person: Likeness, kind: UnitKind, className = ''): HTMLElement {
  const frame = createFace(className);
  frame.set(person, kind);
  return frame.node;
}
