import {
  BufferAttribute, BufferGeometry, ConeGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Path, Shape, ShapeGeometry, Vector2, Vector3, Vector4,
} from 'three';
import { BUILDINGS, MAP_SIZE } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { Burrow, GameState, Vec2 } from '../../shared/types';
import { CUT } from '../burrow-ground';
import { isExplored } from '../entities/climate';
import { FIELDS_GLSL, type Fields } from './fields';
import { fbm, smoothstep, valueNoise } from './noise';
import { Meadow } from './meadow';
import { Paving, PAVING_GLSL } from './paving';
import { SPRING_GLSL } from './spring';

const MARGIN = 96;
const EXTENT = MAP_SIZE + MARGIN * 2;
const CELL = 1.2;
const CELLS = Math.round(EXTENT / CELL);
/** The rim is cut into square chunks this many cells wide, so that only cliffs in view are drawn. */
const CHUNK = 40;
const SPIRES = 300;

const outside = (x: number, z: number) => {
  const half = MAP_SIZE / 2;
  return Math.hypot(Math.max(Math.abs(x - half) - half, 0), Math.max(Math.abs(z - half) - half, 0));
};

/** Flat (a hair below y = 0) inside the map, then drifts, then three tiers of broken cliff. */
function groundHeight(x: number, z: number): number {
  const d = outside(x, z);
  if (d <= 0) return -0.02;
  const warped = d + (fbm(x / 26, z / 26, 5, 4) - 0.5) * 30;
  const crag = 1 - Math.abs(valueNoise(x / 9, z / 9, 21) * 2 - 1);
  const drift = smoothstep(0, 12, d) * fbm(x / 11, z / 11, 9, 3) * 3;
  const foot = smoothstep(4, 14, d);
  const tiers =
    smoothstep(13, 18, warped) * (7 + 5 * fbm(x / 15, z / 15, 31, 2)) +
    smoothstep(27, 34, warped) * (9 + 9 * fbm(x / 19, z / 19, 37, 2)) +
    smoothstep(46, 58, warped) * (16 + 16 * fbm(x / 23, z / 23, 41, 2));
  const jagged = smoothstep(14, 40, warped) * crag * crag * 7;
  const shatter = smoothstep(12, 20, warped) * (valueNoise(x / 3.4, z / 3.4, 51) - 0.35) * 5.5;
  return -0.02 + drift + foot * (tiers + jagged + shatter);
}

/** Corners of the cut made for a burrow, or of the plug that closes it. */
const cut = ({ x, z }: Vec2, radius: number): Vector2[] =>
  Array.from({ length: 16 }, (_, i) => new Vector2(x + Math.cos((i / 8) * Math.PI) * radius, -z + Math.sin((i / 8) * Math.PI) * radius));

const flat = (shape: Shape, y: number): BufferGeometry => new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0).deleteAttribute('uv');

/** The rim in chunks. The map itself is flat: a single sheet, with real holes in it for the burrows. */
function buildGround(burrows: readonly Vec2[]): BufferGeometry[] {
  const N = CELLS + 3, heights = new Float32Array(N * N);
  // One extra cell all round, so that normals agree across every seam.
  const world = (i: number) => -MARGIN + (i - 1) * CELL;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) heights[z * N + x] = groundHeight(world(x), world(z));

  const lo = -CELL / 2, hi = MAP_SIZE + CELL / 2;
  const sheet = new Shape([new Vector2(lo, -hi), new Vector2(hi, -hi), new Vector2(hi, -lo), new Vector2(lo, -lo)]);
  sheet.holes = burrows.map((burrow) => new Path(cut(burrow, CUT)));
  // A hair lower than the rim, which overlaps it.
  const floor = flat(sheet, -0.022);
  const chunks: BufferGeometry[] = [floor];
  const first = Math.round(MARGIN / CELL / CHUNK), beyond = first + Math.round(MAP_SIZE / CELL / CHUNK);
  const across = CELLS / CHUNK, side = CHUNK + 1;
  const index: number[] = [];
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const i = z * side + x;
    index.push(i, i + side, i + 1, i + side, i + side + 1, i + 1);
  }
  const normal = new Vector3();
  for (let cz = 0; cz < across; cz++) for (let cx = 0; cx < across; cx++) {
    if (cx >= first && cx < beyond && cz >= first && cz < beyond) continue;
    const position = new Float32Array(side * side * 3), normals = new Float32Array(side * side * 3);
    for (let z = 0, i = 0; z < side; z++) for (let x = 0; x < side; x++, i += 3) {
      const gx = cx * CHUNK + x + 1, gz = cz * CHUNK + z + 1, at = gz * N + gx;
      position.set([world(gx), heights[at], world(gz)], i);
      normal.set(heights[at - 1] - heights[at + 1], 2 * CELL, heights[at - N] - heights[at + N]).normalize().toArray(normals, i);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setIndex(index);
    chunks.push(geometry);
  }
  return chunks;
}

/**
 * Cliffs between the camera and the hold sink out of the way, so the basin always has a far wall
 * and never a near one. Applied in world space after the vertex is placed.
 */
const SINK_GLSL = /* glsl */ `
  uniform vec2 uViewTarget;
  uniform vec2 uViewForward;
  float standing(vec2 p) { return smoothstep(-14.0, 16.0, dot(p - uViewTarget, uViewForward)); }
`;

const SURFACE_GLSL = /* glsl */ `
  uniform float uOverlay;
  uniform vec4 uGrid;
  uniform vec2 uGridAt;
  varying vec3 vWorld;
  varying vec3 vGroundNormal;

  /** Spring at the pixel, set once like wild: it changes too slowly to matter to the slope. */
  float spring;

  /** 1 = fresh snow, 0 = thawed ground. The edge follows the comfort line, frayed by noise. */
  float snowCover(vec2 p) {
    float fray = (texture2D(uNoise, p / 23.0).g - 0.5) * 24.0 + (texture2D(uNoise, p / 7.3).r - 0.5) * 34.0;
    float cover = 1.0 - smoothstep(-5.0, 13.0, uAmbient + heatAt(p) + fray);
    // The mild wears it thin: heath and old earth show through on the rises.
    if (uSeason.x > 0.01) cover -= uSeason.x * 0.85 * smoothstep(0.5, 0.66, texture2D(uNoise, p / 41.0).g * 0.62 + texture2D(uNoise, p / 9.0).r * 0.4) * cover;
    return cover * (1.0 - smoothstep(0.1, 0.42, spring));
  }

  float tread(vec2 p) {
    float raw = texture2D(uTrail, p / MAP).r * (1.0 - step(0.001, outsideMap(p)));
    // Deep winter fills in the paths almost as fast as they are trodden.
    return smoothstep(0.12, 0.75, raw + (texture2D(uNoise, p / 9.0).r - 0.5) * 0.5 * smoothstep(0.02, 0.2, raw)) * (1.0 - 0.35 * uSeason.y);
  }

  /** How deep in the wilds the pixel is, set once before relief is called. */
  float wild;

  /** Tile lines for planning, as wide as a pixel at least; where tiles shrink to a few pixels they even out and vanish. */
  float gridAt(vec2 p) {
    vec2 size = max(fwidth(p), vec2(1e-4)), width = max(vec2(0.03), size * 1.1);
    vec2 from = abs(fract(p - 0.5) - 0.5);
    vec2 line = (1.0 - smoothstep(width * 0.5 - size * 0.5, width * 0.5 + size * 0.7, from)) * min(vec2(1.0), 0.03 / width + 0.35);
    line *= smoothstep(0.35, 0.1, max(size.x, size.y));
    float near = exp(-pow(distance(p, uGridAt) / 5.5, 2.0));
    float reach = smoothstep(uGrid.y, uGrid.y * 0.35, distance(p, uGrid.zw));
    return max(line.x, line.y) * reach * (0.5 + near * 0.9) * uGrid.x * smoothstep(1.0, 3.5, knownAt(p));
  }

  /** Relief that exists only as shading: dunes, wind-carved ridges and grain, buried or melted by context. */
  float relief(vec2 p) {
    vec2 w = toWind(p);
    float dunes = texture2D(uNoise, p / 71.0).r * 2.6;
    float ridges = texture2D(uNoise, w * vec2(1.0 / 58.0, 1.0 / 17.0)).b * 0.62;
    float ripples = texture2D(uNoise, w * vec2(1.0 / 21.0, 1.0 / 5.0)).g * 0.13;
    float snow = snowCover(p);
    float pressed = tread(p);
    float mud = texture2D(uNoise, p / 8.0).r * 0.7 + texture2D(uNoise, p / 2.6).a * 0.16;
    return mix(mud, dunes * (1.0 + 0.3 * uSeason.y) + (ridges * (1.0 + wild * 0.9 + uSeason.y * 1.1) + ripples) * (1.0 - pressed * 0.8) + 0.55, snow) - pressed * 0.22 * snow;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  /** Individual ice crystals that flash as the view moves across them. */
  float glitter(vec2 p, vec3 view) {
    vec2 cell = floor(p * 14.0);
    float size = fwidth(p.x * 14.0) + fwidth(p.y * 14.0);
    float seed = hash21(cell);
    float facing = fract(seed * 91.7 + dot(view, vec3(7.0, 5.0, 9.0)) + uTime * 0.02);
    float dotShape = smoothstep(0.42, 0.1, length(fract(p * 14.0) - 0.5));
    return step(0.965, seed) * smoothstep(0.86, 1.0, facing) * dotShape * smoothstep(1.6, 0.5, size);
  }

  vec3 overlayColour(vec2 p, vec3 base) {
    float heat = heatAt(p);
    float temperature = uAmbient + heat;
    float luma = dot(base, vec3(0.3, 0.5, 0.2));
    vec3 cold = mix(vec3(0.012, 0.045, 0.16), vec3(0.03, 0.2, 0.42), smoothstep(-40.0, 0.0, temperature));
    vec3 warm = mix(vec3(0.42, 0.13, 0.02), vec3(0.85, 0.42, 0.06), smoothstep(0.0, 40.0, temperature));
    vec3 tint = mix(cold, warm, smoothstep(-0.6, 0.6, temperature)) * (0.65 + luma * 0.6);
    float width = max(fwidth(temperature), 0.001);
    float bands = abs(fract(temperature / 10.0 - 0.5) - 0.5) * 10.0 / width;
    tint *= 1.0 + 0.25 * (1.0 - smoothstep(0.6, 1.6, bands)) * step(0.5, heat);
    float line = 1.0 - smoothstep(1.4, 2.8, abs(temperature) / width);
    return mix(tint, vec3(0.95, 0.82, 0.55), line * step(0.5, heat));
  }
`;

const SHADE_GLSL = /* glsl */ `
  vec2 p = vWorld.xz;
  float away = outsideMap(p);
  spring = springAt(p);
  float cover = snowCover(p);
  float pressed = tread(p);
  wild = wildAt(p) * (1.0 - smoothstep(0.0, 0.3, spring));
  const float E = 0.11;
  float h0 = relief(p);
  vec2 slope = vec2(relief(p + vec2(E, 0.0)) - h0, relief(p + vec2(0.0, E)) - h0) / E;

  // Beyond the rim the ground turns to hard planes of ice, with snow only where it can lie.
  vec3 facet = normalize(cross(dFdy(vWorld), dFdx(vWorld)));
  facet *= sign(facet.y + 1e-4);
  vec3 coarse = normalize(mix(vGroundNormal, facet, 0.95 * smoothstep(3.0, 9.0, away)));
  float cliff = smoothstep(0.8, 0.74, coarse.y + (texture2D(uNoise, p / 17.0).r - 0.5) * 0.2) * smoothstep(2.0, 8.0, away);
  vec2 wall = vec2(abs(coarse.x) > abs(coarse.z) ? p.y : p.x, vWorld.y * 0.8);
  float strata = texture2D(uNoise, wall / 26.0).b * 0.7 + texture2D(uNoise, wall / 8.0).a * 0.4;
  float grain = texture2D(uNoise, p / 7.0).a;
  float grit = texture2D(uNoise, p / 1.7).a;

  float puddle = smoothstep(0.47, 0.36, texture2D(uNoise, p / 13.0).g + grain * 0.05) * smoothstep(0.35, 0.0, cover);
  float stream = spring > 0.1 && away <= 0.0 ? streamAt(p, spring) : 0.0;
  puddle = max(puddle * (1.0 - 0.75 * smoothstep(0.6, 0.9, spring)), stream);
  slope *= 1.0 - puddle * 0.94;
  // Out in the wilds the wind scours the snow down to old blue ice, split by pale cracks.
  float bare = texture2D(uNoise, toWind(p) * vec2(1.0 / 47.0, 1.0 / 21.0)).b * 0.6 + texture2D(uNoise, p / 19.0).g * 0.55;
  float scour = smoothstep(0.74 - wild * 0.22, 0.86 - wild * 0.2, bare) * smoothstep(0.08, 0.6, wild) * (1.0 - cliff);
  slope *= 1.0 - scour * 0.86;
  vec3 groundNormal = normalize(coarse + vec3(-slope.x, 0.0, -slope.y) * mix(0.85, 0.0, cliff));

  vec3 snow = mix(vec3(0.5, 0.6, 0.74), vec3(0.8, 0.86, 0.92), smoothstep(0.9, 2.6, h0));
  vec3 slush = mix(vec3(0.2, 0.225, 0.26), vec3(0.42, 0.46, 0.52), grain);
  vec3 earth = mix(vec3(0.085, 0.056, 0.04), vec3(0.2, 0.135, 0.09), grain * 0.7 + texture2D(uNoise, p / 4.0).r * 0.4);
  earth *= 0.55 + grit * 0.9;
  slush *= 0.8 + grit * 0.4;
  float rim = smoothstep(0.02, 0.45, cover) * smoothstep(0.98, 0.5, cover);
  vec3 ground = mix(earth, slush, smoothstep(0.02, 0.4, cover));
  ground = mix(ground, snow, smoothstep(0.35, 0.8, cover));
  ground = mix(ground, slush * 0.95, pressed * 0.8 * smoothstep(0.2, 0.7, cover));
  // Frost stands in the snow where the deep winter meets the last of the warmth.
  ground *= mix(vec3(1.0), vec3(1.1, 1.0, 0.86), uSeason.x * cover);
  ground = mix(ground, ground * vec3(0.86, 0.97, 1.12) + vec3(0.0, 0.012, 0.03), uSeason.y * cover);
  ground = mix(ground, vec3(0.62, 0.78, 0.92) * (0.7 + grit * 0.5), uSeason.y * rim * 0.75);
  float green = 0.0, bloom = 0.0;
  if (spring > 0.1) {
    ground *= 1.0 - 0.3 * smoothstep(0.1, 0.3, spring) * smoothstep(0.62, 0.4, spring);
    green = smoothstep(0.36, 0.7, spring + (grain - 0.5) * 0.32) * (1.0 - pressed * 0.82) * (1.0 - cliff);
    vec3 sward = turf(p) * (0.62 + grit * 0.75);
    // Flowers as specks of their own while they are big enough, and as a blush over the meadow from afar.
    vec2 cell = p * 3.4;
    float speck = fwidth(cell.x) + fwidth(cell.y), seed = hash21(floor(cell) + 3.0);
    bloom = bloomAt(p) * smoothstep(0.7, 0.95, spring) * green;
    float head = step(1.0 - bloom * 0.5, seed) * smoothstep(0.26 + speck * 0.4, 0.12, length(fract(cell) - 0.5 + (vec2(fract(seed * 31.0), fract(seed * 57.0)) - 0.5) * 0.4));
    sward = mix(sward, petal(p, seed), max(head * smoothstep(1.5, 0.6, speck), bloom * 0.2 * smoothstep(0.5, 1.4, speck)));
    ground = mix(ground, sward, green);
  }
  ground = mix(ground, mix(earth * 0.55, vec3(0.05, 0.09, 0.105), stream), puddle);
  vec3 ice = mix(vec3(0.035, 0.055, 0.085), vec3(0.2, 0.28, 0.36), strata * strata);
  ground = mix(ground, ice, cliff);
  ground *= mix(vec3(1.0), vec3(0.66, 0.82, 1.03), wild * 0.85 * cover);
  float crack = smoothstep(0.8, 0.97, texture2D(uNoise, p / 23.0).b) + smoothstep(0.86, 1.0, texture2D(uNoise, p / 9.0 + 0.4).b) * 0.6;
  vec3 glaze = mix(vec3(0.045, 0.12, 0.2), vec3(0.13, 0.29, 0.4), texture2D(uNoise, p / 31.0).r) + vec3(0.32, 0.42, 0.48) * min(crack, 1.0) * 0.6;
  ground = mix(ground, glaze, scour * 0.92);

  float px = max(length(dFdx(p)), length(dFdy(p)));
  Paved paving = pave(p, px, uAmbient + heatAt(p) + spring * 45.0, pressed);
  ground = mix(ground * (1.0 - paving.shade), paving.colour, paving.solid);
  groundNormal = normalize(mix(groundNormal, vec3(paving.lean.x, 1.0, paving.lean.y), paving.solid));
  diffuseColor.rgb = ground;

  float surfaceRoughness = mix(0.62, 0.92, smoothstep(0.2, 0.9, cover));
  surfaceRoughness = mix(surfaceRoughness, 0.42, max(rim * 0.8, pressed * 0.5 * cover));
  surfaceRoughness = mix(surfaceRoughness, 0.94, green);
  surfaceRoughness = mix(surfaceRoughness, 0.1, puddle);
  surfaceRoughness = mix(surfaceRoughness, 0.45, cliff);
  surfaceRoughness = mix(surfaceRoughness, 0.16, scour * 0.85);
  surfaceRoughness = mix(surfaceRoughness, paving.roughness, paving.solid);
`;

/** The snowfield, the basin walls and the ice spires around the rim. */
export class Terrain {
  readonly object = new Group();
  private readonly view = { uViewTarget: { value: new Vector2() }, uViewForward: { value: new Vector2(0, -1) } };
  /** `uGrid` is strength, reach, and the point it is centred on. */
  private readonly overlay = { uOverlay: { value: 0 }, uGrid: { value: new Vector4() }, uGridAt: { value: new Vector2() } };
  private readonly paving = new Paving();
  private readonly meadow: Meadow;

  /** Unbroken snow over the burrows nobody has seen yet, and packed snow in those brought down. */
  private readonly plugs: { at: Burrow; mesh: Mesh }[];

  constructor(fields: Fields, burrows: readonly Burrow[]) {
    const material = this.groundMaterial(fields);
    const lay = (geometry: BufferGeometry): Mesh => {
      const ground = new Mesh(geometry, material);
      ground.receiveShadow = true;
      ground.name = 'terrain';
      this.object.add(ground);
      return ground;
    };
    buildGround(burrows).forEach(lay);
    this.plugs = burrows.map(({ x, z }, i) => ({ at: burrows[i], mesh: lay(flat(new Shape(cut({ x, z }, CUT + 0.05)), -0.024)) }));
    this.meadow = new Meadow(fields, this.paving.uniforms);
    this.object.add(this.buildSpires(), this.meadow.mesh);
  }

  /** `dt` is real time; `worldDt` stands still with the simulation. */
  update(state: Readonly<GameState>, session: Session, target: Vec2, distance: number, forward: Vec2, dt: number, worldDt: number): void {
    this.paving.update(state, worldDt);
    this.meadow.update(target, distance);
    for (const { at, mesh } of this.plugs) mesh.visible = (state.burrows.get(at.id)?.closed ?? 0) > 0 || !isExplored(state, at.x, at.z);
    this.view.uViewTarget.value.set(target.x, target.z);
    this.view.uViewForward.value.set(forward.x, forward.z);
    const { uOverlay, uGrid, uGridAt } = this.overlay, blend = 1 - Math.exp(-dt * 10);
    uOverlay.value += ((session.heatOverlay ? 1 : 0) - uOverlay.value) * blend;

    const { placing, paving, planning } = session;
    const strength = (planning ? 0.62 : placing || paving ? 0.2 : 0) * (1.15 - 0.5 * smoothstep(30, 88, distance));
    const grid = uGrid.value;
    grid.set(grid.x + (strength - grid.x) * blend, 12 + distance * 0.95, target.x, target.z);
    const under = (placing ?? paving)?.tiles.at(-1);
    const half = placing ? BUILDINGS[placing.kind].size / 2 : 0.5;
    if (under) uGridAt.value.set(under.tx + half, under.ty + half);
    else uGridAt.value.set(-1000, -1000);
  }

  private groundMaterial(fields: Fields): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ metalness: 0 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, fields.uniforms, this.view, this.overlay, this.paving.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${SINK_GLSL}\nvarying vec3 vWorld;\nvarying vec3 vGroundNormal;`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = position;
          float upright = standing(position.xz);
          transformed.y = min(transformed.y, 0.0) + max(transformed.y, 0.0) * mix(0.03, 1.0, upright);
          vWorld = transformed;
          vGroundNormal = normalize(mix(vec3(0.0, 1.0, 0.0), normal, upright));`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FIELDS_GLSL}\n${SPRING_GLSL}\n${PAVING_GLSL}\n${SURFACE_GLSL}`)
        .replace('#include <map_fragment>', SHADE_GLSL)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surfaceRoughness;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * groundNormal);')
        .replace('#include <opaque_fragment>', /* glsl */ `
          // Snow must never bloom, however close the lamp: only fire and crystals may.
          float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
          outgoingLight *= peak > 0.55 ? (0.55 + 0.35 * (1.0 - exp(-(peak - 0.55) / 0.35))) / peak : 1.0;
          vec3 toCamera = normalize(cameraPosition - vWorld);
          float litness = dot(outgoingLight, vec3(0.33));
          outgoingLight += vec3(0.8, 0.92, 1.0) * glitter(p, toCamera) * smoothstep(0.7, 1.0, cover) * (1.0 - pressed) * (1.0 - paving.solid) * (0.15 + litness * 2.2) * (1.0 + uSeason.y * 1.4);
          if (stream > 0.01) {
            // Glints running downstream.
            float run = texture2D(uNoise, p / 5.0 + vec2(uTime * 0.05, uTime * 0.09)).b * texture2D(uNoise, p / 3.1 - vec2(uTime * 0.07, uTime * 0.02)).a;
            outgoingLight += vec3(0.55, 0.72, 0.85) * smoothstep(0.3, 0.55, run) * stream * (1.0 - paving.solid) * (0.08 + litness * 1.6);
          }
          outgoingLight += paving.glow;
          outgoingLight = mix(outgoingLight, overlayColour(p, outgoingLight), uOverlay * (1.0 - smoothstep(0.0, 2.0, away)) * 0.92);
          if (uGrid.x > 0.004) outgoingLight = mix(outgoingLight, vec3(0.5, 0.78, 1.0) * (0.55 + 0.25 * litness), min(gridAt(p), 1.0));
          #include <opaque_fragment>`);
    };
    return material;
  }

  private buildSpires(): InstancedMesh {
    const shard = new ConeGeometry(1, 1, 5, 3);
    const position = shard.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) + 0.5;
      const kink = valueNoise(position.getX(i) * 2 + 9, position.getZ(i) * 2 + y * 5, 3) - 0.5;
      position.setXYZ(i, position.getX(i) * (1 + kink * 0.6) + kink * 0.25 * y, y, position.getZ(i) * (1 - kink * 0.5));
    }
    const material = new MeshStandardMaterial({ color: 0x4c6478, roughness: 0.38, metalness: 0, flatShading: true });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.view);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${SINK_GLSL}`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = position;
          transformed.y *= standing(instanceMatrix[3].xz);`);
    };
    const mesh = new InstancedMesh(shard, material, SPIRES);
    const placer = new Object3D();
    const half = MAP_SIZE / 2;
    for (let i = 0; i < SPIRES; i++) {
      // Clusters of a few shards leaning together.
      const cluster = Math.floor(i / 5);
      const angle = (cluster / (SPIRES / 5)) * Math.PI * 2 + valueNoise(cluster * 3.7, 1, 8) * 0.25;
      const edge = half / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
      const radius = edge + 9 + valueNoise(cluster * 5.3, 4, 8) * 16;
      const scatter = i % 5;
      const x = half + Math.cos(angle) * radius + (valueNoise(i * 7.1, 2, 8) - 0.5) * 7 * Math.min(1, scatter);
      const z = half + Math.sin(angle) * radius + (valueNoise(i * 7.1, 9, 8) - 0.5) * 7 * Math.min(1, scatter);
      const height = (scatter === 0 ? 9 : 3) + valueNoise(i * 2.3, 6, 8) * 6;
      placer.position.set(x, groundHeight(x, z) - 1, z);
      placer.rotation.set((valueNoise(i * 1.9, 3, 8) - 0.5) * 0.8, i * 2.4, (valueNoise(i * 1.3, 5, 8) - 0.5) * 0.8);
      placer.scale.set(height * 0.2, height, height * 0.2);
      placer.updateMatrix();
      mesh.setMatrixAt(i, placer.matrix);
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}
