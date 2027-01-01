/** Turns today's due list into one email per person. No I/O here. */
import { DEPT_COST_TITLE, deptLabel, unitOf, type SheetId } from "@/lib/dept-costs/model";
import { dayLabel, leftLabel, whoLabel, type Item, type Who } from "@/lib/dept-costs/timeline";
import { APP_URL, cta, esc, shell } from "@/lib/email/aop-reminders";

export type Person = { email: string; name: string };
export type People = (who: Who, d: SheetId) => Person[];
export type { Item };
type Digest = Person & { act: (Item & { noLogin: boolean })[]; info: Item[] };

const actor = (x: Item): Who => (x.step === "submit" ? "dept" : x.step);
const WHAT = { submit: "Submit the cost", head: "Approve or return for revision", cfo: "Final approval" } as const;

/** Who must act, and who hears because it is late. With no login for the person
 *  who should act, Finance is asked instead so the step is not silently stuck. */
export function audience(x: Item, people: People) {
  const own = people(actor(x), x.department);
  const act = own.length ? own : people("finance", x.department);
  const info = x.escalatedTo.flatMap((w) => people(w, x.department)).filter((p) => !act.some((a) => a.email === p.email));
  return { act, info: [...new Map(info.map((p) => [p.email, p])).values()], noLogin: !own.length };
}

export function digests(items: Item[], people: People): Digest[] {
  const by = new Map<string, Digest>();
  const at = (p: Person) => by.get(p.email) ?? by.set(p.email, { ...p, act: [], info: [] }).get(p.email)!;
  for (const x of items) {
    const a = audience(x, people);
    a.act.forEach((p) => at(p).act.push({ ...x, noLogin: a.noLogin }));
    a.info.forEach((p) => at(p).info.push(x));
  }
  return [...by.values()];
}

const holder = (x: Item) => (x.step !== "submit" ? whoLabel(actor(x), x.department) : unitOf(x.department) ? "Business Head" : `${deptLabel(x.department === "sales" ? "finance" : x.department)} department`);

/** Amounts are left out: a cost stays private until the department's head approves it. `name`: what a sheet is called. */
export function digestEmail(d: Digest, name: (d: SheetId) => string = deptLabel) {
  const late = [...d.act, ...d.info].some((x) => x.daysLeft < 0);
  const one = d.act.length === 1 ? d.act[0] : null;
  const subject = one
    ? `${one.daysLeft < 0 ? "Overdue" : "Reminder"}: ${name(one.department)} cost, ${one.label}, ${leftLabel(one.daysLeft)}`
    : d.act.length ? `${late ? "Overdue" : "Reminder"}: ${d.act.length} department costs require your action`
    : `Escalation: ${d.info.length} department cost${d.info.length === 1 ? " is" : "s are"} late`;
  const what = (x: Item & { noLogin?: boolean }) => (x.noLogin ? `No login for the ${holder(x)} yet. Please follow up` : WHAT[x.step]);
  const td = (s: string, red = false) => `<td style="padding:8px 10px;border-bottom:1px solid #eef0f3;${red ? "color:#b3261e;font-weight:700;" : ""}">${esc(s)}</td>`;
  const table = (title: string, rows: string) => `<h2 style="font-size:14px;margin:18px 0 8px;">${title}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:12.5px;border:1px solid #e5e7eb;border-radius:8px;">${rows}</table>`;
  const row = (x: Item, middle: string) => `<tr>${td(`${name(x.department)} · ${x.label}`)}${td(middle)}${td(`${dayLabel(x.due)}, ${leftLabel(x.daysLeft)}`, x.daysLeft < 0)}</tr>`;
  const html = shell("Department costs", `<h1 style="font-family:Georgia,serif;font-size:20px;margin:0 0 10px;">Department costs</h1><p style="font-size:14px;color:#4a5365;margin:0;">Dear ${esc(d.name)},</p>`
    + (d.act.length ? table("Pending with you", d.act.map((x) => row(x, what(x))).join("")) : "")
    + (d.info.length ? table("Overdue, escalated to you", d.info.map((x) => row(x, `With the ${holder(x)}`)).join("")) : "")
    + cta(`Open ${DEPT_COST_TITLE}`, `${APP_URL()}/department-costs`), "Department costs");
  const line = (x: Item, middle: string) => `- ${name(x.department)}, ${x.label}: ${middle}. Due ${dayLabel(x.due)}, ${leftLabel(x.daysLeft)}`;
  const text = [`Dear ${d.name},`, ...(d.act.length ? ["", "Pending with you:", ...d.act.map((x) => line(x, what(x)))] : []), ...(d.info.length ? ["", "Overdue, escalated to you:", ...d.info.map((x) => line(x, `with the ${holder(x)}`))] : []), "", `Open: ${APP_URL()}/department-costs`].join("\n");
  return { subject, html, text };
}
