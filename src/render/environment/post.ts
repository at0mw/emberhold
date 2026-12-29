import {
  Color, DepthTexture, HalfFloatType, MathUtils, Matrix4, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget,
  type PerspectiveCamera, type Scene, type Vector4, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Vec2 } from '../../shared/types';
import { FIELDS_GLSL, type Fields } from './fields';
import { GLOW_COUNT, type Lighting } from './lighting';
import type { Mood } from './mood';
import type { Snowfall } from './snowfall';

const QUAD_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Fog, blowing snow, aurora and firelight haze, all reconstructed from depth so every object gets them. */
const AIR_FRAGMENT = /* glsl */ `
  ${FIELDS_GLSL}
  uniform sampler2D uScene;
  uniform sampler2D uDepth;
  uniform mat4 uUnproject;
  uniform vec3 uEye;
  uniform vec2 uTarget;
  uniform float uDistance;
  uniform vec3 uFog;
  uniform vec4 uGlowPosition[${GLOW_COUNT}];
  uniform vec3 uGlowColour[${GLOW_COUNT}];
  uniform float uOverlayOn;
  uniform vec3 uSun;
  varying vec2 vUv;

  /** Light adds up only so far: untouched while modest, then ever closer to a ceiling, however many lamps and flashes overlap. */
  vec3 saturate(vec3 light, float knee, float most) {
    float peak = max(light.r, max(light.g, light.b)), over = max(peak - knee, 0.0), room = most - knee;
    return light * (min(peak, knee) + over * room / (over + room)) / max(peak, 1e-4);
  }

  /** Light scattered towards the eye along a ray of given length by a point source (closed form). */
  float scatter(vec3 origin, vec3 dir, float len, vec3 source) {
    vec3 q = origin - source;
    float b = dot(dir, q);
    float s = 1.0 / sqrt(max(dot(q, q) - b * b, 0.0) + 1.6);
    return s * (atan((len + b) * s) - atan(b * s)) / (1.0 + max(dot(q, q) - b * b, 0.0) / 45.0);
  }

  /** Sheets of snow tearing along just above the ground. */
  float spindrift(vec2 p, float scale, float speed) {
    vec2 w = toWind(p);
    w.x -= uWindTravel * speed;
    w.y += (texture2D(uNoise, p / 60.0).r - 0.5) * 9.0;
    float veil = texture2D(uNoise, w / vec2(46.0, 13.0) * scale).r;
    float threads = texture2D(uNoise, w / vec2(34.0, 5.0) * scale).g;
    return smoothstep(0.52, 0.8, veil * 0.6 + threads * 0.5);
  }

  const float BANK = 7.5;

  /** Height of the storm that sits on unexplored land: x = its top, y = how it billows there. */
  vec2 bankAt(vec2 p) {
    float known = knownAt(p);
    if (known > 6.5) return vec2(0.0);
    vec2 w = toWind(p);
    float broad = texture2D(uNoise, (w - vec2(uTime * 0.55, 0.0)) / 41.0).r;
    float fine = texture2D(uNoise, (w - vec2(uTime * 0.95, uTime * 0.12)) / 17.0).g;
    float billow = clamp((broad * 0.62 + fine * 0.38 - 0.27) * 2.1, 0.0, 1.0);
    float rise = smoothstep(2.6, -3.6, known - billow * 3.8);
    return vec2(rise * (1.6 + 5.6 * billow), billow);
  }

  /** The dark over everything nobody has seen: a wall of blizzard, marched through its own depth. */
  vec4 stormBank(vec3 origin, vec3 dir, float len, vec3 ground) {
    float down = min(dir.y, -0.02);
    float start = clamp((BANK - origin.y) / down, 0.0, len);
    vec3 from = origin + dir * start;
    float here = knownAt(ground.xz), there = knownAt(from.xz);
    // Distances cannot change faster than one tile per tile: most rays over the hold stop right here.
    if (here + there - length(ground.xz - from.xz) * 1.09 > 13.5) return vec4(0.0);

    const int STEPS = 9;
    float stride = (len - start) / float(STEPS);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float cover = 0.0;
    // Shade where the ray meets the cloud on average: a single hit would show the steps.
    vec3 surface = ground * 0.001;
    float weight = 0.001;
    for (int i = 0; i < STEPS; i++) {
      vec3 at = from + dir * stride * (float(i) + 0.35 + jitter * 0.6);
      float depth = bankAt(at.xz).x - at.y;
      if (depth <= 0.0) continue;
      float gain = (1.0 - cover) * (1.0 - exp(-smoothstep(0.0, 1.5, depth) * stride * 0.62));
      float w = gain * (1.0 - cover);
      surface += at * w;
      weight += w;
      cover += gain;
      if (cover > 0.985) break;
    }
    // Wisps in front of land already seen never hide what is happening there.
    surface /= weight;
    cover *= mix(1.0, 0.25, smoothstep(1.5, 6.0, here));
    // Whatever the billows do, nothing unexplored may show.
    float fringe = here < 9.0 ? smoothstep(0.3, 0.72, texture2D(uNoise, ground.xz / 27.0).g * 0.7 + texture2D(uNoise, ground.xz / 8.0 + uTime * 0.004).r * 0.3) : 0.0;
    cover = max(cover, 1.0 - smoothstep(0.1, 2.4, here - fringe * 3.0));
    if (cover < 0.003) return vec4(0.0);

    vec2 top = bankAt(surface.xz);
    const float E = 1.1;
    vec2 lean = vec2(top.x - bankAt(surface.xz + vec2(E, 0.0)).x, top.x - bankAt(surface.xz + vec2(0.0, E)).x) / E;
    vec3 normal = normalize(vec3(lean.x, 1.25, lean.y));
    float lit = max(dot(normal, uSun), 0.0);
    float deep = smoothstep(0.0, -15.0, knownAt(surface.xz));
    float crest = smoothstep(0.15, 0.95, top.y);
    vec3 dark = uFog * mix(0.26, 0.13, deep) * vec3(0.8, 0.95, 1.15);
    vec3 pale = uFog * mix(1.0, 0.6, deep) + mix(vec3(0.004, 0.012, 0.026), vec3(0.022, 0.05, 0.085), uNight);
    vec3 cloud = mix(dark, pale, clamp(lit * lit * mix(0.8, 1.15, uNight) + crest * 0.42 - 0.12, 0.0, 1.0));
    // Something cold stirs far inside.
    float stir = texture2D(uNoise, surface.xz / 83.0 + uTime * 0.004).b * (0.5 + 0.5 * sin(uTime * 0.5 + surface.x * 0.05));
    cloud += vec3(0.005, 0.022, 0.034) * smoothstep(0.45, 1.0, stir) * deep;
    return vec4(cloud, cover);
  }

  void main() {
    vec3 colour = saturate(texture2D(uScene, vUv).rgb, 1.6, 3.4);
    float depth = texture2D(uDepth, vUv).r;
    vec4 unprojected = uUnproject * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
    vec3 world = unprojected.xyz / unprojected.w;
    vec3 ray = world - uEye;
    float len = length(ray);
    vec3 dir = ray / len;

    float heat = heatAt(world.xz);
    float shelter = smoothstep(6.0, 40.0, heat);
    float glowing = mix(0.6, 1.0, max(uNight, uStorm * 0.75));

    // Everything standing in a heat zone is bathed in firelight; everything else is left to the cold.
    float low = smoothstep(9.0, 0.0, world.y);
    vec3 bathed = colour * mix(vec3(1.0), vec3(1.28, 1.0, 0.76), shelter * low * glowing * (1.0 - uOverlayOn));
    colour = bathed * (1.0 + shelter * low * uSurge * 0.35);

    // Curtains of aurora sliding over the snow on clear nights.
    float curtain = texture2D(uNoise, vec2(dot(world.xz, vec2(0.8, 0.6)) / 74.0 + uTime * 0.006, dot(world.xz, vec2(-0.6, 0.8)) / 420.0 - uTime * 0.002)).b;
    float aurora = smoothstep(0.55, 1.0, curtain) * uNight * (1.0 - uStorm) * (1.0 - shelter) * (1.0 - uOverlayOn);
    colour += mix(vec3(0.0, 0.085, 0.07), vec3(0.03, 0.03, 0.12), texture2D(uNoise, world.xz / 190.0).r) * aurora * (0.25 + dot(colour, vec3(1.6)));

    float spring = smoothstep(0.1, 0.6, thawAt(world.xz));
    float wild = wildAt(world.xz) * (1.0 - uOverlayOn) * (1.0 - spring);
    // Deep winter drains whatever no fire reaches; the mild and the green land keep their colours.
    float bitter = uSeason.y * (1.0 - shelter) * (1.0 - spring) * (1.0 - uOverlayOn);
    colour = mix(colour, dot(colour, vec3(0.3, 0.55, 0.15)) * vec3(0.72, 0.94, 1.3), bitter * 0.34);
    colour = mix(colour, dot(colour, vec3(0.3, 0.55, 0.15)) * vec3(0.55, 0.82, 1.22), wild * 0.42) * (1.0 - wild * 0.16);

    vec4 bank = stormBank(uEye, dir, len, world);
    colour = mix(colour, bank.rgb, bank.a);

    // Distance is measured from the subject, not the lens, so zooming out never hides the hold.
    float away = distance(world.xz, uTarget);
    float clear = mix(50.0, 25.0, uStorm) + max(uDistance - 30.0, 0.0) * mix(0.75, 0.55, uStorm);
    float fog = 1.0 - exp(-pow(away / clear, 2.4));
    fog = max(fog, (mix(0.06, 0.34, uStorm) + uSeason.y * 0.2 - uSeason.x * 0.04) * (1.0 - shelter * 0.75) * (1.0 - spring * 0.4) + wild * 0.1);
    fog = max(fog, smoothstep(10.0, 70.0, outsideMap(world.xz)) * 0.8);
    float mist = exp(-max(world.y, 0.0) / 5.0) * smoothstep(0.0, 18.0, outsideMap(world.xz)) * 0.45;
    fog = clamp(fog + mist * (1.0 - fog), 0.0, 1.0);

    // Two veils at different heights slide past one another as the camera moves.
    vec2 lowVeil = world.xz - dir.xz / min(dir.y, -0.05) * -max(1.2 - world.y, 0.0);
    vec2 highVeil = world.xz - dir.xz / min(dir.y, -0.05) * -max(5.0 - world.y, 0.0);
    float drift = spindrift(lowVeil, 1.0, 0.9) * mix(0.34, 0.75, uStorm) + spindrift(highVeil, 0.62, 1.25) * mix(0.1, 0.6, uStorm);
    drift *= (1.0 + wild * 1.1) * (1.0 - bank.a * 0.45) * (1.0 - shelter * 0.8) * (1.0 - uOverlayOn * 0.7) * (1.0 - spring * mix(0.95, 0.6, uStorm)) * (1.0 + uSeason.y * 0.7 - uSeason.x * 0.5);

    vec3 air = uFog * (0.92 + 0.16 * texture2D(uNoise, world.xz / 130.0 - WIND * uWindTravel * 0.004).r);
    colour = mix(colour, air, fog);
    colour = mix(colour, uFog * mix(1.6, 1.45, uStorm) + 0.014, clamp(drift, 0.0, 0.85));

    // Soft mist lying in the hollows of the green land, warm by day.
    if (spring > 0.0) {
      vec2 drifting = lowVeil / 53.0 - WIND * uTime * 0.012;
      float lying = smoothstep(0.42, 0.78, texture2D(uNoise, drifting).r * 0.65 + texture2D(uNoise, drifting * 2.7 + 0.2).g * 0.4) * exp(-max(world.y, 0.0) / 1.6);
      colour = mix(colour, uFog * vec3(1.25, 1.2, 1.02) + 0.01, lying * spring * 0.2 * (1.0 - uOverlayOn) * (1.0 - bank.a));
    }

    float haze = mix(0.0022, 0.0055, uStorm) * mix(0.45, 1.0, uNight) * (1.0 + uSurge * 0.5);
    vec3 halo = vec3(0.0);
    for (int i = 0; i < ${GLOW_COUNT}; i++) halo += uGlowColour[i] * scatter(uEye, dir, len, uGlowPosition[i].xyz);
    colour += saturate(halo * haze, 0.18, 0.5) * (1.0 - uOverlayOn * 0.7);

    gl_FragColor = vec4(max(colour, 0.0), 1.0);
  }
`;

/** Tone mapping, grade, vignette and frost on the lens. */
const FINISH_FRAGMENT = /* glsl */ `
  #include <common>
  #include <tonemapping_pars_fragment>
  uniform sampler2D uImage;
  uniform sampler2D uNoise;
  uniform float uAspect;
  uniform float uFrost;
  uniform float uStill;
  uniform float uNight;
  uniform float uTime;
  varying vec2 vUv;

  /** Feathered crystals growing in from the edges of the glass. */
  float frostAt(vec2 uv) {
    vec2 q = uv * vec2(uAspect, 1.0);
    vec2 bend = vec2(texture2D(uNoise, q * 0.7).r, texture2D(uNoise, q * 0.7 + 0.37).g) - 0.5;
    float fern = texture2D(uNoise, q * 0.9 + bend * 0.5).b * 0.6 + texture2D(uNoise, q * 2.6 + bend * 0.9).b * 0.4;
    vec2 inset = min(uv, 1.0 - uv) * vec2(uAspect, 1.0);
    float edge = 1.0 - smoothstep(0.0, 0.27, min(inset.x, inset.y) + 0.16 * smoothstep(0.0, 0.6, max(inset.x, inset.y)));
    return smoothstep(0.68, 1.5, edge * (0.45 + uFrost * 0.4) + fern * edge * 1.1) * uFrost;
  }

  void main() {
    float frost = uFrost > 0.01 ? frostAt(vUv) : 0.0;
    vec2 bent = vUv;
    if (frost > 0.002) bent += (vec2(texture2D(uNoise, vUv * 3.1).b, texture2D(uNoise, vUv * 3.1 + 0.5).b) - 0.5) * frost * 0.03;
    vec3 colour = texture2D(uImage, bent).rgb;
    colour = mix(colour, mix(vec3(0.5, 0.66, 0.84), vec3(0.17, 0.27, 0.46), uNight), frost * 0.55);

    colour = ACESFilmicToneMapping(colour);

    // Push shadows and neutrals towards blue but leave anything already warm alone.
    float luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    float warmth = smoothstep(0.0, 0.12, colour.r - colour.b);
    vec3 cold = mix(vec3(0.9, 0.99, 1.1), vec3(0.95, 1.0, 1.05), smoothstep(0.0, 0.8, luma));
    colour *= mix(cold, vec3(1.05, 1.0, 0.94), warmth);
    colour = mix(vec3(dot(colour, vec3(0.2126, 0.7152, 0.0722))), colour, 1.1);

    // Time stands still: colour drains to cold steel, except from whatever burns or glows.
    float vivid = max(colour.r, max(colour.g, colour.b)) - min(colour.r, min(colour.g, colour.b));
    float drained = uStill * mix(0.5, 0.12, smoothstep(0.18, 0.5, vivid));
    colour = mix(colour, dot(colour, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.8, 0.95, 1.13), drained);

    vec2 centred = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0);
    float vignette = smoothstep(0.35, 0.95, length(centred) * 1.15);
    colour *= mix(vec3(1.0), vec3(0.36, 0.45, 0.6), vignette * (0.8 + uStill * 0.2));

    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (rand(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  }
`;

/** What the camera is looking at, and how. */
interface Shot {
  target: Vec2;
  distance: number;
  /** 0 around the hold .. 1 in the deepest wilds. */
  wild: number;
  /** 0 while time runs .. 1 when it stands still. */
  stillness: number;
  overlay: boolean;
}

/** Bloom that is the usual sum while small but never more than a veil, so whatever burns there can still be seen through it. */
function tamed(bloom: UnrealBloomPass): UnrealBloomPass {
  const { compositeMaterial } = bloom, end = compositeMaterial.fragmentShader.lastIndexOf('}');
  compositeMaterial.fragmentShader = `${compositeMaterial.fragmentShader.slice(0, end)}
    float peak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)) / 0.55;
    gl_FragColor.rgb /= sqrt(1.0 + peak * peak);
  }`;
  return bloom;
}

/** Scene (multisampled HDR) -> air -> snowfall -> bloom -> finish. */
export class PostPipeline {
  private readonly scene: WebGLRenderTarget;
  private readonly air: WebGLRenderTarget;
  private readonly bloom = tamed(new UnrealBloomPass(new Vector2(256, 256), 0.42, 0.55, 0.95));
  private readonly airQuad: FullScreenQuad;
  private readonly finishQuad: FullScreenQuad;
  private readonly airUniforms;
  private readonly finishUniforms;

  constructor(private readonly renderer: WebGLRenderer, fields: Fields, lighting: Lighting, private readonly snowfall: Snowfall) {
    this.scene = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1, UnsignedIntType) });
    this.air = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.airUniforms = {
      uScene: { value: this.scene.texture }, uDepth: { value: this.scene.depthTexture },
      uUnproject: { value: new Matrix4() }, uEye: { value: new Vector3() }, uTarget: { value: new Vector2() },
      uDistance: { value: 1 }, uFog: { value: new Color() }, uOverlayOn: { value: 0 }, uSun: { value: new Vector3() },
      uGlowPosition: { value: lighting.glowPositions as Vector4[] }, uGlowColour: { value: lighting.glowColours },
    };
    this.finishUniforms = {
      uImage: { value: this.air.texture }, uAspect: { value: 1 }, uFrost: { value: 0 }, uStill: { value: 0 }, toneMappingExposure: { value: 1 },
      uNoise: fields.uniforms.uNoise, uNight: fields.uniforms.uNight, uTime: fields.uniforms.uTime,
    };
    const pass = (uniforms: Record<string, { value: unknown }>, fragmentShader: string) =>
      new FullScreenQuad(new ShaderMaterial({ uniforms, vertexShader: QUAD_VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
    this.airQuad = pass({ ...fields.uniforms, ...this.airUniforms }, AIR_FRAGMENT);
    this.finishQuad = pass(this.finishUniforms, FINISH_FRAGMENT);
  }

  /** Drawing-buffer pixels. */
  resize(width: number, height: number): void {
    this.scene.setSize(width, height);
    this.air.setSize(width, height);
    this.bloom.setSize(width, height);
    this.finishUniforms.uAspect.value = width / height;
    this.snowfall.setDepth(this.scene.depthTexture, width, height);
  }

  render(scene: Scene, weather: Scene, camera: PerspectiveCamera, mood: Mood, { target, distance, wild, stillness, overlay }: Shot, dt: number): void {
    const { renderer, airUniforms: air } = this;
    air.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    air.uEye.value.copy(camera.position);
    air.uTarget.value.set(target.x, target.z);
    air.uDistance.value = distance;
    air.uFog.value.copy(mood.fogColor);
    air.uSun.value.copy(mood.sunDirection);
    air.uOverlayOn.value += ((overlay ? 1 : 0) - air.uOverlayOn.value) * (1 - Math.exp(-dt * 10));
    // The lens clears a little for a close look.
    this.finishUniforms.uFrost.value = Math.max(mood.storm, wild * 0.45, mood.season.deep * 0.3 * (1 - mood.spring)) * MathUtils.lerp(0.5, 1, MathUtils.smoothstep(distance, 5, 15));
    this.finishUniforms.uStill.value = stillness;
    this.finishUniforms.toneMappingExposure.value = mood.exposure;
    this.bloom.strength = 0.42 + mood.night * 0.12 + mood.surge * 0.2;

    renderer.setRenderTarget(this.scene);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(this.air);
    this.airQuad.render(renderer);
    renderer.render(weather, camera);
    this.bloom.render(renderer, this.air, this.air, dt, false);
    renderer.setRenderTarget(null);
    this.finishQuad.render(renderer);
  }
}
