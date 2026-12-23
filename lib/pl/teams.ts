/** Sales Team = a rollup of verticals. A team's share of the company = the sum
 *  of its member verticals' revenue shares, used to scale the head P&L model. */

export type TeamLite = { id: string; name: string; code: string; leader_name?: string | null };
export type BuLite = { id: string; name: string; team_id?: string | null };

/** Reporting units plus a bucket for sales heads not yet placed in one, so team
 *  totals always add up to the company. */
export const UNASSIGNED = "unassigned";
export function withUnassigned(teams: TeamLite[], bus: BuLite[]): { teams: TeamLite[]; bus: BuLite[] } {
  if (bus.every((b) => b.team_id)) return { teams, bus };
  return {
    teams: [...teams, { id: UNASSIGNED, name: "Unassigned", code: "NA" }],
    bus: bus.map((b) => ({ ...b, team_id: b.team_id ?? UNASSIGNED })),
  };
}

export function teamShare(teamId: string, bus: BuLite[], buShares: Record<string, number>): number {
  return bus.filter((b) => b.team_id === teamId).reduce((s, b) => s + (buShares[b.id] ?? 0), 0);
}

export function teamMembers(teamId: string, bus: BuLite[]): BuLite[] {
  return bus.filter((b) => b.team_id === teamId);
}
