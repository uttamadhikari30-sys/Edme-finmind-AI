import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { BH_ALLOWED } from "@/lib/nav";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        // A refreshed session can span several cookies: keep them all.
        setAll(list: { name: string; value: string; options: CookieOptions }[]) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  /** Send them elsewhere without losing a session that was just refreshed. */
  const go = (pathname: string) => {
    const url = request.nextUrl.clone();
    url.pathname = pathname;
    url.search = "";
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  const path = request.nextUrl.pathname;
  const isAuthPage = path.startsWith("/login") || path.startsWith("/signup");
  // Reached from an emailed link, signed in or not.
  const isLinkPage = ["/forgot-password", "/reset-password", "/accept-invite", "/callback", "/auth/callback"].includes(path);
  const isPublic =
    path === "/" || path.startsWith("/_next") || path.startsWith("/api/health") ||
    path.startsWith("/api/cron/"); // scheduled jobs check their own secret

  if (isLinkPage) return response;
  if (!user && path.startsWith("/api/") && !isPublic) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  if (!user && !isAuthPage && !isPublic) return go("/login");
  if (user && isAuthPage) return go("/dashboard");

  // First-time login: force the user to set their own password before doing anything else
  if (
    user &&
    (user.user_metadata as any)?.must_change_password === true &&
    !path.startsWith("/force-password-change") &&
    !path.startsWith("/api/")
  ) {
    return go("/force-password-change");
  }

  // Business Heads may only reach pages fully scoped to their vertical.
  // Only query the role when they hit a page outside the allowed set.
  if (
    user &&
    !isAuthPage &&
    !isPublic &&
    !path.startsWith("/api/") &&
    !path.startsWith("/force-password-change") &&
    !path.startsWith("/onboarding")
  ) {
    // Department logins have one page. This only picks the page: what they can
    // read is decided in the database, whatever address they type.
    if ((user.user_metadata as any)?.portal === "department") {
      if (path === "/department-costs") return response;
      return go("/department-costs");
    }
    const allowed = BH_ALLOWED.some((p) => path === p || path.startsWith(p + "/"));
    if (!allowed) {
      const { data: m } = await supabase
        .from("org_members")
        .select("role")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      if ((m as any)?.role === "bh") {
        return go("/dashboard");
      }
    }
  }

  return response;
}
