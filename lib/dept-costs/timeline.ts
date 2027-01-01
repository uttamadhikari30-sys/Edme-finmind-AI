/** When each step of a department cost is due, and who hears about it when it is
 *  late. The screens and the daily email job both read this. No I/O here. */
import { actualYears, DEPARTMENTS, headOf, monthsLabel, sheetKey, unitOf, type Sheet, type SheetId, type Status } from "@/lib/dept-costs/model";

export type Deadline = { fiscal_year: string; submit_by: string; head_by: string; cfo_by: string };
/** Actual months fall due on these days of the following month. Months already over
 *  when the days were first set count from starts_on instead. */
export type MonthDays = { submit_day: number; head_day: number; cfo_day: number; starts_on: string };
export type Step = "submit" | "head" | "cfo";
/** Groups of people. leaders = CEO and Owner. */
export type Who = "dept" | "head" | "finance" | "cfo" | "leaders";
type SheetDates = Pick<Sheet, "status" | "submitted_at" | "hod_at" | "reviewed_at">;

const DAY = 86400e3;
/** Someone who receives a cost late still gets this many days to act on it. */
export const GRACE_DAYS = 2;

/** Calendar date in India, "2027-01-05". */
export const istDate = (d: Date | string = new Date()) => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const dayLabel = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const stepOf = (s: Status): Step | null => (s === "approved" ? null : s === "submitted" ? "head" : s === "hod_approved" ? "cfo" : "submit");

/** Who is told when a step is late, and after how many days. */
export function escalation(d: SheetId, step: Step): { after: number; who: Who[] }[] {
  if (step === "head") return [{ after: 1, who: ["finance"] }, { after: 3, who: ["cfo"] }, { after: 5, who: ["leaders"] }];
  if (step === "cfo") return [{ after: 1, who: ["finance"] }, { after: 3, who: ["leaders"] }];
  return headOf(d)
    ? [{ after: 1, who: ["head"] }, { after: 3, who: ["finance", "cfo"] }, { after: 5, who: ["leaders"] }]
    : [{ after: 1, who: ["cfo"] }, { after: 3, who: ["leaders"] }];
}
export const whoLabel = (w: Who, d: SheetId) => ({ dept: unitOf(d) ? "the Business Head" : "the department", head: headOf(d) ?? "CFO", finance: "Finance", cfo: "CFO", leaders: "CEO and Owner" }[w]);

export type Due = { department: SheetId; step: Step; due: string; daysLeft: number; escalatedTo: Who[] };

/** The step a department is on and how it stands against its date; null when approved. */
export function dueOf(d: SheetId, sheet: SheetDates | undefined, dl: Deadline, today: string): Due | null {
  const status = sheet?.status ?? "draft";
  const step = stepOf(status);
  if (!step) return null;
  const base = { submit: dl.submit_by, head: dl.head_by, cfo: dl.cfo_by }[step];
  const arrived = step === "head" ? sheet?.submitted_at : step === "cfo" ? sheet?.hod_at ?? sheet?.submitted_at : status === "returned" ? sheet?.reviewed_at : null;
  const fair = arrived ? addDays(istDate(arrived), GRACE_DAYS) : base;
  const due = fair > base ? fair : base;
  const daysLeft = Math.round((Date.parse(due) - Date.parse(today)) / DAY);
  return { department: d, step, due, daysLeft, escalatedTo: escalation(d, step).filter((e) => -daysLeft >= e.after).flatMap((e) => e.who) };
}

/** One thing to chase. `label` names it: "FY 2026-27 AOP" or "Apr to Nov 2026 actual". */
export type Item = Due & { fiscal_year: string; label: string; months: number[]; remind: boolean };

/** The sheets that have to be submitted for a year: every department's, and that of each active vertical with Sales Team cost. */
export const toSubmit = (sheets: Pick<Sheet, "department">[], verticals: { id: string }[]): SheetId[] => {
  const has = new Set(sheets.map((s) => s.department));
  return DEPARTMENTS.flatMap((d): SheetId[] => (d.id === "sales" ? [...verticals.map((v) => `sales:${v.id}` as const).filter((id) => has.has(id)), d.id] : [d.id]));
};
/** `ids` from toSubmit(). */
export const aopDue = (sheets: Sheet[], dl: Deadline, today: string, ids: SheetId[]): Item[] =>
  ids.map((id) => dueOf(id, sheets.find((s) => s.department === id && s.fiscal_year === dl.fiscal_year), dl, today))
    .filter((x): x is Due => !!x)
    .map((x) => ({ ...x, fiscal_year: dl.fiscal_year, label: `${dl.fiscal_year} AOP`, months: [], remind: remindToday(x.daysLeft) }));

function monthDeadline(fy: string, m: number, r: MonthDays): Deadline {
  const on = (day: number) => {
    const due = new Date(Date.UTC(Number(fy.slice(3, 7)), m + 3, day)).toISOString().slice(0, 10), floor = addDays(r.starts_on, day);
    return due > floor ? due : floor;
  };
  return { fiscal_year: sheetKey(fy, m), submit_by: on(r.submit_day), head_by: on(r.head_day), cfo_by: on(r.cfo_day) };
}

/** Finished months still open, one entry per department and step however many
 *  months it covers. The oldest month sets the date. */
export function actualDue(sheets: Sheet[], r: MonthDays, today: string): Item[] {
  const by = new Map<string, Item>();
  for (const { fy, over } of actualYears(today))
    for (const d of DEPARTMENTS)
      for (let m = 1; m <= over; m++) {
        const k = sheetKey(fy, m), x = dueOf(d.id, sheets.find((s) => s.department === d.id && s.fiscal_year === k), monthDeadline(fy, m, r), today);
        if (!x) continue;
        const id = `${fy}|${d.id}|${x.step}`, was = by.get(id);
        const months = [...(was?.months ?? []), m], worst = was && was.daysLeft <= x.daysLeft ? was : x;
        by.set(id, { ...worst, fiscal_year: `${fy} Actual`, months, label: `${monthsLabel(fy, months)} actual`, remind: !!was?.remind || remindToday(x.daysLeft) });
      }
  return [...by.values()];
}

/** Email days: 3 and 1 days before, the day itself, daily for the first week late, then weekly. */
export const remindToday = (daysLeft: number) => [3, 1, 0].includes(daysLeft) || (daysLeft < 0 && (daysLeft >= -7 || daysLeft % 7 === 0));

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
export const leftLabel = (n: number) => (n > 0 ? `${days(n)} left` : n === 0 ? "due today" : `${days(-n)} late`);
export function dueLabel(x: Due): string {
  const last = x.escalatedTo[x.escalatedTo.length - 1];
  return `Due ${dayLabel(x.due)}, ${x.daysLeft === 0 ? "today" : leftLabel(x.daysLeft)}${last ? `. Escalated to ${whoLabel(last, x.department)}` : ""}`;
}
