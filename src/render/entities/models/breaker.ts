import { emitCount, LIGHT, Shape } from '../core/fx';
import { C } from '../core/palette';
import { part, slight } from './model';
import type { UnitModel } from './pose';
import { asleep, haul, icicles, limb, mix, plate, presence, prowl, rags, shard, skinOf, skull, swing } from './raiders';
import { crownRank, menace, wearRank } from './veterans';

const LEGS = { thigh: 'breaker.thigh', shin: 'breaker.shin', length: 0.4, hip: 0.8, spread: 0.34, swing: 0.45 };

/** A walking siege: half a pod for a shell and a dead engine for a hammer. */
export const breaker: UnitModel = {
  height: 2.65, strideLength: 1.9,
  parts: {
    'breaker.thigh': slight((s) => s.block(0.44, 0.5, 0.48, C.hide, { y: -0.16, taper: 1.15 }, 0.12)),
    'breaker.shin': part((s) => {
      s.block(0.36, 0.42, 0.38, C.ashDark, { y: -0.16, tinted: true }, 0.1).block(0.46, 0.18, 0.62, C.bitten, { y: -0.33, z: 0.08 }, 0.07);
      plate(s, 0.32, 0.36, C.scrap, { y: -0.12, z: 0.22, rx: -0.06 }); s.block(0.42, 0.1, 0.42, C.rag, { y: 0.02 }, 0.04);
    }),
    'breaker.torso': part((s) => {
      s.block(0.84, 0.42, 0.66, C.hide, { y: 0.06 }, 0.14).block(0.98, 0.5, 0.78, C.ash, { y: 0.34, z: 0.08, tinted: true }, 0.2);
      s.block(1.06, 0.66, 0.84, C.ash, { y: 0.82, z: 0.04, tinted: true, taper: 1.3 }, 0.22);
      s.block(0.7, 0.3, 0.2, C.ashDark, { y: 0.78, z: 0.46, tinted: true }, 0.08);
      // Escape-pod shell worn as a carapace, its window long since broken.
      s.group({ y: 0.86, z: -0.2, rx: -0.62 }, () => {
        s.cyl(0.48, 0.86, 0.44, 9, C.hull, { y: 0.28, rough: 0.03 }).cyl(0.2, 0.48, 0.2, 9, C.scrap, { y: 0.6 }).cyl(0.9, 0.9, 0.1, 9, C.scrapDark, { y: 0.03 });
        s.cyl(0.735, 0.79, 0.09, 9, C.scrapRust, { y: 0.24 });
        s.block(0.34, 0.26, 0.08, C.scrapDark, { y: 0.32, z: -0.68, rx: 0.68 }, 0.03);
        icicles(s, 7, 1.3, 0.34, { y: 0.0, z: -0.62 });
      });
      // Exhaust stacks torn from something larger.
      for (const [x, h, r] of [[-0.42, 0.72, 0.3], [-0.18, 0.5, 0.12]]) s.cyl(0.09, 0.08, h, 7, C.scrapRust, { x, y: 1.3 + h / 2 - 0.1, z: -0.36, rx: -0.4, rz: r }).cyl(0.11, 0.11, 0.07, 7, C.scrapDark, { x: x - Math.sin(r) * h * 0.45, y: 1.2 + h * 0.86, z: -0.36 - h * 0.17, rx: -0.4, rz: r });
      s.group({ x: 0.82, y: 1.12, z: 0.02, rz: -0.35 }, () => { s.block(0.62, 0.16, 0.74, C.scrap, { rough: 0.04 }, 0.07).block(0.46, 0.14, 0.56, C.scrapDark, { y: 0.11 }, 0.05); for (const z of [-0.2, 0.0, 0.2]) s.cone(0.07, 0.34, 5, C.scrapRust, { x: 0.08, y: 0.32, z, rz: -0.2 }); });
      s.group({ x: -0.8, y: 1.08, z: 0.02, rz: 0.4 }, () => s.block(0.56, 0.18, 0.66, C.hideLight, { rough: 0.07 }, 0.08));
      s.cyl(0.5, 0.5, 0.12, 8, C.scrapDark, { y: 0.08, sz: 0.8 }).cyl(0.17, 0.17, 0.08, 8, C.scrap, { y: 0.09, z: 0.41, rx: Math.PI / 2 });
      rags(s, 5, 0.6, 0.6, { y: 0.02, z: 0.38 }); rags(s, 5, 0.7, 0.5, { y: 0.02, z: -0.34 }, C.hideLight);
      s.rod([0.5, 1.12, 0.42], [-0.42, 0.18, 0.46], 0.05, C.scrapDark);
      shard(s, 0.15, 0.55, { x: 0.46, y: 1.12, z: -0.34, rx: -0.6, rz: -0.5 }); shard(s, 0.11, 0.4, { x: 0.24, y: 1.2, z: -0.42, rx: -0.9, rz: -0.1 }, 0xc9ecfb); shard(s, 0.1, 0.36, { x: -0.86, y: 1.12, z: -0.16, rx: -0.3, rz: 0.8 }, C.iceDeep);
    }),
    'breaker.head': part((s) => {
      skull(s, 0.5, 0.74);
      s.block(0.44, 0.13, 0.42, C.scrap, { y: 0.24, z: 0.13, rough: 0.03, taper: 0.8 }, 0.05).block(0.1, 0.24, 0.05, C.scrap, { y: 0.12, z: 0.42 }, 0.02);
      icicles(s, 5, 0.34, 0.2, { y: -0.24, z: 0.36 });
    }),
    'breaker.arm': part((s) => s.ball(0.27, C.ash, { rough: 0.05, tinted: true }, 1).block(0.36, 0.64, 0.4, C.ash, { y: -0.26, tinted: true, taper: 1.15 }, 0.11).block(0.42, 0.12, 0.44, C.hide, { y: -0.36 }, 0.04)),
    'breaker.fore': part((s) => {
      s.block(0.38, 0.6, 0.42, C.ashDark, { y: -0.24, tinted: true, taper: 0.8 }, 0.11).block(0.46, 0.34, 0.46, C.bitten, { y: -0.66, z: 0.02 }, 0.12);
      s.cyl(0.29, 0.25, 0.3, 8, C.scrap, { y: -0.3, rough: 0.02 }).cyl(0.31, 0.31, 0.06, 8, C.scrapRust, { y: -0.18 }).cyl(0.28, 0.28, 0.05, 8, C.scrapDark, { y: -0.42 });
      icicles(s, 4, 0.36, 0.2, { x: 0.0, y: -0.44, z: -0.22 });
    }),
    // Runs along +z from the fist.
    'breaker.hammer': part((s) => {
      s.rod([0, 0, -0.7], [0, 0, 1.15], 0.07, C.scrapDark, {}, 7).cyl(0.1, 0.1, 0.2, 7, C.hide, { rx: Math.PI / 2 });
      s.group({ z: 1.2 }, () => {
        s.cyl(0.3, 0.3, 0.7, 9, C.scrap, { rough: 0.03 }).cyl(0.36, 0.34, 0.12, 9, C.scrapDark, { y: 0.3 }).cyl(0.34, 0.36, 0.12, 9, C.scrapDark, { y: -0.3 }).cyl(0.31, 0.31, 0.1, 9, C.scrapRust);
        s.cyl(0.2, 0.42, 0.3, 9, C.hull, { y: -0.5 }).cyl(0.28, 0.2, 0.16, 9, C.scrapDark, { y: 0.44 });
        shard(s, 0.12, 0.42, { x: 0.18, y: 0.1, z: 0.2, rx: 1.0, rz: -0.4 }); shard(s, 0.09, 0.32, { x: -0.16, y: -0.1, z: 0.22, rx: 1.4, rz: 0.4 }, 0xc9ecfb); icicles(s, 4, 0.4, 0.22, { y: -0.6 });
      });
    }),
  },
  draw(pen, pose, fx) {
    const { t, dt, stride, pace, seed, curl, limp } = pose;
    if (curl > 0.5) pen.save().scale(2.4, 1.8, 2.4).draw('sleeper.snow').restore().scale(1, asleep(pose), 1);
    if (curl > 0.5) pen.save().move(-1.5, 0.3, -0.2).rotY(0.25).rotZ(1.57).draw('breaker.hammer').restore();
    pen.tint(skinOf(seed));
    prowl(pen, pose, LEGS);
    const { raise, blow } = swing(pose, 2), roll = Math.sin(stride), breath = Math.sin(t * 1.4 + seed * 6) * 0.025 * (1 - limp);
    pen.rotZ(roll * 0.09 * pace).rotX(0.3 + pace * 0.06 + breath - raise * 0.42 + blow * 0.38 + curl * 0.62 - limp * 0.3).rotY(roll * 0.12 * pace).draw('breaker.torso');
    wearRank(pen, 'breaker', pose);
    for (const side of [1, -1]) {
      const armed = side < 0, grab = haul(pose, side);
      let arm = (armed ? -0.35 : -0.42) - roll * side * (armed ? 0.12 : 0.3) * pace + breath, elbow = armed ? -1.75 : -0.45;
      // Both arms go up; only one of them has to hold the thing.
      arm = mix(mix(arm, -2.75, raise), -1.15, blow); elbow = mix(mix(elbow, -0.7, raise), -0.1, blow);
      arm = mix(mix(mix(arm, -1.35, curl), grab.arm, grab.hold), -0.6, limp); elbow = mix(mix(mix(elbow, -1.2, curl), grab.elbow, grab.hold), -0.3, limp);
      const inward = (raise + blow) * -0.22;
      limb(pen, [side * 0.78, 0.98, 0.06], side * (0.2 + inward + limp * 1), 'breaker.arm', arm, 0.56, 'breaker.fore', elbow, armed && curl <= 0.5 && limp < 0.4 ? () => {
        pen.move(0, -0.66, 0.06).rotX(mix(mix(-0.62, 0.3, raise), 1.05, blow) - grab.hold * 1.2).draw('breaker.hammer');
      } : undefined);
    }
    pen.move(0, 0.96, 0.44).rotX(-0.22 + raise * 0.32 - blow * 0.25 + curl * 0.5 - limp * 0.4).rotY(Math.sin(t * 0.6 + seed * 9) * 0.25 * (1 - pace) * (1 - curl)).draw('breaker.head');
    crownRank(pen, 'breaker', pose.rank);
    if (!fx) return;
    const p = { ...pen.at(0, 0.02, 0.6) };
    presence(fx, p, pose, 2);
    menace(fx, p, pose, 1.9);
    // Cold pours off it.
    if (curl < 0.5 && emitCount(4, dt)) fx.spawn({ x: p.x + (Math.random() - 0.5) * 1.4, y: 1 + Math.random(), z: p.z + (Math.random() - 0.7) * 1.2, vy: -0.35, life: 1.3, size: 0.3, grow: 2, color: LIGHT.frost, alpha: 0.18, matter: 0.8, shape: Shape.Smoke, wind: 0.5 });
  },
};
