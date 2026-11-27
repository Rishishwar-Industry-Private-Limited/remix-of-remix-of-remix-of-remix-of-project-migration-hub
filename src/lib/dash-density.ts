/** Browser-safe dashboard density preferences. Phones retain full-size controls. */
export const DASH_DENSITY_KEY = 'riloyd-dash-density';
export const dashDensities = ['85', '100', '75'] as const;
export type DashDensity = (typeof dashDensities)[number];
export const dashDensityLabels: Record<DashDensity, string> = {
  '85': '85% · Compact', '100': '100% · Standard', '75': '75% · Extra compact',
};
export function readDashDensity(value: string | null | undefined): DashDensity {
  return value === '100' || value === '75' ? value : '85';
}