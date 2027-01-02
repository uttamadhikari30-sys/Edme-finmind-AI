/** The Company and Vertical lists at the top of a workbook's first sheets: every figure follows them. */
import type { CellFormulaValue, Worksheet } from "exceljs";
import { PLATFORM } from "@/lib/scope";

export const ALL_VERTICALS = "All verticals";
/** The whole platform, one company, a group of verticals, or one vertical and the company it belongs to. A group is of
 *  the platform, and is chosen in the list of verticals. */
export type PickScope = { kind: "platform" | "company" | "group" | "vertical"; name: string; company: string };

export function numToCol(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
/** The cell that holds the place of the chosen scope: 0 when the vertical is not of the chosen company. */
export const placeOf = (at: number) => `$${numToCol(at)}$1`;

/** Lists for B4 (company) and B5 (vertical), from hidden helper columns that start at `at`: which scope the two
 *  choices stand for (its place among `scopes`: the platform, the companies, the groups, then the verticals), the verticals
 *  with their company, and for each company the list of its verticals. `place`: the one chosen to begin with. */
export function addScopePicker(ws: Worksheet, at: number, scopes: PickScope[], place = 1) {
  const inList = (s: PickScope) => s.kind === "vertical" || s.kind === "group", companies = scopes.filter((s) => !inList(s)), verticals = scopes.filter(inList);
  const n = verticals.length, A = (c: number, r: number) => `$${numToCol(c)}$${r}`, first = at + 3, last = first + companies.length - 1;
  verticals.forEach((v, i) => { ws.getCell(1 + i, at + 1).value = v.name; ws.getCell(1 + i, at + 2).value = v.company; });
  companies.forEach((c, i) => {
    const names = [ALL_VERTICALS, ...verticals.filter((v) => c.kind === "platform" || v.company === c.name).map((v) => v.name)];
    ws.getCell(1, first + i).value = c.name;
    ws.getCell(2, first + i).value = names.length;
    names.forEach((name, k) => (ws.getCell(3 + k, first + i).value = name));
  });
  const names = `${A(at + 1, 1)}:${A(at + 1, Math.max(1, n))}`, owners = `${A(at + 2, 1)}:${A(at + 2, Math.max(1, n))}`, list = `${A(first, 1)}:${A(last, 1)}`;
  ws.getCell(1, at).value = {
    formula: `IFERROR(IF($B$5="${ALL_VERTICALS}",MATCH($B$4,${list},0),IF(OR($B$4="${PLATFORM}",INDEX(${owners},MATCH($B$5,${names},0))=$B$4),${companies.length}+MATCH($B$5,${names},0),0)),0)`,
    result: place,
  } as CellFormulaValue;
  for (let c = at; c <= last; c++) ws.getColumn(c).hidden = true;
  ws.getCell(4, 2).dataValidation = { type: "list", allowBlank: false, formulae: [list], showErrorMessage: true };
  ws.getCell(5, 2).dataValidation = { type: "list", allowBlank: false, formulae: [`OFFSET(${A(first, 3)},0,MATCH($B$4,${list},0)-1,INDEX(${A(first, 2)}:${A(last, 2)},MATCH($B$4,${list},0)),1)`], showErrorMessage: true };
}
/** A title that names the choice, or says that the two do not go together. */
export const scopeTitle = (heading: string, at: number) =>
  `"${heading}"&IF(${placeOf(at)}=0,$B$5&" is not a vertical of "&$B$4&". Select another vertical.",IF($B$5="${ALL_VERTICALS}",$B$4,$B$5&"  ·  "&$B$4))`;
