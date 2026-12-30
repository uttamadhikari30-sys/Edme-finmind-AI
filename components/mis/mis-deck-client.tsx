"use client";

import { useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import Stat from "@/components/ui/stat";
import { attainment, ON_TRACK, type Attainment } from "@/lib/attainment";
import { tell } from "@/lib/ui/ask";
import { UNASSIGNED } from "@/lib/unassigned";
import { formatCurrencyLakhs, LAKHS } from "@/lib/currency";

export type MisDeck = {
  org: string;
  fy: string;
  asAt: string;
  /** Final or Provisional; empty until months can be closed. */
  state: string;
  monthsPosted: number;
  company: {
    revenue: number; cost: number; ebitda: number; pat: number; margin: number; patMargin: number;
    aopRevenue: number; aopCost: number; aopEbitda: number; taxRate: number;
  };
  monthly: { label: string; revenue: number; expense: number }[];
  /** attainment is null for a vertical without an AOP. */
  verticals: { name: string; actual: number; aop: number; attainment: number | null }[];
  /** Revenue of the company without a vertical, where there is any. */
  rest: { actual: number; aop: number } | null;
  costLines: { name: string; aop: number; actual: number }[];
};

const L = (v: number | string) => <Money v={v} />;
/** Rows of the vertical scorecard that fit on a slide. */
const ROWS = 14;
const NAVY = "1C3687", RED = "ED1B2F", GREEN = "00875A", GOLD = "D68910", INK = "0B1220", MUT = "64748B", BG = "F4F6FB";
const STATUS: Record<Attainment, string> = { Ahead: GREEN, "On track": GREEN, "At risk": GOLD, Behind: RED };

export default function MisDeckClient({ deck }: { deck: MisDeck }) {
  const [busy, setBusy] = useState(false);
  const c = deck.company, asAt = deck.state ? `${deck.asAt} (${deck.state})` : deck.asAt;
  const attain = c.aopRevenue > 0 ? (c.revenue / c.aopRevenue) * 100 : 0, reached = c.aopRevenue > 0 ? `${attain.toFixed(0)}%` : "—";
  const withAop = deck.verticals.filter((v) => v.attainment !== null).length, onTrack = deck.verticals.filter((v) => v.attainment !== null && v.attainment >= ON_TRACK).length;
  // Every vertical is listed, on as many slides as that takes, and the last row is the company.
  const score = [
    ...deck.verticals,
    ...(deck.rest ? [{ name: UNASSIGNED, ...deck.rest, attainment: null }] : []),
    { name: "Company", actual: c.revenue, aop: c.aopRevenue, attainment: c.aopRevenue > 0 ? attain : null },
  ];
  const pages = Array.from({ length: Math.ceil(score.length / ROWS) }, (_, i) => score.slice(i * ROWS, (i + 1) * ROWS)), slides = 6 + pages.length;

  async function downloadPPT() {
    setBusy(true);
    try {
      const PptxGenJS = (await import("pptxgenjs")).default;
      const p = new PptxGenJS();
      p.layout = "LAYOUT_WIDE";
      p.author = "FINMIND AI";
      p.company = deck.org;
      const W = 13.33;
      const money = (v: number) => formatCurrencyLakhs(v, LAKHS);
      const sign = (v: number) => `${v >= 0 ? "+" : ""}${money(v)}`;
      const share = (v: number, aop: number) => (aop > 0 ? `${v >= 0 ? "+" : ""}${((v / aop) * 100).toFixed(1)}%` : "—");

      // ── Slide 1: Cover ──
      const s1 = p.addSlide();
      s1.background = { color: NAVY };
      s1.addShape(p.ShapeType.rect, { x: 0, y: 5.0, w: W, h: 0.09, fill: { color: RED } });
      s1.addText("MONTHLY MIS REVIEW", { x: 0.8, y: 2.1, w: 11.7, h: 0.6, fontSize: 34, bold: true, color: "FFFFFF", fontFace: "Arial" });
      s1.addText(`${deck.fy}  ·  as at ${asAt}`, { x: 0.8, y: 2.95, w: 11.7, h: 0.5, fontSize: 20, color: "D7DEF5" });
      s1.addText(deck.org, { x: 0.8, y: 3.5, w: 11.7, h: 0.5, fontSize: 16, color: "AAB6E0" });
      s1.addText(`${deck.monthsPosted} ${deck.monthsPosted === 1 ? "month" : "months"} posted`, { x: 0.8, y: 5.25, w: 6, h: 0.4, fontSize: 12, bold: true, color: "7CF0C0" });
      s1.addText(`Generated ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} · FINMIND AI`, { x: 7.0, y: 5.25, w: 5.5, h: 0.4, fontSize: 11, color: "8EA0D6", align: "right" });

      // ── Slide 2: Executive summary ──
      const s2 = p.addSlide();
      slideTitle(p, s2, "Executive Summary", `as at ${asAt}`);
      const tiles: [string, string, string][] = [
        ["Revenue (YTD)", money(c.revenue), NAVY],
        ["EBITDA", money(c.ebitda), GREEN],
        ["EBITDA Margin", `${c.margin.toFixed(1)}%`, GREEN],
        ["PAT (est.)", money(c.pat), NAVY],
        ["Achievement vs AOP", reached, c.aopRevenue > 0 ? STATUS[attainment(attain)] : MUT],
        ["Verticals on track", `${onTrack} of ${withAop}`, GOLD],
      ];
      tiles.forEach((t, i) => {
        const col = i % 3, row = Math.floor(i / 3);
        const x = 0.8 + col * 4.0, y = 1.7 + row * 1.9;
        s2.addShape(p.ShapeType.roundRect, { x, y, w: 3.7, h: 1.6, fill: { color: BG }, line: { color: "E2E8F5", width: 1 }, rectRadius: 0.1 });
        s2.addText(t[0].toUpperCase(), { x: x + 0.25, y: y + 0.22, w: 3.2, h: 0.4, fontSize: 11, bold: true, color: MUT });
        s2.addText(t[1], { x: x + 0.25, y: y + 0.6, w: 3.2, h: 0.7, fontSize: 26, bold: true, color: t[2] });
      });

      // ── Slide 3: P&L — AOP vs Actual ──
      const s3 = p.addSlide();
      slideTitle(p, s3, "P&L — AOP vs Actual", deck.fy);
      const plHead = ["Line", "AOP", "Actual", "Variance", "Var %"].map((h) => cell(h, { bold: true, color: "FFFFFF", fill: NAVY, align: h === "Line" ? "left" : "right" }));
      const plData: [string, number, number, "up" | "down"][] = [
        ["Revenue", c.aopRevenue, c.revenue, "up"],
        ["Operating Cost", c.aopCost, c.cost, "down"],
        ["EBITDA", c.aopEbitda, c.ebitda, "up"],
      ];
      const plRows = plData.map(([label, aop, act, good]) => {
        const v = act - aop;
        const fav = good === "up" ? v >= 0 : v <= 0;
        return [
          cell(label, { align: "left", bold: label === "EBITDA" }),
          cell(money(aop), { align: "right", color: MUT }),
          cell(money(act), { align: "right", bold: label === "EBITDA" }),
          cell(sign(v), { align: "right", color: fav ? GREEN : RED }),
          cell(share(v, aop), { align: "right", color: fav ? GREEN : RED }),
        ];
      });
      s3.addTable([plHead, ...plRows], { x: 0.7, y: 1.6, w: 8.0, colW: [2.6, 1.6, 1.6, 1.3, 0.9], fontSize: 12, border: { type: "solid", color: "E2E8F5", pt: 1 }, rowH: 0.5, valign: "middle" });
      s3.addShape(p.ShapeType.roundRect, { x: 9.0, y: 1.6, w: 3.5, h: 1.3, fill: { color: BG }, line: { color: "E2E8F5", width: 1 }, rectRadius: 0.1 });
      s3.addText("EBITDA MARGIN", { x: 9.2, y: 1.72, w: 3.1, h: 0.3, fontSize: 11, bold: true, color: MUT });
      s3.addText(`${c.margin.toFixed(1)}%`, { x: 9.2, y: 2.02, w: 3.1, h: 0.7, fontSize: 28, bold: true, color: GREEN });
      s3.addShape(p.ShapeType.roundRect, { x: 9.0, y: 3.1, w: 3.5, h: 1.3, fill: { color: BG }, line: { color: "E2E8F5", width: 1 }, rectRadius: 0.1 });
      s3.addText(`PAT (after ${c.taxRate.toFixed(0)}% tax)`, { x: 9.2, y: 3.22, w: 3.1, h: 0.3, fontSize: 11, bold: true, color: MUT });
      s3.addText(money(c.pat), { x: 9.2, y: 3.52, w: 3.1, h: 0.7, fontSize: 26, bold: true, color: NAVY });

      // ── Slide 4: Revenue & Cost Trend ──
      const s4 = p.addSlide();
      slideTitle(p, s4, "Revenue & Cost Trend", `${deck.monthsPosted} months`);
      if (deck.monthly.length) {
        const labels = deck.monthly.map((m) => m.label.replace(" 20", " '"));
        s4.addChart(
          p.ChartType.bar,
          [
            { name: "Revenue", labels, values: deck.monthly.map((m) => +(m.revenue / 1e5).toFixed(1)) },
            { name: "Expense", labels, values: deck.monthly.map((m) => +(m.expense / 1e5).toFixed(1)) },
          ],
          { x: 0.7, y: 1.5, w: 12.0, h: 5.2, barDir: "col", chartColors: [NAVY, RED], showLegend: true, legendPos: "b", showValue: false, catAxisLabelFontSize: 10, valAxisTitle: "₹ Lakh", showTitle: false }
        );
      } else {
        s4.addText("No months have been posted.", { x: 0.8, y: 2.4, w: 11, h: 1, fontSize: 15, color: MUT, italic: true });
      }

      // ── Vertical Scorecard ──
      const vHead = ["Vertical", "AOP", "Actual", "Achievement", "Status"].map((h) => cell(h, { bold: true, color: "FFFFFF", fill: NAVY, align: h === "Vertical" ? "left" : "right" }));
      pages.forEach((list, i) => {
        const s = p.addSlide();
        slideTitle(p, s, "Vertical Scorecard", pages.length > 1 ? `${i + 1} of ${pages.length}` : `${deck.verticals.length} verticals`);
        const rows = list.map((v) => {
          const a = v.attainment, total = v === score[score.length - 1];
          const st = v.name === UNASSIGNED ? "—" : a === null ? "No AOP" : attainment(a);
          const col = a === null ? MUT : STATUS[attainment(a)], fill = total ? "EEF2FB" : undefined;
          return [
            cell(v.name, { align: "left", bold: total, fill }),
            cell(money(v.aop), { align: "right", color: MUT, bold: total, fill }),
            cell(money(v.actual), { align: "right", bold: true, fill }),
            cell(a === null ? "—" : `${a.toFixed(0)}%`, { align: "right", color: col, bold: total, fill }),
            cell(st, { align: "right", color: col, bold: true, fill }),
          ];
        });
        s.addTable([vHead, ...rows], { x: 0.7, y: 1.55, w: 12.0, colW: [5.2, 1.9, 1.9, 1.7, 1.3], fontSize: 10.5, border: { type: "solid", color: "E2E8F5", pt: 1 }, rowH: 0.36, valign: "middle" });
      });

      // ── Cost Variance ──
      const s6 = p.addSlide();
      slideTitle(p, s6, "Cost Variance", deck.fy);
      const cHead = ["Cost Line", "AOP", "Actual", "Variance", "Var %"].map((h) => cell(h, { bold: true, color: "FFFFFF", fill: NAVY, align: h === "Cost Line" ? "left" : "right" }));
      const cRows = deck.costLines.map((l) => {
        const v = l.actual - l.aop;
        const fav = v <= 0;
        return [
          cell(l.name, { align: "left" }),
          cell(money(l.aop), { align: "right", color: MUT }),
          cell(money(l.actual), { align: "right", bold: true }),
          cell(sign(v), { align: "right", color: fav ? GREEN : RED }),
          cell(share(v, l.aop), { align: "right", color: fav ? GREEN : RED }),
        ];
      });
      const cTot = deck.costLines.reduce((t, l) => ({ aop: t.aop + l.aop, actual: t.actual + l.actual }), { aop: 0, actual: 0 });
      const cTotV = cTot.actual - cTot.aop;
      cRows.push([
        cell("Total Operating Cost", { align: "left", bold: true, fill: "EEF2FB" }),
        cell(money(cTot.aop), { align: "right", bold: true, fill: "EEF2FB" }),
        cell(money(cTot.actual), { align: "right", bold: true, fill: "EEF2FB" }),
        cell(sign(cTotV), { align: "right", bold: true, fill: "EEF2FB", color: cTotV <= 0 ? GREEN : RED }),
        cell(share(cTotV, cTot.aop), { align: "right", bold: true, fill: "EEF2FB", color: cTotV <= 0 ? GREEN : RED }),
      ]);
      s6.addTable([cHead, ...cRows], { x: 0.7, y: 1.6, w: 11.0, colW: [4.0, 2.0, 2.0, 1.7, 1.3], fontSize: 11.5, border: { type: "solid", color: "E2E8F5", pt: 1 }, rowH: 0.42, valign: "middle" });

      // ── Closing ──
      const s7 = p.addSlide();
      s7.background = { color: NAVY };
      s7.addText("Summary", { x: 0.8, y: 1.6, w: 11.7, h: 0.7, fontSize: 30, bold: true, color: "FFFFFF" });
      s7.addText(
        `As at ${asAt}, ${withAop ? `revenue of ${money(c.revenue)} is ${reached} of AOP` : `revenue is ${money(c.revenue)}`} at a ${c.margin.toFixed(1)}% EBITDA margin (${money(c.ebitda)})${withAop ? `, with ${onTrack} of ${withAop} verticals on track` : ""}. Estimated PAT ${money(c.pat)}.`,
        { x: 0.8, y: 2.5, w: 11.2, h: 1.2, fontSize: 15, color: "D7DEF5", lineSpacingMultiple: 1.3 }
      );
      s7.addText("FINMIND AI · Edme MIS Platform", { x: 0.8, y: 6.4, w: 11, h: 0.4, fontSize: 11, color: "8EA0D6" });

      await p.writeFile({ fileName: `MIS-Review-${deck.fy.replace(/\s/g, "")}-${deck.asAt.replace(/\s/g, "")}.pptx` });
    } catch (e) {
      console.error("MIS presentation", e);
      await tell("The presentation could not be prepared", "Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="py-4 flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="text-[13.5px] font-bold text-navy">Monthly MIS presentation, {deck.fy}, as at {asAt}</div>
            <div className="text-[11.5px] text-ink-muted">Cover, executive summary, P&amp;L against AOP, revenue and cost trend, vertical scorecard, cost variance and summary. Downloads as an editable PowerPoint.</div>
          </div>
          <button onClick={downloadPPT} disabled={busy}
            className="px-5 py-2 rounded-lg bg-edred text-white text-[13px] font-semibold hover:bg-edred-600 disabled:opacity-60">
            {busy ? "Preparing presentation…" : "Download presentation"}
          </button>
        </CardBody>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Revenue (YTD)" value={L(c.revenue)} tone="navy" />
        <Stat label="EBITDA" value={L(c.ebitda)} tone="green" sub={`${c.margin.toFixed(1)}% margin`} />
        <Stat label="PAT (est.)" value={L(c.pat)} tone="navy" sub={`after ${c.taxRate.toFixed(0)}% tax`} />
        <Stat label="Achievement vs AOP" value={reached} tone={!withAop ? "navy" : attain >= ON_TRACK ? "green" : "red"} sub={withAop ? `${onTrack} of ${withAop} verticals on track` : "no AOP for this year yet"} />
      </div>

      <Card>
        <CardHeader title="Presentation contents" tag={{ label: `${slides} slides`, tone: "navy" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead><tr><th>No.</th><th>Slide</th><th>Contents</th></tr></thead>
            <tbody>
              {[
                ["1", "Cover", `Monthly MIS Review, ${deck.fy}, as at ${asAt}`],
                ["2", "Executive Summary", "Revenue, EBITDA, margin, PAT, achievement, verticals on track"],
                ["3", "P&L, AOP vs Actual", "Variance of revenue, cost and EBITDA, with margin and PAT"],
                ["4", "Revenue & Cost Trend", `The ${deck.monthsPosted} posted months`],
                [pages.length > 1 ? `5 to ${slides - 2}` : "5", "Vertical Scorecard", "Every vertical: AOP, actual, achievement and status, with the company total"],
                [`${slides - 1}`, "Cost Variance", "AOP and actual by cost line, with totals"],
                [`${slides}`, "Summary", "Summary for management"],
              ].map((r) => (
                <tr key={r[0]}>
                  <td className="text-ink-muted">{r[0]}</td>
                  <td className="font-semibold">{r[1]}</td>
                  <td className="text-ink-subtle">{r[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}

function cell(text: string, opts: { align?: "left" | "right" | "center"; bold?: boolean; color?: string; fill?: string; fontSize?: number } = {}) {
  const options: any = { align: opts.align ?? "left", bold: !!opts.bold, color: opts.color ?? INK, fontSize: opts.fontSize ?? 11, valign: "middle" };
  if (opts.fill) options.fill = { color: opts.fill };
  return { text: String(text), options };
}

function slideTitle(p: any, s: any, title: string, sub: string) {
  s.addText(title, { x: 0.7, y: 0.35, w: 9, h: 0.5, fontSize: 22, bold: true, color: NAVY, fontFace: "Arial" });
  s.addText(sub, { x: 9.6, y: 0.45, w: 3.0, h: 0.4, fontSize: 12, color: MUT, align: "right" });
  s.addShape(p.ShapeType.rect, { x: 0.7, y: 1.05, w: 11.9, h: 0.03, fill: { color: RED } });
}

