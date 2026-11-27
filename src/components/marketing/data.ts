import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import type { MarketingAccess } from '@/lib/marketing/rules';

type T = Database['public']['Tables'];
export type Post = T['mkt_posts']['Row'];
export type Slot = T['mkt_content_slots']['Row'];
export type MonthPlan = T['mkt_month_plans']['Row'];
export type Competitor = T['mkt_competitors']['Row'];
export type CompetitorPost = T['mkt_competitor_posts']['Row'];
export type Campaign = T['mkt_campaigns']['Row'];
export type FieldAsset = T['mkt_field_assets']['Row'];
export type Review = T['mkt_reviews']['Row'];
export type InboxItem = T['mkt_inbox']['Row'];
export type BrandAccount = T['mkt_accounts']['Row'];

export const BUCKET = 'marketing-assets';

/** What the signed-in person may do here; the database re-checks every action. */
export function useMktAccess() {
  return useQuery({ queryKey: ['mkt', 'access'], staleTime: 60_000, queryFn: async (): Promise<MarketingAccess> => {
    const [m, s, t] = await Promise.all([supabase.rpc('mkt_is_manager'), supabase.rpc('mkt_is_staff'), supabase.rpc('mkt_is_team')]);
    return { manager: Boolean(m.data), staff: Boolean(s.data), team: Boolean(t.data) };
  } });
}

export function usePeople() {
  return useQuery({ queryKey: ['mkt', 'people'], staleTime: 300_000, queryFn: async () => {
    const { data, error } = await supabase.rpc('mkt_team_people'); if (error) throw error;
    return new Map((data ?? []).map(p => [p.user_id, p]));
  } });
}

export function usePosts() {
  return useQuery({ queryKey: ['mkt', 'posts'], queryFn: async () => {
    const { data, error } = await supabase.from('mkt_posts').select('*').order('updated_at', { ascending: false }).limit(1000); if (error) throw error; return data;
  } });
}

export function useSlots(from: string, to: string) {
  return useQuery({ queryKey: ['mkt', 'slots', from, to], queryFn: async () => {
    const { data, error } = await supabase.from('mkt_content_slots').select('*').gte('slot_date', from).lte('slot_date', to).order('slot_date').order('slot_time', { nullsFirst: false }); if (error) throw error; return data;
  } });
}

export function useCampaigns() {
  return useQuery({ queryKey: ['mkt', 'campaigns'], queryFn: async () => {
    const [c, r] = await Promise.all([supabase.from('mkt_campaigns').select('*').order('created_at', { ascending: false }), supabase.rpc('mkt_campaign_report')]);
    if (c.error) throw c.error; if (r.error) throw r.error;
    const rep = new Map((r.data ?? []).map(x => [x.campaign_id, { leads: Number(x.leads), won: Number(x.won), revenue: Number(x.revenue) }]));
    return (c.data ?? []).map(x => ({ ...x, report: rep.get(x.id) ?? { leads: 0, won: 0, revenue: 0 } }));
  } });
}

export function useAccounts() {
  return useQuery({ queryKey: ['mkt', 'accounts'], queryFn: async () => { const { data, error } = await supabase.from('mkt_accounts').select('*').order('platform'); if (error) throw error; return data; } });
}

/** Short-lived private links for stored files (buckets are private). */
export function useSignedUrls(paths: string[]) {
  const key = [...paths].sort().join('|');
  return useQuery({ queryKey: ['mkt', 'signed', key], enabled: paths.length > 0, staleTime: 30 * 60_000, queryFn: async () => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600); if (error) throw error;
    return new Map<string, string>((data ?? []).flatMap(d => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as [string, string]] : [])));
  } });
}

export async function uploadFile(folder: 'posts' | 'posters', file: File): Promise<string> {
  const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return path;
}

/** IST "now" pieces for date math and inputs. */
export const nowIstLocal = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 16);
/** A datetime-local value (typed as India time) to an ISO timestamp. */
export const istLocalToIso = (v: string) => (v ? new Date(`${v}:00+05:30`).toISOString() : null);
/** An ISO timestamp to a datetime-local value in India time. */
export const isoToIstLocal = (v: string | null | undefined) => (v ? new Date(new Date(v).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16) : '');
/** India-time date (YYYY-MM-DD) of an ISO timestamp. */
export const istDay = (v: string | null | undefined) => (v ? new Date(new Date(v).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10) : '');
