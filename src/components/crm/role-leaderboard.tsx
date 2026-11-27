import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Medal, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { roleBoardFor, roleBoardRoles } from '@/lib/crm/leaderboard';
import { roleNames } from '@/lib/crm/hierarchy';

const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const medal = ['var(--dash-warning)', 'var(--muted-foreground)', 'var(--primary)'];

/**
 * Role-wise leaderboard: BDM↔BDM, ASM↔ASM, SM↔SM, SSM↔SSM, plus the viewer's own team.
 * The database (`crm_role_leaderboard`) decides who is listed, so other teams never reach the browser.
 */
export function RoleLeaderboard({ me, role }: { me: string; role: string }) {
  const [picked, setPicked] = useState<string>('BDM');
  const board = roleBoardFor(role, picked);
  const month = new Date().toISOString().slice(0, 7);
  const q = useQuery({
    queryKey: ['crm-role-leaderboard', month, board], enabled: !!board,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('crm_role_leaderboard', { _month: `${month}-01`, ...(board ? { _role: board } : {}) });
      if (error) throw error;
      return (data ?? []).map(r => ({ ...r, own: Number(r.own_verified), team: Number(r.team_verified ?? 0), rank: Number(r.rank), won: Number(r.won_deals) }));
    },
  });
  if (!board) return null;
  const peers = (q.data ?? []).filter(r => r.board === 'peers');
  const team = (q.data ?? []).filter(r => r.board === 'team');
  const missing = q.error && /crm_role_leaderboard|function .* does not exist|schema cache/i.test(q.error.message);
  return <section className="dash-card p-4 sm:p-5" aria-labelledby="role-board-title">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 id="role-board-title" className="flex items-center gap-2 text-base font-semibold"><Users className="size-4 text-primary" />{board} leaderboard</h3>
      <p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(new Date())} · verified revenue</p>
    </div>
    {role === 'admin' && <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Choose role">{roleBoardRoles.map(r =>
      <button key={r} type="button" onClick={() => setPicked(r)} aria-pressed={board === r} className={`rounded-full border px-3 py-1 text-xs font-medium ${board === r ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-primary/40'}`}>{r}</button>)}</div>}
    {q.isPending ? <p className="py-6 text-sm text-muted-foreground">Loading…</p>
      : missing ? <p className="py-6 text-sm text-muted-foreground">Setup needed: run the database update <code>update-2026-11-19-role-leaderboard.sql</code> once to switch this leaderboard on.</p>
      : q.error ? <p className="py-6 text-sm text-destructive">{q.error.message}</p> : <>
        <p className="mt-3 text-xs text-muted-foreground">Every {roleNames[board] ?? board}, ranked by team revenue (own + their team). Only totals are shown — not who is in another team.</p>
        {!peers.length ? <p className="py-4 text-center text-sm text-muted-foreground">No {board} yet.</p> :
          <ol className="mt-3 divide-y divide-border text-sm">{peers.map(r => <li key={r.user_id} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 ${r.user_id === me ? 'font-semibold text-primary' : ''}`}>
            <span className="flex min-w-0 items-center gap-2">{r.rank <= 3 && r.team > 0 ? <Medal className="size-4 shrink-0" style={{ color: medal[r.rank - 1] }} aria-hidden="true" /> : <span className="size-4 shrink-0" />}<span className="w-7 text-right tabular-nums text-muted-foreground">#{r.rank}</span><span className="truncate">{r.full_name}{r.user_id === me && ' (you)'}</span></span>
            <span className="flex gap-3 text-xs tabular-nums sm:text-sm"><span title="Team revenue">Team {money(r.team)}</span><span className="text-muted-foreground" title="Own revenue">Own {money(r.own)}</span><span className="text-muted-foreground">{r.won} won</span></span></li>)}</ol>}
        {role !== 'admin' && <div className="mt-5 border-t border-border pt-4">
          <h4 className="text-sm font-semibold">My team ranking</h4>
          <p className="text-xs text-muted-foreground">Only people in your own team.</p>
          {!team.length ? <p className="py-4 text-center text-sm text-muted-foreground">No one in your team yet.</p> :
            <ol className="mt-2 divide-y divide-border text-sm">{team.map(r => <li key={r.user_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <span className="flex min-w-0 items-center gap-2"><span className="w-7 text-right tabular-nums text-muted-foreground">#{r.rank}</span><span className="truncate">{r.full_name}</span><span className="text-xs text-muted-foreground">{r.role}</span></span>
              <span className="flex gap-3 text-xs tabular-nums sm:text-sm"><span>{money(r.own)}</span><span className="text-muted-foreground">{r.won} won</span></span></li>)}</ol>}
        </div>}
      </>}
  </section>;
}
