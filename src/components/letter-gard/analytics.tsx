import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { letterRpc } from "@/lib/letter-gard/api";
type Data = {
  admin: boolean;
  counts: Record<string, number>;
  timeline: { day: string; kind: string; total: number }[];
  recent: { id: string; kind: string; source_id: string; occurred_at: string }[];
};
const labels: Record<string, string> = {
  letter_generated: "Letters generated",
  letter_approval: "Letters approved",
  letter_revocation: "Letters revoked",
  approval_change: "Approval changes",
  approval_revocation: "Approval revocations",
  target_revocation: "Target revocations",
};
export function LetterAnalytics() {
  const [days, setDays] = useState<number | null>(30);
  const since = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : null;
  const q = useQuery({
    queryKey: ["letter-analytics", since],
    queryFn: () => letterRpc<Data>("letter_gard_analytics", { _since: since }),
    retry: false,
  });
  const daily = new Map<string, number>();
  for (const x of q.data?.timeline ?? []) daily.set(x.day, (daily.get(x.day) ?? 0) + x.total);
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3">
        <h3 className="font-semibold">Activity analytics</h3>
        <div className="flex gap-1">
          {[7, 30, 90, null].map((d) => (
            <Button
              key={d ?? "all"}
              size="sm"
              variant={days === d ? "default" : "ghost"}
              onClick={() => setDays(d)}
            >
              {d ? `${d} days` : "All"}
            </Button>
          ))}
        </div>
      </div>
      {q.isError ? (
        <p role="alert" className="text-sm text-muted-foreground">
          Analytics setup is pending.
        </p>
      ) : q.isPending ? (
        <p role="status">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            {Object.entries(q.data.counts)
              .filter(([key]) => q.data.admin || key.startsWith("letter_"))
              .map(([key, count]) => (
                <div key={key} className="border-l-2 border-primary px-3 py-2">
                  <p className="text-xs text-muted-foreground">{labels[key]}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{count}</p>
                </div>
              ))}
          </div>
          <div className="h-64 min-w-0" aria-label="Daily letter and approval activity chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[...daily].map(([day, total]) => ({ day, total }))}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                />
                <Tooltip />
                <Bar dataKey="total" fill="var(--primary)" name="Events" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <h4 className="font-semibold">Recent activity</h4>
          <div className="divide-y divide-border">
            {q.data.recent.map((e) => (
              <div key={e.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span>{labels[e.kind] ?? e.kind}</span>
                <time className="text-xs text-muted-foreground">
                  {new Date(e.occurred_at).toLocaleString("en-IN")}
                </time>
              </div>
            ))}
          </div>
          {!q.data.recent.length && (
            <p className="text-sm text-muted-foreground">No activity in this period.</p>
          )}
        </>
      )}
    </section>
  );
}
