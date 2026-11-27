import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptionAssistant, PublishStatus } from './social-tools';
import type { Post } from './data';

const mocks = vi.hoisted(() => ({ suggest: vi.fn(), status: vi.fn(), publish: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/marketing/caption-ai.functions', () => ({ suggestCaption: mocks.suggest }));
vi.mock('@/lib/social/social.functions', () => ({ getSocialStatus: mocks.status, publishSocialNow: mocks.publish, startSocialConnect: vi.fn(), chooseMetaPage: vi.fn(), refreshSocialNumbers: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.suggest.mockResolvedValue({ hooks: ['Last week to register!'], caption: 'Main caption', variants: { instagram: 'Insta caption' }, hashtags: ['#RILOYD', '#Startups'], cta: 'Register now' });
  mocks.status.mockResolvedValue({ metaKeys: true, linkedinKeys: false, facebook: { connected: true, name: 'RILOYD', pageId: '1' }, instagram: { connected: true, name: '@riloyd' }, linkedin: { connected: false, expiresAt: '', expired: false }, pages: [], lastError: '' });
});
afterEach(cleanup);

describe('AI caption helper in the composer', () => {
  it('sends the brief with the chosen platforms and fills caption, hashtags and platform captions on "Use everything"', async () => {
    const onUse = vi.fn();
    wrap(<CaptionAssistant title="Young Innovators" draft="" platforms={['instagram', 'facebook']} onUse={onUse} />);
    fireEvent.click(screen.getByRole('button', { name: /AI caption & hashtags/ }));
    fireEvent.change(screen.getByLabelText(/Key facts/), { target: { value: 'Class 6-12' } });
    fireEvent.click(screen.getByRole('button', { name: /Write captions/ }));
    await screen.findByRole('button', { name: 'Use everything' });
    expect(mocks.suggest).toHaveBeenCalledWith({ data: { topic: 'Young Innovators', details: 'Class 6-12', tone: 'friendly', language: 'english', audience: '', draft: '', platforms: ['instagram', 'facebook'] } });
    fireEvent.click(screen.getByRole('button', { name: 'Use everything' }));
    expect(onUse).toHaveBeenCalledWith({ caption: 'Main caption', hashtags: '#RILOYD #Startups', variants: { instagram: 'Insta caption' } });
  });
});

describe('automatic publishing status', () => {
  const post = { id: 'p1', status: 'approved', auto_publish: true, platforms: ['facebook', 'instagram', 'x'], publish_error: '',
    publish_state: { facebook: { status: 'done', url: 'https://www.facebook.com/1' }, instagram: { status: 'failed', tries: 1, error: 'Instagram accepts only JPG pictures' } } } as unknown as Post;
  it('shows each platform result and offers "Publish now" to the manager for what is still open', async () => {
    wrap(<PublishStatus post={post} access={{ manager: true, staff: true, team: true }} />);
    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.getByText(/Instagram accepts only JPG/)).toBeTruthy();
    expect(screen.getByText('Post by hand')).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Publish now/ })).toBeTruthy();
  });
  it('team members who are not the manager cannot publish', async () => {
    wrap(<PublishStatus post={post} access={{ manager: false, staff: true, team: true }} />);
    await screen.findByText('Published');
    expect(screen.queryByRole('button', { name: /Publish now/ })).toBeNull();
  });
});
