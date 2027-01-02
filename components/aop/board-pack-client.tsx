"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import type { SummaryLine, summaryLines } from "@/lib/aop-financials";
import type { Figures, ScenarioRow } from "@/lib/aop/scenarios";
import { beforeCost } from "@/lib/aop/status";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";

export type DeckData = {
  org: string; planFy: string; basisFy: string; status: "draft" | "frozen" | "approved";
  /** Which scenario the figures show, in words. null for the plan as saved. */ scenario: string | null;
  /** The saved plan. What the Board is asked to approve, whatever the scenario. */ plan: Figures;
  total: Figures; rows: ScenarioRow[]; /** Plans still without mid office and support cost. */ uncosted: number;
  lines: ReturnType<typeof summaryLines>; ebitdaMargin: number; patMargin: number;
  /** Commission and variable pay that only the statements carry. */ schedules: number;
  /** An opening balance sheet was entered. */ hasSheet: boolean; /** Assets less equity and liabilities. */ difference: number;
};

const pct = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`);
const VERSION = { draft: "Open for entry", frozen: "Frozen", approved: "Approved by the Board" };
// Brand colours of the slides.
const NAVY = "1C3687", RED = "ED1B2F", GREEN = "00875A", INK = "0B1220", MUT = "64748B", BG = "F4F6FB", RULE = "E2E8F5", TOTAL = "EEF2FB";
/** Verticals that fit on one slide. */
const PER_SLIDE = 14;

export default function BoardPackClient({ deck }: { deck: DeckData }) {
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), currency = useCurrency();
  const { plan, total, scenario, planFy } = deck, paid = total.fees >= 1, before = deck.uncosted ? `EBITDA is ${beforeCost(deck.uncosted).toLowerCase()}, which Finance has not added yet.` : "";
  if (!deck.rows.some((r) => r.revenue > 0 || r.cost > 0)) return <Card><EmptyState title="No AOP to present yet" body={`The presentation is prepared from the saved ${planFy} plans.`} cta={{ label: "Open Board Review", href: "/aop-board" }} /></Card>;

  async function download() {
    setBusy(true); setFailed(false);
    try {
      const PptxGenJS = (await import("pptxgenjs")).default;
      const p = new PptxGenJS();
      p.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
      p.author = "FINMIND AI";
      p.company = deck.org;
      const money = (v: number) => formatCurrencyLakhs(v, currency), border = { type: "solid", color: RULE, pt: 1 } as const;
      const page = (title: string) => { const s = p.addSlide(); slideTitle(p, s, title, planFy, scenario); return s; };

      // Cover
      const cover = p.addSlide();
      cover.background = { color: NAVY };
      cover.addShape(p.ShapeType.rect, { x: 0, y: 5.0, w: 13.33, h: 0.09, fill: { color: RED } });
      cover.addText("ANNUAL OPERATING PLAN", { x: 0.8, y: 2.1, w: 11.7, h: 0.6, fontSize: 34, bold: true, color: "FFFFFF", fontFace: "Arial" });
      cover.addText(`${planFy}  ·  Board Approval`, { x: 0.8, y: 2.95, w: 11.7, h: 0.5, fontSize: 20, color: "D7DEF5" });
      cover.addText(deck.org, { x: 0.8, y: 3.5, w: 11.7, h: 0.5, fontSize: 16, color: "AAB6E0" });
      if (scenario) {
        cover.addShape(p.ShapeType.roundRect, { x: 0.8, y: 4.15, w: 7.6, h: 0.55, fill: { color: "2A47A0" }, line: { color: "5E7AD6", width: 1 }, rectRadius: 0.08 });
        cover.addText(`${scenario}, for discussion`, { x: 1.0, y: 4.18, w: 7.2, h: 0.5, fontSize: 13, bold: true, color: "FFFFFF", valign: "middle" });
      }
      cover.addText(`Status: ${VERSION[deck.status]}`, { x: 0.8, y: 5.25, w: 6, h: 0.4, fontSize: 12, bold: true, color: "FFFFFF" });
      cover.addText(new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }), { x: 7.0, y: 5.25, w: 5.5, h: 0.4, fontSize: 11, color: "AAB6E0", align: "right" });

      // Executive summary
      const s2 = page("Executive Summary");
      const tiles: [string, string, string][] = [
        ["Committed brokerage", money(total.revenue), GREEN],
        ["Total cost", money(total.cost), INK],
        ["EBITDA", money(total.ebitda), NAVY],
        ["EBITDA margin", `${total.margin.toFixed(1)}%`, NAVY],
        [`Growth on ${deck.basisFy} Latest Estimate`, pct(total.growth), NAVY],
        ["Verticals with a plan", String(deck.rows.filter((r) => r.revenue > 0).length), NAVY],
      ];
      tiles.forEach(([label, value, color], i) => {
        const x = 0.8 + (i % 3) * 4.0, y = 1.7 + Math.floor(i / 3) * 1.9;
        s2.addShape(p.ShapeType.roundRect, { x, y, w: 3.7, h: 1.6, fill: { color: BG }, line: { color: RULE, width: 1 }, rectRadius: 0.1 });
        s2.addText(label, { x: x + 0.25, y: y + 0.22, w: 3.2, h: 0.4, fontSize: 12, bold: true, color: MUT });
        s2.addText(value, { x: x + 0.25, y: y + 0.6, w: 3.2, h: 0.7, fontSize: 24, bold: true, color });
      });
      if (scenario) s2.addText(`The AOP as saved: committed brokerage ${money(plan.revenue)}, EBITDA ${money(plan.ebitda)}, EBITDA margin ${plan.margin.toFixed(1)}%.`, { x: 0.8, y: 5.75, w: 11.7, h: 0.4, fontSize: 12, color: MUT });
      if (before) s2.addText(before, { x: 0.8, y: 6.15, w: 11.7, h: 0.4, fontSize: 12, bold: true, color: INK });
      if (paid) s2.addText(`Total cost includes distribution fees of ${money(total.fees)}, which Retail pays out of its brokerage.`, { x: 0.8, y: 6.55, w: 11.7, h: 0.4, fontSize: 12, color: MUT });

      // AOP by vertical, over as many slides as it takes
      const heads = ["Vertical", "Brokerage", "Cost", "EBITDA", "EBITDA margin", "Growth"].map((h, i) => cell(h, { bold: true, color: "FFFFFF", fill: NAVY, align: i ? "right" : "left" }));
      const figures = (f: Figures, o: Parameters<typeof cell>[1] = {}) => [money(f.revenue), money(f.cost), money(f.ebitda), f.revenue > 0 ? `${f.margin.toFixed(1)}%` : "—", pct(f.growth)].map((t, i) => cell(t, { align: "right", bold: i === 2, color: i === 2 ? NAVY : INK, ...o }));
      const parts = Math.ceil(deck.rows.length / PER_SLIDE);
      for (let i = 0; i < parts; i++) {
        const list = deck.rows.slice(i * PER_SLIDE, (i + 1) * PER_SLIDE).map((r) => [cell(`${r.code} · ${r.name}`), ...figures(r)]);
        if (i === parts - 1) list.push([cell("Company", { bold: true, fill: TOTAL }), ...figures(total, { bold: true, fill: TOTAL })]);
        page(parts > 1 ? `AOP by Vertical (${i + 1} of ${parts})` : "AOP by Vertical").addTable([heads, ...list], { x: 0.6, y: 1.6, w: 12.1, colW: [4.1, 1.75, 1.6, 1.75, 1.6, 1.3], fontSize: 11, border, valign: "middle", rowH: 0.34 });
      }

      // Statements: each group of rows adds up to its total
      const table = (rows: SummaryLine[], fontSize: number) => rows.map((r) => [cell(r.label, { bold: r.strong, fill: r.strong ? TOTAL : undefined, fontSize }), cell(money(r.v), { align: "right", bold: r.strong, fill: r.strong ? TOTAL : undefined, color: r.strong ? NAVY : INK, fontSize })]);
      const s4 = page("AOP Profit & Loss");
      s4.addTable(table(deck.lines.pl, 13), { x: 0.8, y: 1.6, w: 7.4, colW: [4.8, 2.6], border, rowH: 0.4, valign: "middle" });
      ([["EBITDA margin", deck.ebitdaMargin], ["Profit after tax margin", deck.patMargin]] as const).forEach(([label, v], i) => {
        s4.addShape(p.ShapeType.roundRect, { x: 8.6, y: 1.6 + i * 1.6, w: 3.9, h: 1.4, fill: { color: BG }, line: { color: RULE, width: 1 }, rectRadius: 0.1 });
        s4.addText(label, { x: 8.8, y: 1.75 + i * 1.6, w: 3.5, h: 0.3, fontSize: 12, bold: true, color: MUT });
        s4.addText(`${v.toFixed(1)}%`, { x: 8.8, y: 2.05 + i * 1.6, w: 3.5, h: 0.8, fontSize: 28, bold: true, color: NAVY });
      });
      if (deck.schedules >= 1) s4.addText(`EBITDA here is after commission and variable pay of ${money(deck.schedules)} from the statement schedules.`, { x: 0.8, y: 6.7, w: 11.7, h: 0.35, fontSize: 11, color: MUT });

      if (deck.hasSheet) {
        const s5 = page("Balance Sheet & Cash Flow"), group = (title: string, rows: SummaryLine[], x: number) => {
          s5.addText(title, { x, y: 1.4, w: 3.9, h: 0.35, fontSize: 13, bold: true, color: NAVY });
          s5.addTable(table(rows, 11), { x, y: 1.8, w: 3.9, colW: [2.4, 1.5], border, rowH: 0.36, valign: "middle" });
        };
        group("Assets at the year end", deck.lines.assets, 0.6); group("Equity and liabilities at the year end", deck.lines.funding, 4.7); group("Cash flow of the year", deck.lines.cash, 8.8);
        if (Math.abs(deck.difference) >= 1) s5.addText(`Assets differ from equity and liabilities by ${money(deck.difference)}, carried from the opening balance sheet.`, { x: 0.6, y: 6.7, w: 12.1, h: 0.35, fontSize: 11, color: MUT });
      }

      // Approval: always the plan as saved
      const last = p.addSlide();
      last.background = { color: NAVY };
      last.addText("Board Approval", { x: 0.8, y: 1.6, w: 11.7, h: 0.7, fontSize: 30, bold: true, color: "FFFFFF" });
      const asked = `the ${planFy} Annual Operating Plan with committed brokerage of ${money(plan.revenue)} and EBITDA of ${money(plan.ebitda)}, an EBITDA margin of ${plan.margin.toFixed(1)}%.`;
      last.addText(deck.status === "approved" ? `The Board has approved ${asked}` : `The Board is requested to approve ${asked}`, { x: 0.8, y: 2.5, w: 11.0, h: 1.0, fontSize: 15, color: "D7DEF5", lineSpacingMultiple: 1.3 });
      if (scenario) last.addText("These are the figures of the AOP as saved. The scenario on the earlier slides is for discussion only.", { x: 0.8, y: 3.6, w: 11.0, h: 0.5, fontSize: 12, color: "AAB6E0" });
      if (before) last.addText(before, { x: 0.8, y: 4.05, w: 11.0, h: 0.5, fontSize: 12, bold: true, color: "FFFFFF" });
      ["Chief Executive Officer", "Chief Financial Officer", "Chairperson"].forEach((role, i) => {
        const x = 0.9 + i * 4.0;
        last.addShape(p.ShapeType.line, { x, y: 5.2, w: 3.3, h: 0, line: { color: "8EA0D6", width: 1 } });
        last.addText(role, { x, y: 5.3, w: 3.3, h: 0.4, fontSize: 12, color: "AAB6E0" });
      });

      await p.writeFile({ fileName: `AOP-Board-Presentation-${planFy.replace(/\s/g, "")}${scenario ? "-Scenario" : ""}.pptx` });
    } catch (e) {
      console.error("[board-presentation]", e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="min-w-[260px] flex-1">
            <p className="text-[14px] font-semibold text-ink">Board approval presentation, {planFy}</p>
            <p className="mt-0.5 max-w-[95ch] text-[12.5px] text-ink-muted">
              Cover, executive summary, AOP by vertical, P&amp;L{deck.hasSheet ? ", balance sheet and cash flow" : ""}, and the approval page, as an editable PowerPoint file.
              {scenario && ` The figures show this scenario: ${scenario}. The approval page always asks for the AOP as saved.`}
            </p>
            {scenario && <Link href="/aop-board-pack" className="mt-1 inline-block text-[12.5px] font-semibold text-navy underline underline-offset-2">Use the AOP as saved</Link>}
          </div>
          <button type="button" onClick={download} disabled={busy} className="rounded-lg bg-navy px-5 py-2 text-[13px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{busy ? "Preparing…" : "Download presentation"}</button>
        </CardBody>
        {failed && <p role="status" className="border-t border-[var(--border-2)] px-5 py-2.5 text-[13px] font-semibold text-edred">The presentation could not be prepared. Please try again.</p>}
        {before && <p className="border-t border-[var(--border-2)] px-5 py-2.5 text-[12.5px] text-ink-muted">{before} The presentation says so. <Link href="/aop-approvals" className="font-semibold text-navy underline underline-offset-2">Open AOP Approvals</Link></p>}
        {(!deck.hasSheet || Math.abs(deck.difference) >= 1) && (
          <p className="border-t border-[var(--border-2)] px-5 py-2.5 text-[12.5px] text-ink-muted">
            {!deck.hasSheet ? "The balance sheet and cash flow slide is left out, because the opening balance sheet is not entered. " : <>Assets differ from equity and liabilities by <Money v={deck.difference} />, because the opening balance sheet does not balance. </>}
            <Link href="/aop-pl?statement=bs" className="font-semibold text-navy underline underline-offset-2">Open the Balance Sheet</Link>
          </p>
        )}
      </Card>

      <Stats>
        <Stat label="Committed brokerage" value={<Money v={total.revenue} />} sub={scenario ? <>Plan <Money v={plan.revenue} /></> : undefined} />
        <Stat label="Total cost" value={<Money v={total.cost} />} sub={<>{scenario && <>Plan <Money v={plan.cost} /></>}{paid && <span className="block">With distribution fees of <Money v={total.fees} /></span>}</>} />
        <Stat label="EBITDA" value={<Money v={total.ebitda} />} sub={<>{total.margin.toFixed(1)}% margin{scenario && <>, plan <Money v={plan.ebitda} /></>}</>} />
        <Stat label={`Growth on the ${deck.basisFy} Latest Estimate`} value={pct(total.growth)} sub={scenario ? `Plan ${pct(plan.growth)}` : undefined} />
      </Stats>

      <Card>
        <CardHeader title="AOP by vertical" tag={scenario ? { label: scenario, tone: "gold" } : { label: `${deck.rows.length} verticals`, tone: "navy" }} />
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table">
            <thead><tr><th>Vertical</th><th className="r">Brokerage</th><th className="r">Cost</th><th className="r">EBITDA</th><th className="r">EBITDA margin</th><th className="r">Growth</th></tr></thead>
            <tbody>
              {deck.rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap font-semibold text-ink">{r.name}<span className="ml-1.5 text-[12px] font-normal text-ink-subtle">{r.code}</span></td>
                  <td className="r"><Money v={r.revenue} /></td>
                  <td className="r text-ink-muted"><Money v={r.cost} /></td>
                  <td className="r font-semibold text-ink"><Money v={r.ebitda} /></td>
                  <td className="r">{r.revenue > 0 ? `${r.margin.toFixed(1)}%` : "—"}</td>
                  <td className="r">{pct(r.growth)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--border)] font-bold">
                <td>Company</td><td className="r"><Money v={total.revenue} /></td><td className="r"><Money v={total.cost} /></td><td className="r"><Money v={total.ebitda} /></td>
                <td className="r">{total.revenue > 0 ? `${total.margin.toFixed(1)}%` : "—"}</td><td className="r">{pct(total.growth)}</td>
              </tr>
            </tfoot>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}

// PowerPoint helpers
function cell(text: string, opts: { align?: "left" | "right" | "center"; bold?: boolean; color?: string; fill?: string; fontSize?: number } = {}) {
  const options: any = { align: opts.align ?? "left", bold: !!opts.bold, color: opts.color ?? INK, fontSize: opts.fontSize ?? 11, valign: "middle" };
  if (opts.fill) options.fill = { color: opts.fill };
  return { text, options };
}

/** Title, year and rule. A slide that shows a scenario names it under the year. */
function slideTitle(p: any, s: any, title: string, year: string, scenario: string | null) {
  s.addText(title, { x: 0.7, y: 0.35, w: 7.4, h: 0.5, fontSize: 22, bold: true, color: NAVY, fontFace: "Arial" });
  s.addText(year, { x: 8.2, y: scenario ? 0.25 : 0.45, w: 4.4, h: 0.4, fontSize: 12, color: MUT, align: "right" });
  if (scenario) s.addText(scenario, { x: 6.2, y: 0.6, w: 6.4, h: 0.35, fontSize: 11, bold: true, color: NAVY, align: "right" });
  s.addShape(p.ShapeType.rect, { x: 0.7, y: 1.05, w: 11.9, h: 0.03, fill: { color: RED } });
}
