import { describe, expect, it } from 'vitest';
import { captionInput, captionRequestSchema, cleanHashtags, cleanVariants } from './caption-ai';

describe('caption helper', () => {
  const req = captionRequestSchema.parse({ topic: 'Young Innovators last week', details: 'Call 98765 43210 or mail a@b.com', platforms: ['instagram', 'x'], tone: 'urgent', language: 'hinglish' });
  it('phone numbers and emails never reach the AI', () => {
    const sent = JSON.stringify(captionInput(req));
    expect(sent).not.toContain('98765');
    expect(sent).not.toContain('a@b.com');
  });
  it('sends each platform character limit', () => expect(captionInput(req).characterLimits).toEqual({ instagram: 2200, x: 280 }));
  it('needs a topic and a platform', () => {
    expect(captionRequestSchema.safeParse({ topic: '', platforms: ['x'], tone: 'friendly', language: 'english' }).success).toBe(false);
    expect(captionRequestSchema.safeParse({ topic: 'Funding', platforms: [], tone: 'friendly', language: 'english' }).success).toBe(false);
  });
  it('hashtags get one #, no duplicates, at most 15', () => {
    expect(cleanHashtags(['##Startup India', '#startupindia', 'Funding', '#'])).toEqual(['#StartupIndia', '#Funding']);
    expect(cleanHashtags(Array.from({ length: 30 }, (_, i) => `tag${i}`))).toHaveLength(15);
  });
  it('keeps only asked platforms and cuts to the platform limit', () => {
    const out = cleanVariants({ hooks: ['h'], caption: 'c', hashtags: [], cta: '', variants: [{ platform: 'x', caption: 'a'.repeat(400) }, { platform: 'linkedin', caption: 'no' }] }, ['x']);
    expect(Object.keys(out)).toEqual(['x']);
    expect(out['x']).toHaveLength(280);
  });
});
