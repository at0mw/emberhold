/** Hand-drawn pointers as data URIs; each falls back to a system cursor. */
const cursor = (svg: string, x: number, y: number, fallback: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${svg}</svg>`)}") ${x} ${y}, ${fallback}`;

const arrow = (fill: string) =>
  `<path d="M4 3l6.6 20 3.3-7.6L21.500 12z" fill="${fill}" stroke="#0a1420" stroke-width="1.8" stroke-linejoin="round"/>`;
const badge = (path: string, colour: string) =>
  `${arrow('#f4ead8')}<g fill="none" stroke="#0a1420" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round">${path}</g><g fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</g>`;
const reticle = (colour: string) =>
  `<g fill="none" stroke="#0a1420" stroke-width="4"><circle cx="16" cy="16" r="8"/><path d="M16 2v8M16 22v8M2 16h8M22 16h8"/></g><g fill="none" stroke="${colour}" stroke-width="1.8"><circle cx="16" cy="16" r="8"/><path d="M16 2v8M16 22v8M2 16h8M22 16h8"/></g><circle cx="16" cy="16" r="1.6" fill="${colour}"/>`;

export const CURSORS = {
  idle: cursor(arrow('#f4ead8'), 4, 3, 'default'),
  hover: cursor(arrow('#ffc46b'), 4, 3, 'pointer'),
  gather: cursor(badge('<path d="M17 29l9-10M19 17c4-1.500 8 .5 10 5"/>', '#ffc46b'), 4, 3, 'pointer'),
  build: cursor(badge('<path d="M17 29l7-7M22 17l6 6-2.500 2.500-6-6z"/>', '#ffc46b'), 4, 3, 'pointer'),
  attack: cursor(reticle('#ff6a4d'), 16, 16, 'crosshair'),
  target: cursor(reticle('#ffd58a'), 16, 16, 'crosshair'),
  tend: cursor(badge('<path d="M23 17v11M17.500 22.500h11"/>', '#ff9b80'), 4, 3, 'pointer'),
  home: cursor(badge('<path d="M16 23l6.500-6 6.500 6M18.500 22v7h8v-7"/>', '#ffc46b'), 4, 3, 'pointer'),
  search: cursor(badge('<circle cx="22" cy="21" r="4.500"/><path d="M25.500 24.500l4 4.500"/>', '#9fd6ff'), 4, 3, 'pointer'),
  explore: cursor(badge('<path d="M23 15v13M16.500 21.500h13M19 17.500l8 8M27 17.500l-8 8"/>', '#9fd6ff'), 4, 3, 'pointer'),
  guard: cursor(badge('<path d="M23 15l6 2v5c0 4-3 6-6 7.500-3-1.500-6-3.500-6-7.500v-5z"/>', '#ffc46b'), 4, 3, 'pointer'),
  drag: 'grabbing',
  none: 'none',
} as const;
