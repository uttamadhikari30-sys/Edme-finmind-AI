// Append-only audit trail helper. Call after a successful write in an API
// route to record who did what. Best-effort by design: a logging failure must
// never block or fail the primary action, and never throws.

type Actor = {
  id?: string | null;
  email?: string | null;
  user_metadata?: Record<string, any> | null;
} | null;

export async function logAudit(
  // The request-scoped Supabase client (the caller's session) — the insert is
  // RLS-checked as the acting user.
  supabase: any,
  params: {
    orgId: string;
    user?: Actor;
    role?: string | null;
    action: string; // dotted verb, e.g. "aop.freeze", "user.create"
    entity?: string | null; // table / domain object affected
    summary?: string | null; // human-readable one-liner
    metadata?: Record<string, any>;
  }
): Promise<void> {
  try {
    await supabase.from("audit_log").insert({
      org_id: params.orgId,
      actor_user_id: params.user?.id ?? null,
      actor_email: params.user?.email ?? null,
      actor_name: (params.user?.user_metadata?.full_name as string) ?? null,
      actor_role: params.role ?? null,
      action: params.action,
      entity: params.entity ?? null,
      summary: params.summary ?? null,
      metadata: params.metadata ?? {},
    });
  } catch {
    // swallow — auditing is best-effort and must not break the action
  }
}
