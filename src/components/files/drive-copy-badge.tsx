import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, FileWarning, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { driveStatusInfo, type DriveTone } from "@/lib/files/drive-status";

type Row = { object_path: string; status: string; drive_link: string | null; last_error: string };

/** Drive copy status for files the signed-in person uploaded (Admin: any file) in one bucket. */
export function useDriveCopyStatus(bucket: string, paths: string[]) {
  const key = [...paths].sort();
  const q = useQuery({
    queryKey: ["drive-copy-status", bucket, key],
    enabled: key.length > 0,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("drive_copy_status", { _bucket: bucket, _paths: key });
      if (error) throw error;
      return new Map(((data ?? []) as Row[]).map(r => [r.object_path, r]));
    },
  });
  return q.data;
}

const toneCls: Record<DriveTone, string> = {
  muted: "border-border text-muted-foreground",
  success: "border-primary/40 text-primary",
  warning: "border-border text-foreground bg-muted",
  danger: "border-destructive/50 text-destructive",
};
const icons = { waiting: Clock, copied: CheckCircle2, too_large: FileWarning, failed: XCircle };

export function DriveCopyBadge({ status, error, link }: { status: string | null | undefined; error?: string | null | undefined; link?: string | null | undefined }) {
  const info = driveStatusInfo(status);
  const Icon = icons[info.state];
  const body = <span title={error || info.label} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${toneCls[info.tone]}`}><Icon className="size-3" />{info.label}</span>;
  return link ? <a href={link} target="_blank" rel="noreferrer">{body}</a> : body;
}
