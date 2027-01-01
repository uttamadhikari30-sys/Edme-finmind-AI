/**
 * Shared recharts theme — colours reference CSS variables so charts adapt to
 * light/dark + the active accent automatically. Import these into any recharts
 * axis/grid/tooltip so every chart reads as one system.
 */

import type { CSSProperties } from "react";

export const axisTick = { fontSize: 11, fill: "var(--text-3)" } as const;
export const axisTickStrong = { fontSize: 11, fill: "var(--text-2)" } as const;
export const gridStroke = "var(--border)";

export const tooltipStyle: CSSProperties = {
  background: "rgb(var(--surface-rgb))",
  border: "1px solid var(--border)",
  borderRadius: 12,
  color: "var(--text)",
  fontSize: 12,
  boxShadow: "var(--shadow-2)",
  padding: "8px 12px",
};
export const tooltipItemStyle: CSSProperties = { color: "var(--text)" };
export const tooltipLabelStyle: CSSProperties = { color: "var(--text-3)", fontWeight: 700 };
export const tooltipCursor = { fill: "rgb(var(--navy-3-rgb) / 0.08)" };
