import { downlineOf, type TeamMember } from './hierarchy';

/** Splits the database ranking into the podium (ranks 1–3, ties share a rank) and everyone else. */
export function podium<T extends { rank: number; verified: number }>(rows: T[]): { top: T[]; rest: T[] } {
  const top = rows.filter(r => r.rank <= 3 && r.verified > 0).slice(0, 3);
  return { top, rest: rows.filter(r => !top.includes(r)) };
}

/**
 * Role-wise leaderboard (mirrors database `crm_role_leaderboard`, which stays the real gate):
 * a BDM sees every BDM, an ASM every ASM, an SM every SM, an SSM every SSM — plus the people in their OWN
 * down-line. Other people's teams are never listed. Admin may pick any of the four roles (no "my team" list).
 */
export const roleBoardRoles = ['BDM', 'ASM', 'SM', 'SSM'] as const;
export type RoleBoardRole = (typeof roleBoardRoles)[number];
const isBoardRole = (r: string | null | undefined): r is RoleBoardRole => (roleBoardRoles as readonly string[]).includes(r ?? '');

/** Which role's board the viewer sees; null = no role board (BDE, JBDE, sales, support). */
export function roleBoardFor(viewerRole: string, picked?: string | null): RoleBoardRole | null {
  if (viewerRole === 'admin') return isBoardRole(picked) ? picked : 'BDM';
  return isBoardRole(viewerRole) ? viewerRole : null;
}

export type BoardRow = { user_id: string; role: string; own: number; team: number; won: number; rank: number };

/** Standard competition ranking (1, 1, 3) on the given keys, highest first. */
function ranked<T extends { user_id: string }>(rows: T[], keys: ((r: T) => number)[]): (T & { rank: number })[] {
  const cmp = (a: T, b: T) => { for (const k of keys) { const d = k(b) - k(a); if (d) return d; } return 0; };
  const sorted = [...rows].sort((a, b) => cmp(a, b) || a.user_id.localeCompare(b.user_id));
  const out: (T & { rank: number })[] = [];
  sorted.forEach((r, i) => { const prev = out[i - 1]; out.push({ ...r, rank: prev && cmp(prev, r) === 0 ? prev.rank : i + 1 }); });
  return out;
}

/**
 * Peers are ranked by team collection (own + whole down-line, the basis of manager targets), then own, then
 * won deals; "my team" rows are the viewer's own down-line ranked by their own collection.
 */
export function roleLeaderboard(o: {
  viewerId: string; viewerRole: string; picked?: string | null | undefined; members: TeamMember[];
  verifiedOf: (id: string) => number; wonOf: (id: string) => number;
}): { role: RoleBoardRole | null; peers: BoardRow[]; team: BoardRow[] } {
  const role = roleBoardFor(o.viewerRole, o.picked);
  if (!role) return { role, peers: [], team: [] };
  const row = (m: TeamMember) => {
    const own = o.verifiedOf(m.user_id);
    return { user_id: m.user_id, role: m.role, own, won: o.wonOf(m.user_id), team: own + downlineOf(m.user_id, o.members).reduce((n, id) => n + o.verifiedOf(id), 0) };
  };
  const peers = ranked(o.members.filter(m => m.active && m.role === role).map(row), [r => r.team, r => r.own, r => r.won]);
  const mine = o.viewerRole === 'admin' ? [] : downlineOf(o.viewerId, o.members);
  const team = ranked(o.members.filter(m => m.active && mine.includes(m.user_id)).map(row), [r => r.own, r => r.won]);
  return { role, peers, team };
}
