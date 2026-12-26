import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canEnter, isDept } from "@/lib/dept-costs/model";
import { deptYears, getActor, loadVerticals } from "@/lib/dept-costs/server";
import { readDeptSheet } from "@/lib/dept-costs/read-sheet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A department's Excel, read into rows for the open sheet. The screen shows them for
 *  checking; saving and submitting go through /api/dept-costs as if they were typed. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const actor = await getActor(supabase);
  const form = await req.formData().catch(() => null), file = form?.get("file"), department = form?.get("department"), sheet = form?.get("sheet");
  if (!actor || !isDept(department) || !canEnter(actor, department)) return NextResponse.json({ error: "Only the department can upload its own cost." }, { status: 403 });
  if (!(file instanceof File)) return NextResponse.json({ error: "Select the Excel file to upload." }, { status: 400 });
  if (file.size > 4_000_000) return NextResponse.json({ error: "The file is larger than 4 MB." }, { status: 400 });
  const years = deptYears(), year = years.actual.find((y) => y.fy === form?.get("fy")) ?? years.actual[0];
  const read = await readDeptSheet(await file.arrayBuffer(), {
    department, verticals: await loadVerticals(supabase),
    fy: sheet === "actual" ? year.fy : sheet === "next" ? years.next : years.current,
    months: sheet === "actual" ? Array.from({ length: year.open }, (_, i) => i + 1) : [0],
  });
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  return NextResponse.json({ ok: true, ...read });
}
