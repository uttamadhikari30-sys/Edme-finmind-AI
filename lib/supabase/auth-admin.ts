/** Logins, made and changed with the server's key. Only for admin routes that have checked who is asking. */
export type AuthResult = { id?: string; /** The address belongs to another login. */ taken?: boolean; /** In words for the person; what the service said is logged. */ error?: string };

export async function authAdmin(method: "POST" | "PUT" | "DELETE", path: string, body?: Record<string, unknown>): Promise<AuthResult> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  let said = "";
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users${path}`, {
      method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, ...(body && { body: JSON.stringify(body) }),
    });
    said = await r.text();
    if (r.ok) return { id: (JSON.parse(said || "{}") as { id?: string }).id };
  } catch (e) { said = String(e); }
  if (/already (been )?registered|already exists|email_exists/i.test(said)) return { taken: true, error: "This email address already belongs to another login." };
  if (/weak_password|password (should|is known)/i.test(said)) return { error: "This password is not accepted. Use capital and small letters, a number and a symbol, and avoid common passwords." };
  if (/email_address_invalid|validate email|invalid format/i.test(said)) return { error: "Enter a valid email address." };
  console.error("sign-in service", method, said.slice(0, 300));
  return { error: "The sign-in service did not accept this. Please try again." };
}
