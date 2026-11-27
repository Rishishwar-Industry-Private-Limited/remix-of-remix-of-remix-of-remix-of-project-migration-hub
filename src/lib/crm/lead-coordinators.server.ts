import type { SupabaseClient } from '@supabase/supabase-js';
import { coordinatorFromForm, type LeadCoordinator } from './workload-columns';

type Lead = { id: string; source: string; source_id: string | null; referral_code: string | null };

/**
 * Coordinator name + number for leads the caller can already see (RLS-filtered list passed in).
 * The education form's own coordinator wins; otherwise the referral code is looked up across
 * employees, coordinators, partner institutes and volunteers. Uses the service client, display fields only.
 */
export async function leadCoordinators(db: SupabaseClient, leads: Lead[]): Promise<Record<string, LeadCoordinator>> {
  const out: Record<string, LeadCoordinator> = {};
  const uuid = /^[0-9a-f-]{36}$/i;
  const eduIds = [...new Set(leads.filter(l => l.source === 'education' && l.source_id && uuid.test(l.source_id)).map(l => l.source_id!))];
  const fromForm = new Map<string, LeadCoordinator>();
  for (let i = 0; i < eduIds.length; i += 150) {
    const { data } = await db.from('education_support_registrations').select('id,coordinator,coordinator_code').in('id', eduIds.slice(i, i + 150));
    for (const r of (data ?? []) as { id: string; coordinator: unknown; coordinator_code: string | null }[]) {
      const c = coordinatorFromForm(r.coordinator);
      if (c) fromForm.set(r.id, c);
    }
  }
  const codes = [...new Set(leads.map(l => (l.referral_code ?? '').trim().toUpperCase()).filter(c => /^[A-Z0-9-]{2,40}$/.test(c)))];
  const byCode = new Map<string, LeadCoordinator>();
  if (codes.length) {
    const [named, staff, emp, coord, inst, vols] = await Promise.all([
      db.from('referral_named_links').select('code,owner_id').eq('active', true).in('code', codes),
      db.from('education_staff_access').select('user_id,referral_code').eq('active', true).in('referral_code', codes),
      db.from('crm_employee_profiles').select('user_id,employee_code,full_name,phone').in('employee_code', codes),
      db.from('coordinators').select('referral_code,full_name,phone').eq('active', true).in('referral_code', codes),
      db.from('hr_institutes').select('partner_code,name,phone').eq('active', true).in('partner_code', codes),
      db.from('volunteers').select('referral_code,full_name,mobile').eq('status', 'active').in('referral_code', codes),
    ]);
    const staffRows = (staff.data ?? []) as { user_id: string; referral_code: string }[];
    const namedRows = (named.data ?? []) as { code: string; owner_id: string }[];
    const staffIds = [...staffRows.map(s => s.user_id), ...namedRows.map(n => n.owner_id)];
    const staffProfiles = staffIds.length ? ((await db.from('crm_employee_profiles').select('user_id,full_name,phone').in('user_id', staffIds)).data ?? []) as { user_id: string; full_name: string; phone: string }[] : [];
    const put = (code: string | null | undefined, name: string | null | undefined, phone: string | null | undefined) => {
      const k = (code ?? '').toUpperCase(); if (k && name && !byCode.has(k)) byCode.set(k, { name, phone: phone ?? '' });
    };
    // Named links first: the link's creator is the coordinator.
    for (const n of namedRows) { const p = staffProfiles.find(x => x.user_id === n.owner_id); put(n.code, p?.full_name, p?.phone); }
    for (const s of staffRows) { const p = staffProfiles.find(x => x.user_id === s.user_id); put(s.referral_code, p?.full_name, p?.phone); }
    for (const e of (emp.data ?? []) as { employee_code: string; full_name: string; phone: string }[]) put(e.employee_code, e.full_name, e.phone);
    for (const c of (coord.data ?? []) as { referral_code: string; full_name: string; phone: string }[]) put(c.referral_code, c.full_name, c.phone);
    for (const i of (inst.data ?? []) as { partner_code: string; name: string; phone: string }[]) put(i.partner_code, i.name, i.phone);
    for (const v of (vols.data ?? []) as { referral_code: string; full_name: string; mobile: string }[]) put(v.referral_code, v.full_name, v.mobile);
  }
  for (const l of leads) {
    const c = (l.source_id && fromForm.get(l.source_id)) || byCode.get((l.referral_code ?? '').trim().toUpperCase());
    if (c) out[l.id] = c;
  }
  return out;
}
