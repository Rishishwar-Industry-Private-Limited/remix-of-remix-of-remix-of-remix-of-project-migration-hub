// CRM "Customize dashboard": the person's own pick of Overview cards, in their order, saved to their account.
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, RotateCcw, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { OverviewTrio } from './overview-trio';
import { DASH_WIDGETS, DEFAULT_WIDGETS, layoutRows, moveWidget, normalizeWidgets, toggleWidget, type DashWidgetKey } from '@/lib/crm/custom-dashboard';

const SMALL = new Set<string>(DASH_WIDGETS.filter(w => 'small' in w && w.small).map(w => w.key));

type Layout = { widgets: string[]; open_on_login: boolean } | null;

export function useDashboardLayout(enabled: boolean) {
  return useQuery({
    queryKey: ['crm-dashboard-layout'], enabled, retry: false,
    queryFn: async (): Promise<{ widgets: string[] | null; open_on_login: boolean }> => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return { widgets: null, open_on_login: false };
      const { data, error } = await supabase.from('crm_dashboard_layouts').select('widgets,open_on_login').eq('user_id', u.user.id).maybeSingle();
      if (error) return { widgets: null, open_on_login: false }; // table missing on an older copy → defaults
      return data ? { widgets: data.widgets, open_on_login: data.open_on_login } : { widgets: null, open_on_login: false };
    },
  });
}

const label = (k: DashWidgetKey) => DASH_WIDGETS.find(w => w.key === k)?.label ?? k;

export function CustomDashboard({ uid, allowed, widgets, layout, onSaved }: { uid: string; allowed: DashWidgetKey[]; widgets: Record<DashWidgetKey, ReactNode>; layout: { widgets: string[] | null; open_on_login: boolean } | Layout; onSaved: () => void }) {
  const saved = normalizeWidgets(layout?.widgets ?? null, allowed);
  const [editing, setEditing] = useState(false);
  const [list, setList] = useState<DashWidgetKey[]>(saved);
  const [openOnLogin, setOpenOnLogin] = useState(!!layout?.open_on_login);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { if (!editing) { setList(normalizeWidgets(layout?.widgets ?? null, allowed)); setOpenOnLogin(!!layout?.open_on_login); } }, [layout, editing, allowed.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true); setMsg('');
    const { error } = await supabase.from('crm_dashboard_layouts').upsert({ user_id: uid, widgets: list, open_on_login: openOnLogin, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) { setMsg('Your layout could not be saved. Please try again.'); return; }
    setEditing(false); setMsg('Saved. This is now your dashboard.'); onSaved();
  }

  const shown = editing ? list : saved;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-2xl font-semibold">My dashboard</h2><p className="mt-1 text-sm text-muted-foreground">Pick the cards you want, put them in your order, and choose whether this opens instead of Overview when you log in.</p></div>
      {editing
        ? <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setList([...DEFAULT_WIDGETS].filter(k => allowed.includes(k)))}><RotateCcw className="size-4" />Reset</Button><Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button><Button disabled={busy} onClick={() => void save()}><Save className="size-4" />{busy ? 'Saving…' : 'Save my dashboard'}</Button></div>
        : <Button onClick={() => { setEditing(true); setMsg(''); }}><Pencil className="size-4" />Customize</Button>}
    </div>
    {msg && <p role="status" className="text-sm text-primary">{msg}</p>}
    {editing && <section aria-label="Choose cards" className="dash-card space-y-4 p-4 sm:p-5">
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={openOnLogin} onChange={e => setOpenOnLogin(e.target.checked)} />Open my dashboard instead of Overview when I log in</label>
      <div className="grid gap-4 lg:grid-cols-2">
        <div><h3 className="mb-2 text-sm font-semibold">Shown, in this order</h3>
          {list.length ? <ol className="space-y-2">{list.map((k, i) => <li key={k} className="flex items-center gap-2 rounded-md border border-border p-2 text-sm">
            <span className="w-6 text-center text-xs text-muted-foreground">{i + 1}</span><span className="flex-1 font-medium">{label(k)}</span>
            <Button size="icon" variant="ghost" aria-label={`Move ${label(k)} up`} disabled={i === 0} onClick={() => setList(moveWidget(list, k, -1))}><ArrowUp className="size-4" /></Button>
            <Button size="icon" variant="ghost" aria-label={`Move ${label(k)} down`} disabled={i === list.length - 1} onClick={() => setList(moveWidget(list, k, 1))}><ArrowDown className="size-4" /></Button>
            <Button size="sm" variant="outline" onClick={() => setList(toggleWidget(list, k))}>Remove</Button></li>)}</ol>
            : <p className="text-sm text-muted-foreground">No cards yet — add some from the right.</p>}
        </div>
        <div><h3 className="mb-2 text-sm font-semibold">Add a card</h3>
          <div className="flex flex-wrap gap-2">{allowed.filter(k => !list.includes(k)).map(k => <Button key={k} size="sm" variant="secondary" onClick={() => setList(toggleWidget(list, k))}>+ {label(k)}</Button>)}
            {allowed.every(k => list.includes(k)) && <p className="text-sm text-muted-foreground">Every card is already on your dashboard.</p>}</div>
        </div>
      </div>
    </section>}
    {shown.length ? layoutRows(shown).map(row => row.length > 1 || SMALL.has(row[0]!)
      ? <OverviewTrio key={row.join('|')}>{row.map(k => <div key={k}>{widgets[k]}</div>)}</OverviewTrio>
      : <div key={row[0]}>{widgets[row[0]!]}</div>)
      : <p className="dash-card p-6 text-center text-sm text-muted-foreground">Your dashboard is empty. Press Customize to add cards.</p>}
  </div>;
}
