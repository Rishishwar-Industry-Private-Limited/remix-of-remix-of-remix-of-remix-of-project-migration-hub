import { lazy, Suspense, useState } from 'react';
import { Copy, Link2, MessageCircle } from 'lucide-react';
import { RegistrationForm } from '@/components/registration/registration-page';
import { ProgrammeRegistration } from '@/components/registration/programme-registration';
import { ServiceEnquiryForm } from '@/components/services/service-enquiry-form';
import { customerCategories, serviceEnquiryNames } from '@/lib/crm/enquiry-routing';
import { registrationConfigs } from '@/lib/registration-config';
import { referralForms, referralLink } from '@/lib/referral';
import { whatsappShareUrl } from '@/lib/share/whatsapp';
import { Field, inputCls } from '@/components/work/common';
import { Button } from '@/components/ui/button';

const EducationSupportForm = lazy(() => import('@/components/education-support-form').then(m => ({ default: m.EducationSupportForm })));
const YoungInnovatorsForm = lazy(() => import('@/components/young-innovators-tools').then(m => ({ default: m.StudentRegistration })));

/** Paid programme forms staff can fill with the customer, or send as a link (with the employee's code) for the customer to fill. */
const programmes = [
  { key: 'funding-programme', label: 'Funding Programme' },
  { key: 'prototype-funding', label: 'Prototype Funding' },
  { key: 'young-innovators', label: 'Young Innovators 2026' },
  { key: 'education', label: 'Education Support' },
] as const;

/** Link the customer opens to fill (or finish) a form; the employee code routes the lead back to this employee. */
export function FormLinkBox({ formKey, code, name }: { formKey: (typeof referralForms)[number]['key']; code: string; name?: string }) {
  const form = referralForms.find(f => f.key === formKey);
  const [status, setStatus] = useState('');
  if (!form) return null;
  const link = typeof window === 'undefined' ? '' : referralLink(window.location.origin, form.path, code);
  const text = `${name ? `Namaste ${name}, ` : ''}please fill your ${form.label} form here: ${link}`;
  return <div className="space-y-2 rounded-lg border border-border p-3">
    <p className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4 text-primary" aria-hidden="true" />Fill-form link · {form.label}</p>
    <input aria-label="Fill-form link" readOnly value={link} className={inputCls} onFocus={e => e.currentTarget.select()} />
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link).then(() => setStatus('Link copied.')).catch(() => setStatus('Select the link and copy it.'))}><Copy className="size-4" />Copy link</Button>
      <Button size="sm" variant="outline" asChild><a href={whatsappShareUrl(text)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" />Send on WhatsApp</a></Button>
    </div>
    <p className="text-xs text-muted-foreground">{code ? `Your code ${code} is attached, so the form comes back to you.` : 'Your employee code is not set yet, so the link has no code.'}{formKey === 'education' ? ' A started form is reopened with its acknowledgement number, date of birth, state and mobile.' : ''}</p>
    {status && <p role="status" className="text-xs text-primary">{status}</p>}
  </div>;
}

export function CustomerForms({ code = '' }: { code?: string }) {
  const [choice, setChoice] = useState<string>(serviceEnquiryNames[0]);
  const [notice, setNotice] = useState('');
  const category = customerCategories.find(c => c === choice);
  const programme = programmes.find(p => p.key === choice);
  const fallback = <p className="text-sm text-muted-foreground">Loading form…</p>;
  return <div className="grid gap-6">
    <Field label="Customer form"><select className={inputCls} value={choice} onChange={e => { setChoice(e.target.value); setNotice(''); }}>
      <optgroup label="Services">{serviceEnquiryNames.map(name => <option key={name}>{name}</option>)}</optgroup>
      <optgroup label="Registrations">{customerCategories.map(c => <option key={c} value={c}>{registrationConfigs[c].title}</option>)}</optgroup>
      <optgroup label="Programmes & scholarship (payment required)">{programmes.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>
    </select></Field>
    {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    {programme ? <div className="grid gap-4">
      <FormLinkBox formKey={programme.key} code={code} />
      <p className="text-xs text-muted-foreground">Or fill it now with the customer. Payment is required; the transaction ID and bank reference fill in by themselves after paying.</p>
      {programme.key === 'funding-programme' && <ProgrammeRegistration config={registrationConfigs.funding} payOptions={[{ key: 'funding_programme_registration', label: 'Registration fee' }, { key: 'funding_programme_summit', label: 'Summit package' }]} />}
      {programme.key === 'prototype-funding' && <ProgrammeRegistration config={registrationConfigs.prototype} payOptions={[{ key: 'prototype_funding_registration', label: 'Registration fee' }]} />}
      {programme.key === 'young-innovators' && <Suspense fallback={fallback}><YoungInnovatorsForm /></Suspense>}
      {programme.key === 'education' && <Suspense fallback={fallback}><EducationSupportForm lang="en" initialCode={code || undefined} /></Suspense>}
    </div>
      : category ? <RegistrationForm key={choice} config={registrationConfigs[category]} salesMode onDone={done => setNotice(`Customer registration received: ${done.applicationCode}`)} />
      : <ServiceEnquiryForm key={choice} service={choice} salesMode />}
  </div>;
}
