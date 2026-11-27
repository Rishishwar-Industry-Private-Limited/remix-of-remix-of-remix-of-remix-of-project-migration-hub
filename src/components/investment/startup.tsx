import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, FileUp, GitCompareArrows, Handshake, Send, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, Table, areaCls, inputCls } from '@/components/work/common';
import { canStartupDecideOffer } from '@/lib/investment/rules';
import { fundingValuation } from '@/lib/investment/cap-table';
import { evaluateInvestmentChecklist, investmentChecklistForStartup } from '@/lib/investment/startup-docs';
import { StartupCapTable } from './cap-table';
import { PitchProfileManager } from './pitch-profile-manager';
import { PitchAiReviewButton } from './pitch-ai-review';
import { investmentDate, investmentDb as db, investmentMoney as money, investmentRows as rows, statusTone, type FinanceRecord } from './data';

type Funding = {
  id: string; client_id: string; owner_user_id: string; startup_name: string; registration_id: string | null; industry: string | null; stage: string | null; location: string | null;
  overview: string | null; profile: Record<string, string>; pitch_deck: Record<string, string>; funding_required: number; minimum_investment: number; maximum_investment: number;
  equity_min: number | null; equity_max: number | null; proposed_valuation: number; investment_type: string | null; status: string; verification_status: string;
  admin_approved: boolean; rm_user_id: string | null; published_at: string | null; created_at: string; updated_at: string;
  pitch_video_path: string | null; pitch_video_name: string | null; public_share_enabled: boolean;
};
type Offer = {
  id: string; deal_code: string; investor_code: string; investor_name?: string; investor_organization?: string; amount: number; equity: number; pre_money: number; post_money: number;
  investment_type: string; conditions: string | null; timeline: string | null; offer_expiry: string | null; status: string; shortlisted: boolean;
  counter_offer: Record<string, unknown> | null; identity_revealed: boolean; created_at: string; updated_at: string;
};
type StartupQuestion = { id: string; section: string | null; question: string; answer: string | null; question_status: string; answer_status: string; created_at: string };
type Doc = { id: string; funding_id: string; name: string; kind: string; file_path: string; status: string; disclosure_consent: boolean; updated_at: string };

function useQ<T>(key: unknown[], fn: () => Promise<T>, enabled = true) { return useQuery({ queryKey: ['investment', ...key], queryFn: fn, enabled }); }
function useRefresh() { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: ['investment'] }); }
async function run(query: PromiseLike<{ error: unknown }>, message: string, done?: () => void) { const { error } = await query; if (error) toast.error((error as { message?: string }).message ?? 'Could not save'); else { toast.success(message); done?.(); } }
function Q<T>({ q, children }: { q: { data?: T | undefined; isLoading: boolean; error: unknown }; children: (d: T) => ReactNode }) { if (q.isLoading) return <Loading />; if (q.error) return <ErrorNote error={q.error} />; return <>{children(q.data as T)}</>; }
function Status({ value }: { value: string }) { return <Pill tone={statusTone(value) as 'success' | 'warning' | 'danger' | 'muted'}>{value.replaceAll('_', ' ')}</Pill>; }
function Stat({ label, value }: { label: string; value: ReactNode }) { return <div className="dash-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>; }

export const startupFundingItems = [
  ['sf-overview', 'Funding Overview'], ['sf-profile', 'Funding Profile & Pitch'], ['sf-pitch-page', 'Professional Pitch Page & Video'], ['sf-cap-table', 'Cap Table & Dilution'], ['sf-documents', 'Investment Documents'],
  ['sf-application', 'Funding Application & RM'], ['sf-offers', 'Anonymous Investment Offers'], ['sf-questions', 'Investor Questions'], ['sf-deals', 'Deal Room & Closure'],
] as const;

const emptyForm = { startup_name: '', registration_id: '', industry: '', stage: 'Early stage', location: '', overview: '', funding_required: '', minimum_investment: '', maximum_investment: '', equity_min: '', equity_max: '', proposed_valuation: '', investment_type: 'equity' };
const profileFields: [string, string][] = [
  ['legal_entity', 'Legal entity name'], ['incorporation_date', 'Incorporation date'], ['website', 'Website'], ['founders', 'Founders & co-founders'],
  ['problem', 'Problem statement'], ['solution', 'Proposed solution'], ['products', 'Products & services'], ['business_model', 'Business model'],
  ['revenue_model', 'Revenue model'], ['target_market', 'Target market & customers'], ['advantage', 'Competitive advantage'], ['market_opportunity', 'Market opportunity'],
  ['growth_strategy', 'Growth & expansion plan'], ['current_revenue', 'Current revenue'], ['monthly_revenue', 'Monthly revenue'], ['annual_revenue', 'Annual revenue'],
  ['net_profit', 'Net profit / loss'], ['monthly_expenses', 'Monthly expenses & operating costs'], ['liabilities', 'Existing liabilities'], ['previous_funding', 'Previous funding & investors'],
  ['projections', 'Revenue projections & forecasts'], ['funding_purpose', 'Funding purpose'], ['utilization', 'Fund utilization plan'], ['funding_timeline', 'Funding timeline'],
  ['team', 'Founder experience, management & advisors'],
];
const pitchFields: [string, string][] = [['problem', 'Problem'], ['solution', 'Solution'], ['product', 'Product / service'], ['market', 'Market size'], ['business', 'Business & revenue model'], ['traction', 'Traction & customers'], ['competition', 'Competition & advantage'], ['financials', 'Financial performance & projections'], ['team', 'Founders & team'], ['ask', 'Funding requirement & utilization'], ['exit', 'Exit strategy']];

function FundingForm({ existing, onDone }: { existing?: Funding; onDone: (id: string) => void }) {
  const [core, setCore] = useState(existing ? { startup_name: existing.startup_name, registration_id: existing.registration_id ?? '', industry: existing.industry ?? '', stage: existing.stage ?? '', location: existing.location ?? '', overview: existing.overview ?? '', funding_required: String(existing.funding_required || ''), minimum_investment: String(existing.minimum_investment || ''), maximum_investment: String(existing.maximum_investment || ''), equity_min: String(existing.equity_min ?? ''), equity_max: String(existing.equity_max ?? ''), proposed_valuation: String(existing.proposed_valuation || ''), investment_type: existing.investment_type ?? 'equity' } : emptyForm);
  const [profile, setProfile] = useState<Record<string, string>>(existing?.profile ?? {}); const [pitch, setPitch] = useState<Record<string, string>>(existing?.pitch_deck ?? {}); const [busy, setBusy] = useState(false);
  const editable = !existing || ['draft', 'information_required', 'rejected'].includes(existing.status);
  const autoValuation = fundingValuation(Number(core.funding_required), Number(core.equity_max));
  const valuationAtMin = fundingValuation(Number(core.funding_required), Number(core.equity_min));
  const save = async () => {
    if (!core.startup_name.trim() || Number(core.funding_required) <= 0) { toast.error('Startup name and funding required are mandatory'); return; }
    setBusy(true); const { data, error } = await db.rpc('inv_save_funding', { _input: { ...(existing ? { id: existing.id } : {}), ...core, proposed_valuation: String(autoValuation?.postMoney ?? (Number(core.proposed_valuation) || 0)), profile, pitch_deck: pitch } }); setBusy(false);
    if (error) toast.error(error.message); else { toast.success('Funding profile saved'); onDone(String(data)); }
  };
  return <div className="grid gap-5">
    <Panel title="Startup & funding requirement">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Startup name"><input disabled={!editable} className={inputCls} value={core.startup_name} onChange={e => setCore({ ...core, startup_name: e.target.value })} /></Field>
        <Field label="CIN / LLPIN / registration"><input disabled={!editable} className={inputCls} value={core.registration_id} onChange={e => setCore({ ...core, registration_id: e.target.value })} /></Field>
        <Field label="Industry"><input disabled={!editable} className={inputCls} value={core.industry} onChange={e => setCore({ ...core, industry: e.target.value })} /></Field>
        <Field label="Business stage"><select disabled={!editable} className={inputCls} value={core.stage} onChange={e => setCore({ ...core, stage: e.target.value })}>{['Idea', 'Prototype', 'Early stage', 'Growth', 'Expansion', 'Mature'].map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Location"><input disabled={!editable} className={inputCls} value={core.location} onChange={e => setCore({ ...core, location: e.target.value })} /></Field>
        <Field label="Investment type"><select disabled={!editable} className={inputCls} value={core.investment_type} onChange={e => setCore({ ...core, investment_type: e.target.value })}><option value="equity">Equity</option><option value="ccps">CCPS</option><option value="convertible_note">Convertible note</option><option value="debt">Debt</option><option value="mixed">Mixed</option></select></Field>
        <Field label="Funding required (₹)"><input disabled={!editable} type="number" className={inputCls} value={core.funding_required} onChange={e => setCore({ ...core, funding_required: e.target.value })} /></Field>
        <Field label="Minimum investment (₹)"><input disabled={!editable} type="number" className={inputCls} value={core.minimum_investment} onChange={e => setCore({ ...core, minimum_investment: e.target.value })} /></Field>
        <Field label="Maximum investment (₹)"><input disabled={!editable} type="number" className={inputCls} value={core.maximum_investment} onChange={e => setCore({ ...core, maximum_investment: e.target.value })} /></Field>
        <Field label="Equity minimum (%)"><input disabled={!editable} type="number" className={inputCls} value={core.equity_min} onChange={e => setCore({ ...core, equity_min: e.target.value })} /></Field>
        <Field label="Equity maximum (%)"><input disabled={!editable} type="number" className={inputCls} value={core.equity_max} onChange={e => setCore({ ...core, equity_max: e.target.value })} /></Field>
        <Field label="Auto post-money valuation (₹)" hint={autoValuation ? `Pre-money ${money(autoValuation.preMoney)} · calculated from funding ÷ maximum equity${valuationAtMin ? ` · valuation range ${money(autoValuation.postMoney)}–${money(valuationAtMin.postMoney)}` : ''}` : 'Enter funding required and maximum equity to calculate valuation.'}><input readOnly type="number" className={inputCls} value={autoValuation?.postMoney ?? core.proposed_valuation} /></Field>
        <div className="sm:col-span-2 lg:col-span-3"><Field label="Business overview"><textarea disabled={!editable} className={areaCls} value={core.overview} onChange={e => setCore({ ...core, overview: e.target.value })} /></Field></div>
      </div>
    </Panel>
    <Panel title="Business, financial & team profile"><div className="grid gap-3 sm:grid-cols-2">{profileFields.map(([key, label]) => <Field key={key} label={label}><textarea disabled={!editable} className={areaCls} value={profile[key] ?? ''} onChange={e => setProfile({ ...profile, [key]: e.target.value })} /></Field>)}</div></Panel>
    <Panel title="Interactive pitch deck" actions={<PitchAiReviewButton target={{ source: 'slides', startupName: core.startup_name, stage: core.stage, industry: core.industry, slides: { overview: core.overview, ...pitch } }} title={`${core.startup_name || 'Startup'} — AI pitch score & detection`} />}><p className="mb-3 text-xs text-muted-foreground">These sections form the investor pitch. Run AI Score &amp; Detect anytime to check investor readiness and AI-writing signals before RM review.</p><div className="grid gap-3 sm:grid-cols-2">{pitchFields.map(([key, label]) => <Field key={key} label={label}><textarea disabled={!editable} className={areaCls} value={pitch[key] ?? ''} onChange={e => setPitch({ ...pitch, [key]: e.target.value })} /></Field>)}</div></Panel>
    {editable ? <Button disabled={busy} className="w-fit" onClick={() => void save()}>{busy ? 'Saving…' : 'Save funding profile'}</Button> : <p className="text-sm text-muted-foreground">This application is under review. If RM requests information, it becomes editable again.</p>}
  </div>;
}

function Documents({ funding }: { funding: Funding }) {
  const docs = useQ<Doc[]>(['startup-docs', funding.id], () => rows(db.from('inv_documents').select('*').eq('funding_id', funding.id).order('updated_at', { ascending: false })));
  const [name, setName] = useState(''); const [kind, setKind] = useState('incorporation'); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const refresh = useRefresh();
  const checklist = evaluateInvestmentChecklist(
    investmentChecklistForStartup({ stage: funding.stage, investmentType: funding.investment_type, industry: funding.industry }),
    docs.data ?? [],
  );
  const upload = async () => {
    if (!file || !name.trim()) { toast.error('Choose a file and document name'); return; }
    setBusy(true); const path = `${funding.owner_user_id}/funding/${funding.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80)}`;
    const up = await db.storage.from('investment-documents').upload(path, file);
    if (up.error) { toast.error(up.error.message); setBusy(false); return; }
    await run(db.rpc('inv_add_document', { _funding: funding.id, _name: name, _kind: kind, _path: path }), 'Document uploaded privately', () => { setBusy(false); setName(''); setFile(null); void refresh(); });
  };
  const view = async (path: string) => { const { data, error } = await db.storage.from('investment-documents').createSignedUrl(path, 120); if (error) toast.error(error.message); else window.open(data.signedUrl, '_blank', 'noopener'); };
  return <div className="grid gap-4">
    <Panel title="Document checklist for your startup" actions={<Pill tone={checklist.requiredUploaded >= checklist.requiredTotal ? 'success' : 'warning'}>{checklist.requiredUploaded}/{checklist.requiredTotal} required uploaded · {checklist.requiredVerified} verified</Pill>}>
      <p className="mb-3 text-xs text-muted-foreground">Tailored for <b>{funding.stage || 'Early stage'}</b>{funding.investment_type ? ` · ${funding.investment_type.replaceAll('_', ' ')}` : ''}{funding.industry ? ` · ${funding.industry}` : ''}. Select any missing item to pre-fill the upload box below.</p>
      <div className="grid gap-2">{checklist.rows.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5 text-sm">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5"><b>{item.label}</b> <Pill tone={item.required ? 'info' : 'muted'}>{item.required ? 'Required' : 'Recommended'}</Pill> <Pill tone={item.state === 'verified' ? 'success' : item.state === 'rejected' ? 'danger' : item.state === 'uploaded' ? 'info' : 'warning'}>{item.state === 'missing' ? 'Missing' : item.state === 'verified' ? 'Verified' : item.state === 'rejected' ? 'Rejected' : 'Uploaded'}</Pill></div>
          <p className="text-xs text-muted-foreground">{item.reason}{item.doc ? ` · File: ${item.doc.name}` : ''}</p>
        </div>
        {item.state !== 'verified' && <Button size="sm" variant="outline" onClick={() => { setName(item.label); setKind(item.kind); }}>{item.doc ? 'Upload revised' : 'Select to upload'}</Button>}
      </div>)}</div>
    </Panel>
    <Panel title="Investment documents & disclosure consent"><div className="grid gap-3 sm:grid-cols-4"><Field label="Document name"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} /></Field><Field label="Type"><select className={inputCls} value={kind} onChange={e => setKind(e.target.value)}>{['incorporation', 'pan_gst', 'moa_aoa', 'cap_table', 'financial_statement', 'bank_statement', 'tax_return', 'investment_agreement', 'intellectual_property', 'license', 'material_contract', 'legal_disclosure', 'pitch_pdf', 'other'].map(x => <option key={x} value={x}>{x.replaceAll('_', ' ')}</option>)}</select></Field><Field label="PDF / image"><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></Field><Button className="self-end" disabled={busy} onClick={() => void upload()}><FileUp className="size-4" />{busy ? 'Uploading…' : 'Upload'}</Button></div><p className="mt-3 text-xs text-muted-foreground">Files are private. “Share with verified investors” gives disclosure consent only for this published opportunity; RM verification and secure signed access still apply.</p><Q q={docs}>{d => d.length ? <Table head={['Document', 'Type', 'Verification', 'Investor disclosure', 'Updated', '']} exportName="startup-investment-documents">{d.map(doc => <tr key={doc.id}><td>{doc.name}</td><td>{doc.kind.replaceAll('_', ' ')}</td><td><Status value={doc.status} /></td><td><Button size="sm" variant={doc.disclosure_consent ? 'default' : 'outline'} onClick={() => void run(db.rpc('inv_document_action', { _id: doc.id, _action: doc.disclosure_consent ? 'unshare' : 'share' }), doc.disclosure_consent ? 'Disclosure withdrawn' : 'Disclosure approved', () => void refresh())}>{doc.disclosure_consent ? 'Shared — withdraw' : 'Share with investors'}</Button></td><td>{investmentDate(doc.updated_at)}</td><td><div className="flex flex-wrap gap-1"><Button size="sm" variant="ghost" onClick={() => void view(doc.file_path)}>View</Button>{doc.kind === 'pitch_pdf' && <PitchAiReviewButton target={{ source: 'investment_doc', documentId: doc.id }} title={`${doc.name} — AI pitch score & detection`} label="AI Score & Detect" />}</div></td></tr>)}</Table> : <Empty>No investment documents yet.</Empty>}</Q></Panel>
  </div>;
}

function Offers({ funding, dealOnly = false }: { funding: Funding; dealOnly?: boolean }) {
  const offers = useQ<Offer[]>(['startup-offers', funding.id], async () => { const { data, error } = await db.rpc('inv_startup_offers', { _funding: funding.id }); if (error) throw error; return (data ?? []) as Offer[]; });
  const finances = useQ<FinanceRecord[]>(['startup-finance'], () => rows(db.from('inv_finance').select('*').order('created_at', { ascending: false })));
  const refresh = useRefresh();
  const act = (offer: Offer, action: string) => {
    let input = {};
    if (action === 'counter') {
      const amount = window.prompt('Counter investment amount (₹)', String(offer.amount)); if (!amount) return;
      const equity = window.prompt('Counter equity (%)', String(offer.equity)); if (!equity) return;
      const terms = window.prompt('Counter conditions / timeline', offer.conditions ?? '') ?? '';
      input = { amount: Number(amount), equity: Number(equity), terms };
    }
    void run(db.rpc('inv_startup_bid_action', { _id: offer.id, _action: action, _input: input }), action === 'counter' ? 'Counter offer sent to RM' : `Offer ${action} recorded`, () => void refresh());
  };
  return <Panel title={dealOnly ? 'Deal room & closure' : 'Blind investment offers'}>
    <p className="mb-4 text-sm text-muted-foreground">Compare offers by terms, not investor reputation. Before authorized deal closure you see only the system Investor ID—never name, company, photo or contact details.</p>
    <Q q={offers}>{d => {
      const list = dealOnly ? d.filter(o => ['accepted_in_principle', 'deal_documentation', 'deal_closed'].includes(o.status)) : d;
      if (!list.length) return <Empty>{dealOnly ? 'No accepted deals in documentation or closure yet.' : 'No RM-approved offers yet. New bids first go to your assigned RM.'}</Empty>;
      return <div className="grid gap-4">{list.map(o => <article key={o.id} className="rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-muted-foreground">{o.deal_code}</p><h3 className="text-lg font-bold">{o.investor_code}</h3>{o.identity_revealed && <p className="text-sm text-primary">Identity revealed after closure: {o.investor_name}{o.investor_organization ? ` · ${o.investor_organization}` : ''}</p>}</div><div className="flex gap-2"><Status value={o.status} />{o.shortlisted && <Pill tone="info">Shortlisted</Pill>}</div></div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4"><div><dt className="text-xs text-muted-foreground">Investment</dt><dd className="font-bold">{money(o.amount)}</dd></div><div><dt className="text-xs text-muted-foreground">Equity</dt><dd className="font-bold">{o.equity}%</dd></div><div><dt className="text-xs text-muted-foreground">Pre-money</dt><dd>{money(o.pre_money)}</dd></div><div><dt className="text-xs text-muted-foreground">Post-money</dt><dd>{money(o.post_money)}</dd></div><div><dt className="text-xs text-muted-foreground">Type</dt><dd>{o.investment_type}</dd></div><div><dt className="text-xs text-muted-foreground">Timeline</dt><dd>{o.timeline ?? '—'}</dd></div><div><dt className="text-xs text-muted-foreground">Offer expiry</dt><dd>{o.offer_expiry ?? '—'}</dd></div><div><dt className="text-xs text-muted-foreground">Confirmed funds</dt><dd>{money((finances.data ?? []).filter(f => f.bid_id === o.id && f.status === 'confirmed' && ['receipt', 'tranche'].includes(f.kind)).reduce((a, f) => a + Number(f.amount), 0))}</dd></div></dl>
        {o.conditions && <p className="mt-3 whitespace-pre-wrap text-sm"><strong>Conditions & special terms:</strong> {o.conditions}</p>}{o.counter_offer && <p className="mt-2 text-sm"><strong>Your counter:</strong> {money(Number(o.counter_offer['amount']))} · {String(o.counter_offer['equity'])}% · {String(o.counter_offer['terms'] ?? '')}</p>}
        {!dealOnly && <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant={o.shortlisted ? 'default' : 'outline'} onClick={() => act(o, 'shortlist')}><GitCompareArrows className="size-3" />{o.shortlisted ? 'Shortlisted' : 'Shortlist / compare'}</Button>{canStartupDecideOffer(o.status) && <><Button size="sm" onClick={() => act(o, 'accept')}><Check className="size-3" />Accept in principle</Button><Button size="sm" variant="outline" onClick={() => act(o, 'counter')}>Counter offer</Button><Button size="sm" variant="outline" onClick={() => act(o, 'clarify')}>Request clarification</Button><Button size="sm" variant="ghost" onClick={() => act(o, 'hold')}>Hold</Button><Button size="sm" variant="ghost" onClick={() => act(o, 'reject')}>Reject</Button></>}</div>}
        {dealOnly && <p className="mt-3 text-xs text-muted-foreground">Direct communication unlocks only when agreements, conditions, compliance, confirmed funding and RILOYD closure are complete.</p>}
      </article>)}</div>;
    }}</Q>
  </Panel>;
}

function Questions({ funding }: { funding: Funding }) {
  const q = useQ<StartupQuestion[]>(['startup-questions', funding.id], async () => { const { data, error } = await db.rpc('inv_startup_questions', { _funding: funding.id }); if (error) throw error; return (data ?? []) as StartupQuestion[]; });
  const [answers, setAnswers] = useState<Record<string, string>>({}); const refresh = useRefresh();
  return <Panel title="Investor questions through RM"><Q q={q}>{d => d.length ? <div className="grid gap-3">{d.map(item => <article key={item.id} className="rounded-lg border border-border p-4"><p className="text-xs text-muted-foreground">{item.section ?? 'General'} · {investmentDate(item.created_at)}</p><p className="mt-2 font-medium">{item.question}</p>{item.answer && <p className="mt-2 text-sm"><strong>Your answer:</strong> {item.answer}</p>}<Status value={item.answer_status} /><div className="mt-3 grid gap-2"><textarea aria-label={`Answer ${item.id}`} className={areaCls} value={answers[item.id] ?? item.answer ?? ''} onChange={e => setAnswers({ ...answers, [item.id]: e.target.value })} /><Button className="w-fit" size="sm" onClick={() => void run(db.rpc('inv_answer_question', { _id: item.id, _answer: answers[item.id] ?? item.answer ?? '' }), 'Answer sent for RM approval', () => void refresh())}><Send className="size-3" />Submit answer to RM</Button></div></article>)}</div> : <Empty>No approved investor questions yet.</Empty>}</Q></Panel>;
}

export function StartupFunding({ uid, section }: { uid: string; section: string }) {
  const funding = useQ<Funding[]>(['funding', uid], () => rows(db.from('inv_funding').select('*').eq('owner_user_id', uid).order('created_at', { ascending: false })));
  const [selectedId, setSelectedId] = useState(''); const [creating, setCreating] = useState(false); const refresh = useRefresh();
  const list = funding.data ?? []; const selected = list.find(f => f.id === selectedId) ?? list[0];
  const offers = useQ<Offer[]>(['startup-offers-overview', selected?.id ?? ''], async () => { if (!selected) return []; const { data, error } = await db.rpc('inv_startup_offers', { _funding: selected.id }); if (error) throw error; return (data ?? []) as Offer[]; }, Boolean(selected));
  if (funding.isLoading) return <Loading />; if (funding.error) return <ErrorNote error={funding.error} />;
  const selector = list.length > 1 ? <select aria-label="Funding round" className={inputCls} value={selected?.id ?? ''} onChange={e => setSelectedId(e.target.value)}>{list.map(f => <option key={f.id} value={f.id}>{f.startup_name} · {f.status.replaceAll('_', ' ')}</option>)}</select> : undefined;
  if (creating || !selected) return <div className="grid gap-4">{list.length > 0 && <Button variant="ghost" className="w-fit" onClick={() => setCreating(false)}>← Existing applications</Button>}<FundingForm onDone={id => { setCreating(false); setSelectedId(id); void refresh(); }} /></div>;
  if (section === 'sf-profile') return <div className="grid gap-4"><div className="flex flex-wrap items-center gap-2">{selector}<Button variant="outline" onClick={() => setCreating(true)}>New funding round</Button></div><FundingForm key={selected.id} existing={selected} onDone={() => void refresh()} /></div>;
  if (section === 'sf-pitch-page') return <PitchProfileManager funding={selected} />;
  if (section === 'sf-cap-table') return <StartupCapTable fundingId={selected.id} status={selected.status} proposedValuation={selected.proposed_valuation} fundingRequired={selected.funding_required} />;
  if (section === 'sf-documents') return <Documents funding={selected} />;
  if (section === 'sf-offers') return <Offers funding={selected} />;
  if (section === 'sf-questions') return <Questions funding={selected} />;
  if (section === 'sf-deals') return <Offers funding={selected} dealOnly />;
  if (section === 'sf-application') return <Panel title="Funding application & RM review" actions={selector}><div className="grid gap-3">{list.map(f => <article key={f.id} className="rounded-lg border border-border p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{f.startup_name}</h3><Status value={f.status} /><Status value={f.verification_status} /></div><p className="mt-2 text-sm">Requirement: {money(f.funding_required)} · Updated {investmentDate(f.updated_at)}</p><ol className="mt-3 grid gap-1 text-xs text-muted-foreground sm:grid-cols-4"><li>1. Profile & pitch</li><li>2. Documents</li><li>3. RM + RILOYD approval</li><li>4. Investor marketplace</li></ol>{['draft', 'information_required', 'rejected'].includes(f.status) && <Button className="mt-4" onClick={() => void run(db.rpc('inv_submit_funding', { _funding: f.id }), 'Application submitted; RM assignment/review started', () => void refresh())}><ShieldCheck className="size-4" />Submit for RM review</Button>}{f.status === 'published' && <p className="mt-3 text-sm text-primary">Published {investmentDate(f.published_at)}</p>}</article>)}</div></Panel>;
  return <div className="grid gap-4"><div className="flex justify-end">{selector}</div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Funding requirement" value={money(selected.funding_required)} /><Stat label="Application status" value={<Status value={selected.status} />} /><Stat label="Verification" value={<Status value={selected.verification_status} />} /><Stat label="Anonymous offers" value={(offers.data ?? []).length} /><Stat label="Shortlisted" value={(offers.data ?? []).filter(o => o.shortlisted).length} /><Stat label="Accepted in principle" value={(offers.data ?? []).filter(o => o.status === 'accepted_in_principle').length} /><Stat label="Active deals" value={(offers.data ?? []).filter(o => ['deal_documentation', 'under_negotiation'].includes(o.status)).length} /><Stat label="Funding secured" value={money((offers.data ?? []).filter(o => o.status === 'deal_closed').reduce((a, o) => a + o.amount, 0))} /></div><Panel title="Funding process"><p className="text-sm">Your pitch never goes directly to an investor. RM review and RILOYD approval are required before publication. Offers, questions, answers and negotiation remain RM-controlled until closure.</p></Panel></div>;
}
