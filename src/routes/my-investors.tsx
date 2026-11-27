import { createFileRoute } from "@tanstack/react-router";
import { MyPeopleDashboard } from "@/components/admin/my-people-dashboard";

export const Route = createFileRoute("/my-investors")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "My Investors | RILOYD administrator" },
    { name: "description", content: "RILOYD administrator dashboard for My Investors." },
    { property: "og:title", content: "My Investors | RILOYD administrator" },
    { property: "og:description", content: "Private RILOYD administrator dashboard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: () => <MyPeopleDashboard kind="investors" />,
});
