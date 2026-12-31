import {useEffect, useState} from 'react';
import {type SunState, sunState} from '../lib/sun';

export function ArchMark({className = ''}: {className?: string}) {
  // a cusped (scalloped) arch with the low sun inside it
  return (
    <svg className={className} viewBox="0 0 32 36" aria-hidden="true">
      <path
        d="M4 35V16c0-3 1.6-4.2 3.4-4.4C7.6 9 9.4 7.6 11.4 7.8 12.2 5 14 3.6 16 2c2 1.6 3.8 3 4.6 5.8 2-.2 3.8 1.2 4 3.8 1.8.2 3.4 1.4 3.4 4.4v19"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M9.5 27a6.5 6.5 0 0 1 13 0" fill="currentColor" opacity=".9" />
      <path d="M7 30.5h18M9 33h14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function SunArc({s}: {s: SunState}) {
  const th = Math.PI * (1 - s.dayT);
  const x = 17 + 14 * Math.cos(th);
  const y = 15 - 12 * Math.sin(th);
  return (
    <svg className="sun-arc" viewBox="0 0 34 18" aria-hidden="true">
      <path d="M3 15a14 12 0 0 1 28 0" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 2.2" opacity=".55" />
      <path d="M1 15.5h32" stroke="currentColor" strokeWidth="1" opacity=".4" />
      {s.isDay ? <circle cx={x} cy={y} r="2.8" className="sun-dot" /> : <circle cx="17" cy="15.5" r="2.2" className="sun-dot is-down" />}
    </svg>
  );
}

function SunChip() {
  const [s, set] = useState(() => sunState());
  useEffect(() => {
    const id = window.setInterval(() => set(sunState()), 15000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="chip" role="status" aria-label={`Udaipur, ${s.time} India time. ${s.line}`}>
      <span className="chip-place">
        Udaipur <span className="chip-dim">24.58° N</span>
      </span>
      <span className="chip-sep" />
      <span className="chip-time">
        {s.time} <span className="chip-dim">IST</span>
      </span>
      <span className="chip-sep chip-sep-sun" />
      <SunArc s={s} />
      <span className="chip-line">{s.line}</span>
    </div>
  );
}

export function Nav() {
  return (
    <header className="nav">
      <a className="brand" href="#" aria-label="saanjh, slow journeys in Rajasthan">
        <ArchMark className="brand-mark" />
        <span className="brand-word">saanjh</span>
      </a>
      <SunChip />
      <div className="nav-right">
        <nav className="links" aria-label="Primary">
          <a href="#journeys">Journeys</a>
          <a href="#stays">Stays</a>
          <a href="#journal">Journal</a>
        </nav>
        <a className="plan" href="#plan">
          <span>Plan a journey</span>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </div>
    </header>
  );
}
