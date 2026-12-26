import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { ALLOCATION_EDITORS, fyOf, loadAllocation, saveVolumes } from "@/lib/allocation/server";
import { readVolumesWorkbook } from "@/lib/allocation/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const m = await requireMember(ALLOCATION_EDITORS);
  if (m.fail) return m.fail;
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return bad("Select the driver volumes Excel file to upload.");
  if (file.size > 2_000_000) return bad("That file is too large for the volumes template.");
  const fy = fyOf(form!.get("purpose") === "aop" ? "aop" : "mis");
  const { units } = await loadAllocation(m.supabase, m.orgId);
  const res = await readVolumesWorkbook(await file.arrayBuffer(), units, fy);
  if ("error" in res) return bad(res.error);
  const error = await saveVolumes(m.supabase, m.orgId, m.user.id, fy, res.rows);
  if (error) return bad(error);
  await logAudit(m.supabase, { orgId: m.orgId, user: m.user, role: m.role, action: "allocation.upload", entity: "allocation_drivers", summary: `Excel upload: ${res.rows.length} driver volumes for ${fy}` });
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, saved: res.rows.length });
}
