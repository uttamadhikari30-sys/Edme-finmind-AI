/** Any table as an Excel sheet in the house style: Edme logo, title, navy heading, hair borders, no
 *  gridlines. An amount stays a number and carries its unit in the number format, so it can be added up. */
import { CURRENCIES } from "@/lib/currency";
import { MARK_FILL, type Mark } from "@/lib/marks";

export type Cell = {
  /** As it reads on the page. */
  text: string;
  /** The number behind it, and how Excel shows it. */
  n?: number;
  fmt?: string;
  /** Columns and rows it covers. */
  across?: number;
  down?: number;
  right?: boolean;
  strong?: boolean;
  indent?: number;
  /** Its colour on the page. */
  mark?: Mark;
};
/** null: covered by a wider or taller cell. */
export type Grid = (Cell | null)[][];
export type Sheet = { tab: string; title: string; note: string; grid: Grid; /** Rows of column headings at the top. */ heads: number };

const AMOUNT = /^([+\-−]?)(₹|S\$|\$|£|د\.إ)\s?(\d[\d,]*)(\.\d+)?(?:\s(L|Cr|M|K))?$/;
/** A bare number or percentage. "007" is a code, not a number. */
const PLAIN = /^([+\-−]?)(\d{1,3}(?:,\d{2,3})+|0|[1-9]\d*)(\.\d+)?(%?)$/;
const UNIT: Record<string, number> = { L: 1e5, Cr: 1e7, M: 1e6, K: 1e3 };

/** The number a text shows and the format that shows it the same way in Excel. null for any other text.
 *  `rupees` is the exact amount behind it, where the page gives one. */
export function valueOf(text: string, rupees?: number): { n: number; fmt: string } | null {
  const a = AMOUNT.exec(text), p = a ? null : PLAIN.exec(text), m = a ?? p;
  if (!m) return null;
  const whole = a ? a[3] : p![2], part = (a ? a[4] : p![3]) ?? "", places = Math.max(0, part.length - 1);
  const shown = Number(`${whole.replace(/,/g, "")}${part}`) * (m[1] && m[1] !== "+" ? -1 : 1);
  // 2026 keeps its look; only what is grouped on the page is grouped in Excel.
  const digits = `${a || whole.includes(",") ? "#,##0" : "0"}${places ? `.${"0".repeat(places)}` : ""}`;
  const signed = (f: string) => (m[1] === "+" ? `+${f};-${f};${f}` : f);
  if (p) return p[4] ? { n: Number((shown / 100).toFixed(places + 4)), fmt: signed(`${digits}%`) } : { n: shown, fmt: signed(digits) };
  const exact = ((rupees ?? NaN) * (Object.values(CURRENCIES).find((c) => c.symbol === a![2])?.rate ?? 1)) / (UNIT[a![5]] ?? 1);
  return { n: Math.abs(exact - shown) <= 0.51 * 10 ** -places ? exact : shown, fmt: signed(`"${a![2]}"${digits}${a![5] ? `" ${a![5]}"` : ""}`) };
}
/** A cell from what the page shows. */
export const cellOf = (text: string, o: Omit<Cell, "text" | "n" | "fmt"> & { rupees?: number } = {}): Cell => {
  const { rupees, ...look } = o;
  return { text, ...valueOf(text, rupees), ...look };
};

const NAVY = "FF1C3687", INK = "FF3A4A63", GREY = "FF7888AA", LINE = "FFD5DCEB", TINT = "FFEEF2FB";
/** The logo and the title stand above the table. */
const TOP = 4;
const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
const hair = { style: "hair" as const, color: { argb: LINE } };

export async function tablesToExcel(sheets: Sheet[], logo?: ArrayBuffer | null): Promise<BlobPart> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook(), picture = logo ? book.addImage({ buffer: logo as any, extension: "png" }) : null;
  book.creator = "FINMIND AI";
  for (const s of sheets) {
    const ws = book.addWorksheet(s.tab.replace(/[\\/?*[\]:']/g, " ").trim().slice(0, 31) || "Report", {
      views: [{ showGridLines: false, state: "frozen", xSplit: 1, ySplit: TOP - 1 + s.heads }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } },
      headerFooter: { oddFooter: "&L&8Confidential, for internal use only&R&8Page &P of &N" },
    });
    if (s.heads) ws.pageSetup.printTitlesRow = `${TOP}:${TOP + s.heads - 1}`;
    if (picture !== null) ws.addImage(picture, { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
    ws.getRow(1).height = 30;
    Object.assign(ws.getCell(1, 2), { value: s.title, font: { bold: true, size: 14, color: { argb: NAVY } }, alignment: { vertical: "middle" } });
    Object.assign(ws.getCell(2, 2), { value: s.note, font: { size: 10, color: { argb: GREY } } });

    const width = Math.max(1, ...s.grid.map((r) => r.length));
    // A heading wraps, so its longest word is what needs room. The first column also holds the logo.
    const room = Array.from({ length: width }, (_, j) => Math.min(60, Math.max(j ? 11 : 28, ...s.grid.map((r, i) => {
      const c = r[j];
      return !c || (c.across ?? 1) > 1 ? 0 : (i < s.heads ? Math.max(...c.text.split(" ").map((w) => w.length)) : c.text.length + (c.indent ?? 0) * 2) + 2;
    }))));
    room.forEach((w, j) => { ws.getColumn(j + 1).width = w; });

    s.grid.forEach((row, i) => {
      const head = i < s.heads, said = row.filter((c) => c?.text), band = !head && said.length > 0 && said.every((c) => c!.strong);
      let lines = 1;
      for (let j = 0; j < width; j++) {
        const c = row[j], cell = ws.getCell(TOP + i, j + 1);
        cell.border = { top: hair, left: hair, bottom: hair, right: hair };
        const mark = c?.mark && MARK_FILL[c.mark];
        if (mark) cell.fill = fill(mark[head ? "head" : band ? "sum" : "cell"]);
        else if (head || band) cell.fill = fill(head ? NAVY : TINT);
        if (!c) continue;
        cell.value = c.n ?? c.text;
        if (c.fmt) cell.numFmt = c.fmt;
        cell.font = head ? { bold: true, size: 11, color: { argb: "FFFFFFFF" } } : { bold: !!c.strong, size: 10.5, color: { argb: c.strong ? NAVY : INK } };
        cell.alignment = { vertical: "middle", horizontal: c.right ? "right" : "left", wrapText: true, indent: c.right ? 0 : c.indent ?? 0 };
        if ((c.down ?? 1) === 1) lines = Math.max(lines, Math.ceil((c.text.length + 1) / room.slice(j, j + (c.across ?? 1)).reduce((t, w) => t + w, 0)));
      }
      ws.getRow(TOP + i).height = 5 + 15 * lines;
    });
    s.grid.forEach((row, i) => row.forEach((c, j) => {
      if (c && ((c.across ?? 1) > 1 || (c.down ?? 1) > 1)) ws.mergeCells(TOP + i, j + 1, TOP + i + (c.down ?? 1) - 1, j + (c.across ?? 1));
    }));
  }
  return (await book.xlsx.writeBuffer()) as BlobPart;
}
