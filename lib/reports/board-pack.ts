"use client";

import { tell } from "@/lib/ui/ask";
import { createClient } from "@/lib/supabase/client";
import { rowsOf } from "@/lib/supabase/rows";
import { loadPerformance } from "@/lib/performance";
import { loadMonths, standingOf } from "@/lib/periods";
import { unassigned, UNASSIGNED } from "@/lib/unassigned";
import { formatCurrencyLakhs, LAKHS } from "@/lib/currency";
import { downloadExcel, escapeHtml } from "@/lib/export";
import { cellOf, type Cell, type Grid, type Sheet } from "@/lib/excel-table";

/**
 * Live data shape used by all three exports (PPT / PDF / Excel).
 */
export type BoardData = {
  orgName: string;
  periodLabel: string;
  generatedAt: string;
  revenue: number;
  expense: number;
  ebitda: number;
  margin: number;
  expenseRatio: number;
  patEst: number;
  monthly: Array<{ period_label: string; revenue: number; expense: number; ebitda: number }>;
  /** By revenue, then what has no vertical, then the company: the rows add up to the last one. */
  verticals: Array<{ code: string; name: string; revenue: number; expense: number; ebitda: number; margin: number; total?: boolean }>;
  topInsights: string[];
};

const L = (n: number) => formatCurrencyLakhs(n, LAKHS);
const fileName = (d: BoardData) => `${d.orgName}-BoardPack-${d.periodLabel}`.replace(/\s+/g, "");
/** EBITDA margin the reports are read against. */
const MARGIN = 15;

/** Fetch live data needed for the board pack. null while no month has been posted. */
export async function fetchBoardData(): Promise<BoardData | null> {
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership, error } = await supabase
    .from("org_members")
    .select("org_id, organizations(name)")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single();
  if (error) throw error;
  const orgId = (membership as any).org_id as string;
  const orgName = ((membership as any).organizations as any)?.name ?? "Edme Insurance Brokers Limited";

  const [perf, { ended, endedIds }, monthlyQ, unitsQ] = await Promise.all([
    loadPerformance(supabase, orgId),
    loadMonths(supabase, orgId),
    supabase.rpc("fn_monthly_pl", { p_org_id: orgId }),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
  ]);
  if (!perf.months) return null;

  // Vertical breakdown
  const row = (code: string, name: string, v: { revenue: number; expense: number }) => ({ code, name, revenue: v.revenue, expense: v.expense, ebitda: v.revenue - v.expense, margin: v.revenue > 0 ? ((v.revenue - v.expense) / v.revenue) * 100 : 0 });
  const units = rowsOf(unitsQ), own = units.map((b) => row(b.code, b.name, perf.of(b.id))).sort((a, b) => b.revenue - a.revenue), rest = unassigned(perf, units.map((b) => b.id));
  const verticals = [...own, ...(rest && (Math.abs(rest.revenue) >= 1 || Math.abs(rest.expense) >= 1) ? [row("", UNASSIGNED, rest)] : []), { ...row("", "Company", perf.company), total: true }];

  const revenue = perf.company.revenue;
  const expense = perf.company.expense;
  const ebitda = revenue - expense;
  const margin = revenue > 0 ? (ebitda / revenue) * 100 : 0;
  const expenseRatio = revenue > 0 ? (expense / revenue) * 100 : 0;
  const patEst = ebitda > 0 ? ebitda * 0.75 : ebitda;

  const insights: string[] = [], state = standingOf(ended);
  if (revenue > 0) {
    insights.push(`Revenue to date: ${L(revenue)} with ${margin.toFixed(1)}% EBITDA margin.`);
    insights.push(margin >= MARGIN ? `EBITDA margin is above the ${MARGIN}% threshold.` : `EBITDA margin is below the ${MARGIN}% threshold; overhead allocation should be reviewed.`);
    const topVertical = own[0];
    if (topVertical && topVertical.revenue > 0)
      insights.push(`Top vertical: ${topVertical.name} at ${L(topVertical.revenue)} (${topVertical.margin.toFixed(1)}% margin).`);
    if (expenseRatio > 80) insights.push(`Expense ratio at ${expenseRatio.toFixed(1)}%; the largest expense accounts should be reviewed.`);
  } else {
    insights.push("The posted months hold no revenue.");
  }

  return {
    orgName,
    periodLabel: state ? `${perf.label} (${state})` : perf.label,
    generatedAt: new Date().toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short" }),
    revenue,
    expense,
    ebitda,
    margin,
    expenseRatio,
    patEst,
    // The database returns every month of every year; the reports hold the posted ones of this year.
    monthly: rowsOf(monthlyQ).filter((m) => endedIds.has(m.period_id)).map((m) => ({
      period_label: m.period_label,
      revenue: Number(m.revenue),
      expense: Number(m.expense),
      ebitda: Number(m.revenue) - Number(m.expense),
    })),
    verticals,
    topInsights: insights,
  };
}

// ────────────────────────────────────────────────────────────────────────
// PPTX generation via pptxgenjs
// ────────────────────────────────────────────────────────────────────────
/** Rows of the vertical table that fit on a slide. */
const ROWS = 14;

const COLORS = {
  navy: "1C3687",
  navyDark: "0F1E4E",
  red: "ED1B2F",
  green: "00A878",
  gold: "C8952A",
  ink: "11192D",
  inkSubtle: "7888AA",
  bg: "F0F3FB",
  white: "FFFFFF",
  onNavy: "C5CEEA",
};

export async function generateBoardPPT(data: BoardData) {
  const PptxGenJS: any = (await import("pptxgenjs")).default;
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE"; // 13.33 × 7.5"
  pres.author = "FINMIND AI";
  pres.company = data.orgName;
  pres.title = `${data.orgName} — Board Pack ${data.periodLabel}`;

  // Slide 1: Cover
  const cover = pres.addSlide();
  cover.background = { color: COLORS.navyDark };
  cover.addText("FINMIND", {
    x: 0.7, y: 0.55, w: 4, h: 0.7,
    fontFace: "Georgia", fontSize: 36, bold: true, color: COLORS.white,
  });
  cover.addText("AI", {
    x: 2.55, y: 0.55, w: 1, h: 0.7,
    fontFace: "Georgia", fontSize: 36, bold: true, color: COLORS.red,
  });
  cover.addText("BOARD REPORT", {
    x: 0.7, y: 2.5, w: 12, h: 0.6,
    fontFace: "Calibri", fontSize: 14, color: COLORS.onNavy, charSpacing: 8,
  });
  cover.addText(data.orgName, {
    x: 0.7, y: 3.2, w: 12, h: 1.2,
    fontFace: "Georgia", fontSize: 48, bold: true, color: COLORS.white,
  });
  cover.addText(`MIS, ${data.periodLabel}`, {
    x: 0.7, y: 4.5, w: 12, h: 0.6,
    fontFace: "Calibri", fontSize: 22, color: COLORS.onNavy,
  });
  cover.addText(`Generated ${data.generatedAt} via FINMIND AI`, {
    x: 0.7, y: 6.8, w: 12, h: 0.4,
    fontFace: "Calibri", fontSize: 11, color: COLORS.inkSubtle,
  });

  // Slide 2: Executive summary KPIs
  const s2 = pres.addSlide();
  s2.background = { color: COLORS.bg };
  s2.addText(`Executive Summary — ${data.periodLabel}`, {
    x: 0.5, y: 0.3, w: 12, h: 0.6,
    fontFace: "Georgia", fontSize: 28, bold: true, color: COLORS.navy,
  });

  const kpiTiles = [
    { label: "REVENUE",       value: L(data.revenue),  accent: COLORS.navy },
    { label: "EBITDA",        value: L(data.ebitda),   accent: COLORS.green },
    { label: "EBITDA MARGIN", value: `${data.margin.toFixed(1)}%`, accent: data.margin >= MARGIN ? COLORS.green : COLORS.gold },
    { label: "PAT (EST.)",    value: L(data.patEst),   accent: COLORS.navy },
    { label: "EXPENSE",       value: L(data.expense),  accent: COLORS.red },
    { label: "EXPENSE RATIO", value: `${data.expenseRatio.toFixed(1)}%`, accent: data.expenseRatio < 65 ? COLORS.green : COLORS.gold },
  ];
  const tileW = 1.95;
  const tileH = 1.3;
  const gapX = 0.15;
  const startX = 0.5;
  kpiTiles.forEach((k, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = startX + col * (tileW + gapX) + (col >= 3 ? 6 : 0);
    const y = 1.3 + row * (tileH + gapX);
    s2.addShape("rect", { x, y, w: tileW, h: tileH, fill: { color: COLORS.white }, line: { color: COLORS.bg } });
    s2.addShape("rect", { x, y, w: tileW, h: 0.08, fill: { color: k.accent }, line: { type: "none" } });
    s2.addText(k.label, {
      x: x + 0.15, y: y + 0.18, w: tileW - 0.3, h: 0.3,
      fontFace: "Calibri", fontSize: 9, bold: true, color: COLORS.inkSubtle, charSpacing: 3,
    });
    s2.addText(k.value, {
      x: x + 0.15, y: y + 0.5, w: tileW - 0.3, h: 0.6,
      fontFace: "Consolas", fontSize: 17, bold: true, color: k.accent,
    });
  });

  // Insights bullets
  s2.addText("KEY INSIGHTS", {
    x: 6.7, y: 1.3, w: 6.2, h: 0.3,
    fontFace: "Calibri", fontSize: 11, bold: true, color: COLORS.navy, charSpacing: 4,
  });
  data.topInsights.slice(0, 4).forEach((line, i) => {
    s2.addText(line, {
      x: 6.7, y: 1.7 + i * 0.6, w: 6.2, h: 0.55,
      fontFace: "Calibri", fontSize: 13, color: COLORS.ink, bold: false, bullet: true, valign: "top",
    });
  });

  // Slide 3: Monthly trend
  if (data.monthly.length) {
    const s3 = pres.addSlide();
    s3.background = { color: COLORS.bg };
    s3.addText("Revenue and Expense by Month", {
      x: 0.5, y: 0.3, w: 12, h: 0.6,
      fontFace: "Georgia", fontSize: 28, bold: true, color: COLORS.navy,
    });
    s3.addChart(pres.ChartType.bar, [
      { name: "Revenue", labels: data.monthly.map((m) => m.period_label), values: data.monthly.map((m) => Math.round(m.revenue / 1e5)) },
      { name: "Expense", labels: data.monthly.map((m) => m.period_label), values: data.monthly.map((m) => Math.round(m.expense / 1e5)) },
    ], {
      x: 0.5, y: 1.2, w: 12.3, h: 5.5,
      barDir: "col", chartColors: [COLORS.navy, COLORS.red],
      showLegend: true, legendPos: "b", legendFontSize: 11,
      showTitle: false,
      catAxisLabelFontSize: 11, valAxisLabelFontSize: 10,
      dataLabelColor: COLORS.ink, dataLabelFontSize: 9,
    });
    s3.addText("Values in INR Lakhs (₹ L)", {
      x: 0.5, y: 7.0, w: 12, h: 0.3,
      fontFace: "Calibri", fontSize: 10, color: COLORS.inkSubtle, italic: true,
    });
  }

  // Vertical performance: every vertical, on as many slides as that takes
  const head = (text: string, align: "left" | "right" = "right") => ({ text, options: { bold: true, color: COLORS.white, fill: { color: COLORS.navy }, fontFace: "Calibri", fontSize: 11, align } });
  for (let from = 0; from < data.verticals.length; from += ROWS) {
    const s4 = pres.addSlide();
    s4.background = { color: COLORS.bg };
    s4.addText(`Vertical Performance — ${data.periodLabel}`, {
      x: 0.5, y: 0.3, w: 12, h: 0.6,
      fontFace: "Georgia", fontSize: 28, bold: true, color: COLORS.navy,
    });
    const rows: any[][] = [[head("Code", "left"), head("Vertical", "left"), head("Revenue"), head("Expense"), head("EBITDA"), head("Margin")]];
    data.verticals.slice(from, from + ROWS).forEach((v, i) => {
      const fill = { color: v.total ? "E9ECF6" : i % 2 === 0 ? COLORS.white : "F5F8FF" };
      const figure = (text: string, bold = !!v.total) => ({ text, options: { fill, fontFace: "Consolas", fontSize: 11, color: COLORS.ink, align: "right", bold } });
      rows.push([
        { text: v.code, options: { fill, fontFace: "Calibri", fontSize: 11, color: COLORS.navy, bold: true } },
        { text: v.name, options: { fill, fontFace: "Calibri", fontSize: 11, color: COLORS.ink, bold: !!v.total } },
        figure(L(v.revenue)),
        figure(L(v.expense)),
        figure(L(v.ebitda), true),
        figure(`${v.margin.toFixed(1)}%`),
      ]);
    });
    s4.addTable(rows, { x: 0.5, y: 1.2, w: 12.3, rowH: 0.38, colW: [1.0, 4.0, 2.0, 2.0, 1.7, 1.6] });
  }

  // Slide 5: Closing
  const close = pres.addSlide();
  close.background = { color: COLORS.navyDark };
  close.addText("Thank you", {
    x: 0.7, y: 2.5, w: 12, h: 1.2,
    fontFace: "Georgia", fontSize: 64, bold: true, color: COLORS.white,
  });
  close.addText(`${data.orgName}, prepared with FINMIND AI`, {
    x: 0.7, y: 4.0, w: 12, h: 0.6,
    fontFace: "Calibri", fontSize: 16, color: COLORS.onNavy,
  });
  close.addText("Confidential. For internal board use only.", {
    x: 0.7, y: 6.8, w: 12, h: 0.4,
    fontFace: "Calibri", fontSize: 11, color: COLORS.inkSubtle, italic: true,
  });

  await pres.writeFile({ fileName: `${fileName(data)}.pptx` });
}

// ────────────────────────────────────────────────────────────────────────
// Branded PDF (uses styled HTML + window.print)
// ────────────────────────────────────────────────────────────────────────
export function generateBoardPDF(data: BoardData) {
  const monthlyRows = data.monthly
    .map(
      (m) =>
        `<tr><td>${m.period_label}</td><td class="r">${L(m.revenue)}</td><td class="r">${L(m.expense)}</td><td class="r"><b>${L(m.ebitda)}</b></td></tr>`
    )
    .join("");

  const verticalRows = data.verticals
    .map(
      (v) =>
        `<tr${v.total ? ' class="total"' : ""}><td><b>${escapeHtml(v.code)}</b></td><td>${escapeHtml(v.name)}</td><td class="r">${L(v.revenue)}</td><td class="r">${L(
          v.expense
        )}</td><td class="r"><b>${L(v.ebitda)}</b></td><td class="r">${v.margin.toFixed(1)}%</td></tr>`
    )
    .join("");

  const insights = data.topInsights.map((i) => `<li>${escapeHtml(i)}</li>`).join("");

  const html = `<!doctype html>
<html><head>
<meta charset="utf-8" />
<title>${data.orgName} — Board Pack ${data.periodLabel}</title>
<style>
  @page { size: A4; margin: 10mm 12mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #11192d; font-size: 11px; line-height: 1.4; }
  h1 { font-family: 'Cormorant Garamond', Georgia, serif; color: #1C3687; margin: 0; font-size: 28px; }
  h2 { font-family: Georgia, serif; color: #1C3687; margin: 18px 0 8px; font-size: 18px; border-bottom: 2px solid #1C3687; padding-bottom: 4px; }
  .cover { background: linear-gradient(135deg,#050d24,#1C3687); color:#fff; padding: 40px; border-radius:12px; margin-bottom: 24px; page-break-after: always; }
  .cover .title { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 48px; font-weight: bold; margin-top: 80px; }
  .cover .sub { font-size: 18px; opacity: 0.7; margin-top: 12px; }
  .cover .gen { font-size: 10px; opacity: 0.5; margin-top: 200px; }
  .cover .brand { font-family: Georgia, serif; font-size: 24px; font-weight: bold; }
  .cover .brand .ai { color: #ED1B2F; }
  .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 10px 0 20px; }
  .kpi { background: #fff; border: 1px solid #e8ecf8; border-top: 3px solid #1C3687; border-radius: 6px; padding: 10px 14px; }
  .kpi.green { border-top-color: #00A878; }
  .kpi.red { border-top-color: #ED1B2F; }
  .kpi.gold { border-top-color: #C8952A; }
  .kpi .label { font-size: 8px; font-weight: bold; text-transform: uppercase; letter-spacing: 1.5px; color: #7888aa; }
  .kpi .value { font-family: Consolas, monospace; font-size: 22px; font-weight: bold; color: #1C3687; margin-top: 4px; }
  .kpi.green .value { color: #00A878; }
  .kpi.red .value { color: #ED1B2F; }
  .kpi.gold .value { color: #C8952A; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 14px; }
  th { background: #1C3687; color: #fff; padding: 6px 8px; text-align: left; font-size: 9px; }
  th.r, td.r { text-align: right; }
  td { padding: 5px 8px; border-bottom: 1px solid #f0f3fb; }
  tr:nth-child(even) td { background: #f5f8ff; }
  tr.total td { background: #e9ecf6; font-weight: bold; border-top: 2px solid #1C3687; }
  ul { padding-left: 18px; }
  ul li { margin-bottom: 6px; }
  .footer { margin-top: 30px; padding-top: 12px; border-top: 1px solid #e8ecf8; font-size: 9px; color: #7888aa; text-align: center; }
</style>
</head>
<body>
  <div class="cover">
    <div class="brand">FINMIND <span class="ai">AI</span></div>
    <div class="title">${data.orgName}</div>
    <div class="sub">BOARD REPORT, ${data.periodLabel}</div>
    <div class="gen">Generated ${data.generatedAt} via FINMIND AI. Confidential, for internal use only.</div>
  </div>

  <h1>${data.orgName} — Board Pack</h1>
  <div style="color:#7888aa; font-size: 11px;">MIS, ${data.periodLabel}. Generated ${data.generatedAt}.</div>

  <h2>Executive Summary</h2>
  <div class="kpi-grid">
    <div class="kpi"><div class="label">Revenue</div><div class="value">${L(data.revenue)}</div></div>
    <div class="kpi green"><div class="label">EBITDA</div><div class="value">${L(data.ebitda)}</div></div>
    <div class="kpi ${data.margin >= MARGIN ? "green" : "gold"}"><div class="label">EBITDA Margin</div><div class="value">${data.margin.toFixed(1)}%</div></div>
    <div class="kpi"><div class="label">PAT (Est.)</div><div class="value">${L(data.patEst)}</div></div>
    <div class="kpi red"><div class="label">Expense</div><div class="value">${L(data.expense)}</div></div>
    <div class="kpi ${data.expenseRatio < 65 ? "green" : "gold"}"><div class="label">Expense Ratio</div><div class="value">${data.expenseRatio.toFixed(1)}%</div></div>
  </div>

  <h2>Key Insights</h2>
  <ul>${insights}</ul>

  <h2>Monthly Trend</h2>
  <table>
    <thead><tr><th>Period</th><th class="r">Revenue</th><th class="r">Expense</th><th class="r">EBITDA</th></tr></thead>
    <tbody>${monthlyRows}</tbody>
  </table>

  <h2>Vertical Performance</h2>
  <table>
    <thead><tr><th>Code</th><th>Vertical</th><th class="r">Revenue</th><th class="r">Expense</th><th class="r">EBITDA</th><th class="r">Margin</th></tr></thead>
    <tbody>${verticalRows}</tbody>
  </table>

  <div class="footer">${data.orgName}, prepared with FINMIND AI. Confidential, for internal board use only.</div>
  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 400));</script>
</body></html>`;

  const w = window.open("", "_blank", "width=1000,height=800");
  if (!w) return void tell("The PDF window was blocked", "Please allow pop-ups for this site, then export again.");
  w.document.open();
  w.document.write(html);
  w.document.close();
}

// ────────────────────────────────────────────────────────────────────────
// Excel, in the house style of every other export
// ────────────────────────────────────────────────────────────────────────
export async function generateBoardExcel(data: BoardData) {
  const amount = (v: number, strong = false) => cellOf(L(v), { rupees: v, right: true, strong });
  const percent = (v: number, strong = false) => cellOf(`${v.toFixed(1)}%`, { right: true, strong });
  const heading = (...names: string[]): Cell[] => names.map((text, i) => ({ text, right: i > 0 }));
  const sheet = (tab: string, grid: Grid): Sheet => ({ tab, title: `${data.orgName}, ${tab}`, note: `MIS, ${data.periodLabel}. Generated ${data.generatedAt}.`, grid, heads: 1 });
  await downloadExcel(fileName(data), [
    sheet("Summary", [
      heading("Indicator", "To date"),
      [{ text: "Revenue" }, amount(data.revenue)],
      [{ text: "Expense" }, amount(data.expense)],
      [{ text: "EBITDA", strong: true }, amount(data.ebitda, true)],
      [{ text: "EBITDA margin" }, percent(data.margin)],
      [{ text: "Expense ratio" }, percent(data.expenseRatio)],
      [{ text: "PAT (estimate)" }, amount(data.patEst)],
    ]),
    sheet("Key Insights", [heading("Key insights"), ...data.topInsights.map((text) => [{ text }])]),
    sheet("Monthly Trend", [
      heading("Month", "Revenue", "Expense", "EBITDA"),
      ...data.monthly.map((m) => [{ text: m.period_label }, amount(m.revenue), amount(m.expense), amount(m.ebitda)]),
      [{ text: "To date", strong: true }, amount(data.revenue, true), amount(data.expense, true), amount(data.ebitda, true)],
    ]),
    sheet("Vertical Performance", [
      [{ text: "Vertical" }, { text: "Code" }, ...heading("", "Revenue", "Expense", "EBITDA", "Margin").slice(1)],
      ...data.verticals.map((v) => [{ text: v.name, strong: v.total }, { text: v.code, strong: v.total }, amount(v.revenue, v.total), amount(v.expense, v.total), amount(v.ebitda, v.total), percent(v.margin, v.total)]),
    ]),
  ]);
}
