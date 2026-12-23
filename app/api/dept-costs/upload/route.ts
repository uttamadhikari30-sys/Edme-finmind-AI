import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deptLabel, fyFor } from "@/lib/dept-costs/model";
import { getActor, loadVerticals, plainError } from "@/lib/dept-costs/server";
import { readDeptCostWorkbook } from "@/lib/dept-costs/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Last year's expenses. Replaces the departments that appear in the file. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const actor = await getActor(supabase);
  if (!actor || !["cfo", "finance"].includes(actor.kind)) return NextResponse.json({ error: "Only Finance and the CFO can upload last year's expenses." }, { status: 403 });
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose the Excel file first." }, { status: 400 });
  if (file.size > 4_000_000) return NextResponse.json({ error: "The file is larger than 4 MB." }, { status: 400 });
  const read = await readDeptCostWorkbook(await file.arrayBuffer(), await loadVerticals(supabase));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  const { data, error } = await supabase.rpc("fn_dept_cost_load_history", { p_fy: fyFor(-1), p_lines: read.lines });
  if (error) return NextResponse.json({ error: plainError(error) }, { status: 400 });
  revalidatePath("/department-costs");
  return NextResponse.json({ ok: true, lines: data, departments: [...new Set(read.lines.map((l) => deptLabel(l.department)))] });
}
