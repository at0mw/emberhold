import {
  CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, MeshDepthMaterial, MeshStandardMaterial, ShaderMaterial, Vector2, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';

import { MAP_SIZE } from '../../../shared/config';

export type Surface = 'solid' | 'glass' | 'field' | 'ghost';

/** Shared animated uniforms. */
export const uniforms = { uTime: { value: 0 } };
/** The state of the land, filled in by the environment: see Fields. */
export const climate = { uThaw: { value: null as Texture | null }, uThawMix: { value: 1 }, uSeason: { value: new Vector2() } };

/**
 * Per-instance inputs, written by PartBatch:
 *   iState = frost 0..1, glow multiplier, warm firelight 0..1, white hit flash 0..1
 *   iTint  = rgb for tintable surfaces, world height above which the model is cut away
 *   iMelt  = 0 whole .. 1 melted away, from the top down
 */
const VERTEX_PARS = /* glsl */ `
attribute float glow;
attribute vec4 iState;
attribute vec4 iTint;
attribute float iMelt;
uniform sampler2D uThaw;
uniform float uThawMix;
varying float vThaw;
varying float vGlow;
varying float vMelt;
varying vec4 vState;
varying vec4 vTint;
varying vec3 vWPos;
varying vec3 vWNormal;
`;
const VERTEX_MAIN = /* glsl */ `
vGlow = glow; vMelt = iMelt; vState = iState; vTint = iTint;
vWPos = (instanceMatrix * vec4(position, 1.0)).xyz;
vWNormal = mat3(instanceMatrix) * normal;
vec2 thawed = texture2D(uThaw, instanceMatrix[3].xz / ${MAP_SIZE.toFixed(1)}).rg;
vThaw = mix(thawed.r, thawed.g, uThawMix);
`;
const MELT_GLSL = /* glsl */ `
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1,0)), f.x), mix(hash2(i + vec2(0,1)), hash2(i + 1.0), f.x), f.y);
}
/** How far a point is from melting: gone below 0. */
float solidity(vec3 p, float melt) {
  float fray = noise2(p.xz * 6.0 + p.y * 4.3) * 0.6 + noise2(p.xy * 15.0 + p.z * 13.0) * 0.4;
  return fray * 0.4 + 0.6 * (1.0 - clamp((p.y - 0.3) / 2.6, 0.0, 1.0)) - melt * 1.01;
}
`;
const FRAGMENT_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uSeason;
varying float vThaw;
varying float vMelt;
varying float vGlow;
varying vec4 vState;
varying vec4 vTint;
varying vec3 vWPos;
varying vec3 vWNormal;
${MELT_GLSL}`;
const FRAGMENT_COLOR = /* glsl */ `
if (vWPos.y > vTint.a) discard;
float solid = vMelt > 0.0 ? solidity(vWPos, vMelt) : 1.0;
if (solid < 0.0) discard;
vec3 wn = normalize(vWNormal);
float frost = vState.x;
// Only true lamps go dark when put out; things with a faint inner light just lose it.
float lit = step(0.3, vGlow);
if (vGlow < -0.5) diffuseColor.rgb *= vTint.rgb;
// Snow lying on things is told by its colour. Spring takes it off in patches and leaves moss and needles.
float bare = vThaw * 1.25;
if (bare > 0.02 && vGlow > -0.5 && vGlow < 0.05) {
  float least = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float snowy = smoothstep(0.42, 0.52, least) * step(diffuseColor.r, diffuseColor.b);
  float gone = smoothstep(-0.08, 0.08, bare * 1.15 - noise2(vWPos.xz * 2.6 + vWPos.y * 1.9) - 0.1);
  vec3 under = mix(vec3(0.075, 0.13, 0.035), vec3(0.06, 0.2, 0.09), smoothstep(0.25, 0.6, vWPos.y)) * (0.75 + 0.5 * noise2(vWPos.xz * 9.0 + vWPos.y * 7.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, under * (0.6 + least * 0.5), snowy * gone);
}
vec3 lamp = diffuseColor.rgb;
// Warm lamps redden as they die, like any coal.
if (lamp.r > lamp.b) lamp *= mix(vec3(1.0, 0.3, 0.12), vec3(1.0), smoothstep(0.05, 0.75, vState.y));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.08, 0.13), lit * (1.0 - min(vState.y, 1.0)));
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
diffuseColor.rgb = mix(diffuseColor.rgb, grey * vec3(0.7, 0.95, 1.25) + vec3(0.03, 0.06, 0.1), frost * 0.75);
float rime = wn.y * 0.9 + (noise2(vWPos.xz * 3.0 + vWPos.y * 2.0) - 0.5) * 0.9;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.84, 0.95), smoothstep(0.35, 0.75, rime) * max(frost, uSeason.y * 0.62 * (1.0 - smoothstep(0.02, 0.09, vState.z)) * (1.0 - vThaw)) * 0.85 * (1.0 - lit));
`;
const FRAGMENT_EMISSIVE = /* glsl */ `
totalEmissiveRadiance += lamp * max(vGlow, 0.0) * vState.y;
float low = 1.0 - smoothstep(0.0, 3.2, vWPos.y);
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.46, 0.16) * vState.z * (0.25 + 0.75 * low) * (1.0 - 0.6 * max(wn.y, 0.0));
totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.5, 1.35, 1.2), vState.w * 0.6);
totalEmissiveRadiance += vec3(1.6, 0.7, 0.2) * smoothstep(0.1, 0.0, vTint.a - vWPos.y);
totalEmissiveRadiance += vec3(2.2, 0.85, 0.2) * smoothstep(0.05, 0.0, solid);
`;

type Patch = (shader: WebGLProgramParametersWithUniforms) => void;

const patchSurface = (extra = ''): Patch => (shader) => {
  Object.assign(shader.uniforms, uniforms, climate);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_COLOR}`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENT_EMISSIVE}${extra}`);
};

function solid(): Material {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
  mat.onBeforeCompile = patchSurface();
  mat.customProgramCacheKey = () => 'ember-solid';
  return mat;
}

/** Warm greenhouse glass: clear face-on, glowing at grazing angles; opaque with rime when cold. */
function glass(): Material {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.1, transparent: true, depthWrite: false });
  mat.onBeforeCompile = patchSurface(/* glsl */ `
    float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0);
    float rimeCover = smoothstep(0.25, 0.7, noise2(vWPos.xz * 4.0 + vWPos.y * 3.0) + wn.y * 0.35);
    diffuseColor.a = mix(0.17 + rim * 0.5, 0.45 + 0.45 * rimeCover, frost);
    totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * vState.y * (0.03 + rim * 0.28);
  `);
  mat.customProgramCacheKey = () => 'ember-glass';
  return mat;
}

/** Placement hologram; colour comes from the tint. */
function ghost(): Material {
  const mat = new MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: true, roughness: 1 });
  mat.onBeforeCompile = patchSurface(/* glsl */ `
    float edge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.5);
    float scan = 0.85 + 0.15 * sin(vWPos.y * 24.0 - uTime * 5.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vTint.rgb, 0.65) * 0.7;
    totalEmissiveRadiance = vTint.rgb * (0.18 + edge * 0.7) * scan;
    diffuseColor.a = 0.6;
    // Drawn on paper: contour lines over a pale wash, its strength in the glow.
    if (frost > 0.5) {
      float line = abs(fract(vWPos.y * 4.0) - 0.5) * 2.0, wide = min(fwidth(vWPos.y) * 8.0, 1.0);
      float contour = smoothstep(0.86 - wide, 1.0, line) * (1.0 - wide * 0.7) * (1.0 - abs(wn.y));
      diffuseColor.rgb = vTint.rgb * 0.06;
      totalEmissiveRadiance = vTint.rgb * (0.1 + edge * 0.85 + contour * 0.3 + max(wn.y, 0.0) * 0.1) * vState.y;
      diffuseColor.a = clamp((0.16 + edge * 0.5 + contour * 0.22) * vState.y, 0.0, 0.8);
    }
  `);
  mat.customProgramCacheKey = () => 'ember-ghost';
  return mat;
}

/** Hard-light barrier panel on a plane spanning local x -0.5..0.5, y 0..1. */
function field(): Material {
  return new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: DoubleSide,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 iState; attribute vec4 iTint;
      varying vec2 vUv; varying vec3 vW; varying vec4 vState; varying vec4 vTint; varying float vAlong;
      void main() {
        vec4 w = instanceMatrix * vec4(position, 1.0);
        vUv = uv; vState = iState; vTint = iTint; vW = w.xyz;
        vec3 axis = normalize(instanceMatrix[0].xyz);
        vAlong = dot(w.xyz, axis);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv; varying vec3 vW; varying vec4 vState; varying vec4 vTint; varying float vAlong;
      float hexEdge(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
        vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
        return max(dot(q, s * 0.5), q.x) * 2.0;
      }
      void main() {
        if (vW.y > vTint.a) discard;
        float hex = smoothstep(0.82, 0.98, hexEdge(vec2(vAlong, vW.y) * 4.2));
        float border = smoothstep(0.84, 1.0, vUv.y) + smoothstep(0.12, 0.0, vUv.y);
        float sweep = pow(0.5 + 0.5 * sin(vAlong * 1.3 + vW.y * 2.0 - uTime * 2.2), 6.0);
        float flicker = 0.92 + 0.08 * sin(uTime * 23.0 + vAlong * 3.0);
        float power = (0.16 + hex * 0.42 + border * 0.75 + sweep * 0.22) * flicker * vState.y;
        // Struck: a ring runs out across the panel, and only the ring is bright.
        float hit = vState.w, from = length(vec2((vUv.x - 0.5) * 0.9, vUv.y - 0.5)), front = (0.75 - hit) * 1.05;
        float ripple = smoothstep(0.13, 0.0, abs(from - front)) * smoothstep(0.0, 0.25, hit);
        vec3 col = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.66, 0.25), border * 0.5 + ripple);
        gl_FragColor = vec4(col * (power * 1.15 + ripple * 0.85), min(0.85, power * 1.1 + 0.16 * vState.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createSurfaces(): Record<Surface, Material> {
  return { solid: solid(), glass: glass(), field: field(), ghost: ghost() };
}

/** Shadow material that respects the construction cut height and melting. */
export function createShadowMaterial(): Material {
  const mat = new MeshDepthMaterial();
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 iTint; attribute float iMelt; varying float vCut; varying vec4 vMelting;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMelting = vec4((instanceMatrix * vec4(position, 1.0)).xyz, iMelt); vCut = iTint.a - vMelting.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vCut; varying vec4 vMelting;\n${MELT_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vCut < 0.0 || (vMelting.w > 0.0 && solidity(vMelting.xyz, vMelting.w) < 0.0)) discard;');
  };
  return mat;
}
