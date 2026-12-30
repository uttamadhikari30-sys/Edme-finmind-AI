import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

export async function requireUser() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user;
}

/** For API routes that cost money or carry the company's figures: the refusal to send back
 *  when the caller is not a signed-in member, or null when they are one. */
export async function refuseNonMember() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const { data: member, error } = await supabase.from("org_members").select("org_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (error) return NextResponse.json({ error: "Your access could not be checked. Please try again." }, { status: 503 });
  if (!member) return NextResponse.json({ error: "You do not have access to this." }, { status: 403 });
  return null;
}
