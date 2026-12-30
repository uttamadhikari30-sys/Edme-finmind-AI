import type { CSSProperties } from "react";

/** A slider. Its filled part runs from zero, or from the lowest value, to the handle. */
export default function Range({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const at = (v: number) => (Math.min(max, Math.max(min, v)) - min) / (max - min || 1), zero = at(0), now = at(value);
  return (
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
      className="fm-range" style={{ "--from": Math.min(zero, now), "--to": Math.max(zero, now) } as CSSProperties} />
  );
}
