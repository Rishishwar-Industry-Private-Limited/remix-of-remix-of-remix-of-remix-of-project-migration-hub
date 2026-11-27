import { useState } from 'react';
import { Check, Copy, Mail, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { MSG_GROUPS, fieldLabels, metaTemplate, msgTemplates, renderTemplate, sampleFields, type MsgFields, type MsgKey, type MsgLang } from '@/lib/messages/templates';

/** Grouped template list + English/Hindi switch + the fields the chosen template needs (shared by WhatsApp and Email composers). */
export function TemplatePicker({ tpl, onTpl, lang, onLang, f, onF }: { tpl: MsgKey; onTpl: (k: MsgKey) => void; lang: MsgLang; onLang: (l: MsgLang) => void; f: MsgFields; onF: (f: MsgFields) => void }) {
  const needs = msgTemplates.find(t => t.key === tpl)?.needs ?? [];
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-sm font-medium">Template
        <select value={tpl} onChange={e => onTpl(e.target.value as MsgKey)} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
          {MSG_GROUPS.map(g => <optgroup key={g} label={g}>{msgTemplates.filter(t => t.group === g).map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</optgroup>)}
        </select>
      </label>
      <LangSwitch lang={lang} onLang={onLang} />
    </div>
    {needs.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{needs.map(k => <label key={k} className="text-xs font-medium text-muted-foreground">{fieldLabels[k]}<input value={f[k] ?? ''} onChange={e => onF({ ...f, [k]: e.target.value })} className="mt-1 w-full rounded-lg border border-input px-3 py-1.5 text-sm" /></label>)}</div>}
  </div>;
}

function LangSwitch({ lang, onLang }: { lang: MsgLang; onLang: (l: MsgLang) => void }) {
  return <div role="group" aria-label="Language" className="inline-flex shrink-0 rounded-lg border border-border p-0.5 text-xs font-semibold">
    {(['en', 'hi'] as const).map(l => <button key={l} type="button" onClick={() => onLang(l)} aria-pressed={lang === l} className={`rounded-md px-3 py-1.5 ${lang === l ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{l === 'en' ? 'English' : 'हिंदी'}</button>)}
  </div>;
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); toast.success('Copied'); setTimeout(() => setDone(false), 1500); }); }} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted">
    {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{label}
  </button>;
}

/** Every ready-made message with a sample preview; "Use" loads it into the composer. On WhatsApp it also shows the Meta (WhatsApp Business) format. */
export function TemplateLibrary({ kind, onUse }: { kind: 'whatsapp' | 'email'; onUse: (k: MsgKey) => void }) {
  const [lang, setLang] = useState<MsgLang>('en');
  const [group, setGroup] = useState<string>('All');
  const list = msgTemplates.filter(t => group === 'All' || t.group === group);
  return <section className="dash-card p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-semibold">All {kind === 'email' ? 'email' : 'WhatsApp'} templates ({msgTemplates.length})</h3>
        <p className="text-xs text-muted-foreground">Preview with sample details. Blank details are left out automatically when you send.</p>
      </div>
      <LangSwitch lang={lang} onLang={setLang} />
    </div>
    <div className="mt-3 flex flex-wrap gap-1.5">{['All', ...MSG_GROUPS].map(g => <button key={g} type="button" onClick={() => setGroup(g)} className={`rounded-full border px-3 py-1 text-xs font-medium ${group === g ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}>{g}</button>)}</div>
    <div className="mt-4 grid gap-3 md:grid-cols-2">{list.map(t => {
      const r = renderTemplate(t.key, sampleFields, lang);
      const m = metaTemplate(t.key, lang);
      const metaText = `Name: ${m.name}\nCategory: ${m.category}\nLanguage: ${m.language}\n\nBody:\n${m.body}\n\nSample values:\n${m.fields.map((f, i) => `{{${i + 1}}} ${fieldLabels[f]}: ${m.example[i]}`).join('\n')}`;
      return <article key={t.key} className="min-w-0 rounded-xl border border-border p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="font-semibold">{t.label}</p><p className="text-xs text-muted-foreground">{t.group}</p></div>
          <button type="button" onClick={() => onUse(t.key)} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">{kind === 'email' ? <Mail className="size-3.5" /> : <MessageCircle className="size-3.5" />}Use</button>
        </div>
        {kind === 'email' && <p className="mt-2 text-xs font-medium">Subject: {r.subject}</p>}
        <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-muted p-2.5 text-sm">{kind === 'email' ? r.emailBody : r.text}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <CopyBtn text={kind === 'email' ? `${r.subject}\n\n${r.emailBody}` : r.text} label="Copy" />
          {kind === 'whatsapp' && <CopyBtn text={metaText} label="Copy for Meta approval" />}
        </div>
        {kind === 'whatsapp' && <p className="mt-1.5 text-[11px] text-muted-foreground">Meta name <span className="font-mono">{m.name}</span> · {m.category === 'UTILITY' ? 'Utility' : 'Marketing'}</p>}
      </article>;
    })}</div>
    {kind === 'whatsapp' && <p className="mt-4 text-xs text-muted-foreground">Automatic messages from the official company number need Meta-approved templates. Use "Copy for Meta approval", paste it in WhatsApp Manager → Message templates, and after approval enter <span className="font-mono">riloyd_form_received</span> as the template name in Administrator → Integrations → WhatsApp Cloud for the automatic welcome.</p>}
  </section>;
}
