/** Branded MIS & AOP data-cuts workbook. One interactive sheet: pick a level in
 *  the dropdown and every KPI and table follows, driven by a hidden _data sheet. */
import ExcelJS from "exceljs";
import { MARK_FILL, type Mark } from "@/lib/marks";
import { buildScopes, cut, DIM_LABEL, growth, layerRows, measure, type CutDim, type DataCuts, type Filters, type Measured, type Measures } from "@/lib/sales/data-cuts";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", GOLD = "FFB07A1E", BAND = "FFEFF3FC", FIELD = "FFE8ECF8";
const CR = 1e7;
const F_CR = '#,##0.00" Cr"', F_PCT = '0.0"%"', F_GROWTH = '+0.0"%";-0.0"%"', F_X = '0.0"x"', F_INT = "#,##0", F_L = '#,##0.0" L"';
const hair = { bottom: { style: "hair" as const, color: { argb: "FFD5DCEB" } } };
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

type KpiDef = { name: string; fmt: string; get: (m: Measures) => number | null };
const KPIS: KpiDef[] = [
  { name: "Revenue", fmt: F_CR, get: (m) => m.revenue / CR },
  { name: "Premium", fmt: F_CR, get: (m) => m.premium / CR },
  { name: "Brokerage", fmt: F_CR, get: (m) => m.brokerage / CR },
  { name: "Reward", fmt: F_CR, get: (m) => m.reward / CR },
  { name: "Yield", fmt: F_PCT, get: (m) => m.yieldPct },
  { name: "New business share", fmt: F_PCT, get: (m) => (m.revenue > 0 ? (m.newRev / m.revenue) * 100 : null) },
  { name: "RMs", fmt: F_INT, get: (m) => m.rms },
  { name: "Average CTC per RM", fmt: F_L, get: (m) => (m.avgCtc === null ? null : m.avgCtc / 1e5) },
  { name: "Revenue per RM", fmt: F_CR, get: (m) => (m.revPerRm === null ? null : m.revPerRm / CR) },
  { name: "Revenue per average CTC", fmt: F_X, get: (m) => m.revPerCtc },
  { name: "Renewal retention", fmt: F_PCT, get: (m) => m.retentionPct },
  { name: "Top 10 client share", fmt: F_PCT, get: (m) => m.top10Pct },
];
const DIMS: CutDim[] = ["basis", "lob", "state", "branch"];

export function buildDataCutsWorkbook(dc: DataCuts, opts: { scopeId: string; filters: Filters; logo?: Buffer }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const logoId = opts.logo ? wb.addImage({ buffer: opts.logo as any, extension: "png" }) : undefined;
  const scopes = buildScopes(dc.dims);
  const start = scopes.find((s) => s.id === opts.scopeId) ?? scopes[0];
  const filterText = DIMS.filter((d) => opts.filters[d] !== undefined).map((d) => `${DIM_LABEL[d]}: ${dc.dims[d][opts.filters[d]!]}`).join("   ·   ");
  const demoText = dc.demo.inputs || dc.demo.businessType ? "   ·   includes sample data" : "";

  const ws = wb.addWorksheet("Data Cuts", { views: [{ showGridLines: false, state: "frozen", ySplit: 5 }] });
  const data = wb.addWorksheet("_data", { state: "veryHidden" });

  // ---- hidden data: key | mis rev, prem, brok, reward | aop rev, prem, brok, reward | mis yield, aop yield | Latest Estimate rev
  const store = new Map<string, (number | string)[]>();
  const put = (key: string, vals: (number | string)[]) => { store.set(key, vals); data.addRow([key, ...vals]); };
  const amounts = (m: Measures) => [m.revenue / CR, m.premium / CR, m.brokerage / CR, m.reward / CR];
  const labels = Object.fromEntries(DIMS.map((d) => [d, cut(dc, d, dc.dims.heads.map((_, i) => i), opts.filters).map((r) => r.label)])) as Record<CutDim, string[]>;
  for (const s of scopes) {
    const m = measure(dc, "mis", s.heads, opts.filters), le = measure(dc, "le", s.heads, opts.filters), a = measure(dc, "aop", s.heads, opts.filters);
    for (const k of KPIS) put(`${s.label}|KPI|${k.name}`, [k.get(m) ?? "—", k.get(le) ?? "—", k.get(a) ?? "—"]);
    for (const d of DIMS) for (const r of cut(dc, d, s.heads, opts.filters)) put(`${s.label}|${d}|${r.label}`, [...amounts(r.mis), ...amounts(r.aop), r.mis.yieldPct ?? "—", r.aop.yieldPct ?? "—", r.le.revenue / CR]);
  }
  const last = data.rowCount;
  const look = (sec: string, row: number, col: string, missing: string, name = `$A${row}`) =>
    `IFERROR(INDEX(_data!$${col}$1:$${col}$${last},MATCH($B$4&"|${sec}|"&${name},_data!$A$1:$A$${last},0)),${missing})`;

  // ---- heading and selector
  if (logoId !== undefined) ws.addImage(logoId, { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.mergeCells("B1:O1");
  ws.getCell("B1").value = { formula: `"FINMIND AI   ·   MIS & AOP Data Cuts — "&$B$4`, result: `FINMIND AI   ·   MIS & AOP Data Cuts — ${start.label}` };
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.mergeCells("B2:O2");
  ws.getCell("B2").value = `${dc.labels.mis}   ·   ${dc.labels.le}   ·   ${dc.labels.aop}   ·   figures in ₹ Cr${filterText ? `   ·   ${filterText}` : ""}${demoText}`;
  ws.getCell("B2").font = { size: 10, color: { argb: GREY } };
  ws.getRow(1).height = 28;
  ws.getCell("A4").value = "REPORTING LEVEL";
  ws.getCell("A4").font = { bold: true, size: 10, color: { argb: NAVY } };
  ws.mergeCells("B4:D4");
  const pick = ws.getCell("B4");
  pick.value = start.label;
  pick.fill = fill(FIELD);
  pick.font = { bold: true, color: { argb: NAVY } };
  scopes.forEach((s, i) => (ws.getCell(i + 1, 26).value = s.label));
  ws.getColumn(26).hidden = true;
  pick.dataValidation = { type: "list", allowBlank: false, formulae: [`=$Z$1:$Z$${scopes.length}`], showErrorMessage: true, errorTitle: "Reporting level", error: "Select a level from the list." };

  const band = (row: number, cells: [number, string, Mark?][]) => {
    for (const [c, v, mark] of cells) {
      const cell = ws.getCell(row, c);
      cell.value = v;
      cell.fill = fill(mark ? MARK_FILL[mark].head : NAVY);
      cell.font = { bold: true, size: 10, color: { argb: WHITE } };
      cell.alignment = { horizontal: c === 1 ? "left" : "right", vertical: "middle" };
    }
  };
  const num = (row: number, col: number, formula: string, result: number | string, fmt: string, o: { bold?: boolean; color?: string; total?: boolean; mark?: Mark } = {}) => {
    const c = ws.getCell(row, col);
    c.value = { formula, result };
    c.numFmt = fmt;
    c.alignment = { horizontal: "right" };
    c.font = { bold: !!o.bold, color: { argb: o.color ?? INK } };
    c.border = hair;
    if (o.mark) c.fill = fill(MARK_FILL[o.mark][o.total ? "sum" : "cell"]);
    else if (o.total) c.fill = fill(BAND);
  };
  const label = (row: number, text: string, total = false) => {
    const c = ws.getCell(row, 1);
    c.value = text;
    c.font = { bold: total, color: { argb: total ? NAVY : INK } };
    c.border = hair;
    if (total) c.fill = fill(BAND);
  };
  const section = (row: number, text: string) => {
    ws.getCell(row, 1).value = text;
    ws.getCell(row, 1).font = { bold: true, size: 12, color: { argb: NAVY } };
  };
  const got = (sec: string, name: string, i: number, missing: number | string) => store.get(`${start.label}|${sec}|${name}`)?.[i] ?? missing;

  // ---- KPIs
  let r = 6;
  section(r++, "Key performance indicators");
  band(r++, [[1, "KPI"], [2, "MIS ACTUAL", "act"], [3, "LATEST EST."], [4, "AOP", "hi"], [5, "AOP ON LE", "hi"]]);
  for (const k of KPIS) {
    const m = got("KPI", k.name, 0, "—"), le = got("KPI", k.name, 1, "—"), a = got("KPI", k.name, 2, "—");
    const strong = k.name === "Premium" ? NAVY : k.name === "Yield" ? GOLD : undefined;
    label(r, k.name);
    num(r, 2, look("KPI", r, "B", '"—"'), m, k.fmt, { bold: !!strong, color: strong, mark: "act" });
    num(r, 3, look("KPI", r, "C", '"—"'), le, k.fmt, { bold: !!strong, color: strong });
    num(r, 4, look("KPI", r, "D", '"—"'), a, k.fmt, { bold: !!strong, color: strong, mark: "hi" });
    num(r, 5, `IFERROR((D${r}-C${r})/C${r}*100,"—")`, typeof le === "number" && typeof a === "number" && le ? ((a - le) / le) * 100 : "—", F_GROWTH, { mark: "hi" });
    r++;
  }

  // ---- one block per cut: MIS in B-G, AOP in H-M, Latest Estimate in N, growth of the AOP on it in O
  const heads6 = ["REVENUE", "PREMIUM", "BROKERAGE", "REWARD", "YIELD", "MIX"];
  for (const d of DIMS) {
    r++;
    section(r, `Revenue by ${DIM_LABEL[d]}`);
    [[2, "MIS ACTUAL"], [8, "AOP"]].forEach(([c, t]) => { const x = ws.getCell(r, c as number); x.value = t as string; x.font = { bold: true, size: 10, color: { argb: GREY } }; x.alignment = { horizontal: "right" }; });
    r++;
    band(r++, [[1, DIM_LABEL[d].toUpperCase()], ...heads6.map((h, i): [number, string, Mark?] => [2 + i, h, i ? undefined : "act"]), ...heads6.map((h, i): [number, string, Mark?] => [8 + i, h, i ? undefined : "hi"]), [14, "LATEST EST."], [15, "AOP ON LE", "hi"]]);
    const first = r, tot = first + labels[d].length;
    /** The amounts among the stored columns: MIS and AOP, then the Latest Estimate. */
    const AMOUNTS = [0, 1, 2, 3, 4, 5, 6, 7, 10], col = (i: number) => String.fromCharCode(66 + i);
    const sums = Array.from({ length: 11 }, (_, i) => (AMOUNTS.includes(i) ? labels[d].reduce((s, n) => s + Number(got(d, n, i, 0)), 0) : got("KPI", "Yield", i === 8 ? 0 : 2, "—")));
    const line = (row: number, name: string, vals: (number | string)[], total: boolean) => {
      label(row, name, total);
      const o = { bold: total, total };
      [0, 1].forEach((side) => {
        const base = side ? 8 : 2, off = side * 4;
        const L = (c: number) => ws.getColumn(base + c).letter;
        for (let i = 0; i < 4; i++)
          num(row, base + i, total ? `SUM(${L(i)}${first}:${L(i)}${tot - 1})` : look(d, row, col(off + i), "0"), vals[off + i], F_CR, i ? o : { ...o, mark: side ? "hi" : "act" });
        num(row, base + 4, total ? look("KPI", row, side ? "D" : "B", '"—"', '"Yield"') : look(d, row, col(8 + side), '"—"'), vals[8 + side], F_PCT, { ...o, color: GOLD });
        num(row, base + 5, `IFERROR(${L(0)}${row}/${L(0)}$${tot}*100,0)`, sums[off] ? (Number(vals[off]) / Number(sums[off])) * 100 : 0, F_PCT, o);
      });
      num(row, 14, total ? `SUM(N${first}:N${tot - 1})` : look(d, row, col(10), "0"), vals[10], F_CR, o);
      num(row, 15, `IFERROR((H${row}-N${row})/N${row}*100,"—")`, growth(Number(vals[4]), Number(vals[10])) ?? "—", F_GROWTH, { ...o, mark: "hi" });
    };
    labels[d].forEach((n) => { line(r, n, Array.from({ length: 11 }, (_, i) => (AMOUNTS.includes(i) ? Number(got(d, n, i, 0)) : got(d, n, i, "—"))), false); r++; });
    line(r++, "Total", sums, true);
  }
  ws.getColumn(1).width = 32;
  for (let c = 2; c <= 15; c++) ws.getColumn(c).width = 14;

  // ---- reporting layers
  const ls = wb.addWorksheet("Reporting Layers", { views: [{ showGridLines: false, state: "frozen", ySplit: 5 }] });
  if (logoId !== undefined) ls.addImage(logoId, { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ls.mergeCells("B1:L1");
  ls.getCell("B1").value = "FINMIND AI   ·   Reporting Layers — Corporate, Reinsurance, Retail";
  ls.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ls.mergeCells("B2:L2");
  ls.getCell("B2").value = ws.getCell("B2").value;
  ls.getCell("B2").font = { size: 10, color: { argb: GREY } };
  ls.getRow(1).height = 28;
  const cols: [string, string, (x: Record<Measured, Measures>) => number | null, Mark?][] = [
    ["MIS REVENUE", F_CR, (x) => x.mis.revenue / CR, "act"], ["LATEST EST.", F_CR, (x) => x.le.revenue / CR], ["AOP REVENUE", F_CR, (x) => x.aop.revenue / CR, "hi"], ["AOP ON LE", F_GROWTH, (x) => growth(x.aop.revenue, x.le.revenue), "hi"],
    ["MIS PREMIUM", F_CR, (x) => x.mis.premium / CR, "act"], ["AOP PREMIUM", F_CR, (x) => x.aop.premium / CR, "hi"], ["MIS YIELD", F_PCT, (x) => x.mis.yieldPct],
    ["RMS", F_INT, (x) => x.mis.rms], ["AVG CTC", F_L, (x) => (x.mis.avgCtc === null ? null : x.mis.avgCtc / 1e5)], ["REVENUE / RM (YEAR)", F_CR, (x) => (x.mis.revPerRm === null ? null : x.mis.revPerRm / CR)], ["REVENUE / CTC (YEAR)", F_X, (x) => x.mis.revPerCtc],
  ];
  ["LAYER / TEAM / SALES HEAD", ...cols.map((c) => c[0])].forEach((h, i) => {
    const c = ls.getCell(5, i + 1);
    const mark = cols[i - 1]?.[3];
    c.value = h; c.fill = fill(mark ? MARK_FILL[mark].head : NAVY); c.font = { bold: true, size: 10, color: { argb: WHITE } }; c.alignment = { horizontal: i ? "right" : "left" };
  });
  const all = scopes[0].heads;
  const [tm, tl, ta] = (["mis", "le", "aop"] as const).map((b) => measure(dc, b, all, opts.filters));
  [{ label: "Edme Platform", level: 0 as const, mis: tm, le: tl, aop: ta }, ...layerRows(dc, all, opts.filters)].forEach((x, i) => {
    const row = 6 + i;
    const style = (c: ExcelJS.Cell, mark?: Mark) => { c.font = { bold: x.level < 2, color: { argb: x.level === 0 ? NAVY : INK } }; c.border = hair; if (mark) c.fill = fill(MARK_FILL[mark][x.level === 0 ? "sum" : "cell"]); else if (x.level === 0) c.fill = fill(BAND); };
    const n = ls.getCell(row, 1);
    n.value = x.label; n.alignment = { indent: x.level * 2 }; style(n);
    cols.forEach(([, fmt, get, mark], j) => { const c = ls.getCell(row, j + 2); c.value = get(x) ?? "—"; c.numFmt = fmt; c.alignment = { horizontal: "right" }; style(c, mark); });
  });
  ls.getColumn(1).width = 36;
  for (let c = 2; c <= 12; c++) ls.getColumn(c).width = c > 10 ? 22 : 15;
  return wb;
}

export const SETUP_HEADERS = ["CODE", "SALES HEAD", "TEAM", "MIS RMs", "MIS AVG CTC (₹ L)", "MIS REWARD (₹ Cr)", "AOP RMs", "AOP AVG CTC (₹ L)", "AOP REWARD (₹ Cr)", "STATUS"];

export function buildSetupTemplate(dc: DataCuts, logo?: Buffer): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sales Head Setup", { views: [{ showGridLines: false, state: "frozen", ySplit: 4 }] });
  if (logo) ws.addImage(wb.addImage({ buffer: logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.mergeCells("C1:J1");
  ws.getCell("C1").value = "FINMIND AI   ·   Sales head setup — teams, RMs, CTC and reward";
  ws.getCell("C1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.mergeCells("C2:J2");
  ws.getCell("C2").value = "Edit the shaded cells and upload. Reward is the part of revenue that is reward income. Changed rows become Confirmed.";
  ws.getCell("C2").font = { size: 10, color: { argb: GREY } };
  ws.getRow(1).height = 28;
  SETUP_HEADERS.forEach((h, i) => { const c = ws.getCell(4, i + 1); c.value = h; c.fill = fill(NAVY); c.font = { bold: true, size: 10, color: { argb: WHITE } }; c.alignment = { horizontal: i > 2 && i < 9 ? "right" : "left" }; });
  dc.dims.units.forEach((u, i) => (ws.getCell(i + 1, 26).value = u.name));
  ws.getColumn(26).hidden = true;
  const r1 = (v: number | null, div: number, dp: number) => (v === null ? null : Number((v / div).toFixed(dp)));
  dc.dims.heads.forEach((h, i) => {
    const m = dc.inputs.mis[i], a = dc.inputs.aop[i], row = 5 + i;
    const vals = [h.code, h.name, dc.dims.units.find((u) => u.id === h.unitId)?.name ?? null, m.rm, r1(m.ctc, 1e5, 1), r1(m.reward, CR, 2), a.rm, r1(a.ctc, 1e5, 1), r1(a.reward, CR, 2), m.demo || a.demo ? "Demo" : "Confirmed"];
    vals.forEach((v, j) => {
      const c = ws.getCell(row, j + 1);
      c.value = v as any; c.border = hair; c.font = { color: { argb: INK } };
      if (j >= 2) c.fill = fill(FIELD);
      if ([4, 5, 7, 8].includes(j)) c.numFmt = "#,##0.00";
    });
    ws.getCell(row, 3).dataValidation = { type: "list", allowBlank: true, formulae: [`=$Z$1:$Z$${Math.max(1, dc.dims.units.length)}`] };
    ws.getCell(row, 10).dataValidation = { type: "list", allowBlank: false, formulae: ['"Demo,Confirmed"'] };
  });
  [14, 26, 18, 10, 18, 18, 10, 18, 18, 13].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return wb;
}
