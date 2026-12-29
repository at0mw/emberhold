import { LIGHT, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import { part, slight } from './model';
import type { UnitModel } from './pose';
import { asleep, haul, icicles, limb, mix, plate, presence, ramp, rags, shard, skinOf, skull } from './raiders';
import { crownRank, menace, wearRank } from './veterans';

/** The runner: starved, all arms, and faster on its knuckles than anyone on their feet. */
export const stalker: UnitModel = {
  height: 0.98, strideLength: 2.0,
  parts: {
    // Lies along +z from the hips.
    'stalker.torso': part((s) => {
      s.block(0.24, 0.2, 0.26, C.hide, { z: 0.0 }, 0.06).block(0.19, 0.19, 0.3, C.ashDark, { y: 0.02, z: 0.2, tinted: true }, 0.06);
      s.block(0.38, 0.32, 0.38, C.ash, { y: 0.03, z: 0.46, tinted: true, taper: 0.85 }, 0.11);
      s.mirror((side) => { for (let i = 0; i < 3; i++) s.box(0.02, 0.2, 0.035, C.ashDark, { x: side * 0.185, y: -0.01, z: 0.36 + i * 0.08, rz: side * 0.12, tinted: true }); });
      // Backbone armoured in pipe collars, iced between.
      for (let i = 0; i < 5; i++) s.cyl(0.06, 0.075, 0.07, 6, i % 2 ? C.scrapRust : C.scrap, { y: 0.15 + Math.sin(i * 0.8) * 0.045, z: 0.0 + i * 0.13, rx: -0.3 });
      for (let i = 0; i < 4; i++) shard(s, 0.042, 0.2 + (i % 2) * 0.09, { x: i % 2 ? 0.04 : -0.04, y: 0.17, z: 0.1 + i * 0.14, rx: -0.95, rz: i % 2 ? -0.3 : 0.3 });
      plate(s, 0.24, 0.22, C.scrap, { x: 0.17, y: 0.17, z: 0.5, rx: -1.35, rz: -0.4 });
      rags(s, 4, 0.24, 0.2, { y: -0.06, z: -0.02, rx: 0.2 }); icicles(s, 4, 0.24, 0.11, { y: -0.12, z: 0.46, ry: 1.2 });
    }),
    'stalker.tail': slight((s) => rags(s, 5, 0.3, 0.52, {}, C.hideLight)),
    'stalker.head': part((s) => {
      skull(s, 0.27, 0.62);
      // A cowl cut from old insulation, its peak blown back.
      s.block(0.29, 0.17, 0.27, C.rag, { y: 0.09, z: 0.04, rx: -0.12, rough: 0.02, taper: 0.8 }, 0.06).cone(0.12, 0.36, 5, C.rag, { y: 0.13, z: -0.14, rx: -1.75 }).block(0.3, 0.05, 0.07, C.hideLight, { y: 0.125, z: 0.19 }, 0.02);
    }),
    'stalker.arm': part((s) => s.block(0.12, 0.36, 0.13, C.ash, { y: -0.13, tinted: true, taper: 1.3 }, 0.04)),
    'stalker.fore': part((s) => {
      s.block(0.1, 0.34, 0.1, C.ashDark, { y: -0.15, tinted: true }, 0.03).block(0.13, 0.17, 0.13, C.rag, { y: -0.12 }, 0.03).block(0.12, 0.09, 0.15, C.bitten, { y: -0.34, z: 0.02 }, 0.03);
      // A long hooked blade bound to the outside of the arm, swept back past the elbow.
      s.box(0.025, 0.42, 0.085, C.scrap, { y: -0.05, z: -0.1, rx: 0.12 }).cone(0.05, 0.3, 4, C.ice, { y: 0.28, z: -0.15, rx: -0.25, sx: 0.4 }).box(0.03, 0.4, 0.02, C.ice, { y: -0.05, z: -0.15, rx: 0.12 });
      for (const x of [-0.04, 0, 0.04]) s.cone(0.018, 0.13, 4, C.bone, { x, y: -0.39, z: 0.07, rx: Math.PI - 0.8 });
    }),
    'stalker.thigh': slight((s) => s.block(0.13, 0.32, 0.17, C.ash, { y: -0.12, tinted: true, taper: 1.3 }, 0.05).block(0.15, 0.1, 0.18, C.hide, { y: 0.0 }, 0.03)),
    'stalker.shin': part((s) => s.block(0.09, 0.28, 0.1, C.ashDark, { y: -0.12, tinted: true }, 0.03).block(0.11, 0.12, 0.12, C.rag, { y: -0.16 }, 0.03).block(0.11, 0.06, 0.22, C.bitten, { y: -0.27, z: 0.05 }, 0.02)),
  },
  draw(pen, pose, fx) {
    const { t, stride, pace, action, seed, curl, climb, limp } = pose;
    if (curl > 0.5) pen.save().scale(1.15).draw('sleeper.snow').restore().scale(1, asleep(pose), 1);
    pen.scale(0.95 + hash(seed * 3) * 0.12).tint(skinOf(seed));
    const fighting = action === 'attack' && climb === 0 ? 1 - pace : 0, c = (t / 0.8 + seed) % 2;
    // Left, then right: each a wide rake.
    const rake = (from: number) => { const k = (c - from + 2) % 2; return k < 1 ? { raise: ramp(k, 0, 0.45) * (1 - ramp(k, 0.5, 0.62)), blow: ramp(k, 0.5, 0.62) * (1 - ramp(k, 0.75, 1)) } : { raise: 0, blow: 0 }; };
    const bound = Math.sin(stride), rear = fighting * 0.72, up = climb > 0 ? 1 - ramp(1 - climb, 0.55, 0.95) : 0;
    pen.move(0, 0.43 - curl * 0.26 + Math.abs(bound) * 0.1 * pace - fighting * 0.02 - limp * 0.2, -0.28 + up * 0.2);
    pen.rotX(-0.2 - rear - up * 1.05 + bound * 0.17 * pace + curl * 0.12 + limp * 0.2 + Math.sin(t * 2.3 + seed * 6) * 0.02).rotZ(curl * 0.2);
    pen.draw('stalker.torso');
    wearRank(pen, 'stalker', pose);
    pen.save().move(0, 0.05, -0.12).rotX(0.35 + pace * 0.75 + Math.sin(t * 11 + seed * 6) * 0.1 * pace - up * 0.3 + rear).draw('stalker.tail').restore();
    for (const side of [1, -1]) {
      const phase = Math.sin(stride + Math.PI + side * 0.3), push = Math.max(0, Math.cos(stride + Math.PI + side * 0.3)) * pace, kick = up * Math.sin(climb * 26 + side * 1.57) * 0.5;
      const thigh = mix(mix(-0.55 + phase * 0.85 * pace + rear * 0.9 + up * 1.0 + kick, -1.7, curl), 0.3 * side, limp), shin = mix(mix(1.0 + push * 0.7 - rear * 0.2, 2.2, curl), 0.4, limp);
      limb(pen, [side * 0.12, -0.02, 0], side * (0.16 + fighting * 0.15), 'stalker.thigh', thigh, 0.25, 'stalker.shin', shin);
      const { raise, blow } = fighting > 0.4 ? rake(side > 0 ? 0 : 1) : { raise: 0, blow: 0 }, grab = haul(pose, side), fore = Math.sin(stride + side * 0.3);
      let arm = -0.12 - fore * 0.95 * pace - fighting * 0.5 - raise * 1.7 - blow * 0.2, elbow = -0.32 - Math.max(0, Math.cos(stride + side * 0.3)) * 0.9 * pace - fighting * 0.7 + blow * 0.75;
      arm = mix(mix(mix(arm, -1.3, curl), grab.arm + up * 1.1, grab.hold), -0.9 + side * 0.5, limp); elbow = mix(mix(mix(elbow, -1.6, curl), grab.elbow, grab.hold), -0.3, limp);
      limb(pen, [side * 0.21, 0.04, 0.54], side * (0.16 + raise * 0.75 - blow * 0.6 + limp * 0.3), 'stalker.arm', arm, 0.29, 'stalker.fore', elbow);
    }
    pen.move(0, 0.1, 0.62).rotY(curl * 1.1).rotX(0.16 + rear * 0.85 + up * 0.7 - bound * 0.15 * pace + curl * 0.5).rotY(Math.sin(t * 1.3 + seed * 6) * 0.35 * (1 - pace) * (1 - curl) * (1 - fighting)).draw('stalker.head');
    crownRank(pen, 'stalker', pose.rank);
    if (!fx) return;
    const p = { ...pen.at(0, 0.02, 0.3) };
    if (pace > 0.6 && Math.random() < 0.1) fx.spawn({ x: p.x, y: 0.08, z: p.z, vy: 0.5, life: 0.5, size: 0.14, grow: 2.2, color: LIGHT.frost, alpha: 0.35, matter: 1, shape: Shape.Smoke });
    presence(fx, p, pose, 0.95);
    menace(fx, p, pose, 0.95);
  },
};
