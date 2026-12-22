const MAX_RATIO = 2;
const MIN_RATIO = 0.75;
/** Ceiling on drawn pixels, so a 5K display does not start out overloaded. */
const PIXEL_BUDGET = 8.3e6;
const WINDOW = 90;
/** Mean frame time (s) that counts as struggling: under about 56fps. */
const SLOW = 1 / 56;

/** Trades sharpness for frame rate, once per sustained slow spell. It never climbs back, to avoid oscillating. */
export class ResolutionGovernor {
  private pixelRatio = Math.min(devicePixelRatio, MAX_RATIO);
  private frames = -WINDOW;
  private total = 0;

  /** Ratio to use for a canvas of this CSS size. */
  ratioFor(width: number, height: number): number {
    return Math.min(this.pixelRatio, Math.sqrt(PIXEL_BUDGET / (width * height)));
  }

  /** Returns true when the pixel ratio changed. */
  sample(dt: number): boolean {
    // Hidden tabs and long hitches say nothing about the GPU.
    if (document.hidden || dt >= 0.1) return false;
    if (++this.frames <= 0) return false;
    this.total += dt;
    if (this.frames < WINDOW) return false;
    const slow = this.total / this.frames > SLOW && this.pixelRatio > MIN_RATIO;
    // Discard the next window: resizing itself stalls.
    this.frames = slow ? -WINDOW : 0;
    this.total = 0;
    if (slow) this.pixelRatio = Math.max(MIN_RATIO, this.pixelRatio * 0.82);
    return slow;
  }
}
