import type { SiteKind } from '../shared/types';

/** Places in the wilds, as single outlines so the map canvas can draw them too. */
export const SITE_PATHS: Record<SiteKind, string> = {
  shelter: 'M12 3L22 12.500H19V21H14.500V15H9.500V21H5V12.500H2z',
  supplies: 'M3 5H21V9.500H14V13H10V9.500H3zM3 11.500H8V15H16V11.500H21V20H3z',
  survivor: 'M12 2C16 5 17.500 8 17.500 12V15L22 19V22L15 19.500H9L2 22V19L6.500 15V12C6.500 8 8 5 12 2zM12 7.500A2.500 2.500 0 1 0 12 12.500A2.500 2.500 0 1 0 12 7.500z',
  mast: 'M11 9H13L17.500 22H15L14 19H10L9 22H6.500zM12 3.500A2.500 2.500 0 1 1 12 8.500A2.500 2.500 0 1 1 12 3.500zM5 1.500L6.500 3A5 5 0 0 0 6.500 9L5 10.500A7 7 0 0 1 5 1.500zM19 1.500L17.500 3A5 5 0 0 1 17.500 9L19 10.500A7 7 0 0 0 19 1.500z',
  den: 'M12 3C17 3 21 7 21 12V21H16.500L15 15.500L12.800 21H11.200L9 15.500L7.500 21H3V12C3 7 7 3 12 3zM7 10L10.500 13V10.500zM17 10L13.500 10.500V13z',
  tower: 'M9.500 8H14.500L15.500 13H8.500zM8.200 14.500H15.800L17.500 22H6.500zM12 1C14 3 15 4.200 15 5.500A3 2 0 0 1 9 5.500C9 4.200 10 3 12 1zM6.500 3.500L7.500 5A5 5 0 0 0 7 9.500L5.500 10A7 7 0 0 1 6.500 3.500zM17.500 3.500L16.500 5A5 5 0 0 1 17 9.500L18.500 10A7 7 0 0 0 17.500 3.500z',
};
const sitePath = (kind: SiteKind) => `<path class="d" fill-rule="evenodd" d="${SITE_PATHS[kind]}"/>`;

/**
 * Two-tone 24px glyphs. `d` shapes are solid currentColor, `s` shapes are a dimmer second tone,
 * `l` shapes are strokes.
 */
const GLYPHS = {
  // Resources
  food: '<path class="s" d="M3 12h18a9 9 0 0 1-5 8H8a9 9 0 0 1-5-8z"/><path class="d" d="M12 11c-4 0-6-2.500-6-6 4 0 6 2 6 6zm0 0c0-5 2-8 6-8 0 5-2 8-6 8z"/>',
  wood: '<path class="s" d="M6 13h13v7H6z"/><circle class="d" cx="6" cy="16.5" r="3.500"/><circle class="k" cx="6" cy="16.5" r="1.500"/><path class="s" d="M9 4.500h12v7H9z"/><circle class="d" cx="9" cy="8" r="3.500"/><circle class="k" cx="9" cy="8" r="1.500"/>',
  coal: '<path class="s" d="M4 14l3-7 6-3 6 4 2 7-4 5H8z"/><path class="d" d="M7 7l6-3 1 7-6 3zM14 11l5-3 2 7-5 1z"/>',
  steel: '<path class="d" d="M4 5h16v4h-6v6h6v4H4v-4h6V9H4z"/><path class="s" d="M10 9h4v6h-4z"/>',
  // Units
  worker: '<circle class="s" cx="12" cy="8" r="3.500"/><path class="d" d="M7 7.500a5 5 0 0 1 10 0h1v1.500H6V7.500z"/><path class="d" d="M5 21c0-5 2.500-8 7-8s7 3 7 8z"/><path class="k" d="M10.500 14h3v7h-3z"/>',
  rifleman: '<path class="d" d="M6.500 8a5.500 5.500 0 0 1 11 0v3h-11z"/><path class="k" d="M8.500 7.500h7V9.500h-7z"/><path class="s" d="M5 21c0-5 2-8 7-8s7 3 7 8z"/><path class="d" d="M2 18.500L20.500 13l.6 1.900L3 20.500z"/>',
  pyro: '<path class="s" d="M4 21c0-5 2-8 6-8s6 3 6 8z"/><path class="d" d="M5.500 8a4.500 4.500 0 0 1 9 0v3.500h-9z"/><path class="k" d="M7.500 8h5v1.500h-5z"/><path class="d" d="M19 21c-2.200 0-3.500-1.500-3.500-3.500 0-2.500 2.500-3.500 2.500-6.500 3 2 4.500 4.500 4.500 6.500S21 21 19 21z"/>',
  walker: '<path class="d" d="M6 3h12l2 4v5H4V7z"/><path class="k" d="M8 6h8v2.500H8z"/><path class="s" d="M6 12h4l-1 4 1 5H5l1-5zM14 12h4l0 4 1 5h-5l1-5z"/><path class="d" d="M1 7h2.500v8H1zM20.500 7H23v8h-2.500z"/>',
  // Buildings
  core: '<path class="s" d="M4 21l2-12h12l2 12z"/><path class="d" d="M12 2c4 3.500 5 6 5 8.500a5 5 0 0 1-10 0c0-2 1-3.300 2.200-4.500.3 1.300.8 2 1.600 2.400C10.500 6 11 4 12 2z"/><path class="k" d="M10 17h4v4h-4z"/>',
  habitat: '<path class="s" d="M4 11h16v10H4z"/><path class="d" d="M12 3l10 8.500-1.500 1.600L12 6l-8.500 7.100L2 11.500z"/><path class="d" d="M7 14h4v4H7zM13.500 14h3.500v7h-3.500z"/>',
  depot: '<path class="s" d="M3 8l9-5 9 5v12H3z"/><path class="d" d="M6 11h12v2.500H6zM6 15h5.300v5H6zM12.700 15H18v5h-5.300z"/>',
  greenhouse: '<path class="s" d="M2 19a10 11 0 0 1 20 0z"/><path class="l" d="M2 19a10 11 0 0 1 20 0M12 8c-4 2.500-5 7-5 11M12 8c4 2.500 5 7 5 11M4 13h16"/><path class="d" d="M1.500 18.500h21V21h-21z"/><path class="d" d="M12 18c-2.600 0-4-1.500-4-4 2.700 0 4 1.500 4 4zm0 0c0-3 1.500-4.500 4-4.500 0 3-1.500 4.500-4 4.500z"/>',
  pylon: '<path class="s" d="M8 21l2.500-10h3L16 21z"/><circle class="d" cx="12" cy="8" r="3"/><path class="l" d="M7 13a7 7 0 0 1 0-10M17 13a7 7 0 0 0 0-10M4 15.500a11 11 0 0 1-1-13M20 15.500a11 11 0 0 0 1-13"/><path class="d" d="M6 19.500h12V22H6z"/>',
  barracks: '<path class="s" d="M12 2l9 3v7c0 5-4 8.500-9 10-5-1.500-9-5-9-10V5z"/><path class="d" d="M7 8.500L8.500 7l8.500 8.500L15.500 17zM17 8.500L15.500 7 7 15.500 8.500 17z"/>',
  turret: '<path class="s" d="M5 21l2-6h10l2 6z"/><path class="d" d="M5 9h9a3.500 3.500 0 0 1 0 6H6a3 3 0 0 1-1-6z"/><path class="d" d="M12 7.500h10.500V10H12zM12 11h10.500v2.500H12z"/>',
  wall: '<path class="s" d="M2 8h20v13H2z"/><path class="d" d="M2 4h4v4H2zM10 4h4v4h-4zM18 4h4v4h-4z"/><path class="l" d="M2 12.500h20M2 16.700h20M8 8.500v4M15 8.500v4M5 12.500v4M12 12.500v4M19 12.500v4M8 16.700V21M15 16.700V21"/>',
  swap: '<path class="d" d="M10.500 2h3v20h-3z"/><path class="l" d="M8 8H2M4.500 5.500L2 8l2.500 2.500M16 16h6M19.500 13.500L22 16l-2.500 2.500"/>',
  gate: '<path class="s" d="M6 6h12v15H6z"/><path class="d" d="M2 3h4v18H2zM18 3h4v18h-4z"/><path class="l" d="M12 6v15M6.500 10h11M6.500 17h11"/><circle class="k" cx="10" cy="13.500" r="1"/><circle class="k" cx="14" cy="13.500" r="1"/>',
  barrier: '<path class="s" d="M5 6h14v13H5z"/><path class="d" d="M2 3h3.500v18H2zM18.500 3H22v18h-3.500z"/><path class="l" d="M6 8.500h12M6 12.500h12M6 16.500h12"/>',
  workshop: '<path class="s" d="M2 21V10l6 3v-3l6 3v-3l8 4v7z"/><path class="d" d="M16.500 2l.9 1.600 1.800-.2.3 1.800 1.700.8-.8 1.700.8 1.600-1.700.8-.3 1.800-1.800-.2-.9 1.300-.9-1.300-1.800.2-.3-1.800-1.700-.8.8-1.600-.8-1.700 1.700-.8.300-1.800 1.800.2z"/><circle class="k" cx="16.500" cy="7.500" r="1.800"/><path class="d" d="M5 16h3v2.500H5zM11 16h3v2.500h-3z"/>',
  hearth: '<path class="s" d="M2 21.500l2.500-5h15l2.500 5zM5.500 15l1.500-4h10l1.500 4z"/><path class="d" d="M12 1c3.600 3 4.600 5 4.600 6.800a4.600 4.600 0 0 1-9.200 0c0-1.700.9-2.900 2-3.900.2 1.100.7 1.800 1.400 2.200C10.600 4.300 11 2.700 12 1z"/><path class="d" d="M10 11.500h4v10h-4z"/><path class="k" d="M11 14h2v7.500h-2z"/>',
  // Seasons, goals and happenings
  mild: '<circle class="d" cx="12" cy="12" r="5"/><path class="l" d="M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2.100 2.100M17.300 17.300l2.100 2.100M19.400 4.600l-2.100 2.100M6.700 17.300l-2.100 2.100"/>',
  cold: '<path class="s" d="M7 16a4.500 4.500 0 0 1 .4-9A5.500 5.500 0 0 1 18 8.500 3.800 3.800 0 0 1 17.500 16z"/><path class="d" d="M7 18.500h2V21H7zM11 19.500h2V22h-2zM15 18.500h2V21h-2z"/>',
  deepWinter: '<path class="d" d="M5 3h14l-1.500 8-1.500-3-1.500 7-1.500-4L12 22l-1.200-10-1.500 3.500L8 8l-1.500 4z"/><path class="s" d="M2 1.500h20V5H2z"/>',
  spring: '<path class="l" d="M12 22V10"/><path class="d" d="M12 13c-5 0-8-2.800-8-8 5 0 8 2.800 8 8z"/><path class="s" d="M12 10c0-4.500 2.800-7.500 8-7.500 0 5-2.800 7.500-8 7.500z"/>',
  medal: '<path class="s" d="M7 2h4l3 7-3.500 1.500zM17 2h-4l-3 7 3.500 1.500z"/><path class="d" fill-rule="evenodd" d="M12 9a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM12 11.500l1.200 2.700 2.900.3-2.200 1.900.7 2.900-2.600-1.500-2.600 1.500.7-2.900-2.200-1.900 2.900-.3z"/>',
  goal: '<path class="d" d="M12 1.500l3 6.600 7.200.8-5.400 4.800 1.500 7.100L12 17.200l-6.300 3.600 1.500-7.100L1.800 8.900 9 8.100z"/><circle class="k" cx="12" cy="12" r="2.200"/>',
  rings: '<circle class="l" cx="8.500" cy="14.500" r="5.500"/><circle class="l" cx="15.500" cy="14.500" r="5.500"/><path class="d" d="M12 2l2.200 2.600L12 7.500 9.800 4.600z"/>',
  visitor: '<circle class="d" cx="9" cy="5" r="3"/><path class="d" d="M4 21c0-7 1-11.500 5-11.500S14 14 14 21z"/><path class="s" d="M16 8h5.500v6H16zM18 3.500h1.800V22H18z"/>',
  trader: '<path class="s" d="M3 9h18l-1.500 12.500h-15z"/><path class="l" d="M7.500 9a4.500 4.500 0 0 1 9 0"/><circle class="k" cx="12" cy="15" r="2.500"/>',
  sick: '<path class="s" d="M9 2h6v12.500a5 5 0 1 1-6 0z"/><path class="d" d="M11 6h2v9.500a3 3 0 1 1-2 0z"/><path class="l" d="M18 4h3M18 8h2M18 12h3"/>',
  calm: '<path class="d" d="M13 3a9 9 0 1 0 8 13A7.500 7.500 0 0 1 13 3z"/><path class="l" d="M16 5h5l-5 5h5"/>',
  // People and home
  home: '<path class="s" d="M4 11.500h16V21H4z"/><path class="d" d="M12 2.500l10.500 9-1.600 1.700L12 5.700 3.100 13.200 1.500 11.500z"/><path class="k" d="M12 19c-3-2-4-3.200-4-4.600a2 2 0 0 1 4-.4 2 2 0 0 1 4 .4c0 1.400-1 2.600-4 4.600z"/>',
  homeless: '<path class="s" d="M4 11.500h16V21H4z"/><path class="d" d="M12 2.500l10.500 9-1.600 1.700L12 5.700 3.100 13.200 1.500 11.500z"/><path class="k" d="M8.500 13l7 7-1.500 1.500-7-7zM15.500 13l1.500 1.500-7 7L8.500 20z"/>',
  key: '<path class="d" d="M7.500 7a5 5 0 0 1 4.800 3.700H22v3h-2.500V17h-3v-3.300h-4.200A5 5 0 1 1 7.500 7zm0 3.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z"/>',
  bed: '<path class="d" d="M2 5h2.500v9H22v6h-2.500v-2.500h-15V20H2z"/><path class="s" d="M11 8h8a3 3 0 0 1 3 3v2H11z"/><circle class="d" cx="7.500" cy="10.500" r="2.400"/>',
  plus: '<path class="l" d="M12 5v14M5 12h14"/>',
  child: '<circle class="d" cx="12" cy="8.500" r="5"/><circle class="s" cx="12" cy="2.500" r="1.800"/><path class="s" d="M6 22c0-5 2-7.500 6-7.500s6 2.500 6 7.500z"/><path class="k" d="M9.500 8.500h1.600v1.800H9.500zM13 8.500h1.600v1.800H13z"/>',
  heart: '<path class="d" d="M12 21C5 15.500 2.500 12 2.500 8.300a4.900 4.900 0 0 1 9.500-1.500 4.900 4.900 0 0 1 9.500 1.500C21.500 12 19 15.500 12 21z"/>',
  help: '<path class="d" d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  walk: '<circle class="d" cx="13.500" cy="4" r="2.500"/><path class="d" d="M11 7.500l4 1 1.500 3.500 3.500 1v2.200l-5-1.400-1-1.800-.8 3.500 3 3V23h-2.600v-3.500l-3.500-3.500L8.500 23H5.700l2.500-8.500L9 11l-2.500 1.500V16H4v-5z"/>',
  hammer: '<path class="d" d="M4 5l5-3h6l4 4-3 3-3-2H9z"/><path class="s" d="M10.500 8.500h3.500V22h-3.500z"/>',
  play: '<circle class="d" cx="12" cy="12" r="9"/><path class="k" d="M5 9c5 3 9 3 14 0v2c-5 3-9 3-14 0zM5 14c5 3 9 3 14 0v2c-5 3-9 3-14 0z"/>',
  moon: '<path class="d" d="M14 2a10 10 0 1 0 8 14.500A8.500 8.500 0 0 1 14 2z"/><path class="s" d="M18 4l1 2.500L21.500 7.500 19 8.500 18 11l-1-2.500-2.500-1L17 6.500z"/>',
  pod: '<path class="d" d="M12 1.500c4 3 5.500 6.500 5.500 10.500V16h-11v-4c0-4 1.500-7.500 5.500-10.500z"/><circle class="k" cx="12" cy="9.500" r="2.300"/><path class="s" d="M6 11l-4 5v4l4.500-3zM18 11l4 5v4l-4.500-3zM9 17.500h6L12 23z"/>',
  candle: '<path class="d" d="M12 1.500c2.500 2.700 3.200 4 3.200 5.500a3.200 3.200 0 0 1-6.400 0c0-1.500.7-2.800 3.200-5.500z"/><path class="s" d="M9 11.500h6V22H9z"/>',
  dice: '<path class="s" d="M3 3h18v18H3z"/><path class="k" d="M6.500 6.500h3v3h-3zM14.500 6.500h3v3h-3zM10.500 10.500h3v3h-3zM6.500 14.500h3v3h-3zM14.500 14.500h3v3h-3z"/>',
  labour: '<path class="d" d="M3 9.500C7 3 15 2 21 6l-1 2c-2.500-1-4.500-1.200-6.500-.8l1 2.300L6 22l-3-2 7.500-11.500c-2.500.3-4.500 1-6.500 2.500z"/>',
  // The frozen
  husk: '<path class="s" d="M5 21c0-5 2-8 7-8s7 3 7 8z"/><path class="d" d="M12 2l2 3 3-1-.5 4 1.500 2-3 3h-6l-3-3 1.500-2L7 4l3 1z"/><path class="k" d="M8.500 8l2.500 1-2 1zM15.500 8L13 9l2 1z"/>',
  stalker: '<path class="d" d="M2 11l5-5 2 3h7l5-4-1 5 2 3-5 1-2 6h-2l.5-5H9l-2 6H5l.5-7z"/><path class="k" d="M18 8.500l1.500-.5-.5 1.500z"/>',
  breaker: '<path class="s" d="M4 10h16l1 11h-6l-1-5h-4l-1 5H3z"/><path class="d" d="M8 3h8l2 4 4 1v7h-4l-2-3H8l-2 3H2V8l4-1z"/><path class="k" d="M9 6l2 1.500H9zM15 6l-2 1.500h2z"/>',
  // The wild
  pine: '<path class="d" d="M12 1l5 7h-2.500l4 5H16l4.500 5.500h-17L8 13H5.500l4-5H7z"/><path class="s" d="M10.500 18.500h3V23h-3z"/>',
  coalSeam: '<path class="s" d="M1 20l5-9 5 3 4-8 8 14z"/><path class="d" d="M6 11l3 5-3 4H1zM15 6l1 8 4 2z"/>',
  wreck: '<path class="s" d="M2 18l3-8 8-3 9 5-2 6z"/><path class="d" d="M5 10l8-3 1 5-9 3zM16 4l5-2-1.500 6zM4 18h16l1 2.500H3z"/>',
  ironVein: '<path class="s" d="M1 20l4-8 5 2 4-7 9 13z"/><path class="d" d="M5 16l5-1 4-4 1 3-4 4-5 1zM16 14l3 4h-4z"/>',
  cache: '<path class="s" d="M3 9h18v11H3z"/><path class="d" d="M3 5h18v4.500H3zM10 9h4v5h-4z"/>',
  shelter: sitePath('shelter'), supplies: sitePath('supplies'), survivor: sitePath('survivor'), mast: sitePath('mast'), den: sitePath('den'), tower: sitePath('tower'),
  wilds: '<circle class="l" cx="12" cy="12" r="9.500"/><path class="d" d="M17.500 6.500L14 14l-7.500 3.500L10 10z"/><circle class="k" cx="12" cy="12" r="1.500"/>',
  // A nicer hold
  park: '<path class="s" d="M2 18.500h20V22H2z"/><path class="d" d="M8.500 2.500a5.500 5.500 0 0 1 1.500 10.700V19H7v-5.800A5.500 5.500 0 0 1 8.500 2.500zM13.500 13.500h8v2h-1V19H19v-3.500h-3V19h-1.500v-3.500h-1z"/>',
  tree: '<path class="s" d="M10.500 18h3v4.500h-3z"/><path class="d" d="M12 1.500l5 7h-2l4.500 6H17l3 4H4l3-4H4.500l4.500-6H7z"/><circle class="k" cx="10" cy="9.500" r="1.200"/><circle class="k" cx="14" cy="12.500" r="1.200"/><circle class="k" cx="9.500" cy="15.500" r="1.200"/>',
  road: '<path class="s" d="M8 2h8l6 20H2z"/><path class="d" d="M8 2h8l.9 3H7.100zM6.200 8h11.600l.9 3H5.300zM4.400 14h15.200l.9 3H3.500zM2.600 20h18.800l.6 2H2z"/>',
  fell: '<path class="s" d="M4 20L15 7l2.500 2L6.500 22z"/><path class="d" d="M9.500 4.500c3.500-3 8-2.500 12 1l-3.500 8c-1.500-3.500-4.500-6-8.500-6z"/>',
  sapling: '<path class="l" d="M12 20V9"/><path class="d" d="M12 13c-4 0-6.500-2.200-6.500-6.500 4 0 6.500 2.200 6.500 6.500zM12 10c0-4 2.200-6.500 6.500-6.500 0 4-2.200 6.500-6.500 6.500z"/><path class="s" d="M4 22c0-3 3.500-4 8-4s8 1 8 4z"/>',
  study: '<path class="s" d="M2 5c4-1 7-.5 10 1.500V21c-3-2-6-2.500-10-1.500z"/><path class="d" d="M22 5c-4-1-7-.5-10 1.500V21c3-2 6-2.500 10-1.500zM14 9.500c2-1 4-1.300 6-1.200v1.400c-2-.1-4 .2-6 1.200zM14 13.500c2-1 4-1.300 6-1.200v1.400c-2-.1-4 .2-6 1.200z"/>',
  sickbay: '<path class="s" d="M4 10h16v11H4z"/><path class="d" d="M12 2l10 7.500-1.400 1.700L12 5l-8.600 6.200L2 9.500zM10.500 11.500h3v3h3v3h-3v3h-3v-3h-3v-3h3z"/>',
  mine: '<path class="s" d="M10.500 7h3L18 21h-2.500l-1-3.500h-5L8.500 21H6z"/><path class="d" d="M2 20h20v2.500H2zM9.800 13h4.400v1.800H9.800z"/><circle class="d" cx="12" cy="5" r="3.600"/><circle class="k" cx="12" cy="5" r="1.300"/>',
  arboretum: '<path class="s" d="M2 19a10 12 0 0 1 20 0z"/><path class="l" d="M2 19a10 12 0 0 1 20 0"/><path class="d" d="M12 8.500l4 5h-2l3 4h-4v2.500h-2v-2.500H7l3-4H8z"/><path class="d" d="M1.500 18.500h21V21h-21z"/>',
  unpave: '<path class="s" d="M8 2h8l6 20H2z"/><path class="l" d="M4 5l16 14M20 5L4 19"/>',
  // Story, jobs and burrows
  book: '<path class="s" d="M12 6c-3-2-6.500-2.500-10.500-2v15c4-.5 7.500 0 10.500 2z"/><path class="d" d="M12 6c3-2 6.500-2.500 10.500-2v15c-4-.5-7.500 0-10.500 2zM4 7.500c2-.1 4 .2 5.800 1v1.700C8 9.500 6 9.200 4 9.300zM4 11.500c2-.1 4 .2 5.800 1v1.700c-1.800-.7-3.800-1-5.800-.9z"/>',
  sunrise: '<path class="d" d="M5 16a7 7 0 0 1 14 0z"/><path class="s" d="M1 17.500h22V20H1z"/><path class="l" d="M12 5V2M4.500 8.500L2.500 6.500M19.500 8.500l2-2"/>',
  burrow: '<path class="s" d="M1 19c1-6 5-10 11-10s10 4 11 10z"/><path class="d" d="M5.500 19c0-4 2.500-7 6.500-7s6.500 3 6.500 7z"/><path class="k" d="M9 15.500l2 1-2 1zM15 15.500l-2 1 2 1z"/><path class="d" d="M6 8L4 3l4 3.500zM18 8l2-5-4 3.500z"/>',
  king: '<path class="d" d="M7.500 9C4 8 2.500 5 3 1.500 5 4 7 5 9 5.500L12 2l3 3.500C17 5 19 4 21 1.500 21.500 5 20 8 16.500 9z"/><path class="s" d="M6.500 10h11l-1 6-2 2v4h-5v-4l-2-2z"/><path class="k" d="M8.500 12l2.500 1.200-2.200 1.300zM15.500 12L13 13.200l2.200 1.300z"/>',
  quest: '<path class="s" d="M5 3h11a3 3 0 0 1 3 3v12H8V6a3 3 0 0 0-3-3z"/><path class="d" d="M5 3a3 3 0 0 0-3 3v2h6V6a3 3 0 0 0-3-3zM8 18h14v1a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z"/><path class="k" d="M10.500 7H16v1.500h-5.500zM10.500 10.500H16V12h-5.500z"/>',
  jobs: '<path class="s" d="M3 3h5v5H3zM10 3h5v5h-5zM17 3h4.500v5H17zM10 10h5v5h-5zM3 17h5v4.500H3zM17 17h4.500v4.500H17z"/><path class="d" d="M3 10h5v5H3zM17 10h4.500v5H17zM10 17h5v4.500h-5z"/>',
  anything: '<path class="d" d="M12 2l2.600 6.400L21 11l-6.400 2.600L12 20l-2.600-6.400L3 11l6.400-2.600z"/><path class="s" d="M19 15l1 2.500 2.500 1-2.500 1L19 22l-1-2.500-2.500-1 2.500-1zM5 2l.8 2.200L8 5l-2.200.8L5 8l-.8-2.200L2 5l2.200-.8z"/>',
  waiting: '<circle class="s" cx="12" cy="6" r="3.500"/><path class="d" d="M5 20c0-5 2.500-8.500 7-8.500s7 3.500 7 8.500z"/><path class="d" d="M3 21.500h18V23H3z"/>',
  // Time and plans
  freeze: '<path class="d" d="M6 3.500h4.500v17H6zM13.500 3.500H18v17h-4.500z"/>',
  plan: '<path class="l" stroke-dasharray="3 2.200" d="M3.500 3.500h17v17h-17z"/><path class="d" d="M15.800 6.500l2.700 2.700-7.300 7.300-3.700 1 1-3.700z"/>',
  // Actions
  search: '<circle class="l" cx="10" cy="10" r="6.500"/><path class="d" d="M14 15.500l1.500-1.500 6.500 6.500-1.500 1.500z"/>',
  save: '<path class="s" d="M3 3h14l4 4v14H3z"/><path class="d" d="M7 3h8v6H7zM7 13h10v8H7z"/>',
  attack: '<path class="d" d="M4 3l10.500 10.500-2 2L3 5zM20 3L9.500 13.500l2 2L21 5z"/><path class="s" d="M7 13l4 4-1.500 1.500L8 17l-3 4-2-2 4-3-1.500-1.500zM17 13l-4 4 1.500 1.500L16 17l3 4 2-2-4-3 1.500-1.500z"/>',
  stop: '<path class="s" d="M8 2h8l6 6v8l-6 6H8l-6-6V8z"/><path class="d" d="M8 8h8v8H8z"/>',
  demolish: '<path class="s" d="M3 21l1-7h7v7zM13 21v-5l5-2 3 7z"/><path class="d" d="M13 2L6 11h4l-1 6 8-9h-4.500z"/>',
  upgrade: '<path class="d" d="M12 2l9 9h-5v4H8v-4H3z"/><path class="s" d="M8 17h8v4.500H8z"/>',
  overdrive: '<path class="d" d="M12.500 1c5.500 5 7 8 7 12a7.500 7.500 0 0 1-15 0c0-3 1.500-5 3.300-6.800.4 2 1.200 3 2.400 3.600C10 6.500 11 4 12.500 1z"/><path class="k" d="M12 12c2.200 1.800 3 3 3 4.600a3 3 0 0 1-6 0c0-1.600 1.500-2.800 3-4.600z"/>',
  flare: '<path class="s" d="M9.500 1h5L13 14h-2z"/><path class="d" d="M12 9l1.500 5 5-2-3 4 5.500 1.500-5.500 1L18 22l-4.500-2L12 23l-1.500-3L6 22l2.500-3.500L3 17.500 8.500 16l-3-4 5 2z"/>',
  population: '<circle class="d" cx="9" cy="7.500" r="4"/><path class="d" d="M1.500 21c0-5 2.500-8 7.500-8s7.500 3 7.500 8z"/><path class="s" d="M15 4a4 4 0 0 1 1 7.500c4 .5 6.500 3.500 6.500 8.500H18c0-4-1-6-3.500-7.700A6 6 0 0 0 15 4z"/>',
  idle: '<path class="d" d="M3 9h7v2l-4 5h4v2.500H2.500V16l4-4.500H3zM13 2h8.500v2.500l-5 6h5V13h-9v-2.500l5.200-6H13z"/>',
  menu: '<path class="d" d="M3 5h18v2.500H3zM3 10.800h18v2.500H3zM3 16.500h18V19H3z"/>',
  flag: '<path class="s" d="M4 2h2.500v20H4z"/><path class="d" d="M7 3h13l-3.500 4.500L20 12H7z"/>',
  snow: '<path class="l" d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9.500 3.500L12 6l2.500-2.500M9.500 20.500L12 18l2.500 2.500M3.500 10.500L7 9.500 6 6M20.500 13.500L17 14.500l1 3.500M3.500 13.500l3.500 1L6 18M20.500 10.500L17 9.500 18 6"/>',
  warn: '<path class="s" d="M12 2l11 19H1z"/><path class="d" d="M10.800 8.500h2.500l-.4 6.500h-1.700zM10.800 16.500h2.500V19h-2.500z"/>',
  close: '<path class="l" d="M5 5l14 14M19 5L5 19"/>',
  check: '<path class="l" d="M4 12.500l5.500 5.500L20 6"/>',
  keys: '<path class="s" d="M1.500 5h21v14h-21z"/><path class="k" d="M4 8h2.500v2.500H4zM8.500 8H11v2.500H8.500zM13 8h2.500v2.500H13zM17.500 8H20v2.500h-2.500zM6 13.500h12V16H6z"/>',
  sound: '<path class="d" d="M3 9h4l6-5v16l-6-5H3z"/><path class="l" d="M16 8.500a5 5 0 0 1 0 7M18.500 5.500a9 9 0 0 1 0 13"/>',
  muted: '<path class="d" d="M3 9h4l6-5v16l-6-5H3z"/><path class="l" d="M16 9l6 6M22 9l-6 6"/>',
  eye: '<path class="l" d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7z"/><circle class="d" cx="12" cy="12" r="3.200"/>',
  heat: '<path class="l" d="M6 21c-3-3 3-6 0-9s3-6 0-9M12 21c-3-3 3-6 0-9s3-6 0-9M18 21c-3-3 3-6 0-9s3-6 0-9"/>',
} as const;

export type IconName = keyof typeof GLYPHS;

export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = GLYPHS[name as IconName] ?? GLYPHS.warn;
  return svg;
}
