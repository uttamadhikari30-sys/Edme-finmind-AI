import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Back from Microsoft sign-in or a confirmation email. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  // Only ever continue to a page of this app.
  const target = new URL(url.searchParams.get("next") ?? "/dashboard", url.origin);
  const next = target.origin === url.origin ? target : new URL("/dashboard", url.origin);

  if (code) {
    const { error } = await createClient().auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/login?error=link", url.origin));
  }
  return NextResponse.redirect(next);
}
