import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookmarkCheck, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Headset } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Field, inputCls, Panel, Pill } from '@/components/work/common';
import {
  GOVT_SCHEMES,
  rankSchemes,
  type AgeBand,
  type EligibilityProfile,
  type EntityKind,
} from '@/lib/investment/govt-grants';
import { categoriesForKind, categoryLabels, defaultCategoryForKind } from '@/lib/ventures/rules';

type TrackerRow = { id: string; scheme_id: string; status: 'interested' | 'preparing' | 'applied' | 'awarded'; checked_docs: string[]; notes: string };
const statusLabels: Record<TrackerRow['status'], string> = { interested: 'Shortlisted', preparing: 'Preparing Docs', applied: 'Applied', awarded: 'Approved / Awarded' };

export function GovtGrantsTracker({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const [profile, setProfile] = useState<EligibilityProfile>({ entityKind: 'startup', stage: 'mvp', sector: '', dpiitRegistered: false, udyamRegistered: false, ageBand: 'under_2' });
  const [prefilled, setPrefilled] = useState(false);
  const [tab, setTab] = useState<'all' | 'high' | 'tracked' | 'grant' | 'credit_subsidy'>('all');
  const [openId, setOpenId] = useState<string | null>('sisfs');
  const [savingId, setSavingId] = useState('');

  const clientQ = useQuery({
    queryKey: ['grants-client', uid],
    queryFn: async () => (await supabase.from('venture_clients').select('id, kind, category, sector, cin, gst').eq('owner_user_id', uid).maybeSingle()).data,
  });

  const trackerQ = useQuery({
    queryKey: ['startup-grant-tracker', uid],
    queryFn: async () => {
      const { data, error } = await supabase.from('startup_grant_tracker').select('id, scheme_id, status, checked_docs, notes').eq('user_id', uid);
      if (error) throw error;
      return (data ?? []) as TrackerRow[];
    },
  });

  useEffect(() => {
    if (prefilled || !clientQ.data) return;
    const c = clientQ.data;
    const entityKind: EntityKind = c.kind === 'business' ? 'business' : 'startup';
    setProfile(p => ({ ...p, entityKind, stage: c.category || defaultCategoryForKind(entityKind), sector: c.sector || '' }));
    setPrefilled(true);
  }, [clientQ.data, prefilled]);

  const trackedMap = useMemo(() => new Map((trackerQ.data ?? []).map(r => [r.scheme_id, r])), [trackerQ.data]);
  const ranked = useMemo(() => rankSchemes(profile, GOVT_SCHEMES), [profile]);

  const visible = useMemo(() => ranked.filter(r => {
    if (tab === 'high') return r.fit === 'high';
    if (tab === 'tracked') return trackedMap.has(r.scheme.id);
    if (tab === 'grant') return r.scheme.kind === 'grant';
    if (tab === 'credit_subsidy') return r.scheme.kind !== 'grant';
    return true;
  }), [ranked, tab, trackedMap]);

  const upsertTracker = async (schemeId: string, patch: Partial<Pick<TrackerRow, 'status' | 'checked_docs'>>) => {
    setSavingId(schemeId);
    const cur = trackedMap.get(schemeId);
    const payload = {
      user_id: uid,
      scheme_id: schemeId,
      status: patch.status ?? cur?.status ?? 'interested',
      checked_docs: patch.checked_docs ?? cur?.checked_docs ?? [],
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('startup_grant_tracker').upsert(payload, { onConflict: 'user_id,scheme_id' });
    setSavingId('');
    if (error) toast.error(error.message);
    else {
      await qc.invalidateQueries({ queryKey: ['startup-grant-tracker', uid] });
      toast.success('Grant progress saved.');
    }
  };

  const toggleDoc = (schemeId: string, docName: string) => {
    const cur = trackedMap.get(schemeId)?.checked_docs ?? [];
    const next = cur.includes(docName) ? cur.filter(x => x !== docName) : [...cur, docName];
    void upsertTracker(schemeId, { checked_docs: next });
  };

  const requestHelp = async (schemeName: string) => {
    const clientId = clientQ.data?.id;
    if (!clientId) { toast.error('Complete your Company Profile first to request grant assistance.'); return; }
    const { error } = await supabase.from('venture_tickets').insert({
      client_id: clientId,
      topic: 'funding',
      subject: `Govt Grant Support · ${schemeName}`,
      body: `Requesting RILOYD advisory & documentation help for ${schemeName} (Entity: ${profile.entityKind}, Stage: ${profile.stage}, Sector: ${profile.sector || 'N/A'}).`,
    });
    if (error) toast.error(error.message);
    else toast.success(`Grant assistance request sent for ${schemeName}.`);
  };

  const stageOptions = categoriesForKind(profile.entityKind);

  return (
    <div className="grid gap-5">
      <Panel title="Startup India & Govt Grants Eligibility Checker" actions={<Pill tone="info">{trackedMap.size} tracked</Pill>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Entity Type">
            <select className={inputCls} value={profile.entityKind} onChange={e => {
              const k = e.target.value as EntityKind;
              setProfile(p => ({ ...p, entityKind: k, stage: defaultCategoryForKind(k) }));
            }}>
              <option value="startup">Startup</option>
              <option value="business">Business / MSME</option>
            </select>
          </Field>
          <Field label="Category / Stage">
            <select className={inputCls} value={profile.stage} onChange={e => setProfile(p => ({ ...p, stage: e.target.value }))}>
              {stageOptions.map(c => <option key={c} value={c}>{categoryLabels[c]}</option>)}
            </select>
          </Field>
          <Field label="Sector / Domain">
            <input className={inputCls} value={profile.sector} onChange={e => setProfile(p => ({ ...p, sector: e.target.value }))} placeholder="e.g. AgriTech, AI, Manufacturing" />
          </Field>
          <Field label="Incorporation Age">
            <select className={inputCls} value={profile.ageBand} onChange={e => setProfile(p => ({ ...p, ageBand: e.target.value as AgeBand }))}>
              <option value="under_2">Under 2 years</option>
              <option value="2_to_5">2 to 5 years</option>
              <option value="over_5">Over 5 years</option>
            </select>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={profile.dpiitRegistered} onChange={e => setProfile(p => ({ ...p, dpiitRegistered: e.target.checked }))} />DPIIT Startup India Recognised</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={profile.udyamRegistered} onChange={e => setProfile(p => ({ ...p, udyamRegistered: e.target.checked }))} />Udyam / MSME Registered</label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {([['all', `All (${ranked.length})`], ['high', `High Match (${ranked.filter(r => r.fit === 'high').length})`], ['tracked', `Shortlisted (${trackedMap.size})`], ['grant', 'Non-Refundable Grants'], ['credit_subsidy', 'Subsidies & Collateral-Free Credit']] as const).map(([k, lbl]) => (
            <Button key={k} size="sm" variant={tab === k ? 'default' : 'outline'} onClick={() => setTab(k)}>{lbl}</Button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4">
        {visible.length === 0 ? (
          <Panel title="No schemes in this filter"><p className="text-sm text-muted-foreground">Try switching tabs or adjusting your profile above.</p></Panel>
        ) : visible.map(({ scheme, score, fit, matched, gaps }) => {
          const tr = trackedMap.get(scheme.id);
          const checked = tr?.checked_docs ?? [];
          const expanded = openId === scheme.id;
          return (
            <article key={scheme.id} className="dash-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold">{scheme.name}</h3>
                    <Pill tone={fit === 'high' ? 'success' : fit === 'medium' ? 'warning' : 'muted'}>{score}% · {fit === 'high' ? 'High Match' : fit === 'medium' ? 'Partial Fit' : 'Low Fit'}</Pill>
                    <Pill tone="info">{scheme.kind === 'grant' ? 'Grant' : scheme.kind === 'subsidy' ? 'Subsidy' : 'Credit Guarantee'}</Pill>
                    {tr && <Pill tone="success"><BookmarkCheck className="mr-1 inline size-3" />{statusLabels[tr.status]}</Pill>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{scheme.ministry} · <strong className="text-foreground">{scheme.maxAmountLabel}</strong></p>
                  <p className="mt-2 text-sm text-muted-foreground">{scheme.summary}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setOpenId(expanded ? null : scheme.id)}>
                  {expanded ? <><ChevronUp className="size-4" />Hide details</> : <><ChevronDown className="size-4" />Checklist & apply</>}
                </Button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {matched.map(m => <span key={m} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary"><CheckCircle2 className="size-3" />{m}</span>)}
                {gaps.map(g => <span key={g} className="rounded-full bg-destructive/10 px-2.5 py-0.5 font-medium text-destructive">{g}</span>)}
              </div>

              {expanded && (
                <div className="mt-4 grid gap-4 border-t border-border pt-4 lg:grid-cols-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Document Readiness Checklist ({checked.length}/{scheme.documents.length})</h4>
                    <div className="mt-2 space-y-2">
                      {scheme.documents.map(doc => (
                        <label key={doc} className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-2 text-sm">
                          <input type="checkbox" className="mt-0.5" disabled={savingId === scheme.id} checked={checked.includes(doc)} onChange={() => toggleDoc(scheme.id, doc)} />
                          <span className={checked.includes(doc) ? 'line-through text-muted-foreground' : ''}>{doc}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Key Benefits</h4>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">{scheme.benefits.map(b => <li key={b}>{b}</li>)}</ul>
                    </div>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Step-by-Step Application</h4>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{scheme.applySteps.map(s => <li key={s}>{s}</li>)}</ol>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        aria-label={`Track status for ${scheme.shortName}`}
                        className={inputCls + ' !w-auto'}
                        value={tr?.status ?? ''}
                        disabled={savingId === scheme.id}
                        onChange={e => { if (e.target.value) void upsertTracker(scheme.id, { status: e.target.value as TrackerRow['status'] }); }}
                      >
                        <option value="">Track scheme…</option>
                        {Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <Button size="sm" variant="outline" onClick={() => void requestHelp(scheme.shortName)}><Headset className="size-3.5" />Ask RILOYD for Help</Button>
                      <Button asChild size="sm" variant="ghost"><a href={scheme.officialUrl} target="_blank" rel="noopener noreferrer">Official Portal <ExternalLink className="size-3.5" /></a></Button>
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}