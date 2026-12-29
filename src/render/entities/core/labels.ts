import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type Scene } from 'three';
import type { RGB } from './fx';
import { QuadBatch } from './quads';

const SIZE = 1024, CELL_W = 256, CELL_H = 64;
const COLUMNS = SIZE / CELL_W, CELLS = COLUMNS * (SIZE / CELL_H);

interface Entry { cell: number; width: number; used: number }

/** Short pieces of text at a constant size on screen, drawn once each into a shared atlas: one draw call. */
export class Labels {
  private canvas = document.createElement('canvas');
  private context: CanvasRenderingContext2D;
  private texture: CanvasTexture;
  private entries = new Map<string, Entry>();
  private quads: QuadBatch;
  private stamp = 0;

  constructor(scene: Scene) {
    this.canvas.width = this.canvas.height = SIZE;
    this.context = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.anisotropy = 4;
    this.quads = new QuadBatch(scene, 200, { aPos: 3, aCell: 3, aSize: 1, aColor: 4 }, SHADER, {
      renderOrder: 21, depthTest: false, uniforms: { uAtlas: { value: this.texture } },
    });
  }

  begin(): void { this.quads.begin(); this.stamp++; }
  end(): void { this.quads.end(); }

  /** `size` is the height of the line as a fraction of half the screen; the text hangs above the point. */
  text(text: string, x: number, y: number, z: number, size: number, c: RGB, alpha: number): void {
    if (alpha < 0.02) return;
    const entry = this.entries.get(text) ?? this.write(text);
    entry.used = this.stamp;
    this.quads.push(x, y, z, entry.cell % COLUMNS, Math.floor(entry.cell / COLUMNS), entry.width, size, c[0], c[1], c[2], alpha);
  }

  private write(text: string): Entry {
    let cell = this.entries.size;
    if (cell >= CELLS) {
      // Reuse the space of whatever has gone unseen for longest.
      let oldest = '', used = Infinity;
      for (const [key, e] of this.entries) if (e.used < used) { used = e.used; oldest = key; }
      cell = this.entries.get(oldest)!.cell;
      this.entries.delete(oldest);
    }
    const { context: g } = this, x = (cell % COLUMNS) * CELL_W, y = Math.floor(cell / COLUMNS) * CELL_H;
    g.clearRect(x, y, CELL_W, CELL_H);
    let px = 40;
    const font = () => { g.font = `600 ${px}px "Avenir Next", "Segoe UI", system-ui, sans-serif`; };
    for (font(); px > 14 && g.measureText(text).width > CELL_W - 20; font()) px -= 2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = 'rgba(8,12,20,0.85)';
    g.strokeText(text, x + CELL_W / 2, y + CELL_H / 2);
    g.fillStyle = '#fff';
    g.fillText(text, x + CELL_W / 2, y + CELL_H / 2);
    this.texture.needsUpdate = true;
    const entry = { cell, width: Math.min(1, (g.measureText(text).width + 20) / CELL_W), used: this.stamp };
    this.entries.set(text, entry);
    return entry;
  }
}

const SHADER = {
  vertex: /* glsl */ `
    varying vec2 vUv2; varying vec4 vC;
    void main() {
      vC = aColor;
      vUv2 = vec2((aCell.x + 0.5 + position.x * 0.5 * aCell.z) / ${COLUMNS.toFixed(1)}, 1.0 - (aCell.y + 0.5 - position.y * 0.5) * ${(CELL_H / SIZE).toFixed(6)});
      gl_Position = projectionMatrix * viewMatrix * vec4(aPos, 1.0);
      vec2 offset = vec2(position.x * aCell.z * ${(CELL_W / CELL_H).toFixed(1)}, position.y + 1.0) * aSize;
      gl_Position.xy += offset * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.0) * gl_Position.w;
    }`,
  fragment: /* glsl */ `
    uniform sampler2D uAtlas;
    varying vec2 vUv2; varying vec4 vC;
    void main() {
      vec4 t = texture2D(uAtlas, vUv2);
      gl_FragColor = vec4(t.rgb * t.a * vC.rgb, t.a) * vC.a;
      #output
    }`,
};
