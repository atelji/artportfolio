import L from './layers.json';
import {BIRD_CELL, BIRD_FRAMES, DIYA_PX, birdAtlas, diyaAtlas} from './atlas';
import {type Prog, loadImage, program, texture} from './gl';
import {FH, HORIZON, type Fit, type Layout, fit, layout, toFrame} from './layout';
import {Ripples} from './ripples';
import * as S from './shaders';
import {type WordTexture, renderWord, resetWordMetrics, wordMetrics} from './word';

/** How far each layer slides for a pointer at the window edge (frame px). */
const PAR = {plate: 4, word: 6, palace: 8, water: 8, birds: 12, steps: 24, boug: 30};

export type LayoutInfo = {
  wordLeft: number;
  wordRight: number;
  wordBaseline: number;
  wordCapTop: number;
  palaceBase: number;
  s: number;
};

export type EngineOptions = {
  calm: boolean;
  onReady?: () => void;
  onLayout?: (info: LayoutInfo) => void;
  onDiyas?: (n: number) => void;
  /** called every frame with the headline's parallax shift in window px */
  onParallax?: (x: number, y: number) => void;
};

type Diya = {x: number; y: number; born: number; seed: number; vx: number; next: number};
type Bract = {x: number; y: number; vx: number; vy: number; rot: number; vr: number; spin: number; vs: number; size: number; landY: number; floating: number; age: number; seed: number};
type Bird = {delay: number; ox: number; oy: number; size: number; rate: number; seed: number};
type Sortie = {start: number; pts: [number, number][]; dur: number};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function catmull(pts: [number, number][], u: number): [number, number] {
  const n = pts.length - 1;
  const x = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const t = x - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n, i + 2)];
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

export class Engine {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private opts: EngineOptions;
  private host: HTMLElement;
  private disposed = false;
  private raf = 0;
  private ro: ResizeObserver;

  private quad: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private bg: Prog;
  private sprite: Prog;
  private wordP: Prog;
  private flame: Prog;
  private tex: Record<string, WebGLTexture> = {};
  private heightTex: WebGLTexture;
  private wordTex: WebGLTexture | null = null;
  private word: WordTexture | null = null;
  private wordCapPx = 0;

  private dpr = 1;
  private f!: Fit;
  private lay!: Layout;
  private ready = false;
  private t = 0;
  private introAt = -1;
  private last = 0;
  private dtAcc = 0;
  private slowFrames: number[] = [];

  private ptr = {x: 0, y: 0, tx: 0, ty: 0, wx: -1, wy: -1, lastWX: -1, lastWY: -1, inside: false};
  private par = {x: 0, y: 0};
  private gust = {x: 0, y: 0};

  private ripples = new Ripples();
  private boat = {x: 0, wait: 0, wakeTick: 0, inited: false};
  private diyas: Diya[] = [];
  private bracts: Bract[] = [];
  private nextBract = 2.5;
  private birds: Bird[] = [];
  private sortie: Sortie | null = null;
  private nextSortie = 6;
  private nextFish = 3;

  constructor(host: HTMLElement, opts: EngineOptions) {
    this.host = host;
    this.opts = opts;
    const canvas = document.createElement('canvas');
    canvas.className = 'scene-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {alpha: false, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance'});
    if (!gl) {
      canvas.remove();
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;
    performance.mark('palace:gl-start');
    this.bg = program(gl, S.FULL_VS, S.BG_FS, 'bg');
    this.sprite = program(gl, S.SPRITE_VS, S.SPRITE_FS, 'sprite');
    this.wordP = program(gl, S.SPRITE_VS, S.WORD_FS, 'word');
    this.flame = program(gl, S.SPRITE_VS, S.FLAME_FS, 'flame');
    performance.measure('palace:compile', 'palace:gl-start');

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.heightTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, this.ripples.W, this.ripples.H, 0, gl.RED, gl.FLOAT, this.ripples.cur);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    for (let i = 0; i < 10; i++) {
      this.birds.push({delay: i * 0.11 + rand(0, 0.08), ox: rand(-1, 1), oy: rand(-1, 1), size: rand(0.82, 1.12), rate: rand(11, 14), seed: Math.random() * 10});
    }

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    window.addEventListener('pointermove', this.onMove, {passive: true});
    canvas.addEventListener('pointerdown', this.onDown);
    document.addEventListener('pointerleave', this.onLeave);
    this.load();
  }

  // ── loading ────────────────────────────────────────────────────────────────────────────────
  private async load() {
    const names = ['plate', 'palace', 'boat', 'steps', 'bougainvillea', 'bract'] as const;
    const srcs = {plate: L.plate.src, palace: L.palace.src, boat: L.boat.src, steps: L.steps.src, bougainvillea: L.bougainvillea.src, bract: L.bract.src};
    try {
      const [imgs] = await Promise.all([
        Promise.all(names.map((n) => loadImage(`/img/${srcs[n]}`))),
        document.fonts.load(`520 120px "Bodoni Moda Variable"`).catch(() => null),
      ]);
      if (this.disposed) return;
      resetWordMetrics(); // the first measure may have used a fallback face
      const gl = this.gl;
      names.forEach((n, i) => (this.tex[n] = texture(gl, imgs[i])));
      this.tex.birds = texture(gl, birdAtlas());
      this.tex.diya = texture(gl, diyaAtlas());
      this.resize(true);
      this.ready = true;
      performance.measure('palace:ready', 'palace:gl-start');
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    } catch (e) {
      console.error(e);
      this.host.dataset.glFailed = '1';
    }
  }

  // ── sizing ─────────────────────────────────────────────────────────────────────────────────
  private resize(forceWord = false) {
    const W = this.host.clientWidth || window.innerWidth;
    const H = this.host.clientHeight || window.innerHeight;
    if (!W || !H) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    this.f = fit(W, H);
    const navPx = W < 760 ? 64 : 84;
    this.lay = layout(this.f, navPx, wordMetrics().ratio);
    const capPx = Math.round(this.lay.word.capH * this.f.s * this.dpr);
    if (this.ready || forceWord) {
      if (forceWord || !this.word || Math.abs(capPx - this.wordCapPx) / this.wordCapPx > 0.015) this.buildWord(capPx);
    }
    if (!this.boat.inited) {
      this.boat.x = this.f.visL + (this.f.visR - this.f.visL) * 0.1;
      this.boat.inited = true;
    }
    this.emitLayout();
  }
  private dprCap = 1.5;

  private buildWord(capPx: number) {
    const gl = this.gl;
    this.word = renderWord(capPx, this.word?.canvas);
    this.wordCapPx = capPx;
    if (this.wordTex) gl.deleteTexture(this.wordTex);
    this.wordTex = texture(gl, this.word.canvas, false);
    this.emitLayout();
  }

  private wordQuad() {
    const w = this.word!;
    const k = 1 / (this.f.s * this.dpr); // canvas px → frame px
    const qw = w.widthPx * k;
    const qh = w.heightPx * k;
    const x = this.lay.word.cx - qw / 2;
    const y = this.lay.word.capTop - w.capTopPx * k;
    return {x, y, w: qw, h: qh, padX: w.padX * k};
  }

  private emitLayout() {
    if (!this.word || !this.lay) return;
    const q = this.wordQuad();
    const {s, ox, oy} = this.f;
    this.opts.onLayout?.({
      wordLeft: (q.x + q.padX) * s + ox,
      wordRight: (q.x + q.w - q.padX) * s + ox,
      wordBaseline: this.lay.word.baseline * s + oy,
      wordCapTop: this.lay.word.capTop * s + oy,
      palaceBase: this.lay.palace.base * s + oy,
      s,
    });
  }

  // ── input ──────────────────────────────────────────────────────────────────────────────────
  private onMove = (e: PointerEvent) => {
    const r = this.host.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    this.ptr.inside = y >= 0 && y <= r.height;
    this.ptr.tx = clamp((x / r.width) * 2 - 1, -1, 1);
    this.ptr.ty = clamp((y / r.height) * 2 - 1, -1, 1);
    if (!this.f) return;
    const [fx, fy] = toFrame(this.f, x, y);
    this.ptr.wx = fx;
    this.ptr.wy = fy;
  };

  private onLeave = () => {
    this.ptr.tx = 0;
    this.ptr.ty = 0;
    this.ptr.wx = -1;
  };

  private onDown = (e: PointerEvent) => {
    if (!this.ready || !this.f) return;
    const r = this.host.getBoundingClientRect();
    const [fx, fy] = toFrame(this.f, e.clientX - r.left, e.clientY - r.top);
    const P = this.lay.palace;
    const px = fx - this.par.x * PAR.palace;
    const py = fy - this.par.y * PAR.palace * 0.5;
    if (px > P.x && px < P.x + P.w && py > P.y + P.h * 0.08 && py < P.base) {
      this.startSortie(true);
      return;
    }
    if (fy > HORIZON + 14) this.addDiya(fx - this.par.x * PAR.water, fy - this.par.y * PAR.water * 0.5);
  };

  /** Float a diya somewhere calm in the lake (used by the keyboard-accessible button). */
  floatDiya() {
    if (!this.ready) return;
    const {visL, visR} = this.f;
    const x = rand(visL + (visR - visL) * 0.3, visL + (visR - visL) * 0.62);
    const y = rand(HORIZON + 150, HORIZON + 300);
    this.addDiya(x, y);
  }

  private addDiya(x: number, y: number) {
    if (this.diyas.length >= 14) this.diyas.shift();
    this.diyas.push({x, y, born: this.t, seed: Math.random() * 100, vx: rand(1.6, 3.2) * (Math.random() < 0.8 ? 1 : -1), next: this.t + 0.8});
    const d = Ripples.depth(y);
    this.dropPlate(x, y, PAR.water, 8 + 22 * d, 1.1);
    this.opts.onDiyas?.(this.diyas.length);
  }

  /** inject into the height map at a point given in some layer's space */
  private dropPlate(x: number, y: number, layerPar: number, r: number, amp: number) {
    const dx = this.par.x * (layerPar - PAR.plate);
    const dy = this.par.y * (layerPar - PAR.plate) * 0.5;
    this.ripples.drop(x + dx, y + dy, r, amp);
  }

  private startSortie(now = false) {
    if (this.sortie && this.t - this.sortie.start < this.sortie.dur + 1.5) return;
    const P = this.lay.palace;
    const g = this.lay.g;
    const cx = P.cx;
    const R = P.parapet;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const pts: [number, number][] = [
      [cx + 30 * g * dir, R + 6 * g],
      [cx - 200 * g * dir, R - 110 * g],
      [cx - 470 * g * dir, R - 230 * g],
      [cx - 150 * g * dir, R - 330 * g],
      [cx + 320 * g * dir, R - 290 * g],
      [cx + 560 * g * dir, R - 150 * g],
      [cx + 260 * g * dir, R - 40 * g],
      [cx - 20 * g * dir, R + 4 * g],
    ];
    this.sortie = {start: this.t + (now ? 0 : 0.2), pts, dur: 13};
    this.nextSortie = this.t + rand(24, 36);
  }

  // ── simulation ─────────────────────────────────────────────────────────────────────────────
  private update(dt: number) {
    const calm = this.opts.calm;
    const t = this.t;
    const f = this.f;
    const lay = this.lay;

    // parallax spring
    const k = 1 - Math.exp(-dt * 3.2);
    this.ptr.x += (this.ptr.tx - this.ptr.x) * k;
    this.ptr.y += (this.ptr.ty - this.ptr.y) * k;
    this.par.x = calm ? 0 : -this.ptr.x;
    this.par.y = calm ? 0 : -this.ptr.y;
    this.gust.x *= Math.exp(-dt * 1.6);
    this.gust.y *= Math.exp(-dt * 1.6);
    this.opts.onParallax?.(this.par.x * PAR.word * f.s, this.par.y * PAR.word * 0.5 * f.s);

    // pointer wake on the water, and a rustle when it brushes the bougainvillea
    const {wx, wy} = this.ptr;
    if (wx >= 0 && !calm) {
      const mdx = wx - this.ptr.lastWX;
      const mdy = wy - this.ptr.lastWY;
      const moved = Math.hypot(mdx, mdy);
      if (this.ptr.lastWX >= 0 && moved > 5) {
        if (wy > HORIZON + 6) {
          const d = Ripples.depth(wy);
          this.dropPlate(wx - this.par.x * PAR.water, wy - this.par.y * PAR.water * 0.5, PAR.water, 5 + 14 * d, clamp(moved * 0.012, 0.05, 0.32));
        }
        const B = L.bougainvillea;
        const bx = wx - (B.x - lay.bougShiftX);
        const by = wy - (B.y + lay.bougShiftY);
        if (bx > 0 && by > 0 && bx < B.w * lay.fgScale && by < B.h * lay.fgScale) {
          this.gust.x = clamp(this.gust.x + mdx * 0.06, -3, 3);
          this.gust.y = clamp(this.gust.y + mdy * 0.04, -2, 2);
        }
        this.ptr.lastWX = wx;
        this.ptr.lastWY = wy;
      } else if (this.ptr.lastWX < 0) {
        this.ptr.lastWX = wx;
        this.ptr.lastWY = wy;
      }
    } else this.ptr.lastWX = -1;

    if (calm) return;

    // boat crossing
    const B = lay.boat;
    if (this.boat.wait > 0) {
      this.boat.wait -= dt;
      if (this.boat.wait <= 0) this.boat.x = f.visL - B.w - 30;
    } else {
      this.boat.x += dt * 21 * (0.7 + 0.3 * lay.g);
      if (this.boat.x > f.visR + 30) this.boat.wait = 5;
      if ((this.boat.wakeTick += dt) > 0.05) {
        this.boat.wakeTick = 0;
        const d = Ripples.depth(B.waterline);
        this.dropPlate(this.boat.x + B.w * 0.1, B.waterline + 2, PAR.water, 5 + 8 * d, 0.16);
        this.dropPlate(this.boat.x + B.w * 0.93, B.waterline + 1, PAR.water, 4 + 6 * d, 0.12);
      }
    }

    // a fish rising now and then
    if (t > this.nextFish) {
      this.nextFish = t + rand(2.5, 6);
      const x = rand(f.visL + 60, f.visR - 60);
      const y = rand(HORIZON + 40, FH - 40);
      this.ripples.drop(x, y, 3 + 10 * Ripples.depth(y), 0.35);
    }

    // diyas
    for (const d of this.diyas) {
      d.x += d.vx * dt;
      if (t > d.next) {
        d.next = t + rand(0.9, 1.6);
        this.dropPlate(d.x, d.y, PAR.water, 3 + 8 * Ripples.depth(d.y), 0.06);
      }
    }
    const before = this.diyas.length;
    this.diyas = this.diyas.filter((d) => t - d.born < 78 && d.x > f.visL - 80 && d.x < f.visR + 80);
    if (this.diyas.length !== before) this.opts.onDiyas?.(this.diyas.length);

    // bracts
    if (t > this.nextBract && this.introAt >= 0) {
      this.nextBract = t + rand(1.6, 3.4);
      if (this.bracts.length < 14) this.spawnBract();
    }
    for (const b of this.bracts) {
      b.age += dt;
      if (b.floating < 0) {
        b.vx += (Math.sin(b.age * 1.7 + b.seed) * 16 + this.gust.x * 8 - b.vx) * dt * 1.2;
        b.x += (b.vx - 10) * dt;
        b.y += b.vy * dt;
        b.rot += b.vr * dt;
        b.spin += b.vs * dt;
        if (b.y >= b.landY) {
          b.floating = 0;
          this.dropPlate(b.x, b.y, PAR.water, 6 + 10 * Ripples.depth(b.y), 0.4);
        }
      } else {
        b.floating += dt;
        b.x += 2.4 * dt;
        b.spin += (Math.round(b.spin / Math.PI) * Math.PI - b.spin) * dt * 2;
      }
    }
    this.bracts = this.bracts.filter((b) => b.floating < 16 && b.x > f.visL - 100);

    if (t > this.nextSortie && this.introAt >= 0) this.startSortie();
  }

  private spawnBract() {
    const B = L.bougainvillea;
    const lay = this.lay;
    const sp = B.spawn[Math.floor(Math.random() * B.spawn.length)];
    const s = lay.fgScale;
    const x = B.x + (sp[0] - B.w) * s + B.w - lay.bougShiftX; // scaled about the top-right corner
    const y = B.y + sp[1] * s + lay.bougShiftY;
    if (x < this.f.visL + 20 || x > this.f.visR - 10) return;
    const landY = Math.max(y + 180, rand(FH * 0.84, FH * 0.97));
    this.bracts.push({x, y, vx: 0, vy: rand(24, 38), rot: rand(-1, 1), vr: rand(-1.4, 1.4), spin: rand(0, 6), vs: rand(1.5, 3.2), size: rand(0.7, 1.05) * s, landY, floating: -1, age: 0, seed: Math.random() * 10});
  }

  // ── drawing ────────────────────────────────────────────────────────────────────────────────
  private spriteCommon(p: Prog) {
    const gl = this.gl;
    gl.useProgram(p.p);
    gl.uniform2f(p.u('uRes'), this.f.W, this.f.H);
    gl.uniform3f(p.u('uFit'), this.f.s, this.f.ox, this.f.oy);
  }

  private drawSprite(
    tex: WebGLTexture,
    o: {
      cx: number; cy: number; w: number; h: number; ax?: number; ay?: number; rot?: number; par: number;
      uv?: [number, number, number, number]; alpha?: number; sat?: number; bright?: number; haze?: [number, number, number, number];
      tint?: [number, number, number]; tintAmt?: number; clipY?: number; flip?: boolean; wind?: number; windAnchor?: [number, number]; texPx?: [number, number];
    },
  ) {
    const gl = this.gl;
    const p = this.sprite;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform2f(p.u('uCenter'), o.cx, o.cy);
    gl.uniform2f(p.u('uSize'), o.w, o.h);
    gl.uniform2f(p.u('uAnchor'), o.ax ?? 0, o.ay ?? 0);
    gl.uniform1f(p.u('uRot'), o.rot ?? 0);
    gl.uniform2f(p.u('uPar'), this.par.x * o.par, this.par.y * o.par * 0.5);
    gl.uniform4fv(p.u('uUV'), o.uv ?? [0, 0, 1, 1]);
    gl.uniform1f(p.u('uAlpha'), o.alpha ?? 1);
    gl.uniform1f(p.u('uSat'), o.sat ?? 1);
    gl.uniform1f(p.u('uBright'), o.bright ?? 1);
    gl.uniform4fv(p.u('uHaze'), o.haze ?? [0, 0, 0, 0]);
    gl.uniform3fv(p.u('uTint'), o.tint ?? [1, 1, 1]);
    gl.uniform1f(p.u('uTintAmt'), o.tintAmt ?? 0);
    gl.uniform1f(p.u('uClipY'), o.clipY ?? 1e5);
    gl.uniform1f(p.u('uFlipX'), o.flip ? 1 : 0);
    gl.uniform1f(p.u('uWind'), o.wind ?? 0);
    gl.uniform2fv(p.u('uWindAnchor'), o.windAnchor ?? [0, 0]);
    gl.uniform2fv(p.u('uTexPx'), o.texPx ?? [1, 1]);
    gl.uniform1f(p.u('uTime'), this.t);
    gl.uniform2f(p.u('uGust'), this.gust.x, this.gust.y);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.introAt < 0) {
      this.introAt = this.t;
      this.opts.onReady?.();
    }
    this.t += this.opts.calm ? 0 : dt;
    this.update(dt);
    // fixed-rate ripple sim
    if (!this.opts.calm) {
      this.dtAcc = Math.min(this.dtAcc + dt, 0.05);
      while (this.dtAcc >= 1 / 60) {
        this.ripples.step();
        this.dtAcc -= 1 / 60;
      }
    }
    this.draw();
    this.adaptDpr(dt);
  };

  private adaptDpr(dt: number) {
    if (this.t < 2.5 || this.dprCap <= 1) return;
    this.slowFrames.push(dt);
    if (this.slowFrames.length < 120) return;
    const avg = this.slowFrames.reduce((a, b) => a + b, 0) / this.slowFrames.length;
    this.slowFrames = [];
    if (avg > 0.024 && this.dpr > 1) {
      this.dprCap = Math.max(1, this.dpr * 0.8);
      this.resize();
    }
  }

  private draw() {
    const gl = this.gl;
    const {f, lay, t} = this;
    const intro = this.opts.calm ? 1 : ease((t - this.introAt) / 1.1);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.vao);

    // upload the height map
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.ripples.W, this.ripples.H, gl.RED, gl.FLOAT, this.ripples.cur);

    const P = lay.palace;
    const pd = {x: this.par.x * (PAR.palace - PAR.plate), y: this.par.y * (PAR.palace - PAR.plate) * 0.5};
    const wd = {x: this.par.x * (PAR.water - PAR.plate), y: this.par.y * (PAR.water - PAR.plate) * 0.5};
    const boatBob = Math.sin(t * 1.1) * 1.0;
    const boatRot = Math.sin(t * 0.9 + 1) * 0.006;
    const Bt = lay.boat;
    const boatTop = Bt.waterline - L.boat.waterline * Bt.k;
    const boatOn = this.boat.wait <= 0;
    const palaceHaze: [number, number, number, number] = [0.93, 0.74, 0.68, 0.1];

    // ── 1. sky + lake ──
    const bg = this.bg;
    gl.disable(gl.BLEND);
    gl.useProgram(bg.p);
    gl.uniform1i(bg.u('uPlate'), 0);
    gl.uniform1i(bg.u('uHeight'), 1);
    gl.uniform1i(bg.u('uPalace'), 2);
    gl.uniform1i(bg.u('uBoat'), 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.plate);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.palace);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.boat);
    gl.uniform2f(bg.u('uRes'), f.W, f.H);
    gl.uniform1f(bg.u('uDpr'), this.canvas.width / f.W);
    gl.uniform3f(bg.u('uFit'), f.s, f.ox, f.oy);
    gl.uniform2f(bg.u('uPar'), this.par.x * PAR.plate, this.par.y * PAR.plate * 0.5);
    gl.uniform1f(bg.u('uHorizon'), HORIZON);
    gl.uniform1f(bg.u('uTime'), t);
    gl.uniform1f(bg.u('uIntro'), intro);
    gl.uniform4f(bg.u('uPalRect'), P.x + pd.x, P.y + pd.y, P.w, P.h);
    gl.uniform1f(bg.u('uPalBase'), P.base + pd.y);
    gl.uniform4fv(bg.u('uPalGrade'), palaceHaze);
    gl.uniform4f(bg.u('uBoatRect'), this.boat.x + wd.x, boatTop + boatBob + wd.y, Bt.w, Bt.h);
    gl.uniform1f(bg.u('uBoatLine'), Bt.waterline + boatBob + wd.y);
    gl.uniform1f(bg.u('uBoatOn'), boatOn ? 1 : 0);
    const dArr = new Float32Array(64);
    const diyaFade = (d: Diya) => clamp((t - d.born) / 0.5, 0, 1) * (1 - clamp((t - d.born - 74) / 4, 0, 1));
    this.diyas.forEach((d, i) => {
      const size = this.diyaSize(d.y);
      const flick = 0.82 + 0.18 * Math.sin(t * 11 + d.seed) * Math.sin(t * 7.3 + d.seed * 2);
      dArr.set([d.x + wd.x, d.y + this.diyaBob(d) + wd.y, size, diyaFade(d) * flick], i * 4);
    });
    gl.uniform4fv(bg.u('uDiya'), dArr);
    gl.uniform1i(bg.u('uDiyaN'), this.diyas.length);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // ── 2. headline (behind the palace) ──
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    if (this.word && this.wordTex) {
      const q = this.wordQuad();
      const wp = this.wordP;
      this.spriteCommon(wp);
      gl.uniform1i(wp.u('uTex'), 0);
      gl.bindTexture(gl.TEXTURE_2D, this.wordTex);
      gl.uniform2f(wp.u('uCenter'), q.x, q.y);
      gl.uniform2f(wp.u('uSize'), q.w, q.h);
      gl.uniform2f(wp.u('uAnchor'), 0, 0);
      gl.uniform1f(wp.u('uRot'), 0);
      const py = this.par.y * PAR.word * 0.5;
      gl.uniform2f(wp.u('uPar'), this.par.x * PAR.word, py);
      gl.uniform1fv(wp.u('uEdges'), this.word.edges);
      const rise = new Float32Array(7);
      for (let i = 0; i < 7; i++) rise[i] = this.opts.calm ? 1 : easeExpo((t - this.introAt - 0.35 - i * 0.075) / 1.25);
      gl.uniform1fv(wp.u('uRise'), rise);
      gl.uniform1f(wp.u('uClipY'), lay.word.clip + py);
      gl.uniform1f(wp.u('uAlpha'), 0.95 * intro);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // ── 3. palace ──
    this.spriteCommon(this.sprite);
    gl.uniform1i(this.sprite.u('uTex'), 0);
    this.drawSprite(this.tex.palace, {cx: P.x, cy: P.y, w: P.w, h: P.h, par: PAR.palace, haze: palaceHaze, sat: 0.9, bright: 0.99, alpha: intro});

    // ── 4. things on the water, far to near: boat and diyas ──
    type Item = {y: number; draw: () => void};
    const items: Item[] = [];
    if (boatOn) {
      items.push({
        y: Bt.waterline,
        draw: () =>
          this.drawSprite(this.tex.boat, {
            cx: this.boat.x + Bt.w / 2, cy: Bt.waterline + boatBob, w: Bt.w, h: Bt.h, ax: 0.5, ay: L.boat.waterline / L.boat.h,
            rot: boatRot, par: PAR.water, haze: [0.93, 0.76, 0.7, 0.06], sat: 0.92, clipY: Bt.waterline + boatBob + 1.5, alpha: intro,
          }),
      });
    }
    for (const d of this.diyas) {
      items.push({y: d.y, draw: () => this.drawDiya(d, diyaFade(d))});
    }
    for (const b of this.bracts) {
      if (b.floating >= 0) items.push({y: b.y, draw: () => this.drawBract(b)});
    }
    items.sort((a, b) => a.y - b.y).forEach((it) => it.draw());

    // ── 5. pigeons ──
    this.drawBirds(intro);

    // ── 6. foreground: steps + woman, bougainvillea, falling bracts ──
    const St = L.steps;
    const fs = lay.fgScale;
    this.drawSprite(this.tex.steps, {cx: St.x * fs, cy: FH, w: St.w * fs, h: St.h * fs, ax: 0, ay: 1, par: PAR.steps, alpha: intro, sat: 0.96});
    const Bg = L.bougainvillea;
    this.drawSprite(this.tex.bougainvillea, {
      cx: Bg.x + Bg.w - lay.bougShiftX, cy: Bg.y + lay.bougShiftY, w: Bg.w * fs, h: Bg.h * fs, ax: 1, ay: 0, par: PAR.boug, alpha: intro,
      wind: this.opts.calm ? 0 : 3.2, windAnchor: Bg.anchor as [number, number], texPx: [Bg.w, Bg.h],
    });
    for (const b of this.bracts) if (b.floating < 0) this.drawBract(b);
  }

  private diyaSize(y: number) {
    const d = Ripples.depth(y);
    return 9 + 34 * Math.pow(d, 1.15);
  }
  private diyaBob(d: Diya) {
    return Math.sin(this.t * 1.6 + d.seed) * 0.6 * (0.3 + Ripples.depth(d.y));
  }

  private drawDiya(d: Diya, a: number) {
    const gl = this.gl;
    const size = this.diyaSize(d.y);
    const y = d.y + this.diyaBob(d);
    const h = size * (DIYA_PX.h / DIYA_PX.w);
    const ay = 0.72;
    this.drawSprite(this.tex.diya, {cx: d.x, cy: y, w: size, h, ax: 0.5, ay, par: PAR.water, alpha: a, clipY: y + h * 0.08, bright: 0.95});
    // flame (additive)
    const fp = this.flame;
    gl.useProgram(fp.p);
    gl.uniform2f(fp.u('uRes'), this.f.W, this.f.H);
    gl.uniform3f(fp.u('uFit'), this.f.s, this.f.ox, this.f.oy);
    const wickY = y + (DIYA_PX.wickY / DIYA_PX.h - ay) * h;
    const fw = size * 0.5;
    gl.uniform2f(fp.u('uCenter'), d.x, wickY + fw * 0.1);
    gl.uniform2f(fp.u('uSize'), fw, fw * 1.5);
    gl.uniform2f(fp.u('uAnchor'), 0.5, 0.85);
    gl.uniform1f(fp.u('uRot'), 0);
    gl.uniform2f(fp.u('uPar'), this.par.x * PAR.water, this.par.y * PAR.water * 0.5);
    gl.uniform1f(fp.u('uFlick'), 0.85 + 0.15 * Math.sin(this.t * 13 + d.seed));
    gl.uniform1f(fp.u('uAlpha'), a);
    gl.uniform1f(fp.u('uTime'), this.t);
    gl.uniform1f(fp.u('uSeed'), d.seed);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.spriteCommon(this.sprite);
  }

  private drawBract(b: Bract) {
    const Br = L.bract;
    const tumble = Math.cos(b.spin);
    const par = b.floating < 0 ? PAR.boug : PAR.boug + (PAR.water - PAR.boug) * clamp(b.floating / 0.8, 0, 1);
    const fade = b.floating < 0 ? clamp(b.age / 0.6, 0, 1) : 1 - clamp((b.floating - 11) / 5, 0, 1);
    const bob = b.floating >= 0 ? Math.sin(this.t * 1.7 + b.seed) * 0.8 : 0;
    this.drawSprite(this.tex.bract, {
      cx: b.x, cy: b.y + bob, w: Br.w * b.size * Math.max(0.18, Math.abs(tumble)), h: Br.h * b.size, ax: 0.5, ay: 0.5,
      rot: b.floating < 0 ? b.rot : b.rot * 0.3, par, flip: tumble < 0, alpha: fade, bright: tumble < 0 ? 0.82 : 1,
      clipY: b.floating >= 0 ? b.y + bob + Br.h * b.size * 0.18 : undefined,
    });
  }

  private drawBirds(intro: number) {
    const s = this.sortie;
    if (!s) return;
    const lt = this.t - s.start;
    if (lt < 0) return;
    if (lt > s.dur + 2) {
      this.sortie = null;
      return;
    }
    const g = this.lay.g;
    const cellU = 1 / BIRD_FRAMES;
    for (const b of this.birds) {
      const u = (lt - b.delay) / s.dur;
      if (u <= 0 || u >= 1) continue;
      const spread = Math.pow(Math.sin(Math.PI * u), 0.8);
      const [x, y] = catmull(s.pts, u);
      const [x2, y2] = catmull(s.pts, u + 0.004);
      const vx = x2 - x;
      const vy = y2 - y;
      const px = x + b.ox * 46 * g * spread + Math.sin(lt * 1.3 + b.seed) * 6 * g * spread;
      const py = y + b.oy * 30 * g * spread + Math.cos(lt * 1.1 + b.seed) * 4 * g * spread;
      const climbing = vy < -0.15;
      const flapping = climbing || u < 0.12 || ((lt * 0.45 + b.seed) % 1) < 0.4;
      const frame = flapping ? Math.floor(lt * b.rate + b.seed * 6) % 6 : 6;
      const alpha = clamp(u / 0.03, 0, 1) * (1 - clamp((u - 0.965) / 0.035, 0, 1)) * intro;
      const w = 30 * g * b.size * (0.75 + 0.25 * spread);
      const rot = clamp(Math.atan2(vy, Math.abs(vx) + 1e-3) * 0.5, -0.4, 0.4) * Math.sign(vx || 1);
      this.drawSprite(this.tex.birds, {
        cx: px, cy: py, w, h: (w * BIRD_CELL.h) / BIRD_CELL.w, ax: 0.5, ay: 0.53, rot, par: PAR.birds,
        uv: [frame * cellU, 0, cellU, 1], tint: [0.26, 0.21, 0.27], tintAmt: 1, alpha: alpha * 0.92,
      });
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    document.removeEventListener('pointerleave', this.onLeave);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.remove();
  }
}
