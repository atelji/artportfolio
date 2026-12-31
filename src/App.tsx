import {useCallback, useMemo, useRef, useState} from 'react';
import type {Engine, LayoutInfo} from './scene/engine';
import {Scene} from './scene/Scene';
import {DiyaButton} from './ui/Copy';
import {Nav} from './ui/Nav';

export default function App() {
  const hero = useRef<HTMLElement>(null);
  const engine = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [diyas, setDiyas] = useState(0);
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  const onLayout = useCallback((i: LayoutInfo) => {
    const s = hero.current?.style;
    if (!s) return;
    s.setProperty('--word-l', `${i.wordLeft}px`);
    s.setProperty('--word-r', `${i.wordRight}px`);
    s.setProperty('--word-base', `${i.wordBaseline}px`);
    s.setProperty('--word-top', `${i.wordCapTop}px`);
    s.setProperty('--pal-base', `${i.palaceBase}px`);
  }, []);
  const onParallax = useCallback((x: number, y: number) => {
    const s = hero.current?.style;
    if (!s) return;
    s.setProperty('--wpx', `${x.toFixed(2)}px`);
    s.setProperty('--wpy', `${y.toFixed(2)}px`);
  }, []);

  return (
    <main ref={hero} className="hero" data-ready={ready || undefined}>
      <Scene calm={calm} engineRef={engine} onReady={() => setReady(true)} onLayout={onLayout} onDiyas={setDiyas} onParallax={onParallax} />
      <Nav />
      <h1 className="sr-only">Udaipur: seven slow days on the lakes, with saanjh</h1>
      <div className="word-label" aria-hidden="true">
        <span className="deva">उदयपुर</span>
        <span className="word-meta">City of Lakes · est. 1559</span>
      </div>
      <p className="caption">
        <span className="caption-dot" aria-hidden="true" />
        Gangaur Ghat, Lake Pichola
      </p>
      <DiyaButton count={diyas} onFloat={() => engine.current?.floatDiya()} />
    </main>
  );
}
