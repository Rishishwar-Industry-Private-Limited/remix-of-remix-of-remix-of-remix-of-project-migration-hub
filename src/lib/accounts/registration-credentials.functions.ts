import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { generateTemporaryPassword, type LoginPurpose } from './logins';
import { signupTypeInfo, type SignupType } from '@/lib/auth/signup-types';
import { resolveVentureCategory } from '@/lib/ventures/rules';

const inputSchema = z.object({
  requestId: z.string().uuid().optional(),
  sourceTable: z.enum(['registration_applications', 'contact_submissions']).optional(),
  sourceId: z.string().uuid().optional(),
}).refine(v => Boolean(v.requestId || (v.sourceTable && v.sourceId)), {
  message: 'Select a registration request first.',
});

function purposeFor(userType: string): LoginPurpose {
  if (userType === 'volunteer') return 'volunteer';
  if (userType === 'institute') return 'institute';
  return 'user';
}

function detailStr(details: unknown, ...keys: string[]): string {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const rec = details as Record<string, unknown>;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function detailList(details: unknown, key: string): string[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const v = (details as Record<string, unknown>)[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
}

/** Generates a verified User ID (email) + temporary password for an approved registration and links their portal record. */
export const generateRegistrationCredentials = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => inputSchema.parse(v))
  .handler(async ({ context, data }) => {
    const ctx = context as unknown as { supabase: SupabaseClient; userId: string };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const admin = supabaseAdmin as unknown as SupabaseClient;
    const { ensureLogin } = await import('./logins.server');

    let reqId = data.requestId ?? null;
    if (!reqId && data.sourceTable && data.sourceId) {
      const { data: existing } = await admin.from('account_signup_requests')
        .select('id').eq('source_table', data.sourceTable).eq('source_id', data.sourceId).maybeSingle();
      if (existing?.id) {
        reqId = existing.id as string;
      } else {
        const { data: isAdmin } = await ctx.supabase.rpc('has_role', { _user_id: ctx.userId, _role: 'admin' });
        if (isAdmin !== true) throw new Error('Only the relevant person or Administrator can generate login credentials.');
        if (data.sourceTable === 'registration_applications') {
          const { data: app } = await admin.from('registration_applications')
            .select('id,category,full_name,email,phone,coordinator_code,application_code,status').eq('id', data.sourceId).single();
          if (!app) throw new Error('Registration application not found.');
          if (app.status !== 'approved') throw new Error('Approve this registration first before generating ID and password.');
          if (!['startup', 'business', 'mentor', 'investor'].includes(String(app.category))) throw new Error('Credentials are generated for Startup, Business, Mentor, Investor or Volunteer registrations.');
          const { data: created, error: insErr } = await admin.from('account_signup_requests').insert({
            user_id: null, email: String(app.email).trim().toLowerCase(), user_type: app.category,
            full_name: String(app.full_name ?? '').slice(0, 120), phone: app.phone ? String(app.phone).slice(0, 20) : null,
            referral_code: app.coordinator_code ? String(app.coordinator_code).toUpperCase().slice(0, 40) : null,
            source_table: 'registration_applications', source_id: app.id, application_code: app.application_code || null,
            staff_status: 'not_needed', admin_status: 'approved', admin_decided_by: ctx.userId, admin_decided_at: new Date().toISOString(),
          }).select('id').single();
          if (insErr || !created) throw new Error('Could not prepare the approval record.');
          reqId = created.id as string;
        } else {
          const { data: sub } = await admin.from('contact_submissions')
            .select('id,name,email,phone,coordinator_code,ack_number,status,enquiry_kind').eq('id', data.sourceId).single();
          if (!sub || sub.enquiry_kind !== 'volunteer') throw new Error('Volunteer registration not found.');
          if (sub.status !== 'approved') throw new Error('Approve this volunteer registration first before generating ID and password.');
          const { data: created, error: insErr } = await admin.from('account_signup_requests').insert({
            user_id: null, email: String(sub.email).trim().toLowerCase(), user_type: 'volunteer',
            full_name: String(sub.name ?? '').slice(0, 120), phone: sub.phone ? String(sub.phone).slice(0, 20) : null,
            referral_code: sub.coordinator_code ? String(sub.coordinator_code).toUpperCase().slice(0, 40) : null,
            source_table: 'contact_submissions', source_id: sub.id, application_code: sub.ack_number || null,
            target_department: 'hr', staff_status: 'not_needed', admin_status: 'approved', admin_decided_by: ctx.userId, admin_decided_at: new Date().toISOString(),
          }).select('id').single();
          if (insErr || !created) throw new Error('Could not prepare the approval record.');
          reqId = created.id as string;
        }
      }
    }

    if (!reqId) throw new Error('Registration request not found.');
    const { data: allowed, error: permErr } = await ctx.supabase.rpc('can_manage_registration_request', { _req_id: reqId });
    if (permErr || allowed !== true) throw new Error('Only the relevant person or Administrator can generate login credentials.');

    const { data: req, error: reqErr } = await admin.from('account_signup_requests')
      .select('id,user_id,email,user_type,full_name,phone,mapped_staff_id,staff_status,admin_status,source_table,source_id,credentials_generated_at')
      .eq('id', reqId).single();
    if (reqErr || !req) throw new Error('Registration request not found.');
    if (req.admin_status !== 'approved') throw new Error('Approve the registration first before generating ID and password.');
    const email = String(req.email ?? '').trim().toLowerCase();
    if (!email) throw new Error('This registration has no email address.');

    const password = generateTemporaryPassword();
    const fullName = String(req.full_name ?? '').trim() || email.split('@')[0] || 'RILOYD User';
    const login = await ensureLogin(admin, {
      email, fullName, setup: { verify: true, password }, actorId: ctx.userId, purpose: purposeFor(String(req.user_type)),
    });

    let details: unknown = null;
    if (req.source_table === 'registration_applications' && req.source_id) {
      const { data: app } = await admin.from('registration_applications').select('details').eq('id', req.source_id).maybeSingle();
      details = app?.details ?? null;
    }

    const userType = String(req.user_type) as SignupType;
    const ownerStaffId = (req.mapped_staff_id as string | null) ?? ctx.userId;

    if (userType === 'volunteer') {
      const { data: existingVol } = await admin.from('volunteers').select('id,user_id').ilike('email', email).maybeSingle();
      let volId = existingVol?.id as string | undefined;
      if (!volId) {
        const { data: insertedVol, error: volErr } = await admin.from('volunteers').insert({
          employee_id: ownerStaffId, full_name: fullName, mobile: String(req.phone ?? '0000000000'), email, status: 'active',
        }).select('id').single();
        if (volErr || !insertedVol) throw new Error('Login created, but the volunteer profile could not be set up.');
        volId = insertedVol.id as string;
      }
      await admin.rpc('link_generated_volunteer', { _volunteer_id: volId, _user_id: login.userId });
    } else if (userType === 'mentor') {
      const { data: existingMentor } = await admin.from('mentor_profiles').select('user_id').eq('user_id', login.userId).maybeSingle();
      if (!existingMentor) {
        const headline = [detailStr(details, 'designation'), detailStr(details, 'organization')].filter(Boolean).join(', ') || null;
        await admin.from('mentor_profiles').insert({
          user_id: login.userId, full_name: fullName, headline, bio: detailStr(details, 'mentorAreas', 'motivation') || null,
          linkedin_url: detailStr(details, 'linkedin') || null, expertise: detailList(details, 'expertise'),
          city: detailStr(details, 'location', 'city') || null, status: 'verified', rm_user_id: (req.mapped_staff_id as string | null) ?? null,
        });
      }
    } else if (userType === 'investor') {
      const { data: existingInv } = await admin.from('inv_investors').select('user_id').eq('user_id', login.userId).maybeSingle();
      if (!existingInv) {
        await admin.from('inv_investors').insert({
          user_id: login.userId, full_name: fullName, phone: req.phone ? String(req.phone) : null,
          investor_type: detailStr(details, 'investorType') || 'Individual Investor',
          geography: detailStr(details, 'geography', 'location') || null,
          industries: detailList(details, 'interests'),
          preferred_stages: detailStr(details, 'stagePreference') ? [detailStr(details, 'stagePreference')] : [],
          status: 'verified',
        });
      }
    } else if (userType === 'startup' || userType === 'business') {
      const { data: existingClient } = await admin.from('venture_clients').select('id').eq('owner_user_id', login.userId).maybeSingle();
      if (!existingClient) {
        const companyName = detailStr(details, 'startupName', 'businessName') || fullName;
        const category = resolveVentureCategory(userType, userType === 'startup' ? detailStr(details, 'startupStage') : detailStr(details, 'businessType'));
        await admin.from('venture_clients').insert({
          owner_user_id: login.userId, name: companyName, founder_name: fullName, email,
          phone: String(req.phone ?? ''), kind: userType, category, sector: detailStr(details, 'industry'),
          city: detailStr(details, 'location', 'headquarter', 'city'), website: detailStr(details, 'website'),
          pitch: detailStr(details, 'product', 'products'), assigned_bde: (req.mapped_staff_id as string | null) ?? null, status: 'active',
        });
      }
    }

    const now = new Date().toISOString();
    const { error: updErr } = await admin.from('account_signup_requests').update({
      user_id: login.userId, credentials_generated_at: now, credentials_generated_by: ctx.userId, updated_at: now,
    }).eq('id', reqId);
    if (updErr) throw new Error('Credentials were generated, but the request record could not be updated.');

    const portalPath = signupTypeInfo[userType]?.portal ?? '/login';
    return { userId: email, password, portalPath, fullName, userType, created: login.created };
  });