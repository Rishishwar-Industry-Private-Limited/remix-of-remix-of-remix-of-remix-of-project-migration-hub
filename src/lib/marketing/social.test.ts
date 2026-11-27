import { describe, expect, it } from 'vitest';
import { allPublished, engagementRate, escapeLinkedInText, inboxItemsFromWebhook, insightValues, isDue, linkedinVersion, linksFrom, MAX_PUBLISH_TRIES, mediaProblem, publishPlan, readOAuthState, signOAuthState } from './social';

const now = new Date('2026-11-24T10:00:00Z');

describe('automatic publishing', () => {
  const base = { status: 'approved', auto_publish: true, scheduled_at: '2026-11-24T09:55:00Z' };
  it('approved post with auto on goes out once its time has come', () => expect(isDue(base, now)).toBe(true));
  it('not before its time', () => expect(isDue({ ...base, scheduled_at: '2026-11-24T10:05:00Z' }, now)).toBe(false));
  it('not when auto publishing is off', () => expect(isDue({ ...base, auto_publish: false }, now)).toBe(false));
  it('not when the post is not approved', () => expect(isDue({ ...base, status: 'submitted' }, now)).toBe(false));
  it('old approvals more than 24 hours late are not posted by surprise', () => expect(isDue({ ...base, scheduled_at: '2026-11-23T09:00:00Z' }, now)).toBe(false));

  it('connected Facebook/Instagram/LinkedIn go automatically, X stays manual', () => {
    expect(publishPlan(['facebook', 'instagram', 'linkedin', 'x'], { facebook: true, instagram: true, linkedin: true }, {})).toEqual({ auto: ['facebook', 'instagram', 'linkedin'], manual: ['x'] });
  });
  it('a platform that is not connected stays manual', () => expect(publishPlan(['linkedin'], { facebook: true }, {})).toEqual({ auto: [], manual: ['linkedin'] }));
  it('a platform already done is not posted twice', () => expect(publishPlan(['facebook'], { facebook: true }, { facebook: { status: 'done' } })).toEqual({ auto: [], manual: [] }));
  it(`after ${MAX_PUBLISH_TRIES} failed tries it is left for the team`, () => {
    expect(publishPlan(['facebook'], { facebook: true }, { facebook: { status: 'failed', tries: MAX_PUBLISH_TRIES } })).toEqual({ auto: [], manual: ['facebook'] });
    expect(publishPlan(['facebook'], { facebook: true }, { facebook: { status: 'failed', tries: 1 } }).auto).toEqual(['facebook']);
  });
  it('published only when every platform is done', () => {
    expect(allPublished(['facebook', 'x'], { facebook: { status: 'done' } })).toBe(false);
    expect(allPublished(['facebook', 'instagram'], { facebook: { status: 'done' }, instagram: { status: 'done' } })).toBe(true);
  });
  it('collects live links of done platforms only', () => expect(linksFrom({ facebook: { status: 'done', url: 'https://fb/1' }, instagram: { status: 'failed', url: 'x' } })).toEqual({ facebook: 'https://fb/1' }));
  it('Instagram needs a JPG picture or a video', () => {
    expect(mediaProblem('instagram', [])).toMatch(/picture or a video/);
    expect(mediaProblem('instagram', ['posts/a.png'])).toMatch(/JPG/);
    expect(mediaProblem('instagram', ['posts/a.jpg'])).toBe('');
    expect(mediaProblem('instagram', ['posts/a.mp4'])).toBe('');
  });
  it('LinkedIn takes text or one picture automatically', () => {
    expect(mediaProblem('linkedin', [])).toBe('');
    expect(mediaProblem('linkedin', ['a.jpg', 'b.jpg'])).toMatch(/one picture/);
    expect(mediaProblem('linkedin', ['a.mp4'])).toMatch(/by hand/);
  });
});

describe('LinkedIn text', () => {
  it('escapes markup characters so hashtags and brackets show as typed', () => expect(escapeLinkedInText('Join (free) #RILOYD @team')).toBe('Join \\(free\\) \\#RILOYD \\@team'));
  it('uses a version two months back', () => { expect(linkedinVersion(now)).toBe('202609'); expect(linkedinVersion(new Date('2027-01-15T00:00:00Z'))).toBe('202611'); });
});

describe('connect button state', () => {
  it('a signed state reads back until it expires', async () => {
    const t = await signOAuthState({ uid: 'u1', provider: 'meta_social', exp: now.getTime() + 600_000 }, 'secret');
    expect(await readOAuthState(t, 'secret', now.getTime())).toEqual({ uid: 'u1', provider: 'meta_social', exp: now.getTime() + 600_000 });
    expect(await readOAuthState(t, 'secret', now.getTime() + 700_000)).toBeNull();
  });
  it('a changed or foreign state is refused', async () => {
    const t = await signOAuthState({ uid: 'u1', provider: 'meta_social', exp: now.getTime() + 600_000 }, 'secret');
    expect(await readOAuthState(t, 'other', now.getTime())).toBeNull();
    const [, sig] = t.split('.');
    const forged = `${btoa(JSON.stringify({ uid: 'admin', provider: 'meta_social', exp: now.getTime() + 600_000 })).replace(/=+$/, '')}.${sig}`;
    expect(await readOAuthState(forged, 'secret', now.getTime())).toBeNull();
  });
});

describe('Meta webhook → inbox', () => {
  it('Facebook comment from a person is added; our own page reply is skipped', () => {
    const items = inboxItemsFromWebhook({ object: 'page', entry: [{ id: 'PAGE', changes: [
      { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'C1', post_id: 'P1', message: 'Price?', from: { id: 'U1', name: 'Ravi' }, created_time: 1764000000 } },
      { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'C2', post_id: 'P1', message: 'Thanks', from: { id: 'PAGE', name: 'RILOYD' } } },
      { field: 'feed', value: { item: 'reaction', verb: 'add' } },
    ] }] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ platform: 'facebook', kind: 'comment', external_id: 'C1', external_parent: 'P1', from_name: 'Ravi', message: 'Price?' });
  });
  it('Instagram comment and mention', () => {
    const items = inboxItemsFromWebhook({ object: 'instagram', entry: [{ id: 'IG', time: 1764000000, changes: [
      { field: 'comments', value: { id: 'IC1', text: 'Nice', from: { id: 'X', username: 'asha' }, media: { id: 'M1' } } },
      { field: 'mentions', value: { comment_id: 'IC9', media_id: 'M9' } },
    ] }] });
    expect(items.map(i => [i.kind, i.external_id, i.handle])).toEqual([['comment', 'IC1', '@asha'], ['mention', 'mention:IC9', '']]);
  });
  it('direct messages keep the sender for the reply; echoes of our own messages are skipped', () => {
    const items = inboxItemsFromWebhook({ object: 'page', entry: [{ id: 'PAGE', messaging: [
      { sender: { id: 'PSID1' }, timestamp: 1764000000000, message: { mid: 'm1', text: 'Hello' } },
      { sender: { id: 'PAGE' }, message: { mid: 'm2', text: 'Hi', is_echo: true } },
    ] }] });
    expect(items).toEqual([expect.objectContaining({ kind: 'message', external_id: 'm1', external_parent: 'PSID1', message: 'Hello' })]);
  });
  it('anything else is ignored', () => expect(inboxItemsFromWebhook({ object: 'user', entry: [] })).toEqual([]));
});

describe('engagement numbers', () => {
  it('rate = interactions per 100 people reached', () => expect(engagementRate({ likes: 40, comments: 5, shares: 3, saves: 2, reach: 1000 })).toBe(5));
  it('falls back to impressions, 0 when nothing reached', () => { expect(engagementRate({ likes: 10, impressions: 200 })).toBe(5); expect(engagementRate({ likes: 10 })).toBe(0); });
  it('reads Meta insight values', () => expect(insightValues({ data: [{ name: 'reach', values: [{ value: 120 }] }, { name: 'bad', values: [] }] })).toEqual({ reach: 120 }));
});
