import { Pill } from "@/components/work/common";
import { paymentStatusLabels } from "@/lib/education-support/rules";

const tones = { pending: "danger", reference_submitted: "warning", paid: "success", failed: "danger" } as const;

/** Coloured scholarship payment state for every portal: red "Payment not done", amber "Unverified", green "Payment verified". */
export function EduPaymentChip({ status }: { status: string }) {
  const key = (status in tones ? status : "pending") as keyof typeof tones;
  return <Pill tone={tones[key]}>{paymentStatusLabels[key] ?? status}</Pill>;
}
