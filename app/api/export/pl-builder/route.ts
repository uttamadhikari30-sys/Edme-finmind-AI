import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { istDate } from "@/lib/dept-costs/timeline";
import { fromQuery } from "@/lib/pl/ask";
import { loadBuilder } from "@/lib/pl/group-load";
import { myVerticals } from "@/lib/own-vertical";
import { plEngine } from "@/lib/pl/group-pl";
import { buildGroupWorkbook } from "@/lib/pl/group-workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The P&L on screen in P&L Builder, as a workbook. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Please sign in again.", { status: 401 });
  const { data: m } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null };
  const mine = (m?.role || "").toLowerCase() === "bh" ? await myVerticals(supabase, m!.org_id, user.id) : null;
  if (!m || (mine && mine.ids.length < 2)) return new NextResponse("Your login has no access to this report.", { status: 403 });

  const { structure, cost, aop, impact } = await loadBuilder(supabase, m.org_id, mine);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildGroupWorkbook(plEngine(structure, cost, impact, aop), structure, fromQuery(req.nextUrl.searchParams, structure), logo);
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="PL-Builder-${istDate()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
