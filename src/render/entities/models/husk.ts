import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import { part, slight } from './model';
import type { UnitModel } from './pose';
import { asleep, haul, icicles, limb, mix, plate, presence, prowl, rags, shard, skinOf, skull, sleeperSnow, swing } from './raiders';
import { crownRank, menace, veteranParts, wearRank } from './veterans';

const LEGS = { thigh: 'husk.thigh', shin: 'husk.shin', length: 0.24, hip: 0.46, spread: 0.15, swing: 0.6 };
const WEAPONS = ['husk.cleaver', 'husk.maul', 'husk.cleaver', 'husk.hook'];
const HATS = ['husk.helm', null, 'husk.crest', null, 'husk.crest'];

/** The common brute: bent double under its own shoulders, knuckles by its knees. */
export const husk: UnitModel = {
  height: 1.35, strideLength: 1.15,
  parts: {
    'sleeper.snow': sleeperSnow,
    ...veteranParts,
    'husk.thigh': slight((s) => s.block(0.21, 0.3, 0.23, C.hide, { y: -0.1, taper: 1.15 }, 0.06)),
    'husk.shin': part((s) => {
      s.block(0.16, 0.24, 0.17, C.ashDark, { y: -0.1, tinted: true }, 0.05).block(0.2, 0.09, 0.3, C.bitten, { y: -0.21, z: 0.05 }, 0.03);
      s.block(0.19, 0.07, 0.2, C.rag, { y: -0.03 }, 0.03).box(0.13, 0.17, 0.03, C.scrap, { y: -0.1, z: 0.1, rx: -0.08 });
    }),
    'husk.torso': part((s) => {
      s.block(0.4, 0.22, 0.32, C.hide, { y: 0.03 }, 0.07);
      s.block(0.46, 0.44, 0.38, C.ash, { y: 0.24, z: 0.02, taper: 1.38, tinted: true }, 0.11);
      // A mantle of hides over the hump.
      s.block(0.66, 0.24, 0.42, C.hideLight, { y: 0.46, z: -0.09, rx: -0.12, rough: 0.05 }, 0.1);
      rags(s, 6, 0.6, 0.24, { y: 0.42, z: -0.29, rx: 0.12 }, C.hideLight);
      rags(s, 4, 0.34, 0.3, { y: -0.03, z: 0.17 }); rags(s, 4, 0.36, 0.24, { y: -0.03, z: -0.17 });
      plate(s, 0.34, 0.27, C.hull, { x: 0.03, y: 0.25, z: 0.26, rz: 0.12, rx: -0.14 });
      s.box(0.09, 0.27, 0.02, C.scrapRust, { x: -0.07, y: 0.25, z: 0.292, rz: 0.12, rx: -0.14 });
      s.rod([-0.3, 0.46, 0.2], [0.2, 0.02, 0.2], 0.026, C.scrapDark).cyl(0.2, 0.2, 0.05, 8, C.scrapDark, { y: 0.0, sx: 1.12, sz: 0.92 });
      // Scrap over one shoulder only, pipe ends for spikes.
      s.group({ x: 0.4, y: 0.47, z: 0.0, rz: -0.42 }, () => {
        s.block(0.32, 0.09, 0.38, C.scrap, { rough: 0.02 }, 0.04).block(0.24, 0.08, 0.3, C.scrapRust, { y: 0.06 }, 0.03);
        for (const z of [-0.1, 0.08]) s.cyl(0.028, 0.034, 0.2, 5, C.scrapDark, { y: 0.17, z, rz: -0.15 });
        icicles(s, 4, 0.3, 0.13, { x: 0.15, y: -0.03, ry: Math.PI / 2 });
      });
      shard(s, 0.075, 0.3, { x: -0.19, y: 0.5, z: -0.16, rx: -0.6, rz: 0.4 }); shard(s, 0.06, 0.22, { x: -0.06, y: 0.52, z: -0.2, rx: -0.85, rz: 0.05 }, 0xc9ecfb); shard(s, 0.05, 0.17, { x: -0.3, y: 0.48, z: -0.06, rz: 0.8 }, C.iceDeep);
    }),
    'husk.head': part((s) => skull(s, 0.33, 0.42)),
    'husk.helm': slight((s) => {
      s.block(0.3, 0.13, 0.32, C.scrap, { y: 0.17, z: 0.08, rough: 0.02, taper: 0.75 }, 0.05).block(0.33, 0.04, 0.36, C.scrapDark, { y: 0.115, z: 0.08 }, 0.015);
      s.cyl(0.035, 0.035, 0.18, 6, C.scrapRust, { x: 0.06, y: 0.27, z: 0.02, rz: -0.3 }).box(0.05, 0.13, 0.03, C.scrap, { y: 0.07, z: 0.26 });
    }),
    // Hair frozen into a ridge.
    'husk.crest': slight((s) => { for (let i = 0; i < 5; i++) s.cone(0.045, 0.2 - Math.abs(i - 1.5) * 0.025, 4, i % 2 ? C.bitten : C.rag, { y: 0.2 - i * 0.02, z: 0.2 - i * 0.075, rx: -0.55 - i * 0.12 }); }),
    'husk.arm': part((s) => s.block(0.18, 0.34, 0.2, C.ash, { y: -0.11, tinted: true, taper: 1.2 }, 0.06).block(0.2, 0.06, 0.21, C.hide, { y: -0.17 }, 0.02)),
    'husk.fore': part((s) => {
      s.block(0.17, 0.3, 0.18, C.ashDark, { y: -0.13, tinted: true, taper: 0.85 }, 0.05).block(0.2, 0.15, 0.2, C.bitten, { y: -0.34, z: 0.01 }, 0.05);
      s.block(0.2, 0.12, 0.21, C.rag, { y: -0.14 }, 0.03).box(0.03, 0.2, 0.15, C.scrap, { x: 0.105, y: -0.13 }).box(0.03, 0.2, 0.15, C.scrap, { x: -0.105, y: -0.13 });
      for (const x of [-0.06, 0, 0.06]) s.cone(0.022, 0.09, 4, C.bone, { x, y: -0.43, z: 0.04, rx: Math.PI - 0.3 });
    }),
    // Weapons run along +z from the fist.
    'husk.cleaver': part((s) => {
      s.rod([0, 0, -0.16], [0, 0, 0.42], 0.028, C.scrapDark);
      s.block(0.035, 0.3, 0.46, C.scrap, { y: 0.09, z: 0.52, rough: 0.04, rx: 0.08 }, 0.012).box(0.045, 0.05, 0.44, C.ice, { y: 0.25, z: 0.53, rx: 0.08 }).block(0.06, 0.12, 0.1, C.scrapRust, { z: 0.3 }, 0.02);
      rags(s, 2, 0.08, 0.16, { z: 0.2, ry: Math.PI / 2 });
    }),
    'husk.maul': part((s) => {
      s.rod([0, 0, -0.2], [0, 0, 0.62], 0.032, C.scrapDark);
      s.cyl(0.13, 0.13, 0.2, 8, C.scrap, { z: 0.6, rz: Math.PI / 2, rough: 0.02 }).cyl(0.15, 0.15, 0.05, 8, C.scrapRust, { z: 0.6, rz: Math.PI / 2 });
      s.group({ z: 0.6, rz: Math.PI / 2 }, () => s.ring(6, () => s.box(0.05, 0.07, 0.08, C.scrapDark, { z: 0.16 }))); shard(s, 0.05, 0.16, { z: 0.7, rx: 1.4 });
    }),
    'husk.hook': part((s) => {
      s.rod([0, 0, -0.24], [0, 0, 0.66], 0.026, C.scrapRust).rod([0, 0, 0.66], [0, -0.13, 0.76], 0.028, C.scrap).cone(0.045, 0.26, 5, C.scrap, { y: -0.23, z: 0.72, rx: Math.PI + 0.35 }).cone(0.035, 0.18, 5, C.ice, { y: 0.08, z: 0.7, rx: 0.3 });
    }),
  },
  draw(pen, pose, fx) {
    const { t, stride, pace, seed, curl, limp } = pose;
    if (curl > 0.5) pen.draw('sleeper.snow').scale(1, asleep(pose), 1);
    const weapon = WEAPONS[Math.floor(seed * WEAPONS.length)];
    // Dropped within reach.
    if (curl > 0.5) pen.save().move(-0.5, 0.05, 0.1).rotY(0.3).rotZ(1.4).draw(weapon).restore();
    pen.scale(0.94 + hash(seed * 3) * 0.14).tint(skinOf(seed));
    prowl(pen, pose, LEGS);
    const { raise, blow } = swing(pose, 1), breath = Math.sin(t * 2.1 + seed * 6) * 0.03 * (1 - limp), roll = Math.sin(stride);
    pen.rotZ(roll * 0.1 * pace).rotX(0.5 + pace * 0.1 + breath - raise * 0.42 + blow * 0.3 + curl * 0.75 - limp * 0.45).rotY(roll * 0.16 * pace - raise * 0.4 + blow * 0.35).draw('husk.torso');
    wearRank(pen, 'husk', pose);
    // Whatever it has stolen rides on its back.
    if (pose.carrying) pen.save().move(0, 0.38, -0.36).scale(1.25).draw(`carry.${pose.carrying}`).restore();
    // The head hangs from the front of the shoulders and always looks ahead.
    pen.save().move(0, 0.45, 0.2).rotX(-0.42 - pace * 0.08 + raise * 0.3 - blow * 0.2 + curl * 0.75 - limp * 0.5).rotY(Math.sin(t * 0.7 + seed * 9) * 0.3 * (1 - pace) * (1 - curl)).draw('husk.head');
    const hat = HATS[Math.floor(hash(seed * 17) * HATS.length)];
    if (hat && pose.rank < 2) pen.draw(hat);
    crownRank(pen, 'husk', pose.rank);
    if (fx) { const p = { ...pen.at(0, 0.02, 0.36) }; presence(fx, p, pose, 1); menace(fx, p, pose, 1); }
    pen.restore();
    for (const side of [1, -1]) {
      const armed = side < 0, grab = haul(pose, side);
      let arm = -0.62 - roll * side * 0.42 * pace + breath, elbow = armed ? -1.45 : -0.4;
      if (armed) { arm = mix(mix(arm, -2.75, raise), -1.35, blow); elbow = mix(mix(elbow, -1.0, raise), -0.12, blow); }
      else { arm += raise * -0.5 + blow * 0.5; elbow -= raise * 0.5; }
      arm = mix(mix(mix(arm, -1.5, curl), grab.arm, grab.hold), -0.55, limp); elbow = mix(mix(mix(elbow, -1.3, curl), grab.elbow, grab.hold), -0.3, limp);
      limb(pen, [side * 0.38, 0.4, 0.02], side * (0.2 + limp * 1.1 - curl * 0.1), 'husk.arm', arm, 0.28, 'husk.fore', elbow, armed && limp < 0.4 && curl <= 0.5 ? () => {
        pen.move(0, -0.34, 0.02).rotX(mix(mix(-0.25, 0.3, raise), 1.0, blow) - grab.hold * 1.3).draw(weapon);
      } : undefined);
    }
  },
};
