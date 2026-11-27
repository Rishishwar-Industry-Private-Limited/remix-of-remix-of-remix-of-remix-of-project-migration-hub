// How a file's Google Drive copy state is shown everywhere (badges, admin review). Pure so it can be tested.
export type DriveCopyState = "waiting" | "copied" | "too_large" | "failed";
export type DriveTone = "muted" | "success" | "warning" | "danger";

export function driveStatusInfo(status: string | null | undefined): { state: DriveCopyState; label: string; tone: DriveTone } {
  switch (status) {
    case "copied": return { state: "copied", label: "Copied to Google Drive", tone: "success" };
    case "too_large": return { state: "too_large", label: "Too large to copy (over 45 MB)", tone: "warning" };
    case "failed": return { state: "failed", label: "Drive copy failed", tone: "danger" };
    default: return { state: "waiting", label: "Waiting to copy", tone: "muted" };
  }
}

/** Only failed copies can be retried; too-large files would fail again, copied ones are done. */
export function canRetryCopy(status: string): boolean {
  return status === "failed";
}
