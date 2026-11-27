import { createFileRoute } from "@tanstack/react-router";
import { ApplicantPortal } from "@/components/applicant/applicant-portal";

export const Route = createFileRoute("/my-application")({
  staticData: { sitemap: true },
  validateSearch: (s: Record<string, unknown>): { reference?: string } => (typeof s["reference"] === "string" && s["reference"].trim() ? { reference: s["reference"].trim().slice(0, 40) } : {}),
  head: () => ({ meta: [
    { title: "My Application — Status, Payment & Receipt | RILOYD" },
    { name: "description", content: "Applicants: open your RILOYD application with your reference number and mobile to see its status, payment and download your payment receipt." },
    { property: "og:title", content: "My Application | RILOYD Applicant Portal" },
    { property: "og:description", content: "Check your Scholarship, Funding Programme, Prototype Funding or Young Innovators application status and download your receipt." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ], links: [{ rel: "canonical", href: "/my-application" }] }),
  component: MyApplicationPage,
});

function MyApplicationPage() {
  const { reference } = Route.useSearch();
  return <main className="min-h-screen bg-background px-4 py-10 text-foreground sm:px-6 sm:py-14">
    <ApplicantPortal initialReference={reference ?? ""} />
  </main>;
}
