import { createFileRoute } from "@tanstack/react-router";
import { MyPeopleDashboard } from "@/components/admin/my-people-dashboard";

export const Route = createFileRoute("/my-mentors")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "My Mentors | RILOYD administrator" },
    { name: "description", content: "RILOYD administrator dashboard for My Mentors." },
    { property: "og:title", content: "My Mentors | RILOYD administrator" },
    { property: "og:description", content: "Private RILOYD administrator dashboard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: () => <MyPeopleDashboard kind="mentors" />,
});
