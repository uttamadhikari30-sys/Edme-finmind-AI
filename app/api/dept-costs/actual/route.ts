import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { buildActualTemplate, readActual, startLines, type ActualYear } from "@/lib/dept-costs/actual-file";
import { bookYears, DEPARTMENTS, deptLabel, isDept, monthLabel, seesMonths, sheetKey, uploadFrom } from "@/lib/dept-costs/model";
import { statesOf } from "@/lib/dept-costs/month-edit";
import { getActor, loadDeptCosts, plainError } from "@/lib/dept-costs/server";
import { openSheets } from "@/lib/dept-costs/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The person, and the cost sheets of a year, for Finance, the CFO and the Owner: the actual by month is theirs. */
async function open(year: string | null) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return { fail: ["Your session has ended. Please sign in again.", 401] as const };
  const actor = await getActor(supabase);
  if (!actor || !seesMonths(actor)) return { fail: ["The actual is entered by Finance, the CFO and the Owner.", 403] as const };
  const data = await loadDeptCosts(supabase, actor.orgId, actor), book = openSheets(data), { years, freezes, ledger, verticals } = data;
  const fy = bookYears(data.dates.today).actual.find((y) => y.slice(3, 7) === year) ?? years.current, over = years.actual.find((y) => y.fy === fy)?.over ?? 0;
  const is: ActualYear = { fy, over, verticals, state: statesOf(fy, over, freezes, ledger?.closed), rows: new Map(DEPARTMENTS.map((d) => [d.id, book.rows(d.id, fy)])) };
  return { supabase, data, book, is };
}

/** GET ?year=2027: the file to fill in, with what is recorded already. ?dept=hr, for one department. */
export async function GET(req: NextRequest) {
  const ask = req.nextUrl.searchParams, x = await open(ask.get("year"));
  if (x.fail) return new NextResponse(x.fail[0], { status: x.fail[1] });
  const { book, is, data } = x, one = ask.get("dept"), dept = isDept(one) ? one : null, years = [data.years.next, data.years.current, ...data.years.actual.map((y) => y.fy)];
  const before = years[years.indexOf(is.fy) + 1] === is.fy ? years[years.indexOf(is.fy) + 2] : years[years.indexOf(is.fy) + 1]; // this year stands twice
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildActualTemplate({ ...is, lines: startLines(book, dept ? [dept] : DEPARTMENTS.map((d) => d.id), is.fy, before), title: dept ? `${deptLabel(dept)} · Non Payroll Cost` : undefined, logo });
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${dept ? `${deptLabel(dept).replace(/[^A-Za-z0-9]+/g, "-")}-` : ""}Non-Payroll-Actual-${is.fy.replace(/\s/g, "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

/** The file as it came back. Without save=yes it only reports what is in it; with freeze=yes its months are frozen as well, and are in
 *  the P&L from then on. Who may do what, and for which month, is decided in the database functions. */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null), file = form?.get("file"), says = (k: string) => form!.get(k) === "yes", bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const x = await open(String(form?.get("fy") ?? "").slice(3, 7));
  if (x.fail) return bad(x.fail[0], x.fail[1]);
  if (!(file instanceof File)) return bad("Select the Excel file to upload.");
  if (file.size > 4_000_000) return bad("The file is larger than 4 MB.");
  const { supabase, data, is } = x;
  if (!is.over) return bad(`No month of ${is.fy} has ended yet. ${monthLabel(is.fy, 1)} can be uploaded from ${uploadFrom(is.fy, 1)}.`);
  const read = await readActual(await file.arrayBuffer(), is);
  if ("error" in read) return bad(read.error);
  const { work, ...rest } = read, summary = { ...rest, changes: work.reduce((t, w) => t + w.cells.length + w.added.length, 0), ledger: read.months.map((m) => data.ledger?.cost[is.fy]?.[m - 1] ?? 0) };
  if (!says("save") && !says("freeze")) return NextResponse.json({ ok: true, summary });

  const done: string[] = [];
  if (says("save")) for (const w of work) {
    const versions = Object.fromEntries(read.months.map((m) => [m, data.sheets.find((s) => s.department === w.department && s.fiscal_year === sheetKey(is.fy, m))?.version ?? 0]));
    const { error } = await supabase.rpc("fn_dept_months_save", { p_department: w.department, p_fy: is.fy, p_versions: versions, p_cells: w.cells, p_new: w.added });
    if (error) { if (done.length) revalidatePath("/", "layout"); return bad(`${deptLabel(w.department)}: ${plainError(error)}${done.length ? ` ${done.join(", ")} ${done.length > 1 ? "are" : "is"} saved. Upload the file again for the rest.` : " Nothing was saved."}`); }
    done.push(deptLabel(w.department));
  }
  const frozen = says("freeze") ? read.months.flatMap((month, i) => (read.total[i] > 0 ? [{ month, amount_inr: read.total[i] }] : [])) : [];
  if (frozen.length) {
    const { error } = await supabase.rpc("fn_dept_months_freeze", { p_fy: is.fy, p_months: frozen, p_freeze: true, p_note: null });
    if (error) { revalidatePath("/", "layout"); return bad(`The expenses are saved. They are not frozen: ${plainError(error)}`); }
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, saved: true, frozen: frozen.map((f) => f.month), summary });
}
