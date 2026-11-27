import { createFileRoute } from "@tanstack/react-router";
import { MyPeopleDashboard } from "@/components/admin/my-people-dashboard";

export const Route = createFileRoute("/my-jury")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "My Jury | RILOYD administrator" },
    { name: "description", content: "RILOYD administrator dashboard for My Jury." },
    { property: "og:title", content: "My Jury | RILOYD administrator" },
    { property: "og:description", content: "Private RILOYD administrator dashboard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: () => <MyPeopleDashboard kind="jury" />,
});
