import { Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Vector3, type IUniform } from 'three';
import type { Vec2 } from '../../shared/types';
import { FIELDS_GLSL, type Fields } from './fields';
import { SPRING_GLSL } from './spring';

/** Side of the square of meadow around the subject, in tiles; tufts wrap round as it moves. */
const BOX = 46;
const COUNT = 15000;
/** From further away than this the ground's own colours say it all. */
const FAR = 52;

/** Grass and flowers standing on thawed ground. Where they grow is decided on the GPU, so spreading costs nothing here. */
export class Meadow {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshStandardMaterial>;
  /** x, z of the subject and how much grass is shown at this distance. */
  private readonly uMeadow = { value: new Vector3() };

  constructor(private readonly fields: Fields, paving: Record<string, IUniform>) {
    const geometry = tuft();
    geometry.setAttribute('aSpot', new InstancedBufferAttribute(new Float32Array(COUNT * 4).map(() => Math.random()), 4));
    const material = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, fields.uniforms, paving, { uMeadow: this.uMeadow });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${FIELDS_GLSL}\n${SPRING_GLSL}\nuniform sampler2D uPaved;\nuniform vec3 uMeadow;\nattribute float aHead;\nattribute vec4 aSpot;\nvarying vec3 vTuft;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(position.x * 0.6, 1.0, position.z * 0.6));')
        .replace('#include <begin_vertex>', /* glsl */ `
          vec2 local = mod(aSpot.xy * ${BOX.toFixed(1)} - uMeadow.xy, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
          vec2 root = uMeadow.xy + local;
          vec3 transformed = vec3(root.x, -1.0, root.y);
          vTuft = vec3(0.0);
          float grown = smoothstep(0.55, 0.95, springAt(root));
          if (grown > 0.01) {
            float drift = bloomAt(root), flower = step(1.0 - drift * 0.62, aSpot.z) * step(0.86, grown);
            grown *= 1.0 - smoothstep(0.25, 0.8, texture2D(uTrail, root / MAP).r);
            grown *= 1.0 - step(0.5, texelFetch(uPaved, ivec2(clamp(root, 0.0, MAP - 1.0)), 0).r);
            grown *= (1.0 - streamAt(root, 0.9)) * smoothstep(0.5, 2.0, knownAt(root));
            grown *= smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 2 - 7).toFixed(1)}, length(local)) * uMeadow.z;
            float a = aSpot.w * 6.283, size = grown * (0.55 + 0.75 * fract(aSpot.w * 7.0)) * (0.8 + 0.5 * texture2D(uNoise, root / 13.0).r);
            // Heads only on flowers; everything else folds into the stalk.
            vec3 q = position;
            q = mix(q, vec3(0.0, 0.18, 0.0), aHead * (1.0 - flower));
            q.y *= 1.0 + flower * 0.35;
            q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz * size;
            float gust = texture2D(uNoise, (root - WIND * uWindTravel * 0.5) / 23.0).r - 0.45;
            q.xz += WIND * (gust * 0.34 + 0.05 * sin(uTime * 2.6 + root.x * 1.7 + root.y)) * q.y * (1.0 + uStorm * 1.5);
            transformed = vec3(root.x + q.x, q.y * size - 0.01, root.y + q.z);
            vec3 blade = turf(root) * (1.15 + 2.2 * position.y) * (0.8 + 0.4 * aSpot.z);
            vTuft = mix(blade, petal(root, aSpot.w) * 0.95, aHead * flower);
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTuft;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = vTuft;')
        // Lit from both sides alike: blades are too thin to have a dark one.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    this.mesh = new Mesh(geometry, material);
    this.mesh.material.side = 2;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'meadow';
    this.mesh.visible = false;
  }

  update(target: Vec2, distance: number): void {
    const { mesh, fields } = this;
    mesh.visible = fields.thaw.any && distance < FAR && this.near(target);
    if (!mesh.visible) return;
    const close = Math.min(1, (FAR - distance) / 12);
    this.uMeadow.value.set(target.x, target.z, close);
    // Near the lens every blade counts; at the usual height half of them look the same.
    mesh.geometry.instanceCount = Math.round(COUNT * (distance < 26 ? 1 : 0.5));
  }

  private near({ x, z }: Vec2): boolean {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (this.fields.thaw.at(x + i * 11, z + j * 11) > 0.4) return true;
    return false;
  }
}

/** Five blades fanning out and a small flower head. */
function tuft(): InstancedBufferGeometry {
  const at: number[] = [], head: number[] = [];
  const tri = (isHead: number, ...v: number[]) => { at.push(...v); head.push(isHead, isHead, isHead); };
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, c = Math.cos(a), s = Math.sin(a), w = 0.022, h = 0.15 + (i % 3) * 0.045, out = 0.09 + (i % 2) * 0.05;
    tri(0, c * 0.03 - s * w, 0, s * 0.03 + c * w, c * 0.03 + s * w, 0, s * 0.03 - c * w, c * out, h, s * out);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.571, b = a + 1.571, r = 0.055;
    tri(1, 0, 0.235, 0, Math.cos(a) * r, 0.2, Math.sin(a) * r, Math.cos(b) * r, 0.2, Math.sin(b) * r);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aHead', new Float32BufferAttribute(head, 1));
  g.instanceCount = COUNT;
  return g;
}
