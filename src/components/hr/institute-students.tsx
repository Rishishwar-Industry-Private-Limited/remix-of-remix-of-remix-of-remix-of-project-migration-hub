import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { referralLink } from '@/lib/referral';

type Info = { institute_id: string; name: string; partner_code: string; mou_accepted_at: string | null; mou_accepted_name: string };
type Row = { programme: string; reference: string | null; student_name: string; class_or_course: string | null; place: string; submitted_at: string; payment_status: string | null; status: string | null };

const studentForms = [
  { label: 'Scholarship / Education Support', path: '/education-support' },
  { label: 'Young Innovators 2026', path: '/young-innovators-2026' },
];
const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const payPill = (p: string | null) => p === 'paid' ? <Pill tone="success">Paid</Pill> : p === 'reference_submitted' ? <Pill tone="warning">Payment ID sent</Pill> : <Pill tone="danger">Payment not done</Pill>;

/** College / school sub-portal: own referral code + report of every student who registered with it. Works with or without an MoU. */
export function InstituteStudents() {
  const qc = useQueryClient();
  const info = useQuery({ queryKey: ['institute-partner-info'], queryFn: async () => { const { data, error } = await supabase.rpc('institute_partner_info'); if (error) throw error; return ((data ?? []) as Info[])[0] ?? null; } });
  const rows = useQuery({ queryKey: ['institute-student-report'], queryFn: async () => { const { data, error } = await supabase.rpc('institute_student_report'); if (error) throw error; return (data ?? []) as Row[]; } });
  const [copied, setCopied] = useState('');
  const [mouName, setMouName] = useState('');
  const mou = useMutation({ mutationFn: async () => { const { error } = await supabase.rpc('institute_accept_mou', { _name: mouName }); if (error) throw error; }, onSuccess: () => void qc.invalidateQueries({ queryKey: ['institute-partner-info'] }) });
  if (info.isPending) return <Loading />;
  if (info.error) return <ErrorNote error={info.error} />;
  if (!info.data) return <Empty>This account is not linked to an institute yet.</Empty>;
  const code = info.data.partner_code; const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const list = rows.data ?? [];
  const paid = list.filter(r => r.payment_status === 'paid').length;
  return <div className="grid min-w-0 gap-5 [&>*]:min-w-0">
    <Panel title="Your institute code & student links">
      <p className="mb-3 text-sm text-muted-foreground">Share these links with your students. Every registration made with code <b className="font-mono text-foreground">{code}</b> appears in the report below. No MoU is needed.</p>
      <ul className="grid gap-2 text-sm">{studentForms.map(f => { const url = referralLink(origin, f.path, code); return <li key={f.path} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3">
        <span className="min-w-0 flex-1"><b>{f.label}</b><span className="block break-all text-xs text-muted-foreground">{url}</span></span>
        <span className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(f.path))}>{copied === f.path ? 'Copied' : 'Copy link'}</Button>
          <Button size="sm" variant="outline" asChild><a href={`https://wa.me/?text=${encodeURIComponent(`${f.label} — register through ${info.data!.name}: ${url}`)}`} target="_blank" rel="noreferrer">WhatsApp</a></Button></span>
      </li>; })}</ul>
    </Panel>
    <Panel title="Student report">
      <div className="mb-3 grid gap-3 sm:grid-cols-3">{[['Students registered', list.length], ['Payment done', paid], ['Payment pending', list.length - paid]].map(([k, v]) => <div key={String(k)} className="dash-card p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 text-2xl font-bold tabular-nums">{v}</p></div>)}</div>
      {rows.isPending ? <Loading /> : rows.error ? <ErrorNote error={rows.error} /> : !list.length ? <Empty>No students have registered with your code yet.</Empty> :
        <Table exportName={`students-${code}`} head={['Student', 'Programme', 'Class / course', 'Place', 'Registered', 'Payment', 'Status']}>
          {list.map((r, i) => <tr key={`${r.reference ?? ''}-${i}`} className="border-b border-border">
            <Td className="font-medium">{r.student_name}<div className="text-xs text-muted-foreground">{r.reference || '—'}</div></Td>
            <Td className="text-xs">{r.programme}</Td><Td>{r.class_or_course || '—'}</Td><Td>{r.place || '—'}</Td><Td>{fmt(r.submitted_at)}</Td>
            <Td>{payPill(r.payment_status)}</Td><Td className="text-xs capitalize">{(r.status || 'submitted').replace(/_/g, ' ')}</Td>
          </tr>)}
        </Table>}
      <p className="mt-2 text-xs text-muted-foreground">For privacy, phone numbers, emails and documents of students are not shown here.</p>
    </Panel>
    <Panel title="MoU (optional)">
      {info.data.mou_accepted_at ? <p className="text-sm">MoU accepted by <b>{info.data.mou_accepted_name}</b> on {fmt(info.data.mou_accepted_at)}. <Pill tone="success">Signed</Pill></p> : <div className="grid gap-3 text-sm">
        <p className="text-muted-foreground">Your portal and student report already work without an MoU. If your institute wants a formal partnership, accept the RILOYD partner terms here: students are referred free of charge, RILOYD handles all fees on its official website, and student data is used only for the programmes they apply to.</p>
        <Field label="Name and designation of the person accepting"><input className={`${inputCls} max-w-md`} value={mouName} maxLength={120} onChange={e => setMouName(e.target.value)} placeholder="e.g. Dr. A. Sharma, Principal" /></Field>
        <ErrorNote error={mou.error} />
        <Button className="justify-self-start" variant="outline" disabled={mou.isPending || mouName.trim().length < 3} onClick={() => mou.mutate()}>{mou.isPending ? 'Saving…' : 'Accept partner terms'}</Button>
      </div>}
    </Panel>
  </div>;
}
