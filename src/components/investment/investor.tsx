import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bookmark, CheckCircle2, FileSearch, MessageSquareText, Send, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, Table, areaCls, inputCls } from '@/components/work/common';
import { calculateValuation, canInvestorWithdraw } from '@/lib/investment/rules';
import { canInvestorViewJuryResult } from '@/lib/investment/jury-tagging-rules';
import { investmentDate, investmentDb as db, investmentMoney as money, investmentRows as rows, statusTone, type Bid, type FinanceRecord, type InvestorProfile, type Opportunity } from './data';

type Interest = { id: string; funding_id: string; kind: string };
type Question = { id: string; funding_id: string; section: string | null; question: string; answer: string | null; question_status: string; answer_status: string; created_at: string };
type JuryBadgeRecord = {
  id: string;
  funding_id: string | null;
  startup_name: string;
  approved_tags: string[] | null;
  estimated_valuation: number | null;
  valuation_range: string | null;
  valuation_method: string | null;
  valuation_date: string | null;
  circulation_status: string | null;
  jury_decision: string | null;
};
type DocumentRow = { id: string; funding_id: string; name: string; kind: string; file_path: string; status: string; updated_at: string };

function useInv<T>(key: unknown[], fn: () => Promise<T>, enabled = true) { return useQuery({ queryKey: ['investment', ...key], queryFn: fn, enabled }); }
function useRefresh() { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: ['investment'] }); }
async function run(query: PromiseLike<{ error: unknown }>, message: string, done?: () => void) {
  const { error } = await query;
  if (error) toast.error((error as { message?: string }).message ?? 'Could not save');
  else { toast.success(message); done?.(); }
}
function Q<T>({ q, children }: { q: { data?: T | undefined; isLoading: boolean; error: unknown }; children: (data: T) => ReactNode }) {
  if (q.isLoading) return <Loading />; if (q.error) return <ErrorNote error={q.error} />; return <>{children(q.data as T)}</>;
}
function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) { return <div className="dash-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p>{note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}</div>; }
function Status({ value }: { value: string }) { return <Pill tone={statusTone(value) as 'success' | 'warning' | 'danger' | 'muted'}>{value.replaceAll('_', ' ')}</Pill>; }

export const investorSections = [
  { title: 'Investor', items: [['i-overview', 'Investment Overview'], ['i-market', 'Startup Marketplace'], ['i-saved', 'Saved & Shortlisted'], ['i-diligence', 'Due Diligence']] },
  { title: 'Offers & communication', items: [['i-bids', 'Bids & Negotiations'], ['i-questions', 'Pitch Q&A through RM'], ['i-portfolio', 'Investment Portfolio']] },
  { title: 'Account', items: [['i-finance', 'Transactions & Receipts'], ['i-profile', 'Investor Profile & KYC']] },
] as const;

export function InvestorProfileForm({ uid, existing, onDone }: { uid: string; existing?: InvestorProfile; onDone: () => void }) {
  const [f, setF] = useState({
    full_name: existing?.full_name ?? '', organization: existing?.organization ?? '', investor_type: existing?.investor_type ?? 'Individual Investor',
    phone: existing?.phone ?? '', pan: existing?.pan ?? '', registration_id: existing?.registration_id ?? '', address: existing?.address ?? '',
    experience: existing?.experience ?? '', industries: (existing?.industries ?? []).join(', '), preferred_stages: (existing?.preferred_stages ?? []).join(', '),
    geography: existing?.geography ?? '', min_ticket: String(existing?.min_ticket ?? ''), max_ticket: String(existing?.max_ticket ?? ''), risk_preference: existing?.risk_preference ?? 'Moderate',
  });
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const save = async () => {
    if (!f.full_name.trim() || !f.phone.trim() || !f.pan.trim()) { toast.error('Name, phone and PAN are required'); return; }
    setBusy(true);
    let path = existing?.kyc_document_path ?? '';
    if (file) {
      path = `${uid}/kyc/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80)}`;
      const uploaded = await db.storage.from('investment-documents').upload(path, file);
      if (uploaded.error) { toast.error(uploaded.error.message); setBusy(false); return; }
    }
    await run(db.rpc('inv_apply_investor', { _input: { ...f, industries: f.industries.split(',').map(x => x.trim()).filter(Boolean), preferred_stages: f.preferred_stages.split(',').map(x => x.trim()).filter(Boolean), kyc_document_path: path || null } }), 'Profile submitted for RILOYD verification', () => { setBusy(false); onDone(); });
  };
  return <Panel title="Investor profile & KYC">
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name / authorized representative"><input className={inputCls} value={f.full_name} onChange={set('full_name')} /></Field>
      <Field label="Company / fund (optional)"><input className={inputCls} value={f.organization} onChange={set('organization')} /></Field>
      <Field label="Investor category"><select className={inputCls} value={f.investor_type} onChange={set('investor_type')}>{['Individual Investor', 'Angel Investor', 'High-Net-Worth Individual', 'Family Office', 'Venture Capital Fund', 'Private Equity Firm', 'Corporate Investor', 'Institutional Investor', 'Strategic Investor'].map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Phone"><input className={inputCls} value={f.phone} onChange={set('phone')} autoComplete="tel" /></Field>
      <Field label="PAN"><input className={inputCls} value={f.pan} onChange={set('pan')} maxLength={10} autoComplete="off" /></Field>
      <Field label="CIN / LLP / fund registration"><input className={inputCls} value={f.registration_id} onChange={set('registration_id')} /></Field>
      <Field label="Minimum ticket (₹)"><input type="number" min="0" className={inputCls} value={f.min_ticket} onChange={set('min_ticket')} /></Field>
      <Field label="Maximum ticket (₹)"><input type="number" min="0" className={inputCls} value={f.max_ticket} onChange={set('max_ticket')} /></Field>
      <Field label="Industry preferences" hint="Comma separated"><input className={inputCls} value={f.industries} onChange={set('industries')} /></Field>
      <Field label="Preferred startup stages" hint="Comma separated"><input className={inputCls} value={f.preferred_stages} onChange={set('preferred_stages')} /></Field>
      <Field label="Preferred geography"><input className={inputCls} value={f.geography} onChange={set('geography')} /></Field>
      <Field label="Risk preference"><select className={inputCls} value={f.risk_preference} onChange={set('risk_preference')}>{['Conservative', 'Moderate', 'Growth', 'High risk'].map(x => <option key={x}>{x}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field label="Investment experience"><textarea className={areaCls} value={f.experience} onChange={set('experience')} /></Field></div>
      <div className="sm:col-span-2"><Field label="Address"><textarea className={areaCls} value={f.address} onChange={set('address')} /></Field></div>
      <div className="sm:col-span-2"><Field label="KYC document (PDF / image)" hint="Private file, visible only to authorized RILOYD staff."><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></Field></div>
    </div>
    <p className="mt-3 text-xs text-muted-foreground">RILOYD verification is separate from legal eligibility to invest. No return is guaranteed.</p>
    <Button className="mt-4" disabled={busy} onClick={() => void save()}><ShieldCheck className="size-4" />{busy ? 'Submitting…' : existing ? 'Save & resubmit' : 'Submit for verification'}</Button>
  </Panel>;
}

function BidForm({ opportunity, onDone }: { opportunity: Opportunity; onDone: () => void }) {
  const [f, setF] = useState({ amount: String(opportunity.minimum_investment || ''), equity: '', investment_type: 'equity', conditions: '', timeline: '', offer_expiry: '' });
  const valuation = (() => { try { return calculateValuation(Number(f.amount), Number(f.equity)); } catch { return null; } })();
  const submit = () => {
    if (!valuation) { toast.error('Enter a valid amount and equity percentage'); return; }
    void run(db.rpc('inv_submit_bid', { _input: { ...f, funding_id: opportunity.id } }), 'Bid sent to RM review — the startup cannot see it yet', onDone);
  };
  return <Panel title={`Investment offer · ${opportunity.startup_name}`}>
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Investment amount (₹)"><input type="number" min="1" className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field>
      <Field label="Equity requested (%)"><input type="number" min="0.01" max="100" step="0.01" className={inputCls} value={f.equity} onChange={e => setF({ ...f, equity: e.target.value })} /></Field>
      <Field label="Offer expiry"><input type="date" className={inputCls} value={f.offer_expiry} onChange={e => setF({ ...f, offer_expiry: e.target.value })} /></Field>
      <Field label="Investment type"><select className={inputCls} value={f.investment_type} onChange={e => setF({ ...f, investment_type: e.target.value })}><option value="equity">Equity</option><option value="ccps">CCPS</option><option value="convertible_note">Convertible note</option><option value="debt">Debt</option></select></Field>
      <Field label="Funding timeline"><input className={inputCls} value={f.timeline} onChange={e => setF({ ...f, timeline: e.target.value })} placeholder="e.g. 2 tranches over 60 days" /></Field>
      <div className="rounded-md border border-border p-3 text-xs"><p>Post-money: <strong>{valuation ? money(valuation.postMoney) : '—'}</strong></p><p className="mt-1">Pre-money: <strong>{valuation ? money(valuation.preMoney) : '—'}</strong></p></div>
      <div className="sm:col-span-3"><Field label="Conditions, share class, milestones and special terms"><textarea className={areaCls} value={f.conditions} onChange={e => setF({ ...f, conditions: e.target.value })} /></Field></div>
    </div>
    <p className="mt-3 text-xs text-muted-foreground">Your identity stays hidden from the startup. RM reviews this offer before it becomes visible.</p>
    <Button className="mt-4" onClick={submit}><Send className="size-4" />Submit bid to RM</Button>
  </Panel>;
}

function OpportunityCard({ o, jury, interests, onInterest, onBid, onQuestion }: { o: Opportunity; jury?: JuryBadgeRecord | undefined; interests: Interest[]; onInterest: (kind: string, active: boolean) => void; onBid: () => void; onQuestion: () => void }) {
  const active = (kind: string) => interests.some(x => x.kind === kind);
  const approvedTags = jury?.approved_tags ?? [];
  const hasValuation = Boolean(jury && (jury.estimated_valuation != null || jury.valuation_range || jury.valuation_method));
  return <article className="dash-card flex flex-col p-4">
    <div className="flex items-start justify-between gap-2"><div><h3 className="font-bold">{o.startup_name}</h3><p className="text-xs text-muted-foreground">{[o.industry, o.stage, o.location].filter(Boolean).join(' · ')}</p></div><Status value={o.verification_status} /></div>
    <p className="mt-3 line-clamp-4 text-sm">{o.overview}</p>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm"><div><dt className="text-xs text-muted-foreground">Funding required</dt><dd className="font-bold">{money(o.funding_required)}</dd></div><div><dt className="text-xs text-muted-foreground">Proposed valuation</dt><dd className="font-bold">{money(o.proposed_valuation)}</dd></div><div><dt className="text-xs text-muted-foreground">Equity range</dt><dd>{o.equity_min ?? '—'}–{o.equity_max ?? '—'}%</dd></div><div><dt className="text-xs text-muted-foreground">Ticket</dt><dd>{money(o.minimum_investment)}–{money(o.maximum_investment)}</dd></div></dl>
    {jury && (
      <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">Jury Evaluated</span>
          {approvedTags.map((tag) => (
            <span key={tag} className="rounded-full border border-border bg-background px-2 py-0.5 font-medium">{tag}</span>
          ))}
        </div>
        {hasValuation && (
          <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-border/60 pt-2">
            {jury.estimated_valuation != null && (
              <div><dt className="text-muted-foreground">Jury Valuation</dt><dd className="font-semibold">{money(jury.estimated_valuation)}</dd></div>
            )}
            {jury.valuation_range && (
              <div><dt className="text-muted-foreground">Valuation Range</dt><dd className="font-semibold">{jury.valuation_range}</dd></div>
            )}
            {jury.valuation_method && (
              <div><dt className="text-muted-foreground">Method</dt><dd>{jury.valuation_method}</dd></div>
            )}
            {jury.valuation_date && (
              <div><dt className="text-muted-foreground">Valuation Date</dt><dd>{investmentDate(jury.valuation_date)}</dd></div>
            )}
          </dl>
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">Jury tags and valuation are point-in-time assessments, not investment advice or guaranteed returns.</p>
      </div>
    )}
    <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" onClick={onBid}>Submit bid</Button><Button size="sm" variant="outline" onClick={onQuestion}><MessageSquareText className="size-3" />Ask through RM</Button><Button size="sm" variant="ghost" onClick={() => onInterest('saved', !active('saved'))}><Bookmark className="size-3" />{active('saved') ? 'Saved' : 'Save'}</Button><Button size="sm" variant="ghost" onClick={() => onInterest('shortlisted', !active('shortlisted'))}>{active('shortlisted') ? 'Shortlisted' : 'Shortlist'}</Button><Button size="sm" variant="ghost" onClick={() => onInterest('due_diligence', !active('due_diligence'))}><FileSearch className="size-3" />{active('due_diligence') ? 'Due diligence started' : 'Start due diligence'}</Button></div>
  </article>;
}

export function InvestorWorkspace({ uid, section }: { uid: string; section: string }) {
  const profile = useInv<InvestorProfile | null>(['me', uid], async () => (await rows<InvestorProfile>(db.from('inv_investors').select('*').eq('user_id', uid)))[0] ?? null);
  const verified = profile.data?.status === 'verified';
  const opportunities = useInv<Opportunity[]>(['market'], async () => { const { data, error } = await db.rpc('inv_marketplace'); if (error) throw error; return (data ?? []) as Opportunity[]; }, verified);
  const juryRecords = useInv<JuryBadgeRecord[]>(['market-jury'], () => rows<JuryBadgeRecord>(db.from('rm_jury_requests').select('id, funding_id, startup_name, approved_tags, estimated_valuation, valuation_range, valuation_method, valuation_date, circulation_status, jury_decision').eq('circulation_status', 'approved').order('updated_at', { ascending: false })), verified);
  const interests = useInv<Interest[]>(['interests'], () => rows(db.from('inv_interests').select('*')), verified);
  const bids = useInv<Bid[]>(['bids'], async () => { const { data, error } = await db.rpc('inv_investor_offers'); if (error) throw error; return (data ?? []) as Bid[]; }, verified);
  const questions = useInv<Question[]>(['questions'], async () => { const { data, error } = await db.rpc('inv_investor_questions'); if (error) throw error; return (data ?? []) as Question[]; }, verified);
  const finances = useInv<FinanceRecord[]>(['finance'], () => rows(db.from('inv_finance').select('*').order('created_at', { ascending: false })), verified);
  const documents = useInv<DocumentRow[]>(['documents'], () => rows(db.from('inv_documents').select('*').order('updated_at', { ascending: false })), verified);
  const [bidFor, setBidFor] = useState<Opportunity | null>(null); const [questionFor, setQuestionFor] = useState<Opportunity | null>(null);
  const [question, setQuestion] = useState(''); const [questionSection, setQuestionSection] = useState('Business model'); const [revision, setRevision] = useState<Bid | null>(null);
  const refresh = useRefresh();
  if (profile.isLoading) return <Loading />;
  if (profile.error) return <ErrorNote error={profile.error} />;
  if (!profile.data) return <InvestorProfileForm uid={uid} onDone={() => void refresh()} />;
  if (section === 'i-profile') return <InvestorProfileForm uid={uid} existing={profile.data} onDone={() => void refresh()} />;
  if (!verified) return <Panel title="Verification in progress"><Status value={profile.data.status} /><p className="mt-3 text-sm">Your investor code is <strong>{profile.data.investor_code}</strong>. Marketplace and bidding open after RILOYD verifies your KYC and investment profile.</p>{profile.data.verification_note && <p className="mt-2 text-sm">{profile.data.verification_note}</p>}<Button className="mt-4" variant="outline" onClick={() => { window.location.hash = 'i-profile'; window.location.reload(); }}>Edit profile</Button></Panel>;

  const ops = opportunities.data ?? []; const allInterests = interests.data ?? []; const allBids = bids.data ?? [];
  const visibleJury = (juryRecords.data ?? []).filter((r) => canInvestorViewJuryResult(r));
  const juryFor = (o: Opportunity): JuryBadgeRecord | undefined =>
    visibleJury.find((r) => r.funding_id === o.id) ??
    visibleJury.find((r) => !r.funding_id && r.startup_name.trim().toLowerCase() === o.startup_name.trim().toLowerCase());
  const startup = (id: string) => ops.find(o => o.id === id)?.startup_name ?? 'Startup opportunity';
  const interest = (o: Opportunity, kind: string, active: boolean) => void run(db.rpc('inv_interest', { _funding: o.id, _kind: kind, _active: active }), active ? 'Added' : 'Removed', () => void refresh());
  const ask = () => { if (!questionFor || question.trim().length < 5) { toast.error('Write a question of at least 5 characters'); return; } void run(db.rpc('inv_ask_question', { _funding: questionFor.id, _section: questionSection, _question: question }), 'Question sent for RM moderation', () => { setQuestion(''); setQuestionFor(null); void refresh(); }); };
  const openDocument = async (path: string) => { const { data, error } = await db.storage.from('investment-documents').createSignedUrl(path, 120); if (error) toast.error(error.message); else window.open(data.signedUrl, '_blank', 'noopener'); };

  if (bidFor) return <div className="grid gap-4"><Button variant="ghost" className="w-fit" onClick={() => setBidFor(null)}>← Back to opportunities</Button><BidForm opportunity={bidFor} onDone={() => { setBidFor(null); void refresh(); }} /></div>;
  if (questionFor) return <Panel title={`Ask ${questionFor.startup_name} through RM`}><div className="grid gap-3"><Field label="Pitch / diligence section"><select className={inputCls} value={questionSection} onChange={e => setQuestionSection(e.target.value)}>{['Business model', 'Financials', 'Legal documents', 'Market', 'Team', 'Funding terms', 'Other'].map(x => <option key={x}>{x}</option>)}</select></Field><Field label="Question"><textarea className={areaCls} value={question} onChange={e => setQuestion(e.target.value)} maxLength={4000} /></Field></div><p className="mt-2 text-xs text-muted-foreground">Do not include phone numbers, email addresses or direct-contact requests.</p><div className="mt-4 flex gap-2"><Button onClick={ask}>Send for moderation</Button><Button variant="outline" onClick={() => setQuestionFor(null)}>Cancel</Button></div></Panel>;
  if (revision) return <Panel title={`Revise offer · ${revision.deal_code}`}><BidRevision bid={revision} onDone={() => { setRevision(null); void refresh(); }} /></Panel>;

  switch (section) {
    case 'i-market': return <Q q={opportunities}>{d => d.length ? <div className="grid gap-4 xl:grid-cols-2">{d.map(o => <OpportunityCard key={o.id} o={o} jury={juryFor(o)} interests={allInterests.filter(x => x.funding_id === o.id)} onInterest={(kind, active) => interest(o, kind, active)} onBid={() => setBidFor(o)} onQuestion={() => setQuestionFor(o)} />)}</div> : <Panel title="Investment Marketplace"><Empty>No published opportunities yet. RM-approved startups will appear here.</Empty></Panel>}</Q>;
    case 'i-saved': { const saved = ops.filter(o => allInterests.some(x => x.funding_id === o.id)); return <Panel title="Saved & shortlisted startups">{saved.length ? <div className="grid gap-4 xl:grid-cols-2">{saved.map(o => <OpportunityCard key={o.id} o={o} jury={juryFor(o)} interests={allInterests.filter(x => x.funding_id === o.id)} onInterest={(kind, active) => interest(o, kind, active)} onBid={() => setBidFor(o)} onQuestion={() => setQuestionFor(o)} />)}</div> : <Empty>No saved startups yet.</Empty>}</Panel>; }
    case 'i-diligence': return <div className="grid gap-4"><Panel title="Due diligence checklist"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{['Business registration & ownership', 'Financial history & projections', 'Market and competitors', 'Legal documents & disclosures', 'Founder and management', 'Risk assessment'].map(x => <div key={x} className="rounded-lg border border-border p-3 text-sm"><CheckCircle2 className="mb-2 size-4 text-primary" />{x}<p className="mt-1 text-xs text-muted-foreground">Track findings with your RM and approved documents.</p></div>)}</div></Panel><Panel title="Startup-approved documents"><Q q={documents}>{d => d.length ? <Table head={['Startup', 'Document', 'Type', 'Verification', 'Updated', '']} exportName="investor-due-diligence">{d.map(doc => <tr key={doc.id}><td>{startup(doc.funding_id)}</td><td>{doc.name}</td><td>{doc.kind}</td><td><Status value={doc.status} /></td><td>{investmentDate(doc.updated_at)}</td><td><Button size="sm" variant="outline" onClick={() => void openDocument(doc.file_path)}>View securely</Button></td></tr>)}</Table> : <Empty>No documents shared with you yet. Sensitive documents need startup consent and RILOYD access approval.</Empty>}</Q></Panel></div>;
    case 'i-bids': return <Panel title="My investment bids & negotiations"><Q q={bids}>{d => d.length ? <Table head={['Deal / startup', 'Investment', 'Equity', 'Post-money', 'Status', 'Updated', 'Actions']} exportName="investor-bids">{d.map(b => <tr key={b.id}><td><strong>{b.deal_code}</strong><span className="block text-xs">{startup(b.funding_id)}</span></td><td>{money(b.amount)}</td><td>{b.equity}%</td><td>{money(b.post_money)}</td><td><Status value={b.status} />{b.counter_offer && <span className="mt-1 block text-xs">Counter: {String(b.counter_offer['amount'] ?? b.amount)} · {String(b.counter_offer['equity'] ?? b.equity)}%</span>}</td><td>{investmentDate(b.updated_at)}</td><td><div className="flex flex-wrap gap-1">{canInvestorWithdraw(b.status) && <Button size="sm" variant="ghost" onClick={() => void run(db.rpc('inv_investor_bid_action', { _id: b.id, _action: 'withdraw', _input: {} }), 'Bid withdrawn', () => void refresh())}>Withdraw</Button>}{b.status === 'counter_offer' && <><Button size="sm" onClick={() => void run(db.rpc('inv_investor_bid_action', { _id: b.id, _action: 'accept_counter', _input: {} }), 'Counter offer accepted in principle', () => void refresh())}>Accept counter</Button><Button size="sm" variant="outline" onClick={() => setRevision(b)}>Revise</Button></>}{['information_required', 'startup_review', 'under_negotiation'].includes(b.status) && <Button size="sm" variant="outline" onClick={() => setRevision(b)}>Revise offer</Button>}</div></td></tr>)}</Table> : <Empty>No bids yet. Submit one from the marketplace.</Empty>}</Q></Panel>;
    case 'i-questions': return <Panel title="Pitch questions & RM-approved answers"><Q q={questions}>{d => d.length ? <div className="grid gap-3">{d.map(q => <article key={q.id} className="rounded-lg border border-border p-4"><div className="flex flex-wrap gap-2"><Status value={q.question_status} /><Status value={q.answer_status} /></div><p className="mt-2 text-xs text-muted-foreground">{startup(q.funding_id)} · {q.section}</p><p className="mt-2 font-medium">{q.question}</p>{q.answer_status === 'approved' && q.answer ? <p className="mt-3 border-l-2 border-primary pl-3 text-sm">{q.answer}</p> : <p className="mt-3 text-xs text-muted-foreground">The answer appears after the startup replies and RM approves it.</p>}</article>)}</div> : <Empty>No questions yet. Use “Ask through RM” on an opportunity.</Empty>}</Q></Panel>;
    case 'i-portfolio': { const closed = allBids.filter(b => b.status === 'deal_closed'); const invested = (finances.data ?? []).filter(f => f.status === 'confirmed' && ['receipt', 'tranche'].includes(f.kind)).reduce((a, f) => a + Number(f.amount), 0); return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-3"><Stat label="Total confirmed investment" value={money(invested)} /><Stat label="Completed deals" value={closed.length} /><Stat label="Equity holdings" value={closed.length ? closed.map(b => `${b.equity}%`).join(' · ') : '—'} /></div><Panel title="Investment portfolio"><Table head={['Deal', 'Startup', 'Invested offer', 'Equity', 'Status']}>{closed.map(b => <tr key={b.id}><td>{b.deal_code}</td><td>{startup(b.funding_id)}</td><td>{money(b.amount)}</td><td>{b.equity}%</td><td><Status value={b.status} /></td></tr>)}</Table>{!closed.length && <Empty>No completed investments yet.</Empty>}<p className="mt-3 text-xs text-muted-foreground">Portfolio performance, returns and exits are tracked against actual post-investment reports; bid value alone is not portfolio value.</p></Panel></div>; }
    case 'i-finance': { const list = finances.data ?? []; const confirmed = list.filter(f => f.status === 'confirmed' && ['receipt', 'tranche'].includes(f.kind)).reduce((sum, f) => sum + Number(f.amount), 0); const inEscrow = list.filter(f => f.status === 'confirmed' && ['escrowed', 'partially_released'].includes(f.escrow_status ?? '')).reduce((sum, f) => sum + Number(f.amount), 0); return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-3"><Stat label="Confirmed receipts / tranches" value={money(confirmed)} /><Stat label="Currently in escrow" value={money(inEscrow)} /><Stat label="UTR references recorded" value={list.filter(f => f.utr || f.reference).length} /></div><Panel title="Escrow, UTR & payment tracking ledger"><p className="mb-3 text-xs text-muted-foreground">A bid is not money received. Finance records the actual UTR, confirmation and escrow stage; “expected” is not confirmed funds.</p><Q q={finances}>{d => d.length ? <Table head={['Date', 'Deal', 'Type', 'Amount', 'Payment status', 'Escrow stage', 'UTR / reference', 'Expected', 'Confirmed']} exportName="investor-escrow-utr-ledger">{d.map(f => <tr key={f.id}><td>{investmentDate(f.created_at)}</td><td>{allBids.find(b => b.id === f.bid_id)?.deal_code ?? 'Deal'}</td><td>{f.kind}</td><td>{money(f.amount)}</td><td><Status value={f.status} /></td><td><Status value={f.escrow_status ?? 'not_applicable'} /></td><td className="font-mono text-xs">{f.utr ?? f.reference ?? '—'}</td><td>{investmentDate(f.expected_at)}</td><td>{investmentDate(f.confirmed_at)}</td></tr>)}</Table> : <Empty>No financial records yet. Finance will add actual receipts, UTR and escrow progress here.</Empty>}</Q></Panel></div>; }
    default: return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Published startups" value={ops.length} /><Stat label="Saved / shortlisted" value={allInterests.filter(x => x.kind !== 'due_diligence').length} /><Stat label="Active due diligence" value={allInterests.filter(x => x.kind === 'due_diligence').length} /><Stat label="Submitted bids" value={allBids.length} /><Stat label="Pending RM responses" value={(questions.data ?? []).filter(q => q.question_status === 'rm_review' || q.answer_status === 'rm_review').length} /><Stat label="Active negotiations" value={allBids.filter(b => ['under_negotiation', 'counter_offer'].includes(b.status)).length} /><Stat label="Accepted in principle" value={allBids.filter(b => b.status === 'accepted_in_principle').length} /><Stat label="Completed investments" value={allBids.filter(b => b.status === 'deal_closed').length} /></div><Panel title="Controlled investment process"><p className="text-sm">Discover → due diligence → RM-moderated Q&A → blind bid → negotiation → legal documentation → confirmed funds → RILOYD closure.</p><p className="mt-2 text-xs text-muted-foreground">RILOYD Approved describes a completed review process, not investment advice, a recommendation or guaranteed returns.</p></Panel></div>;
  }
}

function BidRevision({ bid, onDone }: { bid: Bid; onDone: () => void }) {
  const [f, setF] = useState({ amount: String(bid.counter_offer?.['amount'] ?? bid.amount), equity: String(bid.counter_offer?.['equity'] ?? bid.equity), conditions: bid.conditions ?? '', timeline: bid.timeline ?? '' });
  const valuation = (() => { try { return calculateValuation(Number(f.amount), Number(f.equity)); } catch { return null; } })();
  return <div><div className="grid gap-3 sm:grid-cols-2"><Field label="Revised amount (₹)"><input type="number" className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field><Field label="Revised equity (%)"><input type="number" className={inputCls} value={f.equity} onChange={e => setF({ ...f, equity: e.target.value })} /></Field><div className="sm:col-span-2"><Field label="Conditions"><textarea className={areaCls} value={f.conditions} onChange={e => setF({ ...f, conditions: e.target.value })} /></Field></div></div><p className="mt-3 text-sm">Pre-money {valuation ? money(valuation.preMoney) : '—'} · Post-money {valuation ? money(valuation.postMoney) : '—'}</p><p className="mt-2 text-xs text-muted-foreground">A revised offer returns to RM review before the startup sees it.</p><div className="mt-4 flex gap-2"><Button disabled={!valuation} onClick={() => void run(db.rpc('inv_investor_bid_action', { _id: bid.id, _action: 'revise', _input: f }), 'Revised bid sent to RM', onDone)}>Submit revision</Button><Button variant="outline" onClick={onDone}>Cancel</Button></div></div>;
}
