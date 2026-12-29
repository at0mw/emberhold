import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, type BufferGeometry, type Material, type Scene } from 'three';
import { createShadowMaterial, createSurfaces, type Surface } from './materials';

/** Cut height meaning "draw everything". */
export const UNCUT = 1e4;

/** Per-instance appearance. */
export interface Look {
  frost: number; glow: number; warm: number; flash: number;
  r: number; g: number; b: number;
  cut: number;
  /** 0 whole .. 1 melted away. */
  melt: number;
}
export const defaultLook = (): Look => ({ frost: 0, glow: 1, warm: 0, flash: 0, r: 1, g: 1, b: 1, cut: UNCUT, melt: 0 });

export interface Part { geometry: BufferGeometry; surface: Surface; /** Small, or lost in the shadow of what it hangs on: casts none of its own. */ shadeless?: boolean }

interface Slot { mesh: InstancedMesh; state: InstancedBufferAttribute; tint: InstancedBufferAttribute; melt: InstancedBufferAttribute; count: number }

/**
 * Immediate-mode instancing. Every frame, models push rigid parts by name; each distinct
 * part becomes one InstancedMesh. Entities own no GPU resources, so spawning and
 * removing them allocates nothing, and draw calls scale with part types, not entities.
 */
export class PartBatch {
  private parts = new Map<string, Part>();
  private slots = new Map<string, Slot>();
  private surfaces = createSurfaces();
  private shadow: Material = createShadowMaterial();

  constructor(private scene: Scene) {}

  register(parts: Record<string, Part>): void {
    for (const [key, part] of Object.entries(parts)) this.parts.set(key, part);
  }

  begin(): void {
    for (const slot of this.slots.values()) slot.count = 0;
  }

  push(key: string, matrix: Matrix4, look: Look, ghost: boolean): void {
    if (look.melt >= 0.995) return;
    const slotKey = ghost ? `ghost:${key}` : key;
    let slot = this.slots.get(slotKey);
    if (!slot || slot.count === slot.mesh.instanceMatrix.count) slot = this.grow(slotKey, key, ghost, slot);
    const i = slot.count++;
    matrix.toArray(slot.mesh.instanceMatrix.array as Float32Array, i * 16);
    slot.state.setXYZW(i, look.frost, look.glow, look.warm, look.flash);
    slot.tint.setXYZW(i, look.r, look.g, look.b, look.cut);
    slot.melt.setX(i, look.melt);
  }

  end(): void {
    for (const { mesh, state, tint, melt, count } of this.slots.values()) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) continue;
      for (const [attr, size] of [[mesh.instanceMatrix, 16], [state, 4], [tint, 4], [melt, 1]] as const) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count * size);
        attr.needsUpdate = true;
      }
    }
  }

  private grow(slotKey: string, key: string, ghost: boolean, old?: Slot): Slot {
    const part = this.parts.get(key);
    if (!part) throw new Error(`Unknown part "${key}"`);
    const capacity = old ? old.mesh.instanceMatrix.count * 2 : 16;
    // Clone shares nothing on the GPU, but instance attributes must be per slot.
    const geometry = part.geometry.clone();
    const state = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    const tint = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    const melt = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
    geometry.setAttribute('iMelt', melt);
    geometry.setAttribute('iState', state);
    geometry.setAttribute('iTint', tint);
    const surface = ghost && part.surface !== 'field' ? 'ghost' : part.surface;
    const mesh = new InstancedMesh(geometry, this.surfaces[surface], capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = slotKey;
    if (surface === 'solid') {
      mesh.receiveShadow = true;
      mesh.castShadow = !part.shadeless;
      mesh.customDepthMaterial = this.shadow;
    } else {
      mesh.renderOrder = surface === 'ghost' ? 4 : 2;
    }
    const slot: Slot = { mesh, state, tint, melt, count: old?.count ?? 0 };
    if (old) {
      (mesh.instanceMatrix.array as Float32Array).set(old.mesh.instanceMatrix.array);
      state.array.set(old.state.array);
      tint.array.set(old.tint.array);
      melt.array.set(old.melt.array);
      this.scene.remove(old.mesh);
      old.mesh.geometry.dispose();
      old.mesh.dispose();
    }
    this.scene.add(mesh);
    this.slots.set(slotKey, slot);
    return slot;
  }
}

/** Matrix-stack cursor that models draw with, in the style of a turtle. */
export class Pen {
  look = defaultLook();
  ghost = false;
  private m = new Matrix4();
  private stack: Matrix4[] = [];
  private depth = 0;
  private t = new Matrix4();

  constructor(private batch: PartBatch) {}

  /** Start a new entity at a ground position. */
  start(x: number, z: number, heading = 0, scale = 1): this {
    this.depth = 0;
    this.m.makeRotationY(heading).setPosition(x, 0, z);
    if (scale !== 1) this.scale(scale);
    return this;
  }
  save(): this {
    (this.stack[this.depth] ??= new Matrix4()).copy(this.m);
    this.depth++;
    return this;
  }
  restore(): this { this.m.copy(this.stack[--this.depth]); return this; }
  move(x: number, y: number, z: number): this { this.m.multiply(this.t.makeTranslation(x, y, z)); return this; }
  rotX(a: number): this { this.m.multiply(this.t.makeRotationX(a)); return this; }
  rotY(a: number): this { this.m.multiply(this.t.makeRotationY(a)); return this; }
  rotZ(a: number): this { this.m.multiply(this.t.makeRotationZ(a)); return this; }
  scale(x: number, y = x, z = x): this { this.m.multiply(this.t.makeScale(x, y, z)); return this; }
  tint(c: readonly [number, number, number]): this { [this.look.r, this.look.g, this.look.b] = c; return this; }
  draw(key: string): this { this.batch.push(key, this.m, this.look, this.ghost); return this; }
  /** World position of a local point. The result is reused by the next call. */
  at(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const e = this.m.elements;
    out.x = e[0] * x + e[4] * y + e[8] * z + e[12];
    out.y = e[1] * x + e[5] * y + e[9] * z + e[13];
    out.z = e[2] * x + e[6] * y + e[10] * z + e[14];
    return out;
  }
}
const out = { x: 0, y: 0, z: 0 };
