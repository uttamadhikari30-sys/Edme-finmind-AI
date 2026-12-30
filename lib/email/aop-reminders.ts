/**
 * AOP non-submission reminder emails (Resend HTTP API).
 *
 * Gracefully no-ops when RESEND_API_KEY is absent so the pipeline can run
 * (and log what it *would* send) in environments without email configured.
 *
 * Env:
 *   RESEND_API_KEY  = re_xxx…
 *   EMAIL_FROM      = "FINMIND AI <noreply@yourdomain.com>"
 *   APP_URL         = https://your-app.vercel.app
 */

export type SendResult = { sent: boolean; provider: "resend" | "none"; reason?: string; message_id?: string };

export async function sendReminderEmail(params: {
  to: string[];
  cc?: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "FINMIND AI <onboarding@resend.dev>";
  const to = params.to.filter(Boolean);
  if (!to.length) return { sent: false, provider: "none", reason: "No recipient addresses." };
  if (!apiKey) return { sent: false, provider: "none", reason: "RESEND_API_KEY not configured." };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        cc: (params.cc ?? []).filter(Boolean),
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      return { sent: false, provider: "resend", reason: `Resend ${res.status}: ${t.slice(0, 160)}` };
    }
    const data = (await res.json()) as { id?: string };
    return { sent: true, provider: "resend", message_id: data.id };
  } catch (e: any) {
    return { sent: false, provider: "resend", reason: `Send threw: ${e?.message ?? String(e)}` };
  }
}

export const APP_URL = () => process.env.APP_URL || "https://edme-finmind-ai.vercel.app";

export function shell(title: string, bodyHtml: string, area = "AOP"): string {
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f5f6f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0F1F3D;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f8;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
<tr><td style="padding:24px 34px 10px;border-bottom:1px solid #f0f1f4;">
<div style="font-family:Georgia,serif;font-size:21px;font-weight:700;color:#0F1F3D;">FINMIND <span style="color:#ED1B2F;">AI</span></div>
<div style="font-size:11px;color:#7a8395;margin-top:2px;">Edme Insurance Brokers Limited · ${esc(area)}</div>
</td></tr>
<tr><td style="padding:24px 34px 28px;">${bodyHtml}</td></tr>
<tr><td style="padding:12px 34px 20px;background:#fafbfc;font-size:10.5px;color:#9aa3b5;text-align:center;">&copy; ${new Date().getFullYear()} Edme Insurance Brokers Limited · FINMIND AI</td></tr>
</table></td></tr></table></body></html>`;
}

export function cta(label: string, href: string): string {
  return `<div style="text-align:center;margin:20px 0;"><a href="${esc(href)}" style="display:inline-block;background:linear-gradient(135deg,#ED1B2F,#b8101f);color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 24px;border-radius:10px;">${esc(label)} &rarr;</a></div>`;
}

/** Individual reminder to a Business Head whose vertical hasn't submitted. */
export function individualReminder(p: {
  bhName: string;
  verticalName: string;
  fiscalYear: string;
  daysLeft: number;
  daysPending: number;
  overdue: boolean;
  /** Senior management is copied on this email. */
  escalated?: boolean;
}) {
  const url = `${APP_URL()}/aop-builder`, told = p.escalated ? " Senior management has been notified." : "";
  const urgency = p.overdue
    ? `<p style="font-size:14px;line-height:1.55;color:#ED1B2F;font-weight:600;margin:0 0 14px;">Your ${esc(p.fiscalYear)} AOP plan is <b>overdue by ${Math.abs(p.daysLeft)} day(s)</b>.${told}</p>`
    : `<p style="font-size:14px;line-height:1.55;color:#4a5365;margin:0 0 14px;">You have <b>${p.daysLeft} day(s) remaining</b> to submit your ${esc(p.fiscalYear)} AOP plan.</p>`;
  const html = shell(
    "AOP plan reminder",
    `<h1 style="font-family:Georgia,serif;font-size:20px;margin:0 0 10px;">Reminder: ${esc(p.verticalName)} AOP</h1>
     <p style="font-size:14px;color:#4a5365;margin:0 0 6px;">Dear ${esc(p.bhName)},</p>
     ${urgency}
     <p style="font-size:13px;color:#7a8395;margin:0 0 4px;">Day ${p.daysPending} of the submission window. Please complete your client plan, costs and conversion, and submit the AOP for review.</p>
     ${cta("Open AOP Builder", url)}`
  );
  const text = [
    `Reminder: ${p.verticalName} AOP (${p.fiscalYear})`,
    ``,
    `Dear ${p.bhName},`,
    p.overdue
      ? `Your AOP plan is overdue by ${Math.abs(p.daysLeft)} day(s).${told}`
      : `You have ${p.daysLeft} day(s) remaining to submit your AOP plan.`,
    `Day ${p.daysPending} of the submission window.`,
    ``,
    `Submit your AOP: ${url}`,
    `FINMIND AI`,
  ].join("\n");
  const subject = p.overdue
    ? `Overdue: ${p.verticalName} AOP plan (${Math.abs(p.daysLeft)} days overdue)`
    : `Reminder: submit ${p.verticalName} AOP — ${p.daysLeft} days remaining`;
  return { subject, html, text };
}

/** Consolidated pendency to the leadership (Finance / CFO / CEO / FC / Strategy). */
export function consolidatedPendency(p: {
  fiscalYear: string;
  daysPending: number;
  pending: { code: string; name: string; bhName: string }[];
  total: number;
}) {
  const url = `${APP_URL()}/aop-approvals`;
  const rows = p.pending
    .map(
      (v) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #eef0f3;font-weight:600;">${esc(v.code)}</td><td style="padding:6px 10px;border-bottom:1px solid #eef0f3;">${esc(v.name)}</td><td style="padding:6px 10px;border-bottom:1px solid #eef0f3;color:#7a8395;">${esc(v.bhName)}</td></tr>`
    )
    .join("");
  const html = shell(
    "Pending AOP submissions",
    `<h1 style="font-family:Georgia,serif;font-size:20px;margin:0 0 10px;">Pending AOP submissions — ${esc(p.fiscalYear)}</h1>
     <p style="font-size:14px;color:#4a5365;margin:0 0 12px;"><b>${p.pending.length} of ${p.total}</b> verticals have not submitted (day ${p.daysPending} of the window).</p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:12.5px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
       <tr style="background:#fafbfc;"><td style="padding:7px 10px;font-weight:700;">Code</td><td style="padding:7px 10px;font-weight:700;">Vertical</td><td style="padding:7px 10px;font-weight:700;">Business Head</td></tr>
       ${rows}
     </table>
     ${cta("Open AOP Approvals", url)}`
  );
  const text = [
    `Pending AOP submissions — ${p.fiscalYear}`,
    `${p.pending.length} of ${p.total} verticals not submitted (day ${p.daysPending}).`,
    ``,
    ...p.pending.map((v) => `  • ${v.code} — ${v.name} (${v.bhName})`),
    ``,
    `Review: ${url}`,
    `FINMIND AI`,
  ].join("\n");
  const subject = `Pending AOP submissions ${p.fiscalYear}: ${p.pending.length}/${p.total} not submitted (day ${p.daysPending})`;
  return { subject, html, text };
}

export function esc(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
