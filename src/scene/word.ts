/** Renders the headline into a canvas (the GL word layer samples it) and reports each letter's span. */

export const WORD = 'UDAIPUR';
export const WORD_FONT = '"Bodoni Moda Variable", "Bodoni Moda", Didot, serif';
const WEIGHT = 520;
const TRACK = 0.05; // em

export type WordMetrics = {
  /** total advance width / cap height */
  ratio: number;
};

let metricsCache: WordMetrics | null = null;

function measureAt(ctx: CanvasRenderingContext2D, px: number) {
  ctx.font = `${WEIGHT} ${px}px ${WORD_FONT}`;
  const capH = ctx.measureText('H').actualBoundingBoxAscent;
  const widths = [...WORD].map((ch) => ctx.measureText(ch).width);
  const track = TRACK * px;
  const total = widths.reduce((a, b) => a + b, 0) + track * (WORD.length - 1);
  return {capH, widths, track, total};
}

export function wordMetrics(): WordMetrics {
  if (metricsCache) return metricsCache;
  const ctx = document.createElement('canvas').getContext('2d')!;
  const m = measureAt(ctx, 200);
  metricsCache = {ratio: m.total / m.capH};
  return metricsCache;
}

export function resetWordMetrics() {
  metricsCache = null;
}

export type WordTexture = {
  canvas: HTMLCanvasElement;
  /** quad size and the cap box inside it, in canvas px */
  edges: number[]; // 8 normalised x boundaries between letters
  capTopPx: number;
  capHPx: number;
  widthPx: number;
  heightPx: number;
  padX: number;
};

/** Draw the word so that its cap height is capPx device pixels. */
export function renderWord(capPx: number, canvas = document.createElement('canvas')): WordTexture {
  const probe = canvas.getContext('2d')!;
  // find the font size that gives this cap height
  const m200 = measureAt(probe, 200);
  const px = (200 * capPx) / m200.capH;
  const ctx = probe;
  const m = measureAt(ctx, px);
  const padX = Math.ceil(px * 0.08);
  const padTop = Math.ceil(m.capH * 0.12);
  const padBot = Math.ceil(m.capH * 0.08);
  const W = Math.ceil(m.total + padX * 2);
  const H = Math.ceil(m.capH + padTop + padBot);
  canvas.width = W;
  canvas.height = H;
  ctx.clearRect(0, 0, W, H);
  ctx.font = `${WEIGHT} ${px}px ${WORD_FONT}`;
  ctx.textBaseline = 'alphabetic';
  const base = padTop + m.capH;
  const grad = ctx.createLinearGradient(0, padTop, 0, base);
  grad.addColorStop(0, '#36283f');
  grad.addColorStop(0.55, '#45304a');
  grad.addColorStop(1, '#6a4656');
  ctx.fillStyle = grad;
  let x = padX;
  const starts: number[] = [];
  const ends: number[] = [];
  [...WORD].forEach((ch, i) => {
    starts.push(x);
    ctx.fillText(ch, x, base);
    x += m.widths[i];
    ends.push(x);
    x += m.track;
  });
  // boundaries halfway through each gap; first and last at the canvas edges
  const edges = [0];
  for (let i = 0; i < WORD.length - 1; i++) edges.push((ends[i] + starts[i + 1]) / 2 / W);
  edges.push(1);
  return {canvas, edges, capTopPx: padTop, capHPx: m.capH, widthPx: W, heightPx: H, padX};
}
