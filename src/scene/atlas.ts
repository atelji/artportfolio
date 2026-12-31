/** Small code-drawn sprites: a pigeon flap cycle (white, tinted in the shader) and a clay diya. */

export const BIRD_FRAMES = 7; // 0-5 flap cycle, 6 glide
export const BIRD_CELL = {w: 96, h: 64};

export function birdAtlas(): HTMLCanvasElement {
  const {w, h} = BIRD_CELL;
  const c = document.createElement('canvas');
  c.width = w * BIRD_FRAMES;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  const lift = [1, 0.55, -0.05, -0.55, -0.3, 0.45, 0.12];
  lift.forEach((t, k) => {
    g.save();
    g.translate(k * w, 0);
    const cx = w / 2;
    const cy = 34;
    for (const side of [-1, 1]) {
      // wing: shoulder → wrist → tip, back along the trailing edge
      g.beginPath();
      g.moveTo(cx + side * 3, cy - 2);
      g.quadraticCurveTo(cx + side * 20, cy - 9 - 14 * t, cx + side * 40, cy - 3 - 24 * t);
      g.quadraticCurveTo(cx + side * 26, cy - 2 - 9 * t, cx + side * 15, cy + 1 - 3 * t);
      g.quadraticCurveTo(cx + side * 8, cy + 3, cx + side * 3, cy + 2);
      g.closePath();
      g.fill();
    }
    // body + head + tail fan
    g.beginPath();
    g.ellipse(cx, cy, 5.5, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(cx, cy - 4.5, 2.6, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(cx - 3, cy + 2);
    g.lineTo(cx - 5, cy + 10);
    g.lineTo(cx + 5, cy + 10);
    g.lineTo(cx + 3, cy + 2);
    g.closePath();
    g.fill();
    g.restore();
  });
  return c;
}

export const DIYA_PX = {w: 128, h: 64, wickX: 64, wickY: 22};

export function diyaAtlas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = DIYA_PX.w;
  c.height = DIYA_PX.h;
  const g = c.getContext('2d')!;
  // bowl
  const body = g.createLinearGradient(0, 18, 0, 60);
  body.addColorStop(0, '#d7834b');
  body.addColorStop(0.45, '#b45a2e');
  body.addColorStop(1, '#6d2d17');
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(10, 24);
  g.bezierCurveTo(18, 50, 44, 58, 64, 58);
  g.bezierCurveTo(84, 58, 110, 50, 118, 24);
  g.closePath();
  g.fill();
  // spout pinch on the right
  g.beginPath();
  g.moveTo(104, 22);
  g.quadraticCurveTo(122, 17, 126, 22);
  g.quadraticCurveTo(118, 30, 106, 30);
  g.fill();
  // rim + dark oil
  g.fillStyle = '#3a190d';
  g.beginPath();
  g.ellipse(64, 24, 54, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,196,120,0.55)';
  g.beginPath();
  g.ellipse(70, 24, 30, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#efb27a';
  g.lineWidth = 2.2;
  g.beginPath();
  g.ellipse(64, 24, 54, 8, 0, 0.1, Math.PI - 0.1);
  g.stroke();
  // painted dots
  g.fillStyle = '#f6e6c6';
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const x = 26 + t * 76;
    const y = 40 + Math.sin(t * Math.PI) * 6;
    g.beginPath();
    g.arc(x, y, 1.8, 0, Math.PI * 2);
    g.fill();
  }
  // wick
  g.strokeStyle = '#2a1408';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(62, 25);
  g.lineTo(64, DIYA_PX.wickY);
  g.stroke();
  return c;
}
