import {useEffect, useState} from 'react';
import L from './layers.json';
import {FH, fit, layout} from './layout';

/** No WebGL2: the same composition as still images (plate, word, palace, foreground). */
export function Fallback() {
  const [size, setSize] = useState({W: window.innerWidth, H: window.innerHeight});
  useEffect(() => {
    const on = () => setSize({W: window.innerWidth, H: window.innerHeight});
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const f = fit(size.W, size.H);
  const lay = layout(f, size.W < 760 ? 64 : 84, 6.4);
  const P = lay.palace;
  const box = (x: number, y: number, w: number, h: number) => ({left: x * f.s + f.ox, top: y * f.s + f.oy, width: w * f.s, height: h * f.s});
  const fs = lay.fgScale;
  const B = L.bougainvillea;
  const St = L.steps;
  return (
    <div className="fallback" aria-hidden="true">
      <img src={`/img/${L.plate.src}`} alt="" style={box(0, 0, 1536, 1024)} />
      <span className="fallback-word" style={{left: lay.word.cx * f.s + f.ox, top: lay.word.capTop * f.s + f.oy, fontSize: lay.word.capH * f.s * 1.45}}>
        UDAIPUR
      </span>
      <img src={`/img/${L.palace.src}`} alt="" style={box(P.x, P.y, P.w, P.h)} />
      <img src={`/img/${St.src}`} alt="" style={box(0, FH - St.h * fs, St.w * fs, St.h * fs)} />
      <img src={`/img/${B.src}`} alt="" style={box(B.x + B.w - lay.bougShiftX - B.w * fs, B.y + lay.bougShiftY, B.w * fs, B.h * fs)} />
    </div>
  );
}
