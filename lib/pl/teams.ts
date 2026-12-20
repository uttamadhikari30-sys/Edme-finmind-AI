/** Sales Team = a rollup of verticals. A team's share of the company = the sum
 *  of its member verticals' revenue shares, used to scale the head P&L model. */

export type TeamLite = { id: string; name: string; code: string; leader_name?: string | null };
export type BuLite = { id: string; name: string; team_id?: string | null };

export function teamShare(teamId: string, bus: BuLite[], buShares: Record<string, number>): number {
  return bus.filter((b) => b.team_id === teamId).reduce((s, b) => s + (buShares[b.id] ?? 0), 0);
}

export function teamMembers(teamId: string, bus: BuLite[]): BuLite[] {
  return bus.filter((b) => b.team_id === teamId);
}
