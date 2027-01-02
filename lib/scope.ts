/** What the Company and Vertical filter stands for. "" is no choice in either. The Vertical list also holds the
 *  groups of verticals, such as Asset 1 (lib/groups.ts). */
import { groupAt, type Grouping } from "@/lib/groups";

type Unit = { id: string; name: string; code?: string | null; company_id?: string | null };
export const PLATFORM = "Edme Platform";

/** A vertical in words, its name with its code: "Retail (EIBLCC017)". Everywhere a vertical is named, its code is with it. */
export const unitLabel = (u: { name: string; code?: string | null }) => (u.code && u.code !== u.name ? `${u.name} (${u.code})` : u.name);
/** Such a label in its two parts. A name that ends with other words in brackets, such as "Motor (Fleet)", has no code. */
export function labelParts(label: string): { name: string; code?: string } {
  const m = /^(.+) \(([A-Z][A-Z-]*\d+)\)$/.exec(label);
  return m ? { name: m[1], code: m[2] } : { name: label };
}

/** The verticals chosen: one, those of a group or a company, or undefined for the whole platform, which
 *  also holds the amounts posted without a vertical. */
export function scopeIds(units: Unit[], company: string, vertical: string, groupings: Grouping[] = []): string[] | undefined {
  const group = groupAt(groupings, vertical), own = units.filter((u) => !company || u.company_id === company).map((u) => u.id);
  if (group) return own.filter((id) => group.units.includes(id));
  return vertical && !vertical.startsWith("g:") ? [vertical] : company ? own : undefined;
}

/** `whole`: what everything together is called, where that is not the platform. */
export function scopeName(units: Unit[], companies: { id: string; name: string }[], company: string, vertical: string, groupings: Grouping[] = [], whole = PLATFORM): string {
  const one = units.find((u) => u.id === vertical);
  return groupAt(groupings, vertical)?.name || (one && unitLabel(one)) || (company && companies.find((c) => c.id === company)?.name) || whole;
}
