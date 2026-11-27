import { describe, expect, it } from 'vitest';
import { backgroundsFor, bgPresets, readBgChoice, resolveBackground, themeBackground } from './dash-bg';
import { dashStyles } from './dash-style';
describe('dashboard backgrounds', () => {
  it('offers 14 unique compatible images in every design and mode', () => {
    for (const style of dashStyles) for (const mode of ['dark','light','comfort'] as const) {
      const images = backgroundsFor(style, mode);
      expect(images.length).toBe(14);
      expect(new Set(images.map(p => p.id)).size).toBe(images.length);
    }
  });
  it('every design except Classic has its own matching picture', () => {
    for (const s of dashStyles) expect(themeBackground[s] === null).toBe(s === 'classic');
  });
  it('unknown saved values fall back to the design picture', () => expect(readBgChoice('xyz')).toBe('theme'));
  it('none shows no picture; theme follows the design', () => {
    expect(resolveBackground('none', 'glass', null)).toBeNull();
    expect(resolveBackground('theme', 'clay', null)).toBe(bgPresets.find(p => p.id === 'mode-light-clay')?.url);
    expect(resolveBackground('theme', 'classic', null)).toBeNull();
  });
  it('Riloyd Special picks a picture for each viewing mode', () => {
    const url = (id: string) => bgPresets.find(p => p.id === id)?.url;
    expect(resolveBackground('theme', 'special', null, 'dark')).toBe(url('special-spatial'));
    expect(resolveBackground('theme', 'special', null, 'light')).toBe(url('special-light'));
    expect(resolveBackground('theme', 'special', null, 'comfort')).toBe(url('special-comfort-ivory'));
  });
  it('never carries a dark background into light or eye comfort mode', () => {
    expect(resolveBackground('special-obsidian','special',null,'light')).toBe(resolveBackground('theme','special',null,'light'));
    expect(resolveBackground('special-obsidian','special',null,'comfort')).toBe(resolveBackground('theme','special',null,'comfort'));
    expect(backgroundsFor('special','comfort').map(p => p.id)).not.toContain('special-obsidian');
    expect(resolveBackground('dark-crimson-velvet','special',null,'light')).toBe(resolveBackground('theme','special',null,'light'));
    expect(backgroundsFor('clay','light').map(p => p.id)).toContain('light-lavender-clay');
    expect(backgroundsFor('special','comfort').map(p => p.id)).toContain('comfort-champagne-glass');
    expect(backgroundsFor('special','dark').map(p => p.id)).toContain('dark-emerald-nebula');
  });
  it('custom only accepts an uploaded image', () => {
    expect(resolveBackground('custom', 'glass', 'javascript:x')).toBeNull();
    expect(resolveBackground('custom', 'glass', 'data:image/jpeg;base64,AA')).toBe('data:image/jpeg;base64,AA');
  });
});
