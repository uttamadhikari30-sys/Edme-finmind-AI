import { csvRows } from "@/lib/csv";

const cell = (v: any): string => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v !== "object") return String(v).trim();
  return "result" in v ? cell(v.result) : "richText" in v ? v.richText.map((t: any) => t.text).join("").trim() : "text" in v ? cell(v.text) : "";
};

/** The rows of a file as text: the first sheet of an Excel workbook, or a CSV. The Excel reader is loaded when one is chosen. */
export async function fileRows(file: File): Promise<string[][]> {
  if (!/\.xlsx$/i.test(file.name)) return csvRows(await file.text());
  const { default: ExcelJS } = await import("exceljs"), book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const rows: string[][] = [];
  book.worksheets[0]?.eachRow((row) => {
    const cells = Array.from({ length: row.cellCount }, (_, i) => cell(row.getCell(i + 1).value));
    if (cells.some(Boolean)) rows.push(cells);
  });
  return rows;
}

/** From the row that names the columns: an export often begins with its title. */
export function fromHeading(rows: string[][], needs: RegExp[]): string[][] {
  const at = rows.slice(0, 25).findIndex((r) => needs.every((n) => r.some((c) => n.test(c))));
  return at > 0 ? rows.slice(at) : rows;
}
