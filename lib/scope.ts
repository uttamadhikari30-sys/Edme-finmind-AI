/** What the Company and Vertical filter stands for. "" is no choice in either. */
type Unit = { id: string; name: string; company_id?: string | null };
export const PLATFORM = "Edme Platform";

/** The verticals chosen: one, those of a company, or undefined for the whole platform, which
 *  also holds the amounts posted without a vertical. */
export const scopeIds = (units: Unit[], company: string, vertical: string): string[] | undefined =>
  vertical ? [vertical] : company ? units.filter((u) => u.company_id === company).map((u) => u.id) : undefined;

export const scopeName = (units: Unit[], companies: { id: string; name: string }[], company: string, vertical: string): string =>
  (vertical && units.find((u) => u.id === vertical)?.name) || (company && companies.find((c) => c.id === company)?.name) || PLATFORM;
