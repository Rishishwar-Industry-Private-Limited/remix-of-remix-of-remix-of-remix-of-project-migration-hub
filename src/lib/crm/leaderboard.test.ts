import { describe, expect, it } from 'vitest';
import { podium, roleBoardFor, roleLeaderboard } from './leaderboard';
import type { TeamMember } from './hierarchy';

describe('sales leaderboard podium', () => {
  it('puts the top three earners on the podium and the rest below', () => {
    const rows = [1, 2, 3, 4].map(rank => ({ user_id: String(rank), rank, verified: 1000 / rank }));
    const { top, rest } = podium(rows);
    expect(top.map(r => r.rank)).toEqual([1, 2, 3]);
    expect(rest.map(r => r.rank)).toEqual([4]);
  });
  it('gives no badge to people with no verified collection yet', () => {
    const { top, rest } = podium([{ user_id: 'a', rank: 1, verified: 0 }, { user_id: 'b', rank: 1, verified: 0 }]);
    expect(top).toEqual([]);
    expect(rest).toHaveLength(2);
  });
});

// asm1 → bdm1 → bde1 ; asm1 → bdm2 → bde2 ; asm2 → bdm3
const m = (user_id: string, role: string, manager_id: string | null, active = true): TeamMember => ({ user_id, role, manager_id, active });
const members = [m('ssm1', 'SSM', null), m('sm1', 'SM', 'ssm1'), m('asm1', 'ASM', 'sm1'), m('asm2', 'ASM', 'sm1'),
  m('bdm1', 'BDM', 'asm1'), m('bdm2', 'BDM', 'asm1'), m('bdm3', 'BDM', 'asm2'), m('bde1', 'BDE', 'bdm1'), m('bde2', 'BDE', 'bdm2'), m('jb1', 'JBDE', 'bde1')];
const money: Record<string, number> = { bdm1: 1000, bdm2: 5000, bdm3: 2000, bde1: 3000, bde2: 100, jb1: 500 };
const board = (viewerId: string, viewerRole: string, picked?: string) =>
  roleLeaderboard({ viewerId, viewerRole, picked, members, verifiedOf: id => money[id] ?? 0, wonOf: () => 0 });

describe('role-wise leaderboard', () => {
  it('a BDM sees every BDM, ranked by team collection', () => {
    const b = board('bdm1', 'BDM');
    expect(b.peers.map(r => [r.user_id, r.team, r.rank])).toEqual([['bdm2', 5100, 1], ['bdm1', 4500, 2], ['bdm3', 2000, 3]]);
  });
  it("a BDM's team list holds only their own down-line, never another BDM's team", () => {
    expect(board('bdm1', 'BDM').team.map(r => r.user_id)).toEqual(['bde1', 'jb1']);
    expect(board('bdm1', 'BDM').team.map(r => r.user_id)).not.toContain('bde2');
  });
  it('an ASM sees only ASMs as peers and their whole own down-line', () => {
    const b = board('asm2', 'ASM');
    expect(b.peers.map(r => r.user_id).sort()).toEqual(['asm1', 'asm2']);
    expect(b.team.map(r => r.user_id)).toEqual(['bdm3']);
  });
  it('SM sees SMs, SSM sees SSMs', () => {
    expect(board('sm1', 'SM').peers.map(r => r.user_id)).toEqual(['sm1']);
    expect(board('ssm1', 'SSM').peers.map(r => r.user_id)).toEqual(['ssm1']);
  });
  it('BDE, JBDE and support get no role board', () => {
    expect(roleBoardFor('BDE')).toBeNull();
    expect(roleBoardFor('JBDE')).toBeNull();
    expect(roleBoardFor('support')).toBeNull();
  });
  it('admin picks any of the four roles and gets no team list', () => {
    expect(roleBoardFor('admin')).toBe('BDM');
    const b = board('admin1', 'admin', 'ASM');
    expect(b.role).toBe('ASM');
    expect(b.team).toEqual([]);
  });
  it('a non-admin cannot pick another role', () => {
    expect(roleBoardFor('BDM', 'SSM')).toBe('BDM');
  });
  it('equal team collection shares a rank', () => {
    const b = roleLeaderboard({ viewerId: 'x', viewerRole: 'BDM', members: [m('a', 'BDM', null), m('b', 'BDM', null), m('c', 'BDM', null)], verifiedOf: id => (id === 'c' ? 1 : 5), wonOf: () => 0 });
    expect(b.peers.map(r => r.rank)).toEqual([1, 1, 3]);
  });
});
