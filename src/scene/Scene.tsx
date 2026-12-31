import {type RefObject, useEffect, useRef, useState} from 'react';
import {Engine, type LayoutInfo} from './engine';
import {Fallback} from './Fallback';

type Props = {
  calm: boolean;
  engineRef: RefObject<Engine | null>;
  onReady: () => void;
  onLayout: (info: LayoutInfo) => void;
  onDiyas: (n: number) => void;
  onParallax: (x: number, y: number) => void;
};

/** Hosts the WebGL scene. Each mount gets its own canvas (StrictMode mounts twice in dev). */
export function Scene({calm, engineRef, ...cb}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cbRef = useRef(cb);
  cbRef.current = cb;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current!;
    let eng: Engine | null = null;
    try {
      eng = new Engine(el, {
        calm,
        onReady: () => cbRef.current.onReady(),
        onLayout: (i) => cbRef.current.onLayout(i),
        onDiyas: (n) => cbRef.current.onDiyas(n),
        onParallax: (x, y) => cbRef.current.onParallax(x, y),
      });
      setFailed(false);
    } catch (e) {
      console.warn('[palace] falling back to the still scene:', e);
      setFailed(true);
      cbRef.current.onReady();
    }
    engineRef.current = eng;
    const watch = new MutationObserver(() => {
      if (el.dataset.glFailed) {
        setFailed(true);
        cbRef.current.onReady();
      }
    });
    watch.observe(el, {attributes: true, attributeFilter: ['data-gl-failed']});
    return () => {
      watch.disconnect();
      eng?.dispose();
      engineRef.current = null;
    };
  }, [calm, engineRef]);

  return (
    <div ref={host} className="scene">
      {failed && <Fallback />}
    </div>
  );
}
