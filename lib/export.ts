"use client";

import { tell } from "@/lib/ui/ask";
import { istDate } from "@/lib/dept-costs/timeline";
import { cellOf, tablesToExcel, type Grid, type Sheet } from "@/lib/excel-table";
import { MARK_FILL, type Mark } from "@/lib/marks";

/** The colour of a heading, a cell or a row, from its class. */
const MARKS: Record<string, Mark> = { aop: "aop", "is-aop": "aop", act: "act", full: "act", "is-actual": "act", hi: "hi", plan: "hi" };
const markOf = (el: Element): Mark | undefined => { for (const c of Array.from(el.classList)) if (MARKS[c]) return MARKS[c]; };

/** A table on the page, downloaded as Excel, CSV or PDF. All three read it the same way, so a cell
 *  that covers several columns keeps the figures after it under their own headings. */
function readTable(table: HTMLTableElement): { grid: Grid; heads: number } {
  const rows = Array.from(table.rows).filter((tr) => tr.dataset.aside === undefined), grid: Grid = rows.map(() => []), pads: number[][] = rows.map(() => []);
  rows.forEach((tr, r) => {
    let c = 0;
    for (const el of Array.from(tr.cells)) {
      while (grid[r][c] !== undefined) c++;
      // The look is that of the element that holds the whole text.
      let inner: Element = el;
      while (inner.childNodes.length === 1 && inner.children.length === 1) inner = inner.children[0];
      const across = el.colSpan || 1, down = Math.min(el.rowSpan || 1, rows.length - r), style = getComputedStyle(el), money = el.querySelectorAll<HTMLElement>("[data-inr]");
      for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) grid[r + y][c + x] = null;
      grid[r][c] = cellOf((el.dataset.text ?? el.innerText).trim().replace(/\s+/g, " "), { // a cell with a button or a note says how it reads in a file
        across, down, mark: markOf(el), right: /right|end/.test(style.textAlign), strong: Number(getComputedStyle(inner).fontWeight) >= 600,
        rupees: money.length === 1 ? Number(money[0].dataset.inr) : undefined,
      });
      pads[r][c] = parseFloat(style.paddingLeft) || 0;
      c += across;
    }
  });
  // A line that starts further in than its column belongs to the line above.
  const heads = table.tHead?.rows.length ?? 0, edge: number[] = [];
  // A cell has the colour of its row, or else of the heading it stands under.
  grid.forEach((row, i) => row.forEach((c, j) => { if (c && !c.mark && (c.across ?? 1) === 1) c.mark = markOf(rows[i]) ?? (i >= heads ? grid[heads - 1]?.[j]?.mark : undefined); }));
  pads.slice(heads).forEach((row) => row.forEach((p, j) => { edge[j] = Math.min(edge[j] ?? p, p); }));
  grid.forEach((row, i) => row.forEach((c, j) => { if (c && i >= heads) c.indent = Math.min(6, Math.round((pads[i][j] - edge[j]) / 12)); }));
  // A column of bars has nothing to say in a file.
  const bars = Array.from(table.tHead?.rows[heads - 1]?.cells ?? []).flatMap((c, j) => (c.dataset.bars !== undefined ? [j] : []));
  return { grid: bars.length ? grid.map((row) => row.filter((_, j) => !bars.includes(j))) : grid, heads };
}

/** The table as read, or a message where there is none. */
function read(table: HTMLTableElement | null) {
  if (table) return readTable(table);
  tell("Nothing to export", "There is no table on this page.");
  return null;
}

export function downloadBlob(content: BlobPart, filename: string, mime = "") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.replace(/[\\/:*?"<>|]+/g, " ");
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Sheets as one Excel file with the Edme logo. */
export async function downloadExcel(fileName: string, sheets: Sheet[]) {
  const logo = await fetch("/edme-logo.png").then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  downloadBlob(await tablesToExcel(sheets, logo), `${fileName}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
/** Under the title of every export. */
export const issued = () => `Edme Insurance Brokers Limited. Generated ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}.`;

export async function exportTableToExcel(reportName: string, table: HTMLTableElement | null) {
  const t = read(table);
  if (!t) return;
  try {
    await downloadExcel(`${reportName}-${istDate()}`, [{ tab: reportName, title: reportName, note: issued(), ...t }]);
  } catch (e) {
    console.error("excel export", e);
    tell("The Excel file could not be prepared", "Please try again in a moment.");
  }
}

export function exportTableToCSV(reportName: string, table: HTMLTableElement | null) {
  const t = read(table);
  if (!t) return;
  // Text that a spreadsheet would run as a formula is marked as text.
  const safe = (s: string) => (/^[=@+\-\t]/.test(s) && !/^[+-][₹$£\d]/.test(s) ? `'${s}` : s);
  const csv = t.grid.map((row) => Array.from(row, (c) => safe(c?.text ?? "")).map((s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)).join(",")).join("\r\n");
  // The mark at the start makes Excel read ₹ correctly.
  downloadBlob(`\uFEFF${csv}`, `${reportName}-${istDate()}.csv`, "text/csv;charset=utf-8");
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function exportTableToPDF(reportName: string, table: HTMLTableElement | null) {
  const t = read(table);
  if (!t) return;
  const rows = (from: number, to: number, tag: "th" | "td") => t.grid.slice(from, to).map((row) => `<tr>${row.map((c) => (c
    ? `<${tag}${c.across! > 1 ? ` colspan="${c.across}"` : ""}${c.down! > 1 ? ` rowspan="${c.down}"` : ""} class="${[c.right && "r", c.strong && "b", c.mark].filter(Boolean).join(" ")}"${c.indent ? ` style="padding-left:${8 + 12 * c.indent}px"` : ""}>${escapeHtml(c.text)}</${tag}>`
    : "")).join("")}</tr>`).join("");
  const name = escapeHtml(reportName);

  const page = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${name}</title>
<style>
  @page { size: A4 landscape; margin: 14mm 12mm 16mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #11192d; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .header { display: flex; align-items: center; gap: 16px; padding: 12px 14px; border-bottom: 3px solid #1C3687; background: linear-gradient(90deg, #f5f8ff 0%, #fff 100%); margin-bottom: 16px; }
  .header img.logo { height: 38px; width: auto; flex-shrink: 0; }
  .header .brand { font-family: Georgia, serif; font-size: 16px; font-weight: 700; color: #1C3687; }
  .header .brand .ai { color: #ED1B2F; }
  .titleblock { flex: 1; }
  h1 { font-family: 'Cormorant Garamond', Georgia, serif; color: #1C3687; margin: 0 0 4px; font-size: 22px; }
  .sub { color: #7888aa; font-size: 10.5px; }
  table { border-collapse: collapse; width: 100%; font-size: 10px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { background: #1C3687; color: #fff; padding: 6px 8px; text-align: left; font-size: 9px; }
  td { padding: 5px 8px; border-bottom: 1px solid #e6ebf5; }
  .r { text-align: right; white-space: nowrap; }
  .b { font-weight: 700; }
${Object.entries(MARK_FILL).map(([k, m]) => `  th.${k} { background: #${m.head.slice(2)}; } td.${k} { background: #${m.cell.slice(2)}; }`).join("\n")}
  .footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #e8ecf8; font-size: 9px; color: #7888aa; }
</style>
</head>
<body>
  <div class="header">
    <img src="${window.location.origin}/edme-logo.png" alt="Edme" class="logo" onerror="this.style.display='none'" />
    <div class="titleblock">
      <h1>${name}</h1>
      <div class="sub">${issued()}</div>
    </div>
    <div class="brand">FINMIND <span class="ai">AI</span></div>
  </div>
  <table><thead>${rows(0, t.heads, "th")}</thead><tbody>${rows(t.heads, t.grid.length, "td")}</tbody></table>
  <div class="footer">Confidential, for internal use only</div>
  <script>window.addEventListener('load', () => { setTimeout(() => window.print(), 400); });</script>
</body>
</html>`;
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) {
    return void tell("The PDF window was blocked", "Please allow pop-ups for this site, then export again.");
  }
  w.document.open();
  w.document.write(page);
  w.document.close();
}
