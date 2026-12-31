export function DiyaButton({count, onFloat}: {count: number; onFloat: () => void}) {
  const label = count === 0 ? 'Tap the lake to float a diya' : `${count} ${count === 1 ? 'diya' : 'diyas'} afloat · make a wish`;
  return (
    <button type="button" className="diya-btn" onClick={onFloat} data-lit={count > 0 || undefined}>
      <span className="diya-ico" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <path className="flame" d="M10 2.2c1.9 2.3 2.9 4 2.9 5.4A2.9 2.9 0 0 1 10 10.5a2.9 2.9 0 0 1-2.9-2.9c0-1.4 1-3.1 2.9-5.4z" />
          <path d="M2.5 11.5h15c-.8 3.4-3.7 5.6-7.5 5.6s-6.7-2.2-7.5-5.6z" fill="currentColor" />
        </svg>
      </span>
      <span aria-live="polite">{label}</span>
    </button>
  );
}
