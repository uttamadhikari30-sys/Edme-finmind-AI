import { APPROVERS, DEPARTMENTS, DEPT_COST_TITLE, deptLabel, isDept, type DeptId } from "@/lib/dept-costs/model";

/** What a login opens, in one value: "dept:hr", "hod:chro", "bh:<vertical>", "md:<director>" or "role:finance". */
export type Access = string;
export type Person = { name: string; email: string; access: Access };
type UnitRef = { id: string; code: string; name: string; /** Who heads it today. */ head?: string | null };
type DirectorRef = { id: string; name: string; /** The verticals that report to them, in words. */ verticals?: string };
export type Choices = { isOwner: boolean; verticals: UnitRef[]; directors: DirectorRef[] };

export const ROLES = [
  { id: "owner", label: "Owner", desc: "Full control of the workspace" },
  { id: "cfo", label: "CFO", desc: "Full data access and user management" },
  { id: "ceo", label: "CEO", desc: "View access to all data and Board reports" },
  { id: "finance", label: "Finance", desc: "Post entries, reconcile, generate reports" },
  { id: "bh", label: "Business Head", desc: "Access to own vertical and AOP submission" },
  { id: "viewer", label: "Viewer", desc: "View access across the workspace" },
];

export type AccessGroup = { label: string; options: { id: Access; label: string }[] };
/** A department with logins of its own. The Sales Team has none: each Business Head enters the cost of their vertical. */
export const hasLogin = (d: unknown): d is DeptId => isDept(d) && d !== "sales";
/** The logins of the department cost page: who enters it, and who approves it first. */
export const DEPT_ACCESS: AccessGroup[] = [
  { label: "Department: enters its own cost", options: DEPARTMENTS.filter((d) => hasLogin(d.id)).map((d) => ({ id: `dept:${d.id}`, label: `${d.label} department` })) },
  { label: "Department Head: approves department cost", options: APPROVERS.map((a) => ({ id: `hod:${a.id}`, label: `${a.label}, approves ${a.departments.map(deptLabel).join(", ")}` })) },
];
export const accessGroups = (o: Choices): AccessGroup[] => [
  ...DEPT_ACCESS,
  { label: "Business Head: own vertical", options: o.verticals.map((v) => ({ id: `bh:${v.id}`, label: `Business Head, ${v.name} (${v.code})` })) },
  { label: "Managing Director: the verticals that report to them", options: o.directors.map((d) => ({ id: `md:${d.id}`, label: `Managing Director, ${d.name}` })) },
  { label: "Whole company", options: ROLES.filter((r) => r.id !== "bh" && (o.isOwner || r.id !== "owner")).map((r) => ({ id: `role:${r.id}`, label: r.id === "finance" ? "Finance user" : r.label })) },
].filter((g) => g.options.length > 0);
export const accessLabel = (a: Access, groups: AccessGroup[]) => groups.flatMap((g) => g.options).find((x) => x.id === a)?.label ?? "";

const split = (a: Access) => { const i = a.indexOf(":"); return { kind: a.slice(0, i), id: a.slice(i + 1) }; };
/** The same, as the server routes expect it. */
export function accessBody(a: Access): Record<string, string> {
  const { kind, id } = split(a);
  return kind === "dept" ? { role: "dept", department: id } : kind === "hod" ? { role: "hod", approver: id } : kind === "bh" ? { role: "bh", business_unit_id: id } : kind === "md" ? { role: "md", managing_director_id: id } : { role: id };
}

/** What the chosen logins will and will not open, each said once. */
export function accessNotes(list: Access[], o: Choices): string[] {
  const at = list.filter(Boolean).map(split), of = (k: string) => [...new Set(at.filter((x) => x.kind === k).map((x) => x.id))], out: string[] = [];
  const dept = of("dept").length > 0, hod = of("hod").length > 0;
  if (dept) out.push(`A department login opens ${DEPT_COST_TITLE} for its own department only.`);
  if (hod) out.push("A Department Head approves or returns the cost of their departments before it reaches Finance and the CFO.");
  if (dept || hod) out.push(`${dept && hod ? "Neither sees" : dept ? "It does not show" : "They do not see"} the P&L, other departments or any other company data.`);
  const taken = of("bh").map((id) => o.verticals.find((v) => v.id === id)).filter((v) => v?.head).map((v) => `${v!.name} (today ${v!.head})`);
  if (of("bh").length) out.push(`A Business Head sees and submits their own vertical only, its AOP and its Sales Team cost.${taken.length ? ` This replaces the Business Head of ${taken.join(", ")}.` : ""}`);
  for (const id of of("md")) {
    const d = o.directors.find((x) => x.id === id);
    if (d) out.push(d.verticals ? `${d.name} will see ${d.verticals}, and approve or return their AOP before it reaches Finance.` : `No director reports to ${d.name} yet. Assign the directors on Reporting Structure.`);
  }
  for (const id of of("role")) { const r = ROLES.find((x) => x.id === id); if (r) out.push(`${r.label}: ${r.desc.charAt(0).toLowerCase()}${r.desc.slice(1)}.`); }
  return out;
}

export const EMAIL = /^[^\s@,;:<>()"]+@[^\s@,;:<>()"]+\.[a-z]{2,}$/i;
export const MIN_PASSWORD = 8;
const mail = (s: string) => s.trim().toLowerCase();
/** What still has to be corrected for this person, or null. `taken`: the addresses that have a login. */
export function personProblem(p: Person, all: Person[], taken: string[]): string | null {
  const email = mail(p.email), twice = (same: (x: Person) => boolean) => all.filter(same).length > 1;
  if (!p.name.trim() && !p.access.startsWith("md:")) return "Enter the name";
  if (!email) return "Enter the email address";
  if (/\s/.test(email)) return "The email address contains a space";
  if (!EMAIL.test(email)) return "Enter a valid email address";
  if (taken.some((t) => mail(t) === email)) return "This email address already has a login";
  if (twice((x) => mail(x.email) === email)) return "This email address is listed twice";
  if (!p.access) return "Choose what the login is for";
  if (/^(bh|md):/.test(p.access) && twice((x) => x.access === p.access)) return `This ${p.access.startsWith("bh:") ? "vertical" : "Managing Director"} is chosen twice`;
  return null;
}

const plain = (s: string) => ` ${s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;
const WORDS: Record<DeptId, string[]> = { admin: ["admin", "administration"], marketing: ["marketing"], hr: ["hr", "human resources"], legal: ["legal", "compliance"], it: ["it", "information technology"], strategy: ["strategy", "research"], sales: ["sales", "sales team"], finance: ["finance"] };

/** The login meant by a few words, "HOD Marketing" or "Legal & Compliance". Blank when it is not clear: the person choosing decides. */
export function findAccess(text: string, name: string, o: Choices): Access {
  const t = plain(text), has = (w: string) => t.includes(plain(w));
  if (!t.trim()) return "";
  const dept = DEPARTMENTS.find((d) => has(d.label) || WORDS[d.id].some(has))?.id;
  const unit = o.verticals.find((v) => has(v.code)) ?? (/ (business head|vertical|bh) /.test(t) ? o.verticals.find((v) => has(v.name)) : undefined);
  const director = / (managing director|md) /.test(t) ? o.directors.find((d) => has(d.name) || plain(d.name) === plain(name)) : undefined;
  const asHead = / (hod|head|approver|approves) /.test(t), head = APPROVERS.find((a) => has(a.label)) ?? (asHead ? APPROVERS.find((a) => (a.departments as readonly string[]).includes(dept ?? "")) : undefined);
  // "Finance" alone could be a Finance user, who sees every figure, or the department, which sees its own cost.
  const role = / finance (user|role|team|staff) /.test(t) ? "finance" : ROLES.find((r) => !["bh", "finance"].includes(r.id) && t === plain(r.label))?.id;
  const found = unit ? `bh:${unit.id}`
    : / (business head|managing director|bh|md) /.test(t) ? (director ? `md:${director.id}` : "")
    : head || asHead ? (head ? `hod:${head.id}` : "")
    : role ? `role:${role}`
    : dept && t.trim() !== "finance" ? `dept:${dept}` : "";
  return accessGroups(o).some((g) => g.options.some((x) => x.id === found)) ? found : "";
}

/** People out of pasted lines: name, email, what the login is for. Columns copied from Excel, or separated by commas. */
export function readPeople(text: string, o: Choices): Person[] {
  const out: Person[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.replace(/mailto:/gi, "").split(/[\t,;|]/).map((c) => c.trim()).filter(Boolean);
    if (!cells.length) continue;
    const at = cells.findIndex((c) => c.includes("@"));
    if (at < 0 && /e-?mail/i.test(line)) continue; // the headings
    let name = cells.slice(0, Math.max(at, 0)).join(" "), email = "", rest = cells.slice(at + 1);
    if (at < 0) { name = cells[0]; rest = cells.slice(1); }
    else if (name) email = cells[at].replace(/^[<(\s]+|[>)\s]+$/g, ""); // kept as written, so a space in it is pointed out
    else {
      const m = /^(.*?)[\s(<]*([^\s()<>]+@[^\s()<>]+)[)>\s]*(.*)$/.exec(cells[at]);
      name = m?.[1] ?? ""; email = m?.[2] ?? cells[at];
      if (m?.[3]) rest = [m[3], ...rest];
      if (!name.trim() && rest.length && (rest.length > 1 || !findAccess(rest[0], "", o))) name = rest.shift()!;
    }
    name = name.replace(/\s+/g, " ").replace(/^[\s\d.)-]+|[\s:-]+$/g, "");
    out.push({ name, email: email.toLowerCase(), access: findAccess(rest.join(" "), name, o) });
  }
  return out;
}

/** What is sent to the person, to be copied. */
export const signInDetails = (origin: string, email: string, password: string) =>
  `Welcome to FINMIND AI\n\nSign-in page: ${origin}/login\nEmail: ${email}\nPassword: ${password}\n\nYou will be asked to set your own password at the first sign-in.`;
