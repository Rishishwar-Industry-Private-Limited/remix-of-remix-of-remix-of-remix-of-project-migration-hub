import { useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ReferralCodeField } from '@/components/referral/referral-code-field';
import { CustomerIdentityAssist } from '@/components/forms/customer-identity-assist';
import { Field, inputCls, areaCls, ErrorNote } from '@/components/work/common';
import { submitServiceEnquiry, submitSalesServiceEnquiry } from '@/lib/crm/customer-forms.functions';

export function ServiceEnquiryForm({ service, salesMode = false }: { service: string; salesMode?: boolean }) {
  const publicSubmit = useServerFn(submitServiceEnquiry);
  const salesSubmit = useServerFn(submitSalesServiceEnquiry);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fd = new FormData(form);
    const text = (key: string) => String(fd.get(key) ?? '');
    setBusy(true); setError(null); setNotice('');
    try {
      const result = await (salesMode ? salesSubmit : publicSubmit)({ data: { name: text('name'), email: text('email'), phone: text('phone'), service, industry: text('industry'), message: text('message'), coordinatorCode: text('coordinatorCode'), forSomeoneElse: text('forSomeoneElse'), aadhaarNumber: text('aadhaarNumber') } });
      window.__lovableEvents?.track?.('project.enquiry_submitted', { channel: 'service', submitted_by: salesMode ? 'sales' : 'public', service });
      setNotice(`Enquiry received: ${result.ackNumber}. Service ticket: ${result.ticketCode}`); form.reset();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid gap-4">
    <h2 className="text-xl font-semibold">{service} enquiry</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Customer name"><input name="name" className={inputCls} required minLength={2} maxLength={100} /></Field>
      <Field label="Customer email"><input name="email" type="email" className={inputCls} required maxLength={255} /></Field>
      <Field label="Customer phone"><input name="phone" type="tel" className={inputCls} required maxLength={20} /></Field>
      <Field label="Industry"><input name="industry" className={inputCls} required maxLength={120} /></Field>
    </div>
    <CustomerIdentityAssist nameField="name" />
    <Field label="Customer requirement"><textarea name="message" className={areaCls} required minLength={10} maxLength={1000} /></Field>
    {!salesMode && <ReferralCodeField inputClassName={inputCls} />}
    <ErrorNote error={error} />{notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    <Button className="w-fit" type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit enquiry'}<ArrowRight className="size-4" /></Button>
  </form>;
}