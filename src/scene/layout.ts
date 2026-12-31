import L from './layers.json';

/** Every layer lives in the 1536×1024 space the paintings share ("frame px"). */
export const FW = L.frame.w;
export const FH = L.frame.h;
export const HORIZON = L.plate.horizon;

/** Palace design placement at group scale 1 (frame px). */
const PAL_W = 840;
const PAL_CX = 768;
export const PAL_BASE = 700; // plinth line on the water, 83 px below the shoreline
/** Letter cap height at group scale 1, and how much of it the central dome overlaps (from the baseline up). */
const CAP_H = 175;
const OVER = 0.36;
/** The boat's lane: nearer than the palace, so a little larger than true scale would make it. */
const BOAT_LINE = 750;
const BOAT_W = 210;

export type Fit = {
  W: number;
  H: number;
  s: number;
  ox: number;
  oy: number;
  /** visible frame rectangle */
  visL: number;
  visR: number;
  visT: number;
};

/** Cover the window, centred, pinned to the bottom: wide windows lose only empty sky at the top. */
export function fit(W: number, H: number): Fit {
  const s = Math.max(W / FW, H / FH);
  const ox = (W - FW * s) / 2;
  const oy = H - FH * s;
  return {W, H, s, ox, oy, visL: -ox / s, visR: (W - ox) / s, visT: -oy / s};
}

export type Rect = {x: number; y: number; w: number; h: number};

export type Layout = {
  fit: Fit;
  g: number;
  palace: Rect & {base: number; parapet: number; cx: number};
  /** cap box of the word (frame px); the texture quad is padded around it. Letters rise out of `clip`. */
  word: {capTop: number; capH: number; baseline: number; clip: number; cx: number; maxW: number};
  boat: {w: number; h: number; waterline: number; k: number};
  fgScale: number;
  bougShiftY: number;
  bougShiftX: number;
};

/**
 * Size the palace + headline group so the letters never run under the nav, and shrink it on wide or
 * narrow windows. The domes always overlap the lower third of the letters (so the word stays readable)
 * and the letters rise from behind the roof parapet.
 * @param navPx height the nav needs in window px
 * @param wordRatio word width / cap height for the loaded display face
 */
export function layout(f: Fit, navPx: number, wordRatio: number): Layout {
  const P = L.palace;
  const k1 = PAL_W / P.w; // texture px → frame px at g = 1
  const visW = f.visR - f.visL;
  const availTop = f.visT + (navPx + 20) / f.s;
  // capTop(g) = BASE − (palace base→dome top + (1 − OVER)·CAP_H)·g
  const span = (P.base - P.domeTop) * k1 + (1 - OVER) * CAP_H;
  let g = Math.min(1.08, (PAL_BASE - availTop) / span, (0.96 * visW) / PAL_W);
  g = Math.max(0.36, g);
  const k = k1 * g;
  const pw = P.w * k;
  const ph = P.h * k;
  const cx = Math.min(Math.max(PAL_CX, f.visL + pw / 2 + 8), f.visR - pw / 2 - 8);
  const palace = {x: cx - pw / 2, y: PAL_BASE - P.base * k, w: pw, h: ph, base: PAL_BASE, parapet: PAL_BASE - (P.base - P.parapet) * k, cx};

  // Word: as large as the group allows, but never wider than ~92% of what is visible
  const capByWidth = (0.92 * visW) / wordRatio;
  const capH = Math.min(CAP_H * g, capByWidth);
  const domeTop = PAL_BASE - (P.base - P.domeTop) * k;
  const baseline = domeTop + OVER * capH;
  const word = {capTop: baseline - capH, capH, baseline, clip: palace.parapet, cx: (f.visL + f.visR) / 2, maxW: 0.92 * visW};

  const bw = BOAT_W * (0.62 + 0.38 * g);
  const kb = bw / L.boat.w;
  const boat = {w: bw, h: L.boat.h * kb, waterline: BOAT_LINE, k: kb};

  const fgScale = Math.max(0.5, Math.min(1, Math.sqrt(visW / FW)));
  const bougShiftY = Math.max(0, Math.min(140, f.visT - 150));
  const bougShiftX = Math.max(0, FW - f.visR) * 0.85;
  return {fit: f, g, palace, word, boat, fgScale, bougShiftY, bougShiftX};
}

/** frame px → window px */
export const toWin = (f: Fit, x: number, y: number) => [x * f.s + f.ox, y * f.s + f.oy] as const;
/** window px → frame px */
export const toFrame = (f: Fit, x: number, y: number) => [(x - f.ox) / f.s, (y - f.oy) / f.s] as const;
