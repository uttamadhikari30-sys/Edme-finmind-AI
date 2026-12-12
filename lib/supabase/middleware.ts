import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({ request });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          response = NextResponse.next({ request });
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isAuthPage =
    path.startsWith("/login") ||
    path.startsWith("/signup") ||
    path.startsWith("/auth");
  const isPublic =
    path === "/" || path.startsWith("/_next") || path.startsWith("/api/health");

  if (!user && !isAuthPage && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // First-time login: force the user to set their own password before doing anything else
  if (
    user &&
    (user.user_metadata as any)?.must_change_password === true &&
    !path.startsWith("/force-password-change") &&
    !path.startsWith("/api/")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/force-password-change";
    return NextResponse.redirect(url);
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
    const BH_ALLOWED = ["/dashboard", "/pl", "/mom", "/vertical", "/clients", "/client-movement", "/budget-aop", "/aop-builder", "/le-forecast", "/renewal-radar"];
    const allowed = BH_ALLOWED.some((p) => path === p || path.startsWith(p + "/"));
    if (!allowed) {
      const { data: m } = await supabase
        .from("org_members")
        .select("role")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      if ((m as any)?.role === "bh") {
        const url = request.nextUrl.clone();
        url.pathname = "/dashboard";
        return NextResponse.redirect(url);
      }
    }
  }

  return response;
}
