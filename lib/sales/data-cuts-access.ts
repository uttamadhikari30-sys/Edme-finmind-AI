/** Signed-in member for the data-cuts routes, or an error response. */
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function requireMember(allowed: string[]) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { fail: NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 }) } as const;
  const { data } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  const role = String((data as any)?.role ?? "").toLowerCase();
  if (!data || !allowed.includes(role)) return { fail: NextResponse.json({ error: "You do not have access to this." }, { status: 403 }) } as const;
  return { supabase, user, role, orgId: (data as any).org_id as string } as const;
}

/** CTC is on these screens, so sales heads and viewers are excluded. */
export const DATA_CUT_VIEWERS = ["owner", "cfo", "ceo", "finance"];
