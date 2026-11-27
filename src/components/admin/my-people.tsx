import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { businessCategories, categoryLabels, startupCategories, type Category } from "@/lib/ventures/rules";

const db = supabase as unknown as SupabaseClient;
export type PeopleKind = "investors" | "mentors" | "startups" | "jury";
type Row = { id: string; name: string; detail: string; status: string; since: string; ventureKind?: string; ventureCategory?: string };

const loaders: Record<PeopleKind, () => Promise<Row[]>> = {
  investors: async () => {
    const { data, error } = await db.from("inv_investors").select("user_id,full_name,organization,investor_type,investor_code,status,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.user_id, name: r.full_name, detail: [r.investor_code, r.investor_type, r.organization].filter(Boolean).join(" · "), status: r.status, since: r.created_at }));
  },
  mentors: async () => {
    const { data, error } = await db.from("mentor_profiles").select("user_id,full_name,headline,city,status,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.user_id, name: r.full_name, detail: [r.headline, r.city].filter(Boolean).join(" · "), status: r.status, since: r.created_at }));
  },
  startups: async () => {
    const { data, error } = await db.from("venture_clients").select("id,name,founder_name,kind,category,sector,city,status,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, name: r.name, detail: [r.kind === "business" ? "Business" : r.kind === "startup" ? "Startup" : r.kind, categoryLabels[r.category as Category] ?? r.category, r.founder_name, r.sector, r.city].filter(Boolean).join(" · "), status: r.status, since: r.created_at, ventureKind: r.kind, ventureCategory: r.category }));
  },
  jury: async () => {
    const { data, error } = await db.from("venture_jurors").select("user_id,name,active,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.user_id, name: r.name, detail: "Jury member", status: r.active ? "active" : "inactive", since: r.created_at }));
  },
};
const manage: Record<PeopleKind, string> = {
  investors: "Verify and manage investors from Investment Administration → Investor Verification.",
  mentors: "Approve and manage mentors from Mentor Management → Mentor Verification & Approval.",
  startups: "Startups and businesses are managed fully in the Startups & Funding desk.",
  jury: "Jury rounds and tagging are in Investment Administration → Valuation & Jury Tagging.",
};

export function MyPeopleAdmin({ kind }: { kind: PeopleKind }) {
  const q = useQuery({ queryKey: ["admin-my-people", kind], queryFn: loaders[kind], retry: false });
  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState<"" | "startup" | "business">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const rows = (q.data ?? []).filter((r) => {
    if (kind === "startups" && entityFilter && r.ventureKind !== entityFilter) return false;
    if (kind === "startups" && categoryFilter && r.ventureCategory !== categoryFilter) return false;
    return `${r.name} ${r.detail}`.toLowerCase().includes(search.toLowerCase());
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{manage[kind]}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name…" className="max-w-xs" aria-label="Search" />
          {kind === "startups" && (
            <>
              <select aria-label="Filter by entity type" className="h-9 rounded-md border border-input bg-background px-2.5 text-sm" value={entityFilter} onChange={(e) => { setEntityFilter(e.target.value as "" | "startup" | "business"); setCategoryFilter(""); }}>
                <option value="">All Startups & Businesses</option>
                <option value="startup">Startups only</option>
                <option value="business">Businesses only</option>
              </select>
              <select aria-label="Filter by category" className="h-9 rounded-md border border-input bg-background px-2.5 text-sm" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="">All categories</option>
                {(!entityFilter || entityFilter === "startup") && <optgroup label="Startup categories">{startupCategories.map((c) => <option key={c} value={c}>{categoryLabels[c]}</option>)}</optgroup>}
                {(!entityFilter || entityFilter === "business") && <optgroup label="Business categories">{businessCategories.map((c) => <option key={c} value={c}>{categoryLabels[c]}</option>)}</optgroup>}
              </select>
            </>
          )}
        </div>
        <span className="text-sm font-semibold">{rows.length} total</span>
      </div>
      {q.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : q.isError ? <p role="alert" className="text-sm text-muted-foreground">This list could not load. Please try again.</p> : rows.length === 0 ? <p className="text-sm text-muted-foreground">Nobody here yet.</p> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-surface text-xs text-muted-foreground"><tr><th className="px-4 py-2">Name</th><th className="px-4 py-2">Details</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Joined</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} className="border-t border-border"><td className="px-4 py-2.5 font-semibold">{r.name}</td><td className="px-4 py-2.5 text-muted-foreground">{r.detail || "—"}</td><td className="px-4 py-2.5 capitalize">{r.status}</td><td className="px-4 py-2.5 text-muted-foreground">{new Date(r.since).toLocaleDateString("en-IN")}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
