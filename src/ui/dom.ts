import { playSfx } from '../audio';

type Child = Node | string | null | undefined | false;
type Props = Partial<{ class: string; id: string; type: string; title: string; label: string; role: string; live: string; describe: string; hidden: boolean; onclick: (event: MouseEvent) => void }>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.id) node.id = props.id;
  if (props.title) node.title = props.title;
  if (props.label) node.setAttribute('aria-label', props.label);
  if (props.role) node.setAttribute('role', props.role);
  if (props.live) node.setAttribute('aria-live', props.live);
  if (props.describe) node.setAttribute('aria-description', props.describe);
  if (props.hidden) node.hidden = true;
  if (props.onclick) node.addEventListener('click', props.onclick as EventListener);
  node.append(...children.filter((child): child is Node | string => Boolean(child)));
  return node;
}

/** A real button that never steals keyboard focus from the game when clicked with a mouse. */
export function button(props: Props, ...children: Child[]): HTMLButtonElement {
  const node = h('button', props, ...children);
  node.type = 'button';
  node.addEventListener('pointerdown', (event) => { if (event.button === 0) event.preventDefault(); });
  node.addEventListener('mousedown', (event) => event.preventDefault());
  return node;
}

/** An on and off switch with its name. */
export function toggle(label: string, read: () => boolean, write: (on: boolean) => void) {
  const node = button({ class: 'toggle', role: 'switch', onclick: () => { write(!read()); sync(); playSfx('click'); } }, h('span', {}, label), h('i'));
  const sync = () => node.setAttribute('aria-checked', String(read()));
  sync();
  return { node, sync };
}

/** Hands a file to the browser's downloads. False when it will not take one. */
export function offerFile(name: string, type: string, text: string): boolean {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = h('a', { hidden: true });
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch { return false; }
}

/** A small picture of what a canvas shows, or null if the browser will not give one. Only right after drawing: the canvas is not kept. */
export function thumbnail(canvas: HTMLCanvasElement, width = 320, height = 180): string | null {
  try {
    const small = h('canvas');
    Object.assign(small, { width, height });
    const scale = Math.max(width / canvas.width, height / canvas.height), w = canvas.width * scale, tall = canvas.height * scale;
    small.getContext('2d')!.drawImage(canvas, (width - w) / 2, (height - tall) / 2, w, tall);
    return small.toDataURL('image/jpeg', 0.72);
  } catch { return null; }
}

/** Setters that touch the DOM only when the value really changed. */
export function setText(node: Node): (value: string | number) => void {
  let last: string | null = null;
  return (value) => {
    const next = String(value);
    if (next !== last) node.textContent = last = next;
  };
}

export function setVar(node: HTMLElement | SVGElement, name: string): (value: string | number) => void {
  let last: string | null = null;
  return (value) => {
    const next = typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : value;
    if (next !== last) node.style.setProperty(name, last = next);
  };
}

export function setClass(node: Element, name: string): (on: boolean) => void {
  let last: boolean | null = null;
  return (on) => { if (on !== last) node.classList.toggle(name, last = on); };
}

export function setHidden(node: HTMLElement): (hidden: boolean) => void {
  let last: boolean | null = null;
  return (hidden) => { if (hidden !== last) node.hidden = last = hidden; };
}

/** Rebuilds a node's children only when `key` changes. */
export function setContent(node: Element): (key: string, build: () => (Node | string)[]) => void {
  let last: string | null = null;
  return (key, build) => { if (key !== last) { last = key; node.replaceChildren(...build()); } };
}

export const clock = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export const degrees = (value: number) => `${Math.round(value)}°`.replace('-', '−');

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Compass name of the direction (dx, dz), with north at -z. */
export const compass = (dx: number, dz: number) => COMPASS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
