/** Side-menu drop-down sections: which are open, remembered per person per dashboard on this device. */
export const menuClosedKey = (workspace: string) => `riloyd-dash-closed:${workspace}`;

/** A section is open unless the person closed it — but the section holding the open page is always shown. */
export function isMenuGroupOpen(closed: readonly string[], title: string | undefined, itemKeys: readonly string[], active: string): boolean {
  if (!title) return true;
  if (itemKeys.includes(active)) return true;
  return !closed.includes(title);
}

export function toggleMenuGroup(closed: readonly string[], title: string): string[] {
  return closed.includes(title) ? closed.filter(t => t !== title) : [...closed, title];
}

export function readClosedGroups(raw: string | null): string[] {
  if (!raw) return [];
  try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 50) : []; }
  catch { return []; }
}
