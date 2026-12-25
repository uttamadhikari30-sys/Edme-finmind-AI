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

/** Vivid categorical palette (works on light & dark cards). */
export const SERIES = ["#1FA463", "#5B8DEF", "#C9A24A", "#8B5CF6", "#2BB3A3", "#E0792C", "#ED6A5A", "#4F9CF9"];

/** Brand semantic colours for charts. */
export const C_REVENUE = "var(--navy-3)";
export const C_NAVY = "var(--navy)";
export const C_GOLD = "var(--gain)";
export const C_RED = "var(--red)";
