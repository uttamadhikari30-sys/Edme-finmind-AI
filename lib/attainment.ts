/** How revenue stands against its AOP: one rule and the same words on every MIS page. From 95% of
 *  its AOP a vertical is on track, which is also where a shortfall has to be explained by default. */
export type Attainment = "Ahead" | "On track" | "At risk" | "Behind";
export const ON_TRACK = 95;
export const attainment = (pct: number): Attainment => (pct >= 102 ? "Ahead" : pct >= ON_TRACK ? "On track" : pct >= 85 ? "At risk" : "Behind");
export const ATTAINMENT_PILL: Record<Attainment, string> = { Ahead: "pill-green", "On track": "pill-navy", "At risk": "pill-gold", Behind: "pill-red" };
/** EBITDA margin, in percent of revenue, that the Monthly Reports are read against. */
export const MARGIN_LIMIT = 15;
/** The rule in words, for the note under a table. */
export const ATTAINMENT_NOTE = `Ahead from 102%, On track from ${ON_TRACK}%, At risk from 85%, otherwise Behind`;
