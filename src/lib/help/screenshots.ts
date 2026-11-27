// Help Centre screenshots: one real picture per screen, stored in the repo at src/assets/help/<name>.webp.
// To add one, save `<name>.webp` there and point article slugs at it below.
const files = import.meta.glob<string>('../../assets/help/*.webp', { eager: true, query: '?url', import: 'default' });

const byName: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) {
  const name = path.split('/').pop()!.replace('.webp', '');
  byName[name] = url;
}

/** Article slug → screenshot name, when it differs from the slug or reuses another article's picture. */
export const sharedScreenshots: Record<string, string> = {
  'dashboard-access-grid': 'give-access',
  'create-login': 'admin-users-access',
  'portal-sign-in': 'sign-in',
  'forgot-password': 'sign-in',
  'check-status': 'track-application',
  'find-your-way': 'admin-overview',
  'admin-all-dashboards': 'admin-overview',
  'raise-ticket': 'new-request',
  'track-request': 'new-request',
  'team-performance': 'distribute-leads',
  'verify-collections': 'finance-overview',
  'support-handle-ticket': 'support-overview',
  'hr-queue': 'hr-overview',
  'targets-incentives': 'salary-target-line',
};

export const screenshotNames = Object.keys(byName);

/** Screenshot URL for a help article, or undefined when it has none. */
export function helpScreenshot(slug: string): string | undefined {
  return byName[sharedScreenshots[slug] ?? slug];
}
