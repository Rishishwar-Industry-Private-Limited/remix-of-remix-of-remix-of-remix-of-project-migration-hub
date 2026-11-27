import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, LoaderCircle, UserRoundCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lookupCustomerAutofill } from '@/lib/customer-identity/customer-identity.functions';

const inputClass = 'min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring';

function setNativeValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  if (input.value.trim()) return;
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Shared uncontrolled-form autofill and repeat-applicant declaration. Raw Aadhaar is sent only for fingerprinting. */
export function CustomerIdentityAssist({ nameField = 'fullName', emailField = 'email', phoneField = 'phone', cityField, organizationField, className = '' }: {
  nameField?: string; emailField?: string; phoneField?: string; cityField?: string; organizationField?: string; className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const lookup = useServerFn(lookupCustomerAutofill);
  const lastKey = useRef('');
  const [busy, setBusy] = useState(false);
  const [filled, setFilled] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const fill = async () => {
    const form = root.current?.closest('form');
    if (!form || busy) return;
    const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
    const email = field(emailField)?.value.trim() ?? '';
    const mobile = field(phoneField)?.value.trim() ?? '';
    const key = `${email.toLowerCase()}|${mobile.replace(/\D/g, '')}`;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^(?:91)?[6-9]\d{9}$/.test(mobile.replace(/\D/g, '')) || lastKey.current === key) return;
    lastKey.current = key; setBusy(true); setFilled(false);
    try {
      const saved = await lookup({ data: { email, mobile } });
      if (!saved) return;
      if (saved.fullName) { const input = field(nameField); if (input) setNativeValue(input, saved.fullName); }
      if (saved.city && cityField) { const input = field(cityField); if (input) setNativeValue(input, saved.city); }
      if (saved.organization && organizationField) { const input = field(organizationField); if (input) setNativeValue(input, saved.organization); }
      setFilled(true);
    } catch { /* Autofill is optional; submission still shows any server error. */ }
    finally { setBusy(false); }
  };

  useEffect(() => {
    const form = root.current?.closest('form');
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onBlur = (event: FocusEvent) => {
      const name = (event.target as HTMLInputElement | null)?.name;
      if (name === emailField || name === phoneField) { clearTimeout(timer); timer = setTimeout(() => void fill(), 250); }
    };
    form.addEventListener('focusout', onBlur);
    return () => { clearTimeout(timer); form.removeEventListener('focusout', onBlur); };
  });

  return <div ref={root} className={`rounded-lg border border-border bg-muted/30 p-3 sm:col-span-2 ${className}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">Email + mobile match पर पुराने basic details अपने-आप भरते हैं।</p>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void fill()}>{busy ? <LoaderCircle className="size-3 animate-spin" /> : filled ? <CheckCircle2 className="size-3" /> : <UserRoundCheck className="size-3" />}{busy ? 'Checking…' : filled ? 'Details filled' : 'Fill saved details'}</Button>
    </div>
    <label className="mt-2 flex items-start gap-2 text-xs"><input type="checkbox" name="forSomeoneElse" checked={repeat} onChange={event => setRepeat(event.target.checked)} className="mt-0.5" /><span>मैं इसी मोबाइल से किसी दूसरे applicant के लिए form भर रहा/रही हूँ।</span></label>
    {repeat && <label className="mt-3 block text-xs font-medium">नए applicant का 12-digit Aadhaar<span className="text-destructive"> *</span><input className={`${inputClass} mt-1`} type="password" name="aadhaarNumber" required={repeat} inputMode="numeric" pattern="[2-9][0-9]{11}" maxLength={12} autoComplete="off" /><span className="mt-1 block font-normal text-muted-foreground">केवल सुरक्षित fingerprint सेव होगा; Aadhaar text या autofill में जानकारी नहीं आएगी।</span></label>}
  </div>;
}
