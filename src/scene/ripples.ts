import {FH, FW, HORIZON} from './layout';

/**
 * A damped 2-D wave equation over the lake, run on the CPU (35k cells) and uploaded as an R16F height map.
 * The water is laid out in screen space but faked into perspective:
 * - cells are twice as wide as they are tall, so rings read as ellipses;
 * - the wave speed falls toward the horizon, so far rings are smaller and slower.
 */
export class Ripples {
  readonly W = 256;
  readonly H = 136;
  cur: Float32Array;
  prev: Float32Array;
  private c2: Float32Array;
  private damp: Float32Array;

  constructor() {
    const n = this.W * this.H;
    this.cur = new Float32Array(n);
    this.prev = new Float32Array(n);
    this.c2 = new Float32Array(this.H);
    this.damp = new Float32Array(this.H);
    for (let j = 0; j < this.H; j++) {
      const d = j / (this.H - 1);
      this.c2[j] = 0.07 + 0.4 * d;
      this.damp[j] = 0.975 + 0.017 * d;
    }
  }

  /** depth 0 at the shoreline … 1 at the bottom edge of the frame */
  static depth(fy: number) {
    return Math.min(1, Math.max(0, (fy - HORIZON) / (FH - HORIZON)));
  }

  /** Push the surface down in a soft disc. r is in frame px at that depth. */
  drop(fx: number, fy: number, r: number, amp: number) {
    const {W, H} = this;
    const gx = (fx / FW) * W;
    const gy = Ripples.depth(fy) * (H - 1);
    const rx = Math.max(0.8, (r / FW) * W);
    const ry = Math.max(0.8, rx * 0.9);
    const x0 = Math.max(1, Math.floor(gx - rx * 2));
    const x1 = Math.min(W - 2, Math.ceil(gx + rx * 2));
    const y0 = Math.max(1, Math.floor(gy - ry * 2));
    const y1 = Math.min(H - 2, Math.ceil(gy + ry * 2));
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const dx = (i - gx) / rx;
        const dy = (j - gy) / ry;
        const q = dx * dx + dy * dy;
        if (q < 4) this.cur[j * W + i] -= amp * Math.exp(-q * 1.6);
      }
    }
  }

  step() {
    const {W, H, cur, prev, c2, damp} = this;
    for (let j = 1; j < H - 1; j++) {
      const c = c2[j];
      const dm = damp[j];
      const row = j * W;
      for (let i = 1; i < W - 1; i++) {
        const k = row + i;
        const lap = cur[k - 1] + cur[k + 1] + cur[k - W] + cur[k + W] - 4 * cur[k];
        prev[k] = (2 * cur[k] - prev[k] + c * lap) * dm;
      }
    }
    this.prev = cur;
    this.cur = prev;
  }

  clear() {
    this.cur.fill(0);
    this.prev.fill(0);
  }
}
