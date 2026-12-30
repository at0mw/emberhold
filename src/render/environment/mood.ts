import { Color, MathUtils, Vector3 } from 'three';
import { NIGHT_START, POWERS } from '../../shared/config';
import type { GameState } from '../../shared/types';
import { SeasonBlend } from '../season';

interface Keyframe {
  at: number;
  sun: Color; sunPower: number;
  /** Compass bearing (radians) and elevation (0..1) of the sun or moon. */
  bearing: number; elevation: number;
  sky: Color; ground: Color; skyPower: number;
  fog: Color;
  night: number;
  exposure: number;
}

const key = (
  at: number, sun: number, sunPower: number, bearing: number, elevation: number,
  sky: number, ground: number, skyPower: number, fog: number, night: number, exposure: number,
): Keyframe => ({
  at, sun: new Color(sun), sunPower, bearing, elevation,
  sky: new Color(sky), ground: new Color(ground), skyPower, fog: new Color(fog), night, exposure,
});

const DAWN = key(0, 0x9fb4d8, 0.75, -0.5, 0.26, 0x5478ac, 0x28344c, 0.5, 0x3c5274, 0.45, 1);
const KEYS: Keyframe[] = [
  DAWN,
  key(0.09, 0xd5dfe9, 1.02, -0.2, 0.42, 0x8496a8, 0x39424e, 0.46, 0x66778a, 0, 1),
  key(0.42, 0xcfdae6, 0.98, 0.5, 0.45, 0x7e92a6, 0x363f4c, 0.46, 0x607285, 0, 1),
  key(NIGHT_START - 0.08, 0xc99a9a, 0.95, 1.0, 0.24, 0x4f70a4, 0x2a3248, 0.5, 0x4a5a7c, 0.35, 1),
  key(NIGHT_START + 0.01, 0x5f86d8, 0.45, 1.7, 0.4, 0x2a4f98, 0x101a30, 0.4, 0x0e1f3e, 0.92, 1),
  key(0.72, 0x7c9fdc, 0.55, 2.1, 0.5, 0x2c4c84, 0x0c1424, 0.34, 0x0a182c, 1, 1),
  key(0.93, 0x7c9fdc, 0.55, 2.6, 0.5, 0x2c4c84, 0x0c1424, 0.34, 0x0a182c, 1, 1),
  { ...DAWN, at: 1, bearing: Math.PI },
];

const STORM_FOG_DAY = new Color(0x7488a0);
const STORM_FOG_NIGHT = new Color(0x12263f);
/** What each season does to the light by day: the colours it leans towards, and how strongly at noon. */
const MILD = { sun: new Color(0xffc988), sky: new Color(0xa9b4bc), ground: new Color(0x54483a), fog: new Color(0xb5b4aa) };
const DEEP = { sun: new Color(0x9db4ff), sky: new Color(0x5566ae), ground: new Color(0x262b52), fog: new Color(0x7f8fc4) };
const SPRING = { sun: new Color(0xffe2b0), sky: new Color(0x8db8d8), ground: new Color(0x4a5236), fog: new Color(0x9db3a4) };

/** Everything about the current light and weather, derived from the simulation's clock each frame. */
export class Mood {
  readonly sunColor = new Color();
  readonly sunDirection = new Vector3();
  readonly skyColor = new Color();
  readonly groundColor = new Color();
  readonly fogColor = new Color();
  sunPower = 1;
  skyPower = 1;
  exposure = 1;
  night = 0;
  storm = 0;
  readonly season = new SeasonBlend();
  /** 0..1: how much spring there is where the camera looks. */
  spring = 0;
  /** 0..1 while Overdrive burns. */
  surge = 0;
  /** Distance the wind has blown since load, and its present speed in units/s. */
  windTravel = 0;
  windSpeed = 0;

  private readonly stormFog = new Color();

  update(state: Readonly<GameState>, spring: number, dt: number, elapsed: number): void {
    this.season.update(state, dt);
    this.spring = MathUtils.damp(this.spring, spring, 1.6, dt);
    const { timeOfDay, storm } = state.weather;
    // On the day of a long dark the sun goes through its whole day in a hurry.
    const at = MathUtils.euclideanModulo(timeOfDay, 1), { duskAt } = state.weather;
    const time = at < duskAt ? (at / duskAt) * NIGHT_START : NIGHT_START + ((at - duskAt) / (1 - duskAt)) * (1 - NIGHT_START);
    const next = Math.max(1, KEYS.findIndex((k) => k.at > time));
    const a = KEYS[next - 1], b = KEYS[next];
    const t = MathUtils.smoothstep(time, a.at, b.at);
    const mix = (from: number, to: number) => MathUtils.lerp(from, to, t);

    this.storm = storm;
    this.night = mix(a.night, b.night);
    this.exposure = mix(a.exposure, b.exposure);
    this.sunColor.lerpColors(a.sun, b.sun, t);
    this.skyColor.lerpColors(a.sky, b.sky, t);
    this.groundColor.lerpColors(a.ground, b.ground, t);
    this.stormFog.lerpColors(STORM_FOG_DAY, STORM_FOG_NIGHT, this.night);
    this.fogColor.lerpColors(a.fog, b.fog, t).lerp(this.stormFog, storm * 0.8);
    this.sunPower = mix(a.sunPower, b.sunPower) * (1 - storm * 0.7);
    this.skyPower = mix(a.skyPower, b.skyPower) * (1 + storm * 0.1);

    this.tint(1 - storm * 0.75);

    const bearing = mix(a.bearing, b.bearing), elevation = mix(a.elevation, b.elevation);
    this.sunDirection.set(Math.cos(bearing), elevation * 1.5, Math.sin(bearing) - 0.4).normalize();

    const overdrive = state.powers.overdrive.active;
    const surging = overdrive > 0 ? Math.min(1, overdrive / Math.min(3, POWERS.overdrive.duration)) : 0;
    this.surge = MathUtils.damp(this.surge, surging, 3, dt);

    const gust = 0.75 + 0.25 * Math.sin(elapsed * 0.43) + 0.2 * Math.sin(elapsed * 1.13 + 2);
    this.windSpeed = (3 + storm * 21) * gust;
    this.windTravel += this.windSpeed * dt;
  }

  /** Lean the light towards the season and the spring around, less so by night. `clear` is how much of the sky shows. */
  private tint(clear: number): void {
    const { mild, deep } = this.season, day = 1 - this.night, lean = (to: typeof MILD, k: number) => {
      this.sunColor.lerp(to.sun, k * (0.12 + 0.68 * day));
      this.skyColor.lerp(to.sky, k * (0.08 + 0.72 * day) * clear);
      this.groundColor.lerp(to.ground, k * (0.1 + 0.5 * day));
      this.fogColor.lerp(to.fog, k * (0.02 + 0.55 * day) * clear);
    };
    lean(MILD, mild);
    lean(DEEP, deep);
    lean(SPRING, this.spring * 0.8);
    const { spring } = this;
    this.sunPower *= 1 + (0.42 * mild - 0.36 * deep + 0.16 * spring) * day + 0.12 * (deep + spring) * this.night;
    this.skyPower *= 1 + (0.06 * mild + 0.05 * spring) * day - 0.06 * deep;
  }
}
