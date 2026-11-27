import { supabase } from '@/integrations/supabase/client';

export const investmentDb = supabase as unknown as { from: (table: string) => any; rpc: (fn: string, args?: object) => any; storage: typeof supabase.storage };
export async function investmentRows<T>(query: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}
export const investmentMoney = (value: number | string | null | undefined) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const investmentDate = (value: string | null | undefined) => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const statusTone = (status: string) => ['published', 'verified', 'approved', 'deal_closed', 'confirmed', 'accepted_in_principle', 'riloyd_approved'].includes(status) ? 'success' : ['rejected', 'withdrawn', 'suspended', 'expired'].includes(status) ? 'danger' : ['rm_review', 'pending', 'submitted', 'startup_review', 'under_negotiation', 'counter_offer', 'approval_pending', 'information_required'].includes(status) ? 'warning' : 'muted';
export type InvestorProfile = {
  user_id: string; investor_code: string; full_name: string; organization: string | null; investor_type: string;
  phone: string | null; pan: string | null; registration_id: string | null; address: string | null; experience: string | null;
  industries: string[]; preferred_stages: string[]; geography: string | null; min_ticket: number; max_ticket: number;
  risk_preference: string | null; kyc_document_path: string | null; status: string; verification_note: string | null;
};
export type Opportunity = {
  id: string; startup_name: string; industry: string | null; stage: string | null; location: string | null; overview: string | null;
  funding_required: number; minimum_investment: number; maximum_investment: number; equity_min: number | null; equity_max: number | null;
  proposed_valuation: number; investment_type: string | null; verification_status: string; pitch_deck: Record<string, string>; published_at: string;
};
export type Bid = {
  id: string; deal_code: string; funding_id: string; investor_user_id: string; amount: number; equity: number; pre_money: number; post_money: number;
  investment_type: string; conditions: string | null; timeline: string | null; offer_expiry: string | null; status: string;
  shortlisted: boolean; counter_offer: Record<string, unknown> | null; identity_revealed: boolean; created_at: string; updated_at: string;
};
export type FinanceRecord = { id: string; bid_id: string; kind: string; amount: number; status: string; reference: string | null; note: string | null; created_at: string; escrow_status?: string; utr?: string | null; expected_at?: string | null; confirmed_at?: string | null };
