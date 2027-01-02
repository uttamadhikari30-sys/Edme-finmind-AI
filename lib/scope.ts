/** What the Company and Vertical filter stands for. "" is no choice in either. The Vertical list also holds the
 *  groups of verticals, such as Asset 1 (lib/groups.ts). */
import { groupAt, type Grouping } from "@/lib/groups";

type Unit = { id: string; name: string; company_id?: string | null };
export const PLATFORM = "Edme Platform";

/** A vertical in words, its name with its code: "Retail (EIBLCC017)". */
export const unitLabel = (u: { name: string; code?: string | null }) => (u.code && u.code !== u.name ? `${u.name} (${u.code})` : u.name);

/** The verticals chosen: one, those of a group or a company, or undefined for the whole platform, which
 *  also holds the amounts posted without a vertical. */
export function scopeIds(units: Unit[], company: string, vertical: string, groupings: Grouping[] = []): string[] | undefined {
  const group = groupAt(groupings, vertical), own = units.filter((u) => !company || u.company_id === company).map((u) => u.id);
  if (group) return own.filter((id) => group.units.includes(id));
  return vertical && !vertical.startsWith("g:") ? [vertical] : company ? own : undefined;
}

/** `whole`: what everything together is called, where that is not the platform. */
export const scopeName = (units: Unit[], companies: { id: string; name: string }[], company: string, vertical: string, groupings: Grouping[] = [], whole = PLATFORM): string =>
  groupAt(groupings, vertical)?.name || (vertical && units.find((u) => u.id === vertical)?.name) || (company && companies.find((c) => c.id === company)?.name) || whole;
