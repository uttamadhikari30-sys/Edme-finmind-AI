/**
 * Deterministic board-commentary generator. Turns the month's figures into
 * CFO-ready prose. Works with no AI key; the /api/cfo-brief route can
 * optionally rewrite the same facts with Claude for extra polish.
 */

export type VerticalPerf = { name: string; revenue: number; aop: number; varPct: number | null };

export type BriefInput = {
  orgName: string;
  periodLabel: string;
  monthsActual: number;
  ytdRevenue: number;
  ytdAOP: number;
  ytdNet: number;
  ytdMargin: number;
  ftmRevenue: number;
  ftmAOP: number;
  ftmMargin: number;
  momDeltaPct: number | null; // latest month vs prior month revenue
  verticals: VerticalPerf[];
};

export type BriefSection = { heading: string; body: string; tone?: "good" | "watch" | "neutral" };

const L = (v: number) => `₹${(v / 1e5).toFixed(0)} L`;
const Cr = (v: number) => `₹${(v / 1e7).toFixed(2)} Cr`;
const big = (v: number) => (Math.abs(v) >= 1e7 ? Cr(v) : L(v));
const pct = (v: number | null, dp = 1) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(dp)}%`);

export function buildBoardBrief(d: BriefInput): { headline: string; sections: BriefSection[] } {
  const ytdVarPct = d.ytdAOP > 0 ? ((d.ytdRevenue - d.ytdAOP) / d.ytdAOP) * 100 : null;
  const aheadBehind = ytdVarPct == null ? "in line with" : ytdVarPct >= 0 ? "ahead of" : "behind";
  const ftmVarPct = d.ftmAOP > 0 ? ((d.ftmRevenue - d.ftmAOP) / d.ftmAOP) * 100 : null;

  const sorted = [...d.verticals].filter((v) => v.aop > 0).sort((a, b) => (b.varPct ?? -999) - (a.varPct ?? -999));
  const top = sorted.slice(0, 3);
  const bottom = sorted.slice(-3).reverse();
  const behindCount = sorted.filter((v) => (v.varPct ?? 0) < 0).length;

  const headline =
    `${d.orgName} closed ${d.periodLabel} at ${big(d.ftmRevenue)} revenue and a ${d.ftmMargin.toFixed(1)}% margin. ` +
    `Year-to-date revenue stands at ${big(d.ytdRevenue)} — ${aheadBehind} plan by ${pct(ytdVarPct)} — ` +
    `delivering ${big(d.ytdNet)} of operating profit at a ${d.ytdMargin.toFixed(1)}% margin.`;

  const sections: BriefSection[] = [];

  // Revenue & growth
  sections.push({
    heading: "Revenue & growth",
    tone: (ytdVarPct ?? 0) >= 0 ? "good" : "watch",
    body:
      `YTD revenue of ${big(d.ytdRevenue)} across ${d.monthsActual} months is ${aheadBehind} the plan of ${big(d.ytdAOP)} (${pct(ytdVarPct)}). ` +
      (d.momDeltaPct != null
        ? `Month-on-month, the book ${d.momDeltaPct >= 0 ? "grew" : "softened"} ${pct(d.momDeltaPct)} versus the prior month. `
        : "") +
      `For ${d.periodLabel} itself, revenue of ${big(d.ftmRevenue)} came in ${(ftmVarPct ?? 0) >= 0 ? "above" : "below"} plan (${pct(ftmVarPct)}).`,
  });

  // Profitability
  sections.push({
    heading: "Profitability",
    tone: d.ytdMargin >= 30 ? "good" : "watch",
    body:
      `Operating profit of ${big(d.ytdNet)} represents a ${d.ytdMargin.toFixed(1)}% margin YTD. ` +
      `The current month is running at ${d.ftmMargin.toFixed(1)}%, ${d.ftmMargin >= d.ytdMargin ? "holding above" : "slightly below"} the year-to-date average — ` +
      `${d.ytdMargin >= 30 ? "a healthy level for the brokerage book." : "margin discipline on mid- and back-office cost is the lever to watch."}`,
  });

  // Vertical performance
  if (top.length > 0) {
    sections.push({
      heading: "Vertical performance",
      tone: "neutral",
      body:
        `Leading the book: ${top.map((v) => `${v.name} (${pct(v.varPct)} vs plan)`).join(", ")}. ` +
        (bottom.length > 0 && bottom[0].name !== top[0].name
          ? `Lagging: ${bottom.filter((b) => (b.varPct ?? 0) < (top[0].varPct ?? 0)).map((v) => `${v.name} (${pct(v.varPct)})`).join(", ")}.`
          : ""),
    });
  }

  // Watch list
  sections.push({
    heading: "Watch list",
    tone: behindCount > 0 ? "watch" : "good",
    body:
      behindCount > 0
        ? `${behindCount} of ${sorted.length} verticals are tracking below plan. Priority follow-ups: ${bottom
            .filter((v) => (v.varPct ?? 0) < 0)
            .map((v) => `${v.name} (${big(v.aop - v.revenue)} gap to plan)`)
            .join("; ")}. Recommend a focused review with these business heads before month-end.`
        : `All reporting verticals are at or above plan — maintain momentum and lock the LE for the remaining months.`,
  });

  return { headline, sections };
}
