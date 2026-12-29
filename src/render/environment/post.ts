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
  varying vec2 vUv;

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

  void main() {
    vec3 colour = texture2D(uScene, vUv).rgb;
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

    // Distance is measured from the subject, not the lens, so zooming out never hides the hold.
    float away = distance(world.xz, uTarget);
    float clear = mix(50.0, 25.0, uStorm) + max(uDistance - 30.0, 0.0) * mix(0.75, 0.55, uStorm);
    float fog = 1.0 - exp(-pow(away / clear, 2.4));
    fog = max(fog, mix(0.06, 0.34, uStorm) * (1.0 - shelter * 0.75));
    fog = max(fog, smoothstep(10.0, 70.0, outsideMap(world.xz)) * 0.8);
    float mist = exp(-max(world.y, 0.0) / 5.0) * smoothstep(0.0, 18.0, outsideMap(world.xz)) * 0.45;
    fog = clamp(fog + mist * (1.0 - fog), 0.0, 1.0);

    // Two veils at different heights slide past one another as the camera moves.
    vec2 lowVeil = world.xz - dir.xz / min(dir.y, -0.05) * -max(1.2 - world.y, 0.0);
    vec2 highVeil = world.xz - dir.xz / min(dir.y, -0.05) * -max(5.0 - world.y, 0.0);
    float drift = spindrift(lowVeil, 1.0, 0.9) * mix(0.34, 0.75, uStorm) + spindrift(highVeil, 0.62, 1.25) * mix(0.1, 0.6, uStorm);
    drift *= (1.0 - shelter * 0.8) * (1.0 - uOverlayOn * 0.7);

    vec3 air = uFog * (0.92 + 0.16 * texture2D(uNoise, world.xz / 130.0 - WIND * uWindTravel * 0.004).r);
    colour = mix(colour, air, fog);
    colour = mix(colour, uFog * mix(1.6, 1.45, uStorm) + 0.014, clamp(drift, 0.0, 0.85));

    float haze = mix(0.0022, 0.0055, uStorm) * mix(0.45, 1.0, uNight) * (1.0 + uSurge * 0.5);
    vec3 halo = vec3(0.0);
    for (int i = 0; i < ${GLOW_COUNT}; i++) halo += uGlowColour[i] * scatter(uEye, dir, len, uGlowPosition[i].xyz);
    colour += halo * haze * (1.0 - uOverlayOn * 0.7);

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

    vec2 centred = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0);
    float vignette = smoothstep(0.35, 0.95, length(centred) * 1.15);
    colour *= mix(vec3(1.0), vec3(0.36, 0.45, 0.6), vignette * 0.8);

    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (rand(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  }
`;

/** Scene (multisampled HDR) -> air -> snowfall -> bloom -> finish. */
export class PostPipeline {
  private readonly scene: WebGLRenderTarget;
  private readonly air: WebGLRenderTarget;
  private readonly bloom = new UnrealBloomPass(new Vector2(256, 256), 0.42, 0.55, 0.95);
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
      uDistance: { value: 1 }, uFog: { value: new Color() }, uOverlayOn: { value: 0 },
      uGlowPosition: { value: lighting.glowPositions as Vector4[] }, uGlowColour: { value: lighting.glowColours },
    };
    this.finishUniforms = {
      uImage: { value: this.air.texture }, uAspect: { value: 1 }, uFrost: { value: 0 }, toneMappingExposure: { value: 1 },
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

  render(scene: Scene, weather: Scene, camera: PerspectiveCamera, mood: Mood, target: Vec2, distance: number, overlay: boolean, dt: number): void {
    const { renderer, airUniforms: air } = this;
    air.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    air.uEye.value.copy(camera.position);
    air.uTarget.value.set(target.x, target.z);
    air.uDistance.value = distance;
    air.uFog.value.copy(mood.fogColor);
    air.uOverlayOn.value += ((overlay ? 1 : 0) - air.uOverlayOn.value) * (1 - Math.exp(-dt * 10));
    // The lens clears a little for a close look.
    this.finishUniforms.uFrost.value = mood.storm * MathUtils.lerp(0.5, 1, MathUtils.smoothstep(distance, 5, 15));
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
