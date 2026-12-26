import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fyFor } from "@/lib/dept-costs/model";
import { getActor, loadVerticals, plainError } from "@/lib/dept-costs/server";
import { readCostSheet } from "@/lib/dept-costs/import-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Finance's cost sheet for the current year. Without confirm=yes it only reports
 *  what is in the file; nothing is stored. A loaded sheet counts in the P&L at once. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const actor = await getActor(supabase);
  if (!actor || !["cfo", "finance"].includes(actor.kind)) return NextResponse.json({ error: "Only Finance and the CFO can load a cost sheet." }, { status: 403 });
  const form = await req.formData().catch(() => null), file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Select the Excel file to upload." }, { status: 400 });
  if (file.size > 4_000_000) return NextResponse.json({ error: "The file is larger than 4 MB." }, { status: 400 });
  const read = await readCostSheet(await file.arrayBuffer(), await loadVerticals(supabase), fyFor(0));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  const { aop, actual, ...summary } = read;
  if (form!.get("confirm") !== "yes") return NextResponse.json({ ok: true, summary });
  const { error } = await supabase.rpc("fn_dept_cost_load", { p_fy: read.fy, p_aop: aop, p_actual: actual });
  if (error) return NextResponse.json({ error: plainError(error) }, { status: 400 });
  revalidatePath("/", "layout");
  const { data: s } = await supabase.from("dept_cost_sheets").select("status").eq("org_id", actor.orgId).eq("fiscal_year", read.fy).eq("loaded", true).limit(1);
  return NextResponse.json({ ok: true, loaded: true, final: s?.[0]?.status === "approved", summary });
}
