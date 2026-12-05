"use client";

import { useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

export type MisDeck = {
  org: string;
  fy: string;
  asAt: string;
  monthsPosted: number;
  company: {
    revenue: number; cost: number; ebitda: number; pat: number; margin: number; patMargin: number;
    aopRevenue: number; aopCost: number; aopEbitda: number; taxRate: number;
  };
  monthly: { label: string; revenue: number; expense: number; netIncome: number }[];
  verticals: { name: string; actual: number; aop: number; attainment: number }[];
  costLines: { name: string; aop: number; actual: number }[];
};

const L = (v: number) => `₹${(v / 1e5).toFixed(1)}L`;
const NAVY = "1C3687", RED = "ED1B2F", GREEN = "00875A", GOLD = "D68910", INK = "0B1220", MUT = "64748B", BG = "F4F6FB";

export default function MisDeckClient({ deck }: { deck: MisDeck }) {
  const [busy, setBusy] = useState(false);
  const c = deck.company;
  const attain = c.aopRevenue > 0 ? (c.revenue / c.aopRevenue) * 100 : 0;
  const onPlan = deck.verticals.filter((v) => v.attainment >= 95).length;

  async function downloadPPT() {
    setBusy(true);
    try {
      const PptxGenJS = (await import("pptxgenjs")).default;
      const p = new PptxGenJS();
      p.layout = "LAYOUT_WIDE";
      p.author = "FINMIND AI";
      p.company = deck.org;
      const W = 13.33;
      const money = (v: number) => `₹${(v / 1e5).toFixed(1)} L`;
      const sign = (v: number) => `${v >= 0 ? "+" : "−"}₹${Math.abs(v / 1e5).toFixed(1)} L`;

      // ── Slide 1: Cover ──
      const s1 = p.addSlide();
      s1.background = { color: NAVY };
      s1.addShape(p.ShapeType.rect, { x: 0, y: 5.0, w: W, h: 0.09, fill: { color: RED } });
      s1.addText("MONTHLY MIS REVIEW", { x: 0.8, y: 2.1, w: 11.7, h: 0.6, fontSize: 34, bold: true, color: "FFFFFF", fontFace: "Arial" });
      s1.addText(`${deck.fy}  ·  as at ${deck.asAt}`, { x: 0.8, y: 2.95, w: 11.7, h: 0.5, fontSize: 20, color: "D7DEF5" });
      s1.addText(deck.org, { x: 0.8, y: 3.5, w: 11.7, h: 0.5, fontSize: 16, color: "AAB6E0" });
      s1.addText(`${deck.monthsPosted} months closed`, { x: 0.8, y: 5.25, w: 6, h: 0.4, fontSize: 12, bold: true, color: "7CF0C0" });
      s1.addText(`Generated ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} · FINMIND AI`, { x: 7.0, y: 5.25, w: 5.5, h: 0.4, fontSize: 11, color: "8EA0D6", align: "right" });

      // ── Slide 2: Executive summary ──
      const s2 = p.addSlide();
      slideTitle(p, s2, "Executive Summary", `as at ${deck.asAt}`);
      const tiles: [string, string, string][] = [
        ["Revenue (YTD)", money(c.revenue), NAVY],
        ["EBITDA", money(c.ebitda), GREEN],
        ["EBITDA Margin", `${c.margin.toFixed(1)}%`, GREEN],
        ["PAT (est.)", money(c.pat), NAVY],
        ["Attainment vs AOP", `${attain.toFixed(0)}%`, attain >= 95 ? GREEN : RED],
        [`Verticals on plan`, `${onPlan}/${deck.verticals.length}`, GOLD],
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
          cell(`${v >= 0 ? "+" : ""}${aop !== 0 ? ((v / aop) * 100).toFixed(1) : "0.0"}%`, { align: "right", color: fav ? GREEN : RED }),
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
        s4.addText("No posted months yet.", { x: 0.8, y: 2.4, w: 11, h: 1, fontSize: 15, color: MUT, italic: true });
      }

      // ── Slide 5: Vertical Scorecard ──
      const s5 = p.addSlide();
      slideTitle(p, s5, "Vertical Scorecard", `${deck.verticals.length} verticals`);
      const vHead = ["Vertical", "AOP", "Actual", "Attainment", "Status"].map((h) => cell(h, { bold: true, color: "FFFFFF", fill: NAVY, align: h === "Vertical" ? "left" : "right" }));
      const vRows = deck.verticals.slice(0, 12).map((v) => {
        const st = v.attainment >= 100 ? "Above" : v.attainment >= 95 ? "On plan" : v.attainment >= 85 ? "At risk" : "Behind";
        const col = v.attainment >= 95 ? GREEN : v.attainment >= 85 ? GOLD : RED;
        return [
          cell(v.name, { align: "left" }),
          cell(money(v.aop), { align: "right", color: MUT }),
          cell(money(v.actual), { align: "right", bold: true }),
          cell(`${v.attainment.toFixed(0)}%`, { align: "right", color: col }),
          cell(st, { align: "right", color: col, bold: true }),
        ];
      });
      s5.addTable([vHead, ...vRows], { x: 0.7, y: 1.55, w: 12.0, colW: [5.2, 1.9, 1.9, 1.7, 1.3], fontSize: 10.5, border: { type: "solid", color: "E2E8F5", pt: 1 }, rowH: 0.36, valign: "middle" });

      // ── Slide 6: Cost Variance ──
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
          cell(`${v >= 0 ? "+" : ""}${l.aop !== 0 ? ((v / l.aop) * 100).toFixed(1) : "0.0"}%`, { align: "right", color: fav ? GREEN : RED }),
        ];
      });
      const cTot = deck.costLines.reduce((t, l) => ({ aop: t.aop + l.aop, actual: t.actual + l.actual }), { aop: 0, actual: 0 });
      const cTotV = cTot.actual - cTot.aop;
      cRows.push([
        cell("Total Operating Cost", { align: "left", bold: true, fill: "EEF2FB" }),
        cell(money(cTot.aop), { align: "right", bold: true, fill: "EEF2FB" }),
        cell(money(cTot.actual), { align: "right", bold: true, fill: "EEF2FB" }),
        cell(sign(cTotV), { align: "right", bold: true, fill: "EEF2FB", color: cTotV <= 0 ? GREEN : RED }),
        cell(`${cTotV >= 0 ? "+" : ""}${cTot.aop ? ((cTotV / cTot.aop) * 100).toFixed(1) : "0.0"}%`, { align: "right", bold: true, fill: "EEF2FB", color: cTotV <= 0 ? GREEN : RED }),
      ]);
      s6.addTable([cHead, ...cRows], { x: 0.7, y: 1.6, w: 11.0, colW: [4.0, 2.0, 2.0, 1.7, 1.3], fontSize: 11.5, border: { type: "solid", color: "E2E8F5", pt: 1 }, rowH: 0.42, valign: "middle" });

      // ── Slide 7: Closing ──
      const s7 = p.addSlide();
      s7.background = { color: NAVY };
      s7.addText("Summary", { x: 0.8, y: 1.6, w: 11.7, h: 0.7, fontSize: 30, bold: true, color: "FFFFFF" });
      s7.addText(
        `As at ${deck.asAt}, revenue of ${money(c.revenue)} is ${attain.toFixed(0)}% of AOP at a ${c.margin.toFixed(1)}% EBITDA margin (${money(c.ebitda)}), with ${onPlan} of ${deck.verticals.length} verticals on plan. Estimated PAT ${money(c.pat)}.`,
        { x: 0.8, y: 2.5, w: 11.2, h: 1.2, fontSize: 15, color: "D7DEF5", lineSpacingMultiple: 1.3 }
      );
      s7.addText("FINMIND AI · Edme MIS Platform", { x: 0.8, y: 6.4, w: 11, h: 0.4, fontSize: 11, color: "8EA0D6" });

      await p.writeFile({ fileName: `MIS-Review-${deck.fy.replace(/\s/g, "")}-${deck.asAt.replace(/\s/g, "")}.pptx` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="py-4 flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="text-[13.5px] font-bold text-navy">Monthly MIS deck · {deck.fy} · as at {deck.asAt}</div>
            <div className="text-[11.5px] text-ink-muted">7 slides — cover, executive summary, P&L vs AOP, revenue &amp; cost trend, vertical scorecard, cost variance, summary. Downloads as an editable PowerPoint.</div>
          </div>
          <button onClick={downloadPPT} disabled={busy}
            className="px-5 py-2 rounded-lg bg-edred text-white text-[13px] font-semibold hover:bg-edred-600 disabled:opacity-60">
            {busy ? "Building deck…" : "⬇ Download MIS Deck (.pptx)"}
          </button>
        </CardBody>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Revenue (YTD)" value={L(c.revenue)} tone="navy" />
        <Tile label="EBITDA" value={L(c.ebitda)} tone="green" sub={`${c.margin.toFixed(1)}% margin`} />
        <Tile label="PAT (est.)" value={L(c.pat)} tone="navy" sub={`after ${c.taxRate.toFixed(0)}% tax`} />
        <Tile label="Attainment vs AOP" value={`${attain.toFixed(0)}%`} tone={attain >= 95 ? "green" : "red"} sub={`${onPlan}/${deck.verticals.length} verticals on plan`} />
      </div>

      <Card>
        <CardHeader title="Deck contents" tag={{ label: "7 slides", tone: "navy" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead><tr><th>#</th><th>Slide</th><th>Contents</th></tr></thead>
            <tbody>
              {[
                ["1", "Cover", `Monthly MIS Review · ${deck.fy} · as at ${deck.asAt}`],
                ["2", "Executive Summary", "Revenue, EBITDA, margin, PAT, attainment, verticals on plan"],
                ["3", "P&L — AOP vs Actual", "Revenue / cost / EBITDA variance + margin & PAT tiles"],
                ["4", "Revenue & Cost Trend", `Monthly bars across ${deck.monthsPosted} closed months`],
                ["5", "Vertical Scorecard", "Each vertical — AOP vs actual, attainment & status"],
                ["6", "Cost Variance", "AOP vs actual by cost line, with totals"],
                ["7", "Summary", "Headline read-out for management"],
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

function Tile({ label, value, tone, sub }: { label: string; value: string; tone: "navy" | "green" | "red" | "gold"; sub?: string }) {
  const color = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <Card>
      <CardBody className="py-3">
        <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className={`font-mono text-[20px] font-bold mt-0.5 ${color}`}>{value}</div>
        {sub && <div className="text-[10px] text-ink-muted mt-0.5">{sub}</div>}
      </CardBody>
    </Card>
  );
}
