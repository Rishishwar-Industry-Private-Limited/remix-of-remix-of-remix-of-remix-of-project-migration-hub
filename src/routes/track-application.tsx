import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old address kept for links already sent by WhatsApp and email: it now opens the applicant portal. */
export const Route = createFileRoute("/track-application")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { reference?: string } => (typeof s["reference"] === "string" && s["reference"].trim() ? { reference: s["reference"].trim().slice(0, 40) } : {}),
  beforeLoad: ({ search }) => { throw redirect({ to: "/my-application", search: search.reference ? { reference: search.reference } : {}, statusCode: 301 }); },
});
