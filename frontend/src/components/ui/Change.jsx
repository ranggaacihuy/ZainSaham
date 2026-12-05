import { pct, toneOf, tonePill } from '../../lib/format';

export function Change({ pctValue, className = '' }) {
  return (
    <span
      className={`num inline-flex items-center rounded-badges px-2.5 py-0.5 text-xs font-medium ${tonePill[toneOf(pctValue)]} ${className}`}
    >
      {pct(pctValue)}
    </span>
  );
}
