/** Shared colours (sRGB hex). Warm hues belong to the hold, cold ones to everything else. */
export const C = {
  // hold: structure
  steelDark: 0x39424f, steel: 0x66727f, steelLight: 0x9aa5ad, iron: 0x272d37, concrete: 0x7d8288,
  brass: 0xc98f3e, copper: 0xb8643a,
  // hold: cladding
  timber: 0x8f5a38, timberDark: 0x5b3826, timberLight: 0xb98352, plank: 0xa56e45,
  rust: 0xa3432c, brick: 0x8a3b2a, orange: 0xd9702b, mustard: 0xdba034, cream: 0xe6d6b8, canvas: 0xb79f78,
  // soldiers: near-black armour under crimson banners
  armour: 0x2b323d, armourLight: 0x485261, crimson: 0xc01f2a, crimsonGlow: 0xff2a30,
  // light (used with glow)
  amber: 0xffa23c, ember: 0xff6a1c, lamp: 0xffc46b, gold: 0xffdd9a,
  // wilderness
  snow: 0xeaf2fb, snowShade: 0xc3d6ea, bark: 0x4d3b36, pine: 0x4a8a7d, pineDark: 0x3a7272,
  rock: 0x6b7888, coal: 0x2b3240, coalLight: 0x4c5870,
  leaf: 0x5fae3c, leafLight: 0x9ad14b, leafDark: 0x35752f, soil: 0x4a2f22, tomato: 0xe8452c,
  // raiders: ashen skin gone blue with frostbite, and whatever fell from orbit
  ash: 0xa9aaa4, ashDark: 0x737a7c, bitten: 0x343a47, bone: 0xf0e2bd, hide: 0x3a3636, hideLight: 0x5d5751, scrap: 0x55626d, scrapDark: 0x2c343c, scrapRust: 0x6b4334, hull: 0x9a8f7c,
  // broken ground
  earth: 0x3b312c, earthDark: 0x221d1d, slush: 0x7f8c9e,
  // the frozen
  ice: 0xa9dcf5, iceDeep: 0x5c9ccc, iceDark: 0x3a6488, rag: 0x3c4d66,
  eye: 0x5fe6ff,
  skin: 0xd9a27c, fur: 0xf0e4cf, glove: 0x3a2c28,
} as const;
