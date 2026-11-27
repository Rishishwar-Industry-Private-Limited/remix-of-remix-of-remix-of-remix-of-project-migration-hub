/** Custom dashboard colour (Theme settings → Colour), saved per device. Works on top of every design and Light / Dark / Eye comfort. */
export const DASH_ACCENT_KEY = 'riloyd-dash-accent';
export const DASH_ACCENT_EVENT = 'riloyd-dash-accent-change';
export const accentPresets = [
  { label: 'Riloyd red', hex: '#b3261e' },
  { label: 'Royal blue', hex: '#1d4ed8' },
  { label: 'Teal', hex: '#0f8b8d' },
  { label: 'Green', hex: '#15803d' },
  { label: 'Orange', hex: '#ea580c' },
  { label: 'Pink', hex: '#db2777' },
  { label: 'Purple', hex: '#7e22ce' },
  { label: 'Charcoal', hex: '#334155' },
] as const;

export type AccentVars = { '--dash-accent': string; '--dash-accent-fg': string; '--dash-accent-dark': string; '--dash-accent-dark-fg': string };
const DARK_TEXT = '#111827';
const WHITE = '#ffffff';

/** A saved colour is accepted only as #rrggbb; anything else means "use the design's own colour". */
export function readAccent(value: string | null | undefined): string | null {
  const v = (value ?? '').trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(v) ? v : null;
}

function rgb(hex: string): [number, number, number] { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]; }
function toHex(c: [number, number, number]) { return `#${c.map(n => Math.round(n).toString(16).padStart(2, '0')).join('')}`; }
/** WCAG relative luminance (0 = black, 1 = white). */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(n => { const s = n / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); }
/** Text colour on the chosen colour: white or near-black, whichever reads better. */
export function textOn(hex: string): string { return contrast(hex, WHITE) >= contrast(hex, DARK_TEXT) ? WHITE : DARK_TEXT; }
/** Dark mode needs a lighter version so buttons and highlights stand out on the dark canvas. */
export function darkVariant(hex: string): string {
  let c = rgb(hex);
  for (let i = 0; i < 10 && luminance(toHex(c)) < 0.3; i++) c = c.map(n => n + (255 - n) * 0.15) as [number, number, number];
  return toHex(c);
}
export function accentVars(hex: string): AccentVars {
  const dark = darkVariant(hex);
  return { '--dash-accent': hex, '--dash-accent-fg': textOn(hex), '--dash-accent-dark': dark, '--dash-accent-dark-fg': textOn(dark) };
}
