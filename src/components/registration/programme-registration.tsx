import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProgrammePaymentBox } from "@/components/payments/programme-payment-box";
import { RegistrationForm, type RegistrationDone } from "@/components/registration/registration-page";
import type { RegistrationConfig } from "@/lib/registration-config";
import type { ProgrammePaymentKey } from "@/lib/programme-payments/rules";

/**
 * Own registration form for a paid programme (Funding Programme, Prototype Funding):
 * submit → reference number at once → the shared payment box for that reference → track link.
 */
export function ProgrammeRegistration({ config, payOptions }: { config: RegistrationConfig; payOptions: { key: ProgrammePaymentKey; label: string }[] }) {
  const [done, setDone] = useState<RegistrationDone | null>(null);
  if (done) return <div className="grid gap-5">
    <div className="rounded-lg border border-primary/50 bg-primary/10 p-5 sm:p-6">
      <CheckCircle2 className="text-primary" size={32} />
      <h3 className="mt-3 text-2xl font-black uppercase">Registration received</h3>
      <p className="mt-2 text-sm">Your reference number: <strong className="break-all text-lg">{done.applicationCode}</strong></p>
      <p className="mt-2 text-sm text-muted-foreground">Keep this number. Complete the payment below and send your transaction ID. You can check your status any time with this reference number and your mobile number.</p>
      <Button asChild variant="outline" className="mt-4"><Link to="/help" search={{ reference: done.applicationCode }} hash="track"><Search size={15} />Track my application</Link></Button>
    </div>
    <ProgrammePaymentBox id="programme-pay" options={payOptions} applicationCode={done.applicationCode} payer={{ name: done.name, email: done.email, phone: done.phone }} />
  </div>;
  return <RegistrationForm config={config} onDone={d => { setDone(d); window.setTimeout(() => document.getElementById("register")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} />;
}
