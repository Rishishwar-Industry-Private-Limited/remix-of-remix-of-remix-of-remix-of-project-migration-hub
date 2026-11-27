import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { leadSchema,memberSchema,taskSchema,ticketSchema,targetSchema,stages } from './crm/rules';
import { incentivePlanSchema, type UnassignedPayment } from './crm/incentives';
import { isManagerRole } from './crm/hierarchy';
import { newEmployeeSalaryProblem } from './crm/salary-target';
import { canMoveToStage, leadPaymentStates, type PayEntry, type PayState } from './crm/lead-payment';
import type { LeadTransaction } from './crm/transaction-details';

export const getCrm = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  setResponseHeader('Cache-Control','no-store');
  const {data:role,error}=await context.supabase.rpc('crm_role');
  if(error||!role) throw new Error('Your account needs active CRM access. Ask your administrator.');
  // 7-day claim window: unclaimed leads older than that become Admin's Website leads (idempotent).
  await context.supabase.rpc('crm_expire_unclaimed_leads').then(()=>null,()=>null);
  const results=await Promise.all([
    context.supabase.from('crm_memberships').select('*'),
    context.supabase.from('crm_employee_profiles').select('*'),
    context.supabase.from('crm_customers').select('*').order('created_at',{ascending:false}).limit(1000),
    context.supabase.from('crm_leads').select('*').order('created_at',{ascending:false}).limit(1000),
    context.supabase.from('crm_tasks').select('*').order('due_date').limit(1000),
    context.supabase.from('crm_tickets').select('*').order('created_at',{ascending:false}).limit(1000),
  ]);
  const [members,profiles,customers,leads,tasks,tickets]=results;
  // Targets are automatic: make sure every sales person with a salary has this month's target row (idempotent).
  await context.supabase.rpc('crm_ensure_month_targets',{}).then(()=>null,()=>null);
  const since=new Date(Date.now()-400*864e5).toISOString().slice(0,10);
  const [activities,targets,collections,plans]=await Promise.all([context.supabase.from('crm_activities').select('*').order('created_at',{ascending:false}).limit(1000),context.supabase.from('crm_targets').select('*').order('month',{ascending:false}).limit(1000),
    context.supabase.from('crm_collections').select('*').gte('collected_on',since).order('created_at',{ascending:false}).limit(3000),context.supabase.from('crm_incentive_plans').select('*')]);
  if(results.some(r=>r.error)||activities.error||targets.error) throw new Error('CRM records could not be loaded.');
  const ist=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  const [reports,coaching,assignments,documents,attendance,refunds]=await Promise.all([
    context.supabase.from('crm_daily_reports').select('*').gte('report_date',new Date(Date.now()-62*864e5).toISOString().slice(0,10)).order('report_date',{ascending:false}).limit(2000),
    context.supabase.from('crm_coaching_notes').select('*').order('session_date',{ascending:false}).limit(500),
    context.supabase.from('crm_lead_assignments').select('*').order('created_at',{ascending:false}).limit(500),
    context.supabase.from('crm_documents').select('*').order('created_at',{ascending:false}).limit(1000),
    context.supabase.from('attendance_records').select('user_id,day,status,check_in,check_out').gte('day',ist.slice(0,8)+'01').limit(3000),
    context.supabase.from('requests').select('id,code,title,status,amount,details,created_at,applicant_id,resolution').eq('type','customer_refund').order('created_at',{ascending:false}).limit(300),
  ]);
  // Pay rules from database/update-2026-11-17-sales-pay-volunteer-rewards.sql. That file is applied by the
  // owner to their own database, so these may not exist yet: an untyped client is used (the generated types
  // do not know them) and any failure is reported as "not set up" (null) instead of breaking the workspace.
  const db = context.supabase as unknown as SupabaseClient;
  const [payRow, volRev, wage] = await Promise.all([
    db.from('crm_pay_settings').select('collection_attendance,min_daily_collection,work_start,zero_cutoff,nudge_every_minutes').eq('id', true).maybeSingle(),
    db.rpc('crm_volunteer_revenue', { _since: since }),
    db.rpc('crm_my_daily_wage'),
  ]);
  // Sales hierarchy extras from database/update-2026-11-18-sales-hierarchy.sql (null = not set up yet).
  const [handoffs, teamVols, salaryRules, targetRows] = await Promise.all([
    db.from('crm_support_handoffs').select('lead_id,ticket_code,forwarded_by,note,created_at').limit(2000),
    db.rpc('crm_team_volunteers'),
    // Sales salary-based target rules (admin-only to change) and each visible sales person's company target.
    context.supabase.from('crm_salary_rules').select('*').eq('id', true).maybeSingle(),
    context.supabase.rpc('crm_sales_target_rows'),
  ]);
  // Senior → junior target transfers (this month and later) and day-by-day team attendance for seniors.
  const [transferRows, teamAttendance] = await Promise.all([
    context.supabase.from('crm_target_transfers').select('*').is('cancelled_at',null).gte('month',ist.slice(0,8)+'01').order('created_at',{ascending:false}).limit(1000),
    context.supabase.rpc('crm_team_attendance',{}),
  ]);
  // Admin only: verified form payments on leads with no employee yet, for the company total.
  // Read with the service client after the admin check; once the lead is assigned the payment becomes that employee's collection.
  let unassignedPayments:UnassignedPayment[]=[];
  if(role==='admin'){
    const {data:isAdmin}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
    if(isAdmin){
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
      const r=await (supabaseAdmin as unknown as SupabaseClient).rpc('crm_unassigned_verified_payments');
      if(!r.error) unassignedPayments=((r.data??[]) as UnassignedPayment[]);
    }
  }
  // Coordinator name + number for the leads this caller can already see (form coordinator first, else referral code).
  // Display fields only; a lookup failure just leaves the coordinator columns empty.
  let coordinators:Record<string,{name:string;phone:string}>={};
  try{
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const {leadCoordinators}=await import('./crm/lead-coordinators.server');
    coordinators=await leadCoordinators(supabaseAdmin as unknown as SupabaseClient,(leads?.data??[]).map(l=>({id:l.id,source:l.source,source_id:l.source_id,referral_code:l.referral_code})));
  }catch(e){console.error('Lead coordinator lookup failed',e);}
  // Form payments on visible leads: payment state per lead (Won only when verified) and payments still waiting for Accounts.
  // Read with the service client only for leads this caller already sees; a failure leaves the extra figures empty.
  const formTransactions: LeadTransaction[] = [];
  const leadPay:Record<string,PayState>={};let pendingFormPayments:{lead_id:string;owner_id:string|null;amount:number;collected_on:string;reference:string}[]=[];
  try{
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const db2=supabaseAdmin as unknown as SupabaseClient;
    const visible=(leads?.data??[]) as {id:string;owner_id:string|null;source:string;source_id:string|null}[];
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const edu=visible.filter(l=>l.source==='education'&&l.source_id&&uuid.test(l.source_id));
    const prog=visible.filter(l=>l.source!=='education'&&l.source_id&&uuid.test(l.source_id));
    const entries:PayEntry[]=(collections.data??[]).map(c=>({lead_id:c.lead_id??'',status:c.status})).filter(e=>e.lead_id);
    const day=(t:string|null)=>t?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(t)):ist;
    for(let i=0;i<edu.length;i+=150){const part=edu.slice(i,i+150);const {data:rows}=await db2.from('education_support_registrations').select('id,payment_status,payment_reference,registration_fee,payment_reference_at,created_at,payment_bank_reference,student_name').in('id',part.flatMap(l=>l.source_id?[l.source_id]:[]));
      for(const r of (rows??[]) as {id:string;payment_status:string;payment_reference:string|null;registration_fee:number|null;payment_reference_at:string|null;created_at:string;payment_bank_reference:string|null;student_name:string}[]){for(const l of part.filter(l=>l.source_id===r.id)){entries.push({lead_id:l.id,status:r.payment_status,reference:r.payment_reference});
        if(r.payment_status==='paid'||(r.payment_reference??r.payment_bank_reference??'').trim())formTransactions.push({id:`education-${r.id}`,lead_id:l.id,owner_id:l.owner_id,amount:Number(r.registration_fee??0),collected_on:day(r.payment_reference_at??r.created_at),reference:r.payment_reference,bank_reference:r.payment_bank_reference,payer_name:r.student_name,mode:'gateway',status:r.payment_status==='paid'?'verified':r.payment_status==='failed'?'rejected':'unverified',verified_at:null,verify_note:''});
        if(r.payment_status!=='paid'&&r.payment_status!=='failed'&&(r.payment_reference??'').trim())pendingFormPayments.push({lead_id:l.id,owner_id:l.owner_id,amount:Number(r.registration_fee??0),collected_on:day(r.payment_reference_at??r.created_at),reference:r.payment_reference??''});}}}
    for(let i=0;i<prog.length;i+=150){const part=prog.slice(i,i+150);const {data:rows}=await db2.from('programme_payments').select('id,application_id,status,provider_reference,bank_reference,payer_name,amount_paise,created_at,paid_at').in('application_id',part.flatMap(l=>l.source_id?[l.source_id]:[]));
      for(const r of (rows??[]) as {id:string;application_id:string;status:string;provider_reference:string|null;bank_reference:string|null;payer_name:string;amount_paise:number;created_at:string;paid_at:string|null}[]){for(const l of part.filter(l=>l.source_id===r.application_id)){entries.push({lead_id:l.id,status:r.status,reference:r.provider_reference});
        if(r.status==='paid'||(r.provider_reference??r.bank_reference??'').trim())formTransactions.push({id:`programme-${r.id}`,lead_id:l.id,owner_id:l.owner_id,amount:r.amount_paise/100,collected_on:day(r.paid_at??r.created_at),reference:r.provider_reference,bank_reference:r.bank_reference,payer_name:r.payer_name,mode:'gateway',status:r.status==='paid'?'verified':r.status==='failed'?'rejected':'unverified',verified_at:r.paid_at,verify_note:''});
        if(r.status==='reference_submitted'&&(r.provider_reference??'').trim())pendingFormPayments.push({lead_id:l.id,owner_id:l.owner_id,amount:Math.round(r.amount_paise)/100,collected_on:day(r.created_at),reference:r.provider_reference??''});}}}
    // A sales collection already recorded for the same lead covers its form payment; do not count it twice.
    const withCollection=new Set((collections.data??[]).filter(c=>c.status!=='rejected').map(c=>c.lead_id));
    pendingFormPayments=pendingFormPayments.filter(p=>!withCollection.has(p.lead_id));
    Object.assign(leadPay,leadPaymentStates(entries));
  }catch(e){console.error('Lead payment lookup failed',e);}
  return {role,userId:context.userId,today:ist,unassignedPayments,coordinators,leadPay,pendingFormPayments,formTransactions,members:members?.data??[],profiles:profiles?.data??[],customers:customers?.data??[],leads:leads?.data??[],tasks:tasks?.data??[],tickets:tickets?.data??[],activities:activities.data??[],targets:targets.data??[],collections:collections.data??[],plans:plans.data??[],
    reports:reports.data??[],coaching:coaching.data??[],assignments:assignments.data??[],documents:documents.data??[],attendance:attendance.data??[],refunds:refunds.data??[],
    paySettings:payRow.error?null:(payRow.data??null),volunteerRevenue:volRev.error?null:(volRev.data??[]),dailyWage:wage.error?null:(wage.data??null),
    handoffs:handoffs.error?null:((handoffs.data??[]) as {lead_id:string;ticket_code:string;forwarded_by:string;note:string;created_at:string}[]),
    salaryRules:salaryRules.error?null:(salaryRules.data??null),targetTransfers:transferRows.error?[]:(transferRows.data??[]).map(t=>({...t,amount:Number(t.amount)})),teamAttendance:teamAttendance.error?[]:(teamAttendance.data??[]),targetRows:targetRows.error?[]:(targetRows.data??[]).map(r=>({user_id:r.user_id,role:r.role,company_target:Number(r.company_target??0),daily_salary:r.daily_salary===null?null:Number(r.daily_salary)})),
    teamVolunteers:teamVols.error?null:((teamVols.data??[]) as {id:string;volunteer_code:string;full_name:string;mobile:string;district:string;state:string;status:string;kyc_status:string;employee_id:string;created_at:string}[])};
});
export const createCrmLead=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>leadSchema.parse(v)).handler(async({context,data})=>{
  const {data:role}=await context.supabase.rpc('crm_role'); if(!role||role==='support') throw new Error('Sales access required.');
  const {data:row,error}=await context.supabase.rpc('crm_create_lead',{_input:data});
  if(error) throw new Error('Lead could not be created. Check the assigned employee.'); return row;
});
export const moveCrmLead=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),stage:z.enum(stages)}).parse(v)).handler(async({context,data})=>{
  // Won only after a verified payment (collection or form payment). The database trigger enforces the same rule.
  if(data.stage==='won'){
    const {data:lead}=await context.supabase.from('crm_leads').select('id,source,source_id').eq('id',data.id).maybeSingle();
    if(!lead) throw new Error('Stage change denied or could not be saved.');
    const {data:cols}=await context.supabase.from('crm_collections').select('lead_id,status,reference').eq('lead_id',data.id);
    const entries:PayEntry[]=(cols??[]).map(c=>({lead_id:data.id,status:c.status,reference:c.reference}));
    if(lead.source_id){
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
      const db=supabaseAdmin as unknown as SupabaseClient;
      if(lead.source==='education'){const {data:e}=await db.from('education_support_registrations').select('payment_status,payment_reference').eq('id',lead.source_id).maybeSingle();if(e)entries.push({lead_id:data.id,status:String(e.payment_status),reference:e.payment_reference as string|null});}
      else{const {data:p}=await db.from('programme_payments').select('status,provider_reference').eq('application_id',lead.source_id);for(const r of (p??[]) as {status:string;provider_reference:string|null}[])entries.push({lead_id:data.id,status:r.status,reference:r.provider_reference});}
    }
    const check=canMoveToStage('won',leadPaymentStates(entries)[data.id]??'none');
    if(!check.ok) throw new Error(check.reason);
  }
  const {data:row,error}=await context.supabase.from('crm_leads').update({stage:data.stage}).eq('id',data.id).select('id').single();
  if(error||!row) throw new Error(error?.message?.match(/payment|transaction/i)?error.message:'Stage change denied or could not be saved.'); return {ok:true};
});
export const saveCrmMember=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>memberSchema.parse(v)).handler(async({context,data})=>{
  const {data:admin}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}); if(!admin) throw new Error('Admin access required.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  // Admin creates the login when it does not exist yet (optional temporary password, email verified by the admin).
  const {ensureLogin}=await import('./accounts/logins.server');
  const login=await ensureLogin(supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient,{email:data.email,fullName:data.fullName,setup:data.setup??{verify:true},actorId:context.userId,purpose:'crm'});
  if(!login.verified) throw new Error('The email is not verified yet. Tick "Mark email as verified" and save again.');
  const userId=login.userId; const {setup:_s,monthlySalary,...input}=data; void _s;
  // Salary is entered with the employee; the daily salary (monthly ÷ working days) is worked out from it everywhere.
  const {data:pay}=await supabaseAdmin.from('hr_salary_structures').select('monthly_gross,hra,allowances').eq('user_id',userId).maybeSingle();
  const salaryProblem=newEmployeeSalaryProblem(data.role,monthlySalary,Number(pay?.monthly_gross??0)>0); if(salaryProblem) throw new Error(salaryProblem);
  const {error}=await context.supabase.rpc('crm_onboard_member',{_user_id:userId,_input:input}); if(error) throw new Error('Employee could not be saved. Check employee code and manager.');
  if(monthlySalary&&monthlySalary>0){
    const extra=Number(pay?.hra??0)+Number(pay?.allowances??0);
    const row=pay?{monthly_gross:monthlySalary,basic:Math.max(0,monthlySalary-extra),...(monthlySalary<extra?{hra:0,allowances:0}:{}),updated_by:context.userId,updated_at:new Date().toISOString()}
      :{user_id:userId,monthly_gross:monthlySalary,basic:monthlySalary,hra:0,allowances:0,deductions:0,effective_from:data.joiningDate,note:'Set while adding the employee',updated_by:context.userId};
    const {error:payErr}=pay?await supabaseAdmin.from('hr_salary_structures').update(row).eq('user_id',userId):await supabaseAdmin.from('hr_salary_structures').insert(row as {user_id:string;monthly_gross:number;basic:number;effective_from:string});
    if(payErr) throw new Error('Employee saved, but the salary could not be saved. Set it in HR → Salary.');
  }
  // New BDE/BDM also get BDE/BDM referrals by default, with their employee code as referral code (shown inside the CRM).
  if((data.role==='BDE'||data.role==='BDM')&&data.active){
    const {data:staff}=await supabaseAdmin.from('education_staff_access').select('user_id').eq('user_id',userId).maybeSingle();
    const {data:prof}=await supabaseAdmin.from('crm_employee_profiles').select('employee_code').eq('user_id',userId).maybeSingle();
    const code=(data.employeeCode.trim()||prof?.employee_code||'').trim().toUpperCase().replace(/[^A-Z0-9-]/g,'');
    if(!staff&&code.length>=3){
      const {data:mgr}=data.managerId?await supabaseAdmin.from('education_staff_access').select('user_id').eq('user_id',data.managerId).eq('designation','BDM').eq('active',true).maybeSingle():{data:null};
      const {error:sErr}=await supabaseAdmin.from('education_staff_access').insert({user_id:userId,designation:data.role,referral_code:code,manager_id:data.role==='BDE'&&mgr?data.managerId!:null,active:true});
      if(sErr) console.error('education_staff_access from CRM member',sErr.code,sErr.message);
    }
  }
  return {ok:true};
});
const actionSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('task'),data:taskSchema}),
 z.object({kind:z.literal('task_status'),data:z.object({id:z.string().uuid(),status:z.enum(['open','done'])})}),
 z.object({kind:z.literal('ticket'),data:ticketSchema}),
 z.object({kind:z.literal('ticket_status'),data:z.object({id:z.string().uuid(),status:z.enum(['open','in_progress','resolved'])})}),
 z.object({kind:z.literal('target'),data:targetSchema}),
 z.object({kind:z.literal('activity'),data:z.object({leadId:z.string().uuid().optional(),ticketId:z.string().uuid().optional(),kind:z.enum(['note','call','email','meeting']),body:z.string().trim().min(1).max(3000)}).refine(v=>Boolean(v.leadId)!==Boolean(v.ticketId),'Select one lead or ticket')}),
]);
export const crmAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>actionSchema.parse(v)).handler(async({context,data:action})=>{
 let error;
 if(action.kind==='task'){const d=action.data;({error}=await context.supabase.from('crm_tasks').insert({title:d.title,owner_id:d.ownerId,due_date:d.dueDate,priority:d.priority}));}
 else if(action.kind==='task_status'){({error}=await context.supabase.from('crm_tasks').update({status:action.data.status}).eq('id',action.data.id).select('id').single());}
 else if(action.kind==='ticket'){const d=action.data;({error}=await context.supabase.from('crm_tickets').insert({customer_id:d.customerId,owner_id:d.ownerId,subject:d.subject,description:d.description,priority:d.priority}));}
 else if(action.kind==='ticket_status'){({error}=await context.supabase.from('crm_tickets').update({status:action.data.status}).eq('id',action.data.id).select('id').single());}
 else if(action.kind==='target'){const d=action.data;const r=await context.supabase.rpc('target_set',{_owner:d.ownerId,_month:d.month.slice(0,7)+'-01',_revenue:d.revenue,_wins:d.wins,_calls:d.calls,_reason:d.reason});if(r.error)throw new Error(r.error.message||'Target could not be saved.');}
 else {const d=action.data;const result=d.leadId?await context.supabase.from('crm_leads').select('owner_id').eq('id',d.leadId).single():await context.supabase.from('crm_tickets').select('owner_id').eq('id',d.ticketId??'').single();if(!result.data)throw new Error('Record access denied.');({error}=await context.supabase.from('crm_activities').insert({owner_id:result.data.owner_id??context.userId,actor_id:context.userId,lead_id:d.leadId??null,ticket_id:d.ticketId??null,kind:d.kind,body:d.body}));}
 if(error)throw new Error('Change denied or could not be saved.');return {ok:true};
});
export const crmCustomerLookup=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({reference:z.string().trim().min(6).max(60)}).parse(v)).handler(async({context,data})=>{
 const {data:role}=await context.supabase.rpc('crm_role');if(!role)throw new Error('Active CRM access required.');
 const {data:rows,error}=await context.supabase.rpc('crm_customer_lookup',{_reference:data.reference}); if(error)throw new Error('Customer lookup unavailable.'); return rows;
});
export const deleteCrmLead=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({leadId:z.string().uuid(),reason:z.string().trim().max(500).default('')}).parse(v)).handler(async({context,data})=>{
 const {data:admin}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!admin)throw new Error('Only an admin can delete leads.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {error}=await (supabaseAdmin as unknown as SupabaseClient).rpc('crm_admin_delete_lead',{_lead:data.leadId,_actor:context.userId,_reason:data.reason});
 if(error)throw new Error(/not found/i.test(error.message)?'This lead was already deleted.':'Lead could not be deleted.');return {ok:true};
});
export const assignCrmLead=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({leadId:z.string().uuid(),ownerId:z.string().uuid().nullable()}).parse(v)).handler(async({context,data})=>{
 const {data:role}=await context.supabase.rpc('crm_role');if(!isManagerRole(String(role??'')))throw new Error('Only an admin or a manager can reassign leads.');
 const {error}=await context.supabase.rpc('crm_assign_lead',{_lead:data.leadId,_owner:data.ownerId as string});if(error)throw new Error('Lead could not be reassigned. Check that the employee is active and in your team.');return {ok:true};
});

// Acknowledgement details for one Education Support lead. Lead visibility is checked with the caller's own access first;
// only then are the PDF fields (no contact, bank or Aadhaar data) read from the registration.
export const crmAcknowledgement=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({leadId:z.string().uuid()}).parse(v)).handler(async({context,data})=>{
 setResponseHeader('Cache-Control','no-store');
 const {data:role}=await context.supabase.rpc('crm_role');if(!role)throw new Error('Active CRM access required.');
 const {data:lead}=await context.supabase.from('crm_leads').select('source,source_id').eq('id',data.leadId).maybeSingle();
 if(!lead)throw new Error('Lead access denied.');
 if(lead.source!=='education'||!lead.source_id)throw new Error('This lead has no scholarship acknowledgement.');
 const {ackSourceColumns,ackDataFromRow}=await import('./education-support/acknowledgement');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:row,error}=await supabaseAdmin.from('education_support_registrations').select(ackSourceColumns).eq('id',lead.source_id).maybeSingle();
 if(error||!row)throw new Error('Registration could not be found.');
 const r=row as unknown as import('./education-support/acknowledgement').AckSourceRow;
 if(!/^\d{15}$/.test(r.ack_number))throw new Error('Acknowledgement number is issued after the payment ID.');
 return ackDataFromRow(r);
});

const paySettingsSchema=z.object({collection_attendance:z.boolean(),min_daily_collection:z.number().int().min(1).max(1000000),work_start:z.string().regex(/^\d{2}:\d{2}$/),zero_cutoff:z.string().regex(/^\d{2}:\d{2}$/),nudge_every_minutes:z.number().int().min(5).max(120)});
/** Admin-only pay rules (collection-linked attendance, daily-wage cut-off times). The database re-checks the caller. */
export const savePaySettings=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>paySettingsSchema.parse(v)).handler(async({context,data})=>{
 const {data:admin}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}); if(!admin) throw new Error('Admin access required.');
 const db=context.supabase as unknown as SupabaseClient;
 const {error}=await db.from('crm_pay_settings').update(data).eq('id',true);
 if(error) throw new Error(/does not exist|Could not find the table/i.test(error.message)?'Pay settings are not set up in the database yet. Run database/update-2026-11-17-sales-pay-volunteer-rewards.sql once.':'Pay settings could not be saved.');
 return {ok:true};
});

const collectionSchema=z.object({leadId:z.string().uuid().nullable(),ownerId:z.string().uuid().nullable(),amount:z.number().positive().max(1e8),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),mode:z.enum(['upi','bank_transfer','cash','cheque','card','gateway','other']),reference:z.string().trim().max(80),bankReference:z.string().trim().max(80).optional().default(''),payer:z.string().trim().max(120),note:z.string().trim().max(500)}).refine(v=>v.mode==='cash'||v.reference!==''||v.bankReference!=='',{message:'Enter the transaction ID or the bank reference / UTR number.',path:['reference']});
/** Records money received from a customer as Unverified; Accounts/Finance (or an admin) verifies it. */
export const recordCrmCollection=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>collectionSchema.parse(v)).handler(async({context,data})=>{
 const {data:code,error}=await context.supabase.rpc('crm_record_collection',{_lead:data.leadId as string,_owner:data.ownerId as string,_amount:data.amount,_date:data.date,_mode:data.mode,_reference:data.reference,_bank_reference:data.bankReference,_payer:data.payer,_note:data.note});
 if(error) throw new Error(error.message||'Collection could not be saved.'); return {code};
});
export const verifyCrmCollection=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),approve:z.boolean(),note:z.string().trim().max(300)}).parse(v)).handler(async({context,data})=>{
 const {data:result,error}=await context.supabase.rpc('crm_verify_collection',{_id:data.id,_approve:data.approve,_note:data.note});
 if(error) throw new Error(error.message||'Collection could not be updated.'); return {result};
});
/** Accounts/Finance view of sales collections (RLS limits rows to finance staff, admins and the owning sales team). */
export const listSalesCollections=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 setResponseHeader('Cache-Control','no-store');
 const {data:rows,error}=await context.supabase.from('crm_collections').select('*').order('created_at',{ascending:false}).limit(500);
 if(error) throw new Error('Collections could not be loaded.');
 const ids=Array.from(new Set((rows??[]).flatMap(r=>[r.owner_id,r.recorded_by,r.verified_by]).filter(Boolean))) as string[];
 const people=await Promise.all(ids.slice(0,80).map(async id=>{const {data:n}=await context.supabase.rpc('person_name',{_uid:id} as never);return {id,name:typeof n==='string'?n:'Employee'};}));
 return {rows:rows??[],people};
});
/** Admin proposes a BDE/BDM incentive plan; one admin approves it (critical change). */
export const proposeIncentivePlan=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>incentivePlanSchema.parse(v)).handler(async({context,data})=>{
 const {data:admin}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}); if(!admin) throw new Error('Admin access required.');
 const slabs=[...data.slabs].sort((a,b)=>a.min-b.min);
 const summary=`${data.role} incentive plan: ${data.active?'on':'off'} · ${slabs.map(s=>`${s.min}%+ → ${s.rate}%${s.bonus?` + ₹${s.bonus}`:''}`).join(', ')||'no slabs'}`;
 const {data:code,error}=await context.supabase.rpc('critical_change_propose',{_kind:'incentive_plan',_target:data.role,_payload:{slabs,active:data.active},_summary:summary.slice(0,300)});
 if(error) throw new Error(error.message||'Change could not be proposed.'); return {code};
});

/**
 * Won lead with Accounts-verified payment → Support desk ticket (BDE or anyone senior; admin too).
 * The database function re-checks every rule; it exists after database/update-2026-11-18-sales-hierarchy.sql.
 */
export const forwardLeadToSupport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({leadId:z.string().uuid(),note:z.string().trim().max(1000)}).parse(v)).handler(async({context,data})=>{
 const db=context.supabase as unknown as SupabaseClient;
 const {data:code,error}=await db.rpc('crm_forward_to_support',{_lead:data.leadId,_note:data.note});
 if(error){
  if(/Could not find the function|does not exist/i.test(error.message)) throw new Error('Forwarding to Support is not set up in the database yet. Run database/update-2026-11-18-sales-hierarchy.sql once.');
  throw new Error(error.message||'The lead could not be forwarded.');
 }
 return {ticketCode:String(code??'')};
});

const gateSchema=z.object({team:z.number().min(0).max(100).nullable(),individual:z.number().min(0).max(100)});
const salaryRulesSchema=z.object({
 working_days:z.number().int().min(1).max(31),target_multiple:z.number().positive().max(1000),
 full_day_salary_multiple:z.number().positive().max(100),full_day_target_percent:z.number().positive().max(100),half_day_salary_multiple:z.number().positive().max(100),
 manager_min_team_percent:z.number().min(0).max(100),volunteer_max_stipend:z.number().min(0).max(1000000),volunteer_target_multiple:z.number().positive().max(1000),
 gates:z.object({SSM:gateSchema,SM:gateSchema,ASM:gateSchema,BDM:gateSchema,BDE:gateSchema,JBDE:gateSchema}),
});
/** Admin-only: the sales salary/target/attendance/incentive-gate rules. The database re-checks admin and logs every change. */
export const saveSalaryRules=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>salaryRulesSchema.parse(v)).handler(async({context,data})=>{
 const {data:admin}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}); if(!admin) throw new Error('Only the admin can change sales salary and target rules.');
 const {data:row,error}=await context.supabase.from('crm_salary_rules').update(data).eq('id',true).select('id').maybeSingle();
 if(error||!row) throw new Error('Sales rules could not be saved.');
 return {ok:true};
});
