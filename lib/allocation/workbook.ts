/** Driver volumes workbook: one row per vertical, one column per figure to enter.
 *  The template and the upload share this layout. */
import ExcelJS from "exceljs";
import { ALL_COLUMNS, type VolumeColumn, type VolumeRow } from "@/lib/allocation/model";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", FIELD = "FFF4F6FC";
const HEAD_ROW = 4;
type Unit = { id: string; code: string; name: string };

export function buildVolumesWorkbook(o: { fy: string; units: Unit[]; columns: VolumeColumn[]; volumes: VolumeRow[]; /** Figures of the year before, where this one has none: see lastVolumes(). */ last?: Map<string, number>; logo?: Buffer }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Driver Volumes", { views: [{ showGridLines: false, state: "frozen", ySplit: HEAD_ROW, xSplit: 2 }] });
  ws.getColumn(1).width = 20;
  ws.getColumn(2).width = 28;
  o.columns.forEach((_, i) => (ws.getColumn(i + 3).width = 19));
  if (o.logo) ws.addImage(wb.addImage({ buffer: o.logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 130, height: 31 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.getCell("B1").value = `Allocation driver volumes   ·   ${o.fy}`;
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("B1").alignment = { vertical: "middle" };
  ws.getCell("B2").value = "Enter each vertical's full-year figure. Leave a cell blank to keep what is already saved." + (o.last?.size ? ` Where ${o.fy} has no figures yet, those of the year before are filled in.` : "");
  ws.getCell("B2").font = { size: 10, color: { argb: GREY } };
  const head = ws.getRow(HEAD_ROW);
  head.height = 48;
  ["Code", "Vertical", ...o.columns.map((c) => c.label)].forEach((h, i) => {
    const c = head.getCell(i + 1);
    c.value = h;
    c.font = { bold: true, size: 11, color: { argb: WHITE } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.alignment = { vertical: "middle", wrapText: true, horizontal: i > 1 ? "right" : "left" };
  });
  const saved = new Map([...(o.last ?? []), ...o.volumes.filter((v) => v.fiscal_year === o.fy).map((v) => [`${v.business_unit_id}|${v.driver}`, Number(v.value)] as [string, number])]);
  o.units.forEach((u, r) => {
    const row = ws.getRow(HEAD_ROW + 1 + r);
    [u.code, u.name, ...o.columns.map((c) => saved.get(`${u.id}|${c.key}`) ?? null)].forEach((v, i) => {
      const c = row.getCell(i + 1);
      c.value = v;
      c.font = { size: 11, color: { argb: INK } };
      c.border = { bottom: { style: "hair", color: { argb: "FFD5DCEB" } } };
      if (i > 1) {
        c.numFmt = "#,##0";
        c.alignment = { horizontal: "right" };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FIELD } };
        c.dataValidation = { type: "decimal", operator: "greaterThanOrEqual", formulae: [0], allowBlank: true, showErrorMessage: true, error: "Enter a number, zero or more." };
      }
    });
  });
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}

const plain = (v: any): any => (v && typeof v === "object" ? ("result" in v ? v.result : "richText" in v ? v.richText.map((t: any) => t.text).join("") : v.text ?? null) : v);
const text = (v: any) => String(plain(v) ?? "").trim();

/** Volumes from an uploaded workbook, or a message naming the cell to fix. */
export async function readVolumesWorkbook(buf: ArrayBuffer, units: Unit[], fy: string): Promise<{ rows: Omit<VolumeRow, "fiscal_year">[] } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  const ws = wb.getWorksheet("Driver Volumes") ?? wb.worksheets[0];
  if (!ws) return { error: "The workbook has no sheets." };
  const title = text(ws.getCell("B1").value).match(/FY 20\d{2}-\d{2}/)?.[0];
  if (title && title !== fy) return { error: `This file is for ${title}, but ${fy} is open on screen. Download a new template and copy your figures in.` };
  let header = 0;
  ws.eachRow((row, n) => { if (!header && text(row.getCell(1).value).toLowerCase() === "code") header = n; });
  if (!header) return { error: "Column headings do not match. Download the template and copy your figures in." };
  const byLabel = new Map(ALL_COLUMNS.map((c) => [c.label.toLowerCase(), c.key]));
  const cols: { n: number; key: string; label: string }[] = [];
  for (let n = 3; n <= ws.columnCount; n++) {
    const label = text(ws.getCell(header, n).value);
    if (!label) continue;
    const key = byLabel.get(label.toLowerCase());
    if (!key) return { error: `Column "${label}" is not a known driver.` };
    if (cols.some((c) => c.key === key)) return { error: `Column "${label}" appears twice.` };
    cols.push({ n, key, label });
  }
  const byCode = new Map(units.map((u) => [u.code.toLowerCase(), u.id]));
  const rows: Omit<VolumeRow, "fiscal_year">[] = [];
  const seen = new Set<string>();
  for (let n = header + 1; n <= ws.rowCount; n++) {
    const code = text(ws.getCell(n, 1).value);
    if (!code) continue;
    const id = byCode.get(code.toLowerCase());
    if (!id) return { error: `Row ${n}: "${code}" is not a vertical code.` };
    if (seen.has(id)) return { error: `Row ${n}: "${code}" appears twice.` };
    seen.add(id);
    for (const c of cols) {
      const raw = text(ws.getCell(n, c.n).value).replace(/[,₹\s]/g, "");
      if (raw === "") continue;
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0) return { error: `Row ${n}: "${raw}" under ${c.label} is not a valid number.` };
      rows.push({ business_unit_id: id, driver: c.key, value: Math.round(v * 100) / 100 });
    }
  }
  return rows.length ? { rows } : { error: "No figures were found under the headings." };
}
