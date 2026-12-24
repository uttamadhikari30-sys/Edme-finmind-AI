// Tiny CSV helpers for client-side upload/template flows (no dependency).

// Parse CSV text into an array of row objects keyed by lowercased header.
// Handles quoted fields, embedded commas, and escaped quotes ("").
export function parseCSV(text: string): Record<string, string>[] {
  const rows = csvRows(text);
  if (!rows.length) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => (obj[h] = (r[idx] ?? "").trim()));
    return obj;
  });
}

// The same text as plain rows of cells. Tab-separated files work too.
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  const sep = src.split("\n", 1)[0].includes("\t") ? "\t" : ",";

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(field); field = "";
    } else if (ch === "\n") {
      row.push(field); field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

// Pick the first present value among several possible header spellings.
export function pick(row: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const v = row[k.toLowerCase()];
    if (v != null && v !== "") return v;
  }
  return "";
}

// A number as people type it: "45,00,000", "₹ 1,200", "11.5%", "(500)".
// null when the cell is empty or is not a number, so the caller can say so.
export function num(text: string): number | null {
  const t = text.replace(/[₹,%\s]|^rs\.?/gi, "");
  const m = /^\((.+)\)$/.exec(t);
  const v = Number(m ? `-${m[1]}` : t);
  return t === "" || !Number.isFinite(v) ? null : v;
}

// Trigger a client-side download of text content.
export function downloadText(filename: string, content: string, type = "text/csv") {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
