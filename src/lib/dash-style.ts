/** Dashboard design styles (layout + shape + accent), chosen per device and independent of the Light/Dark/Eye comfort mode. Classic is the default.
 *  Only the listed designs are offered; a saved older design (Bright, Clean, Slate, Pulse) falls back to Classic. */
export const dashStyles = ['classic', 'insight', 'riloyd', 'gen', 'spatial', 'maximal', 'clay', 'glass', 'liquidmorph', 'liquid', 'special'] as const;
export type DashStyle = (typeof dashStyles)[number];
export const dashStyleInfo: Record<DashStyle, { label: string; note: string }> = {
  classic: { label: 'Classic', note: 'Navy side menu — the original look' },
  insight: { label: 'Insight', note: 'Navy tab bar, colourful number tiles, round charts' },
  riloyd: { label: 'Riloyd', note: 'Logo colours: black menu, Riloyd red highlights' },
  gen: { label: 'Gen', note: '3D raised cards that tilt and lift on hover, aqua glow' },
  spatial: { label: 'Spatial UI', note: 'Floating depth panels with soft light, like a headset interface' },
  maximal: { label: 'Maximalism', note: 'Bold colours, thick borders, big type and patterns' },
  clay: { label: 'Claymorphism', note: 'Soft puffy clay cards with inner glow, pastel accents' },
  glass: { label: 'Glassmorphism', note: 'Frosted see-through glass cards over a colour backdrop' },
  liquidmorph: { label: 'Liquidmorphism', note: 'Flowing organic gradient backdrop with soft blob shapes' },
  special: { label: 'Riloyd Special', note: 'Premium obsidian and navy glass with royal wine-crimson glow' },
  liquid: { label: 'Liquidcardism', note: 'Liquid-glass cards with iridescent edges and floating depth' },
};
export const DASH_STYLE_KEY = 'riloyd-dash-style';
export const DASH_STYLE_EVENT = 'riloyd-dash-style-change';
export function readDashStyle(value: string | null | undefined): DashStyle {
  return (dashStyles as readonly string[]).includes(value ?? '') ? (value as DashStyle) : 'classic';
}
/** Styles whose desktop menu runs across the top instead of down the side (phones keep the swipe-in menu). */
export function usesTopMenu(s: DashStyle) { return s === 'insight'; }
/** Styles that draw Overview charts as donuts and lines (report look) instead of bars. */
export function usesReportCharts(s: DashStyle) { return s === 'insight'; }
/** The sidebar "Switch theme" button cycles through all four designs. */
export const quickStyles = dashStyles;
export function nextQuickStyle(s: DashStyle): DashStyle {
  const i = (quickStyles as readonly DashStyle[]).indexOf(s);
  return i < 0 ? 'classic' : quickStyles[(i + 1) % quickStyles.length] ?? 'classic';
}
