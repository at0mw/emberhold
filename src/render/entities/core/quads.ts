import {
  CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh,
  Float32BufferAttribute, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type Scene,
} from 'three';
import { uniforms } from './materials';

/**
 * A single-draw-call batch of instanced quads with premultiplied-alpha blending.
 * Fragment shaders write colour and coverage separately, so glows (coverage 0) and
 * smoke (coverage 1) can share one batch.
 */
export class QuadBatch {
  readonly mesh: Mesh;
  private buffer: InstancedInterleavedBuffer;
  private geometry = new InstancedBufferGeometry();
  private stride: number;
  private count = 0;

  constructor(scene: Scene, private capacity: number, layout: Record<string, number>, shader: { vertex: string; fragment: string },
    options: { depthTest?: boolean; renderOrder: number; offset?: number; solid?: boolean; uniforms?: Record<string, { value: unknown }> }) {
    this.stride = Object.values(layout).reduce((a, b) => a + b, 0);
    this.buffer = new InstancedInterleavedBuffer(new Float32Array(capacity * this.stride), this.stride);
    this.buffer.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    let offset = 0;
    let pars = '';
    for (const [name, size] of Object.entries(layout)) {
      this.geometry.setAttribute(name, new InterleavedBufferAttribute(this.buffer, size, offset));
      pars += `attribute ${size === 1 ? 'float' : `vec${size}`} ${name};\n`;
      offset += size;
    }
    const material = new ShaderMaterial({
      uniforms: { ...uniforms, ...options.uniforms }, vertexShader: pars + shader.vertex,
      fragmentShader: `uniform float uTime;\n${shader.fragment.replace('#output', '#include <tonemapping_fragment>\n#include <colorspace_fragment>')}`,
      transparent: true, side: DoubleSide, depthWrite: false, depthTest: options.depthTest ?? true,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      polygonOffset: options.offset !== undefined, polygonOffsetFactor: options.offset ?? 0, polygonOffsetUnits: (options.offset ?? 0) * 4,
    });
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = options.renderOrder;
    scene.add(this.mesh);
    if (!options.solid) return;
    // Leaves its depth behind last of all, so the air treats it as standing there and not on the ground far beyond.
    const depth = material.clone();
    depth.uniforms = material.uniforms;
    depth.fragmentShader = depth.fragmentShader.replace('#include <tonemapping_fragment>', 'if (gl_FragColor.a < 0.14) discard;');
    depth.depthWrite = true;
    depth.colorWrite = false;
    const mask = new Mesh(this.geometry, depth);
    mask.frustumCulled = false;
    mask.renderOrder = 7;
    scene.add(mask);
  }

  begin(): void { this.count = 0; }

  push(...values: number[]): void {
    if (this.count >= this.capacity) return;
    this.buffer.array.set(values, this.count++ * this.stride);
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * this.stride);
    this.buffer.needsUpdate = true;
  }
}
