import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/verify-volunteer/$token")({
 staticData: { sitemap: false },
 head: () => ({ meta: [{ title: "Volunteer Verification | RILOYD" }, { name: "description", content: "Official RILOYD volunteer letter verification." }, { property: "og:title", content: "Volunteer Verification | RILOYD" }, { property: "og:description", content: "Check volunteer identity and authorisation with RILOYD." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
 beforeLoad: ({ params }) => { throw redirect({ to: '/verify', search: { token: params.token, kind: 'volunteer' }, hash: 'verify-volunteer' }); },
});
