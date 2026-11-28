// Camera/sound escalation is evaluated using server timestamps, not browser time.
export const PROCTOR_WARNING_TIMING = {
  repeatSeconds: 15,
  gapsSeconds: [300, 180, 120],
  minimumExamSeconds: 480,
  penaltySeconds: 180,
  finalCount: 4,
} as const;

export type WarningState = {
  count: number;
  startedAt: number;
  lastWarningAt: number | null;
  lastSignalAt: number | null;
};

export function nextProctorWarning(state: WarningState, now: number, finalCount = PROCTOR_WARNING_TIMING.finalCount) {
  if (state.lastSignalAt !== null && now - state.lastSignalAt < 15_000) {
    return { action: "ignore", count: state.count, penaltySeconds: 0 } as const;
  }
  const gap = PROCTOR_WARNING_TIMING.gapsSeconds[Math.min(Math.max(0, state.count - 1), 2)] ?? 120;
  if (state.lastWarningAt !== null && now - state.lastWarningAt < gap * 1000) {
    return { action: "reminder", count: state.count, penaltySeconds: 0 } as const;
  }
  const count = Math.min(state.count + 1, finalCount);
  const canSubmit = now - state.startedAt >= 480_000;
  if (count === finalCount && !canSubmit) {
    return { action: "reminder", count: state.count, penaltySeconds: 0 } as const;
  }
  return {
    action: count === finalCount ? "submit" : "warn",
    count,
    penaltySeconds: count === 1 ? 0 : 180,
  } as const;
}

export function protectedProctorDeadline(deadline: number, startedAt: number, penaltySeconds: number) {
  return Math.max(deadline - penaltySeconds * 1000, startedAt + 480_000);
}