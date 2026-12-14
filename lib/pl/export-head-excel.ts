"use client";

/**
 * Branded Excel export for the P&L Head statement — a styled SpreadsheetML (.xls)
 * workbook in Edme colours (navy header, tinted margins, green/red variances),
 * built from the structured head data so numbers match the screen exactly.
 * Figures are written as real numbers in ₹ Cr so they stay summable in Excel.
 */

import { HEAD_ROWS } from "./head-structure";
import { headCell, type HeadCol } from "./head-render";

const CR = 1e7;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function download(content: string, filename: string) {
  const blob = new Blob(["﻿", content], { type: "application/vnd.ms-excel" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Number formats (quotes escaped for the XML attribute)
const F_CUR = "#,##0.00&quot; Cr&quot;";
const F_PCT = "0.0&quot;%&quot;";
const F_PP = "&quot;+&quot;0.0&quot; pp&quot;;&quot;-&quot;0.0&quot; pp&quot;";

// Row tones → fill / font. Each becomes a label (L) and a value (V) style.
const TONES: Record<string, { fill?: string; color: string; bold?: boolean; italic?: boolean; size?: number }> = {
  sec: { fill: "#E9ECF6", color: "#1C3687", bold: true, size: 9 },
  marginN: { fill: "#EEF1FB", color: "#1C3687", bold: true },
  marginE: { fill: "#E6F4EF", color: "#00875A", bold: true },
  subtotal: { fill: "#F4F6FC", color: "#1C3687", bold: true },
  group: { color: "#11192D", bold: true },
  leaf: { color: "#3A4A63" },
  pct: { color: "#7888AA", italic: true },
  memo: { color: "#7888AA" },
};

function styleXml(): string {
  const out: string[] = [];
  out.push(
    `<Style ss:ID="title"><Font ss:Bold="1" ss:Size="15" ss:Color="#1C3687"/></Style>`,
    `<Style ss:ID="brand"><Font ss:Bold="1" ss:Size="10" ss:Color="#ED1B2F"/></Style>`,
    `<Style ss:ID="subtitle"><Font ss:Size="10" ss:Color="#7888AA"/></Style>`,
    `<Style ss:ID="hdrL"><Interior ss:Color="#1C3687" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="10"/><Alignment ss:Horizontal="Left" ss:Vertical="Center"/></Style>`,
    `<Style ss:ID="hdrR"><Interior ss:Color="#1C3687" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="10"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style>`
  );
  for (const [k, t] of Object.entries(TONES)) {
    const fill = t.fill ? `<Interior ss:Color="${t.fill}" ss:Pattern="Solid"/>` : "";
    const font = `<Font ss:Color="${t.color}"${t.bold ? ' ss:Bold="1"' : ""}${t.italic ? ' ss:Italic="1"' : ""}${t.size ? ` ss:Size="${t.size}"` : ""}/>`;
    out.push(`<Style ss:ID="${k}L">${fill}${font}<Alignment ss:Horizontal="Left"/></Style>`);
    out.push(`<Style ss:ID="${k}C">${fill}${font}<Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="${F_CUR}"/></Style>`);
    out.push(`<Style ss:ID="${k}P">${fill}${font}<Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="${F_PCT}"/></Style>`);
  }
  // Variance font colours (green/red/grey) for currency, pct and pp
  const vcol: Record<string, string> = { pos: "#00875A", neg: "#ED1B2F", neu: "#7888AA" };
  for (const [k, c] of Object.entries(vcol)) {
    out.push(`<Style ss:ID="v${k}C"><Font ss:Color="${c}"/><Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="${F_CUR}"/></Style>`);
    out.push(`<Style ss:ID="v${k}P"><Font ss:Color="${c}"/><Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="${F_PCT}"/></Style>`);
    out.push(`<Style ss:ID="v${k}PP"><Font ss:Color="${c}"/><Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="${F_PP}"/></Style>`);
  }
  out.push(`<Style ss:ID="dash"><Alignment ss:Horizontal="Right"/><Font ss:Color="#A7B0C4"/></Style>`);
  return `<Styles>${out.join("")}</Styles>`;
}

function toneOf(rowCode: string, kind: string, strong?: boolean): string {
  if (kind === "margin") return rowCode.startsWith("EBITDA") ? "marginE" : "marginN";
  if (kind === "subtotal") return strong ? "subtotal" : "subtotal";
  if (kind === "group") return "group";
  if (kind === "pct") return "pct";
  if (kind === "memo") return "memo";
  return "leaf";
}

export function exportHeadExcel(title: string, subtitle: string, columns: HeadCol[]) {
  const nCols = columns.length + 1;
  const rowsXml: string[] = [];

  for (const row of HEAD_ROWS) {
    if (row.kind === "section") {
      const blanks = Array.from({ length: columns.length }, () => `<Cell ss:StyleID="secL"><Data ss:Type="String"></Data></Cell>`).join("");
      rowsXml.push(`<Row><Cell ss:StyleID="secL"><Data ss:Type="String">${esc(row.label)}</Data></Cell>${blanks}</Row>`);
      continue;
    }
    const tone = toneOf(row.code, row.kind, row.strong);
    const cells: string[] = [`<Cell ss:StyleID="${tone}L"><Data ss:Type="String">${esc(row.label)}</Data></Cell>`];
    for (const col of columns) {
      const cell = headCell(col, row);
      if (cell.num == null || cell.kind === "blank") {
        cells.push(`<Cell ss:StyleID="dash"><Data ss:Type="String">—</Data></Cell>`);
        continue;
      }
      if (cell.favorable === undefined) {
        // plain value column — use the row tone
        const style = cell.kind === "pct" ? `${tone}P` : `${tone}C`;
        const num = cell.kind === "pct" ? cell.num : cell.num / CR;
        cells.push(`<Cell ss:StyleID="${style}"><Data ss:Type="Number">${num}</Data></Cell>`);
      } else {
        // variance column — green/red/grey font
        const sign = cell.neutral ? "neu" : cell.favorable ? "pos" : "neg";
        const suffix = cell.kind === "pp" ? "PP" : cell.kind === "pct" ? "P" : "C";
        const num = cell.kind === "currency" ? cell.num / CR : cell.num;
        cells.push(`<Cell ss:StyleID="v${sign}${suffix}"><Data ss:Type="Number">${num}</Data></Cell>`);
      }
    }
    rowsXml.push(`<Row>${cells.join("")}</Row>`);
  }

  const headerCells = [`<Cell ss:StyleID="hdrL"><Data ss:Type="String">P&amp;L HEAD</Data></Cell>`]
    .concat(columns.map((c) => `<Cell ss:StyleID="hdrR"><Data ss:Type="String">${esc(c.label)}</Data></Cell>`))
    .join("");

  const colWidths =
    `<Column ss:Width="230"/>` + columns.map(() => `<Column ss:Width="95"/>`).join("");

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 ${styleXml()}
 <Worksheet ss:Name="P&amp;L Head">
  <Table>
   ${colWidths}
   <Row ss:Height="22"><Cell ss:MergeAcross="${nCols - 1}" ss:StyleID="title"><Data ss:Type="String">FINMIND AI  ·  ${esc(title)}</Data></Cell></Row>
   <Row><Cell ss:MergeAcross="${nCols - 1}" ss:StyleID="subtitle"><Data ss:Type="String">Edme Insurance Brokers Limited  ·  ${esc(subtitle)}  ·  figures in ₹ Cr</Data></Cell></Row>
   <Row></Row>
   <Row ss:Height="20">${headerCells}</Row>
   ${rowsXml.join("\n   ")}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontalPosition>4</SplitHorizontalPosition><TopRowBottomPane>4</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>
 </Worksheet>
</Workbook>`;

  const stamp = new Date().toISOString().slice(0, 10);
  download(xml, `${title.replace(/[^\w\s-]/g, "").trim()}-${stamp}.xls`);
}
