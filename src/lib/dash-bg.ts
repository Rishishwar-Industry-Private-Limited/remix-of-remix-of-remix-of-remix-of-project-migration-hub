/** Dashboard background images, saved per device. "theme" follows the chosen design's own picture. */
import type { DashStyle } from './dash-style';
import aurora from '@/assets/backgrounds/aurora.jpg.asset.json';
import mountains from '@/assets/backgrounds/mountains.jpg.asset.json';
import ocean from '@/assets/backgrounds/ocean.jpg.asset.json';
import liquid from '@/assets/backgrounds/liquid.jpg.asset.json';
import forest from '@/assets/backgrounds/forest.jpg.asset.json';
import city from '@/assets/backgrounds/city.jpg.asset.json';
import space from '@/assets/backgrounds/space.jpg.asset.json';
import clay from '@/assets/backgrounds/clay.jpg.asset.json';
import desert from '@/assets/backgrounds/desert.jpg.asset.json';
import marble from '@/assets/backgrounds/marble.jpg.asset.json';
import spObsidian from '@/assets/backgrounds/special-obsidian.jpg.asset.json';
import spSpatial from '@/assets/backgrounds/special-spatial.jpg.asset.json';
import spLiquid from '@/assets/backgrounds/special-liquid.jpg.asset.json';
import spLight from '@/assets/backgrounds/special-light.jpg.asset.json';
import spWarm from '@/assets/backgrounds/special-warm.jpg.asset.json';

import image0 from '@/assets/backgrounds/special-comfort-ivory.png.asset.json';
import image1 from '@/assets/backgrounds/special-comfort-organic.png.asset.json';
import image2 from '@/assets/backgrounds/special-comfort-spatial.png.asset.json';
import image3 from '@/assets/backgrounds/special-comfort-crystal.png.asset.json';
import image4 from '@/assets/backgrounds/special-dark-organic.png.asset.json';
import image5 from '@/assets/backgrounds/special-dark-crystal.png.asset.json';
import image6 from '@/assets/backgrounds/special-light-spatial.png.asset.json';
import image7 from '@/assets/backgrounds/special-light-ambient.png.asset.json';
import image8 from '@/assets/backgrounds/special-light-organic.png.asset.json';
import image9 from '@/assets/backgrounds/special-comfort-glass.png.asset.json';
import image10 from '@/assets/backgrounds/mode-dark-glass.png.asset.json';
import image11 from '@/assets/backgrounds/mode-light-crystal.png.asset.json';
import image12 from '@/assets/backgrounds/mode-light-clay.png.asset.json';
import image13 from '@/assets/backgrounds/mode-comfort-clay.png.asset.json';
import image14 from '@/assets/backgrounds/mode-light-silver.png.asset.json';
import image15 from '@/assets/backgrounds/mode-light-wave.png.asset.json';
import image16 from '@/assets/backgrounds/mode-light-arches.png.asset.json';
import image17 from '@/assets/backgrounds/mode-comfort-sage.png.asset.json';
import image18 from '@/assets/backgrounds/mode-comfort-sand.png.asset.json';
import darkEmeraldNebula from '@/assets/backgrounds/dark-emerald-nebula.jpg.asset.json';
import darkCrimsonVelvet from '@/assets/backgrounds/dark-crimson-velvet.jpg.asset.json';
import darkIndigoHorizon from '@/assets/backgrounds/dark-indigo-horizon.jpg.asset.json';
import darkSapphirePrism from '@/assets/backgrounds/dark-sapphire-prism.jpg.asset.json';
import lightPearlSilk from '@/assets/backgrounds/light-pearl-silk.jpg.asset.json';
import lightSkyHorizon from '@/assets/backgrounds/light-sky-horizon.jpg.asset.json';
import lightLavenderClay from '@/assets/backgrounds/light-lavender-clay.jpg.asset.json';
import lightMintGlass from '@/assets/backgrounds/light-mint-glass.jpg.asset.json';
import comfortLinenDunes from '@/assets/backgrounds/comfort-linen-dunes.jpg.asset.json';
import comfortTerracottaMist from '@/assets/backgrounds/comfort-terracotta-mist.jpg.asset.json';
import comfortOliveSilk from '@/assets/backgrounds/comfort-olive-silk.jpg.asset.json';
import comfortChampagneGlass from '@/assets/backgrounds/comfort-champagne-glass.jpg.asset.json';

export const bgPresets = [
  { id: 'aurora', label: 'Aurora', url: aurora.url }, { id: 'mountains', label: 'Mountains', url: mountains.url },
  { id: 'ocean', label: 'Ocean', url: ocean.url }, { id: 'liquid', label: 'Liquid glass', url: liquid.url },
  { id: 'forest', label: 'Forest', url: forest.url }, { id: 'city', label: 'City night', url: city.url },
  { id: 'space', label: 'Space', url: space.url }, { id: 'clay', label: 'Pastel clay', url: clay.url },
  { id: 'desert', label: 'Desert', url: desert.url }, { id: 'marble', label: 'Marble', url: marble.url },
  { id: 'special-spatial', label: 'Special spatial', url: spSpatial.url }, { id: 'special-obsidian', label: 'Special obsidian', url: spObsidian.url },
  { id: 'special-liquid', label: 'Special liquid glass', url: spLiquid.url }, { id: 'special-light', label: 'Special light crystal', url: spLight.url },
  { id: 'special-warm', label: 'Special warm ambient', url: spWarm.url },
  { id: 'special-comfort-ivory', label: 'Comfort Ivory', url: image0.url },
  { id: 'special-comfort-organic', label: 'Comfort Organic', url: image1.url },
  { id: 'special-comfort-spatial', label: 'Comfort Spatial', url: image2.url },
  { id: 'special-comfort-crystal', label: 'Comfort Crystal', url: image3.url },
  { id: 'special-dark-organic', label: 'Dark Organic', url: image4.url },
  { id: 'special-dark-crystal', label: 'Dark Crystal', url: image5.url },
  { id: 'special-light-spatial', label: 'Light Spatial', url: image6.url },
  { id: 'special-light-ambient', label: 'Light Ambient', url: image7.url },
  { id: 'special-light-organic', label: 'Light Organic', url: image8.url },
  { id: 'special-comfort-glass', label: 'Comfort Glass', url: image9.url },
  { id: 'mode-dark-glass', label: 'Dark Glass', url: image10.url },
  { id: 'mode-light-crystal', label: 'Light Crystal', url: image11.url },
  { id: 'mode-light-clay', label: 'Light Clay', url: image12.url },
  { id: 'mode-comfort-clay', label: 'Comfort Clay', url: image13.url },
  { id: 'mode-light-silver', label: 'Light Silver', url: image14.url },
  { id: 'mode-light-wave', label: 'Light Wave', url: image15.url },
  { id: 'mode-light-arches', label: 'Light Arches', url: image16.url },
  { id: 'mode-comfort-sage', label: 'Comfort Sage', url: image17.url },
  { id: 'mode-comfort-sand', label: 'Comfort Sand', url: image18.url },
  { id: 'dark-emerald-nebula', label: 'Emerald Nebula', url: darkEmeraldNebula.url },
  { id: 'dark-crimson-velvet', label: 'Crimson Velvet', url: darkCrimsonVelvet.url },
  { id: 'dark-indigo-horizon', label: 'Indigo Horizon', url: darkIndigoHorizon.url },
  { id: 'dark-sapphire-prism', label: 'Sapphire Prism', url: darkSapphirePrism.url },
  { id: 'light-pearl-silk', label: 'Pearl Silk', url: lightPearlSilk.url },
  { id: 'light-sky-horizon', label: 'Sky Horizon', url: lightSkyHorizon.url },
  { id: 'light-lavender-clay', label: 'Lavender Clay', url: lightLavenderClay.url },
  { id: 'light-mint-glass', label: 'Mint Glass', url: lightMintGlass.url },
  { id: 'comfort-linen-dunes', label: 'Linen Dunes', url: comfortLinenDunes.url },
  { id: 'comfort-terracotta-mist', label: 'Warm Terracotta', url: comfortTerracottaMist.url },
  { id: 'comfort-olive-silk', label: 'Olive Mist', url: comfortOliveSilk.url },
  { id: 'comfort-champagne-glass', label: 'Champagne Glass', url: comfortChampagneGlass.url },
] as const;
export type BgPresetId = (typeof bgPresets)[number]['id'];
export type BgChoice = 'theme' | 'none' | 'custom' | BgPresetId;

/** Each design's matching picture. Classic stays plain so the original look is unchanged. */
export const themeBackground: Record<DashStyle, BgPresetId | null> = {
  classic: null, insight: 'mountains', riloyd: 'desert', gen: 'space', spatial: 'aurora', maximal: 'city',
  clay: 'clay', glass: 'liquid', liquidmorph: 'ocean', liquid: 'forest', special: 'special-spatial',
};
export const DASH_BG_KEY = 'riloyd-dash-bg';
export const DASH_BG_CUSTOM_KEY = 'riloyd-dash-bg-custom';
export const DASH_BG_EVENT = 'riloyd-dash-bg-change';

export function readBgChoice(v: string | null | undefined): BgChoice {
  if (v === 'none' || v === 'custom' || v === 'theme') return v;
  return bgPresets.some(p => p.id === v) ? (v as BgPresetId) : 'theme';
}
/** The picture to show, or null for a plain background. */
export type BgMode = 'light' | 'dark' | 'comfort';
/** Riloyd Special has its own picture for each viewing mode. */
const specialByMode: Record<BgMode, BgPresetId> = { dark: 'special-spatial', light: 'special-light', comfort: 'special-comfort-ivory' };
/** Compatible images per viewing mode (14 per mode). Shared assets avoid duplicate downloads. */
const modeImages: Record<BgMode, readonly BgPresetId[]> = {
  dark: ['special-spatial','special-obsidian','special-liquid','special-dark-organic','special-dark-crystal','mode-dark-glass','dark-crimson-velvet','dark-emerald-nebula','dark-sapphire-prism','dark-indigo-horizon','aurora','city','space','ocean'],
  light: ['special-light','special-light-spatial','special-light-ambient','special-light-organic','mode-light-crystal','mode-light-clay','mode-light-silver','mode-light-wave','mode-light-arches','light-pearl-silk','light-lavender-clay','light-mint-glass','light-sky-horizon','marble'],
  comfort: ['special-comfort-ivory','special-comfort-spatial','special-comfort-glass','special-comfort-organic','special-comfort-crystal','mode-comfort-clay','mode-comfort-sage','mode-comfort-sand','comfort-linen-dunes','comfort-terracotta-mist','comfort-olive-silk','comfort-champagne-glass','special-warm','desert'],
};
export function backgroundsFor(style: DashStyle, mode: BgMode) {
  const ids = modeImages[mode];
  const matching = style === 'clay' ? (mode === 'light' ? 'mode-light-clay' : mode === 'comfort' ? 'mode-comfort-clay' : 'mode-dark-glass') : themeBackgroundFor(style, mode);
  return ids.map(id => bgPresets.find(p => p.id === id)).filter((p): p is typeof bgPresets[number] => Boolean(p)).sort((a,b) => Number(b.id === matching) - Number(a.id === matching));
}
export function themeBackgroundFor(style: DashStyle, mode: BgMode): BgPresetId | null {
  if (style === 'classic') return null;
  if (style === 'special') return specialByMode[mode];
  if (style === 'clay') return mode === 'light' ? 'mode-light-clay' : mode === 'comfort' ? 'mode-comfort-clay' : 'mode-dark-glass';
  if (mode === 'comfort') return ['glass','liquid','liquidmorph'].includes(style) ? 'special-comfort-glass' : 'special-comfort-spatial';
  if (mode === 'light') return ['glass','liquid','liquidmorph'].includes(style) ? 'mode-light-wave' : 'mode-light-silver';
  return themeBackground[style];
}
export function resolveBackground(choice: BgChoice, style: DashStyle, custom: string | null, mode: BgMode = 'light'): string | null {
  if (choice === 'none') return null;
  if (choice === 'custom') return custom && custom.startsWith('data:image/') ? custom : null;
  const compatible = modeImages[mode].includes(choice as BgPresetId);
  const id = choice === 'theme' || !compatible ? themeBackgroundFor(style, mode) : choice;
  return bgPresets.find(p => p.id === id)?.url ?? null;
}
