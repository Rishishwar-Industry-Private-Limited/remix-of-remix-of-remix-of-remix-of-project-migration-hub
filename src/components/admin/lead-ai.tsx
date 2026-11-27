import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Copy, Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { areaCls, ErrorNote, Field, inputCls, Panel, Pill } from '@/components/work/common';
import { suggestLeadNextStep } from '@/lib/crm/lead-advice.functions';
import { channelLabels, type CallCoachResult } from '@/lib/crm/call-coach';
import { stageLabels } from '@/lib/crm/rules';

export function LeadAiAdvisor() {
  const run = useServerFn(suggestLeadNextStep);
  const [details, setDetails] = useState(''); const [language, setLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('Hinglish');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(null); const [r, setR] = useState<CallCoachResult | null>(null); const [msg, setMsg] = useState(''); const [notice, setNotice] = useState('');
  async function go() {
    setBusy(true); setError(null); setR(null); setNotice('');
    try { const res = await run({ data: { details, language } }); if (!res.result) throw new Error(res.error ?? 'No AI answer.'); setR(res.result); setMsg(res.result.followUpMessage); }
    catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <Panel title="AI lead follow-up helper"><div className="grid gap-4">
    <p className="text-sm text-muted-foreground">Describe the lead (programme, stage, what was discussed). Leave out phone numbers, emails and bank details. Nothing is saved — the suggestion is a draft.</p>
    <Field label="Lead details"><textarea aria-label="Lead details" className={`${areaCls} min-h-40`} maxLength={4000} value={details} onChange={e => setDetails(e.target.value)} placeholder="e.g. Agri-tech founder, Funding Programme, form filled 5 days ago, asked about jury dates, no payment yet." /></Field>
    <Field label="Message language"><select className={inputCls} value={language} onChange={e => setLanguage(e.target.value as typeof language)}><option>Hinglish</option><option>English</option><option>Hindi</option></select></Field>
    <Button disabled={busy || details.trim().length < 15} onClick={() => void go()}><Lightbulb className="size-4" />{busy ? 'Thinking…' : 'Suggest next step'}</Button>
    <ErrorNote error={error} />
    {r && <div className="grid gap-3" aria-live="polite">
      <div className="flex flex-wrap gap-2"><Pill>{r.interest}</Pill><Pill>{channelLabels[r.followUpChannel]}</Pill><Pill>{r.followUpInDays === 0 ? 'Today' : `In ${r.followUpInDays} days`}</Pill><Pill>{stageLabels[r.suggestedStage] ?? r.suggestedStage}</Pill></div>
      <p className="text-sm"><b>Summary:</b> {r.summary}</p><p className="text-sm"><b>Next step:</b> {r.nextStep}</p><p className="text-sm"><b>Stage:</b> {r.stageReason}</p>
      <Field label="Follow-up message — review before sending"><textarea className={`${areaCls} min-h-32`} value={msg} onChange={e => setMsg(e.target.value)} /></Field>
      <Button variant="outline" onClick={() => void navigator.clipboard.writeText(msg).then(() => setNotice('Message copied.'))}><Copy className="size-4" />Copy message</Button>
    </div>}{notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  </div></Panel>;
}
