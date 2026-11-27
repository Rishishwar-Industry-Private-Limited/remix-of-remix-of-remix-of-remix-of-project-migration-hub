import { describe, expect, it } from 'vitest';
import { HINGLISH, isSafeUiPhrase, readUiLang, translateText } from './hinglish';

describe('UI language', () => {
  it('defaults to English for every unsupported stored value', () => {
    for (const value of [undefined, null, '', 'hi', 'HINGLISH', 'en', {}, 1]) expect(readUiLang(value)).toBe('en');
    expect(readUiLang('hinglish')).toBe('hinglish');
  });
  it('ships at least 600 static UI phrases', () => expect(Object.keys(HINGLISH).length).toBeGreaterThanOrEqual(600));
  it('preserves whitespace and exact punctuation', () => expect(translateText(' \n Save\t ')).toBe(' \n Save karein\t '));
  it('supports exact and case-insensitive lookup', () => {
    expect(translateText('Sign out')).toBe('Sign out karein');
    expect(translateText('sAvE')).toBe('Save karein');
    expect(translateText('Loading…')).toBe('Load ho raha hai…');
    expect(translateText('Ready', { Ready: 'Taiyaar' })).toBe('Taiyaar');
  });
  it('never translates unknown text, numbers, dates, emails or codes', () => {
    for (const value of ['unlisted phrase xyz', '123456', '₹ 12,500', '2026-11-22', 'person@example.com', 'EMP-0012', 'UTR123456789', '', '   ', 'John Smith'])
      expect(translateText(value)).toBeNull();
  });
  it('translates safe dynamic counters', () => {
    expect(translateText(' 12 new ')).toBe(' 12 naye ');
    expect(translateText('Showing 1-20 of 80 records')).toBe('80 mein se 1-20 records dikh rahe hain');
    expect(translateText('Page 2 of 8')).toBe('8 mein se page 2');
  });
  it('does not read inherited dictionary properties', () => expect(translateText('constructor', {})).toBeNull());
  it('rejects personal data and arbitrary names before AI', () => {
    for (const value of ['John Smith', 'Open John Smith', 'Search person@example.com', 'Verify 123456', 'Open https://example.com', 'New <script>', 'Open EMP123456'])
      expect(isSafeUiPhrase(value)).toBe(false);
    expect(isSafeUiPhrase('View payroll summary')).toBe(true);
  });
});
