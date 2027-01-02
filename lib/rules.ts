/**
 * Every rule that the AOP, the Latest Estimate and MIS Actual are worked out by, in one list: what it decides, how it stands
 * now, where it is used and who changes it. The settings come from where the calculations read them, so that none is
 * written here a second time.
 */
import { inWords, PARTS, RULES_FROM, type Purpose } from "@/lib/allocation/model";
import { AOP_CONV_THRESHOLD } from "@/lib/aop/economics";
import type { MonthSplit } from "@/lib/aop/month-split";
import { PAPER_CAPS } from "@/lib/aop/paper-caps";
import { GROWTH_PROFILE, GROWTH_STEPS } from "@/lib/aop/status";
import { ATTAINMENT_NOTE, MARGIN_LIMIT } from "@/lib/attainment";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { DEPT_COST_TITLE } from "@/lib/dept-costs/model";
import { ESTIMATE_NOTE } from "@/lib/estimate";
import { SHARED, sharing } from "@/lib/pl/cost-control";
import type { CostOverride } from "@/lib/pl/head-data";
import { FEES } from "@/lib/pl/kinds";
import { POOL_PCT, STANDARD_TIERS, type Tier } from "@/lib/vpb/tiers";

export type Book = "AOP" | "Latest Estimate" | "MIS Actual";
export type Rule = {
  id: string; name: string; what: string; /** How it stands, a line each. */ now: string[]; books: Book[];
  /** Who changes it; left out where it is fixed in the system. */ by?: string;
  /** Where it is changed or used. What has none opens in the list: the distribution fees, the shortfall limit and the paper's caps. */ href?: string;
};
export type RuleGroup = { title: string; rules: Rule[] };

/** What the list needs to know. null: this login may not see it. */
export type RuleFacts = {
  cost: CostOverride; /** When Finance last set an expense head. */ heads: string | null;
  split?: MonthSplit; /** The year of the AOP in hand. */ year: string; tiers: Tier[]; shortfall: { limit: number; days: number };
  /** Distribution fees: percent of revenue, and who pays them. */ fees: { rate: number | null; units: string[] };
  adjustments: number | null; /** Submit by. */ due: { aop: string | null; departments: string | null };
  /** May open the department sheets. */ sheets: boolean;
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ALL: Book[] = ["AOP", "Latest Estimate", "MIS Actual"], AOP: Book[] = ["AOP"], MIS: Book[] = ["MIS Actual"];
const on = (at: string) => dayLabel(istDate(at));

export function ruleBook(f: RuleFacts): RuleGroup[] {
  const how = (office: "mid" | "support") => {
    const way = (dataset: "aop_plan" | "mis_actual", book: Purpose) => {
      const by = f.cost.methods?.[book]?.[office], [pay, other] = PARTS.map((p) => { const s = sharing(dataset, p === "pay" ? "payroll" : "admin", office, f.cost); return { drivers: s === "drivers" && !!by?.[p], text: SHARED[s] }; });
      if (pay.drivers && other.drivers) return `shared by ${inWords(by!)}`;
      return pay.drivers ? `shared by ${by!.pay} for payroll; non payroll is ${other.text}` : other.drivers ? `shared by ${by!.other} for non payroll; payroll is ${pay.text}` : other.text;
    };
    const aop = way("aop_plan", "aop"), name = office === "mid" ? "Mid Office" : "Support";
    // MIS of the years before these rules is not theirs to describe.
    const mis = (f.cost.books?.fy ?? "") >= RULES_FROM ? way("mis_actual", "mis") : aop;
    return mis === aop ? `${name} is ${aop}` : `${name} is ${aop} in the AOP and ${mis} in MIS`;
  };
  const tiers = (f.tiers.length ? f.tiers : STANDARD_TIERS).filter((t) => t.is_active), pays = tiers.filter((t) => t.vpb_pct > 0).map((t) => t.min_pct), caps = Object.values(PAPER_CAPS).flatMap((c) => [c.renewal, c.fresh]);
  const own = Object.keys(f.split?.own ?? {}).length, due = (d: string | null) => (d ? [`Due by ${dayLabel(d)}`] : []);
  const list: [string, (Rule | false)[]][] = [
    ["Cost", [
      { id: "allocation", name: "Allocation Rules", what: "How Mid Office and Support cost reaches the verticals", now: [how("mid"), how("support")], books: ALL, by: "Finance, CFO and Owner", href: "/rule-engine/allocation" },
      { id: "heads", name: "Expense Heads", what: "What Mid Office and Support cost is made of", now: [Object.keys(f.cost.plan ?? {}).length ? `Set by Finance${f.heads ? ` on ${on(f.heads)}` : ""}` : "The standard split"], books: ALL, by: "Finance and Owner", href: "/rule-engine/expense-heads" },
      { id: "freeze", name: "Month freeze", what: "When an actual month of department cost and payroll reaches the P&L", now: ["Once Finance freezes it. Until then the ledger's cost stands"], books: MIS },
      f.adjustments !== null && { id: "adjustments", name: "Adjustment Sheet", what: "Accruals, prepayments and corrections while they are being agreed", now: [f.adjustments ? `${count(f.adjustments, "entry", "entries")} on the list` : "No entries"], books: MIS, by: "Finance, CFO and Owner", href: "/rule-engine/adjustments" },
    ]],
    ["Revenue and AOP", [
      { id: "fees", name: FEES, what: "What Retail pays its distributors. It comes off its revenue, and what is left is net revenue", books: ALL, by: "Finance, CFO and Owner",
        now: [f.fees.rate ? `${f.fees.rate}% of the revenue of ${f.fees.units.join(", ") || "the Retail verticals"}` : "No rate set yet. Net revenue is the same as revenue", ...(f.fees.rate ? ["A fee posted to the ledger, or entered in a vertical's cost plan, counts in its place"] : [])] },
      { id: "phasing", name: "Monthly Phasing", what: "How the annual AOP falls over its months. Renewals follow their renewal dates", books: ["AOP", "Latest Estimate"], by: "Finance, CFO and Owner", href: "/aop-phasing",
        now: [f.split?.version ? `Percentages entered for ${f.year}${f.split.at ? ` on ${on(f.split.at)}` : ""}${own ? `, ${count(own, "vertical")} with ${own === 1 ? "its" : "their"} own` : ""}` : `No percentages entered yet for ${f.year}. New business keeps its present monthly pattern`] },
      { id: "estimate", name: "Latest Estimate", what: "How the full year is estimated before it has ended", now: [ESTIMATE_NOTE], books: ["Latest Estimate"], href: "/le-forecast" },
      { id: "conversion", name: "New business in the AOP", what: "From which conversion a line of new business counts as committed brokerage", now: [`From ${AOP_CONV_THRESHOLD}%. Renewals always count`], books: AOP },
      { id: "paper", name: "Consultation paper caps", what: "The most a broker may earn on each product under the IRDAI proposal of September 2026", now: [`${count(Object.keys(PAPER_CAPS).length, "product")}, from ${Math.min(...caps)}% to ${Math.max(...caps)}%`], books: AOP },
      { id: "growth", name: "Growth profile", what: "How ambitious a vertical's plan is, from its growth on the Latest Estimate", now: [`${GROWTH_PROFILE.conservative.label} below ${GROWTH_STEPS[0]}%, ${GROWTH_PROFILE.moderate.label} up to ${GROWTH_STEPS[1]}%, ${GROWTH_PROFILE.aggressive.label} above`], books: AOP },
    ]],
    ["Performance and pay", [
      { id: "tiers", name: "VPB Tiers", what: "What share of the variable pay pool a Business Head earns", now: [`${count(tiers.length, "tier")}${pays.length ? `. Pay begins at an average achievement of ${Math.min(...pays)}%` : ""}`], books: ALL, by: "CFO and Owner", href: "/rule-engine/variable-pay" },
      { id: "pool", name: "Variable pay pool", what: "How much variable pay there is to earn", now: [`${POOL_PCT}% of the revenue achieved`], books: ALL },
      { id: "shortfall", name: "Shortfall against AOP", what: "When a Business Head has to explain a shortfall and commit to a recovery", now: [`More than ${f.shortfall.limit}% below AOP, with ${count(f.shortfall.days, "working day")} to reply`], books: MIS, by: "CFO and Owner" },
      { id: "status", name: "Status against AOP", what: "The word for a vertical's revenue achievement on every MIS page", now: [ATTAINMENT_NOTE], books: MIS },
      { id: "margin", name: "EBITDA margin", what: "Below which margin the Monthly Reports ask for a review", now: [`${MARGIN_LIMIT}% of revenue`], books: MIS },
    ]],
    ["Approval", [
      { id: "aop", name: "AOP of a vertical", what: "Who approves it, one after the other", now: ["Business Head, Managing Director, Finance, then CEO or CFO", ...due(f.due.aop)], books: AOP, href: "/aop-approvals" },
      { id: "departments", name: DEPT_COST_TITLE, what: "Who approves a department's AOP, one after the other", now: ["Department, its head, Finance, then CFO", ...due(f.due.departments)], books: AOP, href: f.sheets ? "/department-costs" : undefined },
      { id: "close", name: "Closed months", what: "When the figures of a month are final", now: ["Once it is closed in Month Close, it takes no more changes"], books: MIS, href: "/month-close" },
    ]],
  ];
  return list.map(([title, rules]) => ({ title, rules: rules.filter((r): r is Rule => !!r) }));
}
