/* All drawing happens in "frame px" (the 1536×1024 painting) and is mapped to the window by the cover fit. */

const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}`;

export const FULL_VS = /* glsl */ `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

/**
 * Sky + lake. Above the shoreline: the painted plate. Below it:
 * - the plate pushed around by the ripple height map and slow ambient swell;
 * - the palace and boat reflected about their waterlines (smeared, broken into painted bands, cooled);
 * - diya light streaks;
 * - a faint mist band on the far shore.
 */
export const BG_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPlate, uHeight, uPalace, uBoat;
uniform vec2 uRes; uniform float uDpr; uniform vec3 uFit; uniform vec2 uPar;
uniform float uHorizon, uTime, uIntro;
uniform vec4 uPalRect; uniform float uPalBase; uniform vec4 uPalGrade;
uniform vec4 uBoatRect; uniform float uBoatLine; uniform float uBoatOn;
uniform vec4 uDiya[16]; uniform int uDiyaN;
out vec4 o;
const vec2 FR = vec2(1536.0, 1024.0);
${NOISE}
vec3 plate(vec2 f){ return texture(uPlate, f / FR).rgb; }
vec4 tap(sampler2D t, vec4 r, vec2 p){
  vec2 uv = (p - r.xy) / r.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0);
  return texture(t, uv);
}
void main(){
  vec2 win = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 f = (win - uFit.yz) / uFit.x - uPar;
  vec3 col;
  if (f.y < uHorizon) {
    col = plate(f);
    // far-shore mist breathing along the hills
    float band = smoothstep(uHorizon - 90.0, uHorizon - 8.0, f.y) * (1.0 - smoothstep(uHorizon - 4.0, uHorizon + 2.0, f.y));
    float m = vnoise(vec2(f.x * 0.004 - uTime * 0.012, f.y * 0.02)) * vnoise(vec2(f.x * 0.011 + uTime * 0.02, 3.0));
    col = mix(col, vec3(0.95, 0.80, 0.74), band * m * 0.35);
  } else {
    float d = (f.y - uHorizon) / (FR.y - uHorizon);
    float persp = 0.2 + 0.8 * d;
    vec2 huv = vec2(f.x / FR.x, d);
    vec2 ts = vec2(1.0 / 256.0, 1.0 / 136.0);
    float hL = texture(uHeight, huv - vec2(ts.x, 0)).r, hR = texture(uHeight, huv + vec2(ts.x, 0)).r;
    float hU = texture(uHeight, huv - vec2(0, ts.y)).r, hD = texture(uHeight, huv + vec2(0, ts.y)).r;
    vec2 grad = vec2(hR - hL, hD - hU);
    // ambient swell in a fake ground plane: rows bunch up toward the horizon
    float z = 1.0 / (d + 0.035);
    float n1 = vnoise(vec2(f.x * 0.010 * (0.25 + d) + uTime * 0.05, z * 1.7 - uTime * 0.22));
    float n2 = vnoise(vec2(f.x * 0.023 * (0.25 + d) - uTime * 0.04, z * 3.1 - uTime * 0.31));
    vec2 swell = vec2((n1 - 0.5) * 3.2, (n2 - 0.5) * 1.6) * persp;
    vec2 disp = grad * 70.0 * persp + swell;
    vec2 sp = f + disp; sp.y = max(sp.y, uHorizon + 1.5);
    col = plate(sp);
    // slopes facing the low sun catch light, the others fall a touch into shadow
    float slope = -grad.y * 6.0 + grad.x * 2.0;
    col *= 1.0 + clamp(slope, -0.12, 0.18) * persp;

    // ── palace reflection ──
    float dist = f.y - uPalBase;
    if (dist > -1.0) {
      float wob = sin(f.y * 0.32 / (0.15 + d) + uTime * 1.25) * 0.9 * persp + sin(f.y * 0.11 / (0.15 + d) - uTime * 0.7) * 1.3 * persp;
      vec2 rp = vec2(f.x + disp.x * 1.8 + wob, uPalBase - dist + disp.y * 2.2 + 2.0);
      vec4 p = tap(uPalace, uPalRect, rp) * 0.4 + tap(uPalace, uPalRect, rp + vec2(0, 3)) * 0.35 + tap(uPalace, uPalRect, rp + vec2(0, 7)) * 0.25;
      float fade = exp(-max(dist, 0.0) / (uPalRect.w * 0.42));
      float brk = mix(0.5, 1.0, smoothstep(0.25, 0.7, vnoise(vec2(f.x * 0.02, z * 9.0 - uTime * 0.5))));
      vec3 pc = p.rgb / max(p.a, 1e-3);
      pc = mix(pc, uPalGrade.rgb, uPalGrade.a);
      pc = mix(pc, col, 0.3) * vec3(0.78, 0.83, 0.86);
      col = mix(col, pc, clamp(p.a * 0.8 * fade * brk, 0.0, 1.0));
      // contact shadow where the plinth meets the water
      if (f.x > uPalRect.x + uPalRect.z * 0.012 && f.x < uPalRect.x + uPalRect.z * 0.988)
        col *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 6.0, dist)) * step(-1.0, dist);
    }

    // ── boat reflection ──
    float bd = f.y - uBoatLine;
    if (uBoatOn > 0.5 && bd > -1.0) {
      float wob = sin(f.y * 0.45 / (0.15 + d) + uTime * 1.6) * 1.1 * persp;
      vec2 rp = vec2(f.x + disp.x * 2.0 + wob, uBoatLine - bd + disp.y * 2.0 + 1.0);
      vec4 p = tap(uBoat, uBoatRect, rp) * 0.5 + tap(uBoat, uBoatRect, rp + vec2(0, 3)) * 0.5;
      float fade = exp(-max(bd, 0.0) / (uBoatRect.w * 0.3));
      vec3 pc = p.rgb / max(p.a, 1e-3);
      pc = mix(pc, col, 0.35) * vec3(0.74, 0.8, 0.84);
      col = mix(col, pc, clamp(p.a * 0.72 * fade, 0.0, 1.0));
      if (f.x > uBoatRect.x + uBoatRect.z * 0.06 && f.x < uBoatRect.x + uBoatRect.z * 0.9)
        col *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 4.0, bd)) * step(-1.0, bd);
    }

    // ── diya light on the water ──
    for (int i = 0; i < 16; i++) {
      if (i >= uDiyaN) break;
      vec4 D = uDiya[i];
      vec2 q = f - D.xy;
      q.x += sin(f.y * 0.8 / (0.15 + d) + uTime * 5.0 + float(i)) * D.z * 0.09;
      float L = D.z * 3.2;
      float streak = exp(-pow(q.x / (D.z * 0.22), 2.0)) * exp(-pow((q.y - L * 0.45) / L, 2.0)) * smoothstep(-D.z * 0.3, 0.0, q.y);
      float brk = 0.55 + 0.45 * vnoise(vec2(f.x * 0.2, z * 14.0 - uTime * 0.9));
      float pool = exp(-dot(q / (D.z * vec2(2.2, 0.75)), q / (D.z * vec2(2.2, 0.75))));
      col += vec3(1.0, 0.6, 0.24) * D.w * (streak * 0.7 * brk + pool * 0.16);
    }
  }
  col = mix(vec3(0.957, 0.918, 0.847), col, uIntro);
  o = vec4(col, 1.0);
}`;

export const SPRITE_VS = /* glsl */ `#version 300 es
in vec2 aPos;
uniform vec2 uRes; uniform vec3 uFit;
uniform vec2 uCenter, uSize, uAnchor, uPar; uniform float uRot;
out vec2 vUV; out vec2 vFrame;
void main(){
  vec2 l = (aPos - uAnchor) * uSize;
  float c = cos(uRot), s = sin(uRot);
  vec2 f = uCenter + vec2(c * l.x - s * l.y, s * l.x + c * l.y) + uPar;
  vFrame = f;
  vec2 w = f * uFit.x + uFit.yz;
  vec2 clip = w / uRes * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vUV = aPos;
}`;

/**
 * Premultiplied sprite with a light grade (haze toward the horizon colour, saturation, brightness),
 * an optional horizontal clip (boat hull sits in the water), and an optional wind warp that grows with
 * distance from an anchor (the bougainvillea trunk).
 */
export const SPRITE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec4 uUV; uniform vec2 uTexPx;
uniform float uAlpha, uSat, uBright, uFlipX, uClipY;
uniform vec4 uHaze; uniform vec3 uTint; uniform float uTintAmt;
uniform float uWind; uniform vec2 uWindAnchor; uniform float uTime; uniform vec2 uGust;
in vec2 vUV; in vec2 vFrame;
out vec4 o;
void main(){
  if (vFrame.y > uClipY) discard;
  vec2 uv = vUV;
  if (uFlipX > 0.5) uv.x = 1.0 - uv.x;
  if (uWind > 0.0) {
    vec2 a = (uv - uWindAnchor) * uTexPx;
    float w = smoothstep(40.0, 700.0, length(a));
    float t = uTime;
    vec2 d = vec2(
      sin(t * 1.05 + uv.y * 5.0 + uv.x * 2.5) * 0.55 + sin(t * 2.3 + uv.x * 13.0 + uv.y * 4.0) * 0.22 + uGust.x,
      sin(t * 1.6 + uv.x * 9.0) * 0.32 + sin(t * 2.9 + uv.y * 17.0) * 0.12 + uGust.y);
    uv -= d * uWind * w / uTexPx;
  }
  vec4 c = texture(uTex, uUV.xy + clamp(uv, 0.0, 1.0) * uUV.zw);
  vec3 rgb = c.rgb;
  float l = dot(rgb, vec3(0.299, 0.587, 0.114));
  rgb = mix(vec3(l), rgb, uSat);
  rgb = mix(rgb, uHaze.rgb * c.a, uHaze.a);
  rgb = mix(rgb, uTint * c.a, uTintAmt);
  rgb *= uBright;
  float soft = 1.0 - smoothstep(uClipY - 1.5, uClipY, vFrame.y);
  o = vec4(rgb, c.a) * uAlpha * soft;
}`;

/**
 * The headline texture. Each letter rises from behind the roof parapet on its own delay; the same
 * horizontal mask line runs across the whole word.
 */
export const WORD_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uEdges[8]; uniform float uRise[7]; uniform float uClipY; uniform float uAlpha;
in vec2 vUV; in vec2 vFrame;
out vec4 o;
void main(){
  int li = 6;
  for (int i = 0; i < 7; i++) { if (vUV.x < uEdges[i + 1]) { li = i; break; } }
  float r = uRise[li];
  vec2 uv = vUV;
  uv.y -= (1.0 - r) * 1.45;
  if (uv.y < 0.0 || uv.y > 1.0) discard;
  float clip = 1.0 - smoothstep(uClipY - 2.0, uClipY, vFrame.y);
  o = texture(uTex, uv) * uAlpha * clip;
}`;

/** Diya flame: a flickering teardrop with a warm halo, drawn additively. */
export const FLAME_FS = /* glsl */ `#version 300 es
precision highp float;
uniform float uFlick; uniform float uAlpha; uniform float uTime; uniform float uSeed;
in vec2 vUV; in vec2 vFrame;
out vec4 o;
void main(){
  vec2 p = vUV * 2.0 - 1.0;            // −1..1, y down
  p.y += 0.35;
  float sway = sin(uTime * 9.0 + uSeed) * 0.06 + sin(uTime * 23.0 + uSeed * 2.0) * 0.03;
  p.x -= sway * (0.6 - p.y);
  // teardrop: narrow at the top
  float w = mix(0.07, 0.24, smoothstep(-0.95, 0.35, p.y));
  float core = smoothstep(1.0, 0.0, length(vec2(p.x / w, (p.y - 0.12) / 0.62)));
  float halo = exp(-dot(p, p) * 3.2);
  vec3 c = vec3(1.0, 0.93, 0.7) * pow(core, 1.4) * 1.3 + vec3(1.0, 0.55, 0.18) * core * 0.6 + vec3(1.0, 0.55, 0.22) * halo * 0.35;
  o = vec4(c * uFlick * uAlpha, 0.0);
}`;
