import { describe, expect, it } from 'vitest';
import { helpArticles } from './content';
import { helpScreenshot, screenshotNames, sharedScreenshots } from './screenshots';

const slugs = new Set(helpArticles.map(a => a.slug));

describe('help screenshots', () => {
  it('every screenshot belongs to a real help article', () => {
    for (const name of screenshotNames) expect(slugs.has(name), name).toBe(true);
  });
  it('every shared picture points from a real article to an uploaded screenshot', () => {
    for (const [slug, name] of Object.entries(sharedScreenshots)) {
      expect(slugs.has(slug), slug).toBe(true);
      expect(screenshotNames, slug).toContain(name);
    }
  });
  it('the AI enquiry helper article has its screenshot and articles without one get none', () => {
    expect(helpScreenshot('ai-enquiry-helper')).toMatch(/ai-enquiry-helper\.webp$/);
    expect(helpScreenshot('volunteer-letter')).toBeUndefined();
  });
});
