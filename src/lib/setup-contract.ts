import drizzleSource from '../../drizzle/schema.ts?raw';
// Migration history may be reset on remix, so read whatever SQL files exist instead of fixed names.
const migrationSources = Object.entries(import.meta.glob('../../drizzle/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
  .sort(([a], [b]) => a.localeCompare(b)).map(([, sql]) => sql);

export type Column = { name: string; type: string; nullable: boolean };
export type Table = { name: string; columns: Column[]; rls: boolean };
export type Metadata = { tables: Table[]; functions: string[] };
export type Finding = { severity: 'error' | 'warning'; object: string; expected: string; actual: string };
const aliases: Record<string, string> = { timestamptz: 'timestamp with time zone', time: 'time without time zone', int: 'integer', int4: 'integer', int8: 'bigint', bool: 'boolean' };
export const normalizeType = (type: string) => aliases[type.toLowerCase()] ?? type.toLowerCase();
export function parseSqlTables(source: string): Table[] {
  // Copied declarations remain useful expectations even when their replay was disabled.
  const sql = source.replace(/^-- /gm, '');
  return Array.from(sql.matchAll(/CREATE TABLE public\.(\w+)\s*\(([\s\S]*?)\);/g), match => ({
    name: match[1] ?? '', rls: true,
    columns: splitSqlColumns(match[2] ?? '').flatMap(line => {
      const column = line.trim().match(/^(\w+)\s+(uuid|text\[\]|text|jsonb|timestamptz|integer|boolean|date|bigint|public\.app_role)(.*)/i);
      if (!column?.[1] || !column[2]) return [];
      return [{ name: column[1], type: normalizeType(column[2].replace('public.', '')), nullable: !/NOT NULL|PRIMARY KEY/i.test(column[3] ?? '') }];
    }),
  }));
}
// Later migrations may add columns or relax NOT NULL; apply those in file order so expectations match the live schema.
export function applySqlAlters(tables: Table[], source: string): Table[] {
  const sql = source.replace(/^-- /gm, '');
  for (const match of sql.matchAll(/ALTER TABLE public\.(\w+)\s+([\s\S]*?);/g)) {
    const table = tables.find(t => t.name === match[1]);
    if (!table) continue;
    for (const clause of splitSqlColumns(match[2] ?? '')) {
      const text = clause.trim();
      const add = text.match(/^ADD COLUMN (?:IF NOT EXISTS )?(\w+)\s+(uuid|text\[\]|text|jsonb|timestamptz|integer|boolean|date|bigint)(.*)/i);
      if (add?.[1] && add[2]) { table.columns.push({ name: add[1], type: normalizeType(add[2]), nullable: !/NOT NULL|PRIMARY KEY/i.test(add[3] ?? '') }); continue; }
      const nullability = text.match(/^ALTER COLUMN (\w+) (DROP|SET) NOT NULL/i);
      const column = nullability ? table.columns.find(c => c.name === nullability[1]) : undefined;
      if (column && nullability) column.nullable = nullability[2]?.toUpperCase() === 'DROP';
    }
  }
  return tables;
}
function splitSqlColumns(body: string) {
  let depth = 0, quoted = false, start = 0;
  const fields: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "'") { if (quoted && body[i + 1] === "'") { i++; continue; } quoted = !quoted; }
    if (quoted) continue;
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { fields.push(body.slice(start, i)); start = i + 1; }
  }
  fields.push(body.slice(start));
  return fields;
}
const baseline = (name: string, fields: string): Table => ({ name, rls: true, columns: fields.split(' ').flatMap(field => {
  const [column, type] = field.split(':');
  if (!column || !type) return [];
  return [{ name: column, type: normalizeType(type.replace('?', '')), nullable: type.endsWith('?') }];
}) });
const parsedTables = migrationSources.flatMap(parseSqlTables);
// Only fall back to the baseline when no migration declares the table, so it is never listed twice.
if (!parsedTables.some(t => t.name === 'education_support_registrations')) parsedTables.push(baseline('education_support_registrations', 'id:uuid ack_number:text student_category:text current_class:text? course_name:text? education_sector:text? institution_name:text education:jsonb student_name:text father_name:text mother_name:text date_of_birth:date gender:text nationality:text mobile:text whatsapp:text? email:text permanent_address:text current_address:text state:text district:text city:text pin_code:text is_minor:boolean guardian_name:text? guardian_mobile:text? guardian_email:text? guardian_relationship:text? guardian_consent_at:timestamptz? without_coordinator:boolean coordinator:jsonb coordinator_code:text? coordinator_id:uuid? application_type:text registration_fee:integer payment_status:text payment_reference:text? payment_reference_at:timestamptz? receipt_token_hash:text status:text status_reason:text declarations:jsonb created_at:timestamptz updated_at:timestamptz'));
// Remixes drop migration files; keep the live staff profile table required either way.
if (!parsedTables.some(t => t.name === 'staff_profiles')) parsedTables.push(baseline('staff_profiles', 'user_id:uuid photo_path:text? full_name:text preferred_name:text? headline:text? about:text? work_phone:text? personal_phone:text? personal_email:text? date_of_birth:date? gender:text? blood_group:text? current_address:text? permanent_address:text? city:text? state:text? pincode:text? emergency_name:text? emergency_relation:text? emergency_phone:text? qualification:text? institute:text? passing_year:integer? experience_years:numeric? previous_employer:text? skills:text[] languages:text[] linkedin_url:text? completed_at:timestamptz? created_at:timestamptz updated_at:timestamptz'));
for (const source of migrationSources) applySqlAlters(parsedTables, source);
export const expectedTables: Table[] = [
  ...parsedTables,
  ...[
    baseline('employees', 'id:uuid employee_id:text code_hash:text full_name:text photo_url:text? designation:text department:text status:text valid_until:date? created_at:timestamptz updated_at:timestamptz'),
    baseline('employee_verification_attempts', 'id:bigint employee_id:text success:boolean created_at:timestamptz'),
    baseline('people_profiles', 'id:uuid person_group:text slug:text name:text role:text location:text focus:text[] summary:text bio:text photo_url:text? sort_order:integer source_application_id:uuid? created_at:timestamptz'),
    baseline('contact_submissions', 'id:uuid name:text email:text phone:text service:text industry:text message:text status:text admin_notes:text created_at:timestamptz'),
    baseline('customer_reports', 'id:uuid report_number:text publish_date:date title:text category:text file_path:text file_name:text file_size:int4 active:bool created_at:timestamptz'),
    baseline('form_submission_limits', 'key_hash:text window_started_at:timestamptz attempts:int4'),
    // Investor deal room: its SQL file was dropped by a remix, the tables still exist in the database.
    baseline('deal_room_access', 'id:uuid application_id:uuid investor_name:text investor_firm:text investor_email:text token:text created_by:uuid? created_at:timestamptz expires_at:timestamptz revoked_at:timestamptz? nda_signed_at:timestamptz? nda_signed_name:text nda_ip:text? nda_version:text view_count:integer last_viewed_at:timestamptz?'),
    baseline('deal_room_events', 'id:bigint access_id:uuid action:text created_at:timestamptz'),
    // Website telemetry and the Drive copy queue live in the database but are not declared in any SQL file this checkout keeps.
    baseline('site_errors', 'id:bigint session_id:text? path:text kind:text name:text? message:text source:text? browser:text? device:text? resolved:boolean created_at:timestamptz'),
    baseline('site_page_views', 'id:bigint session_id:text path:text referrer_host:text? source:text device:text? browser:text? os:text? country:text? load_ms:integer? created_at:timestamptz ip:text?'),
    baseline('uploaded_files', 'id:uuid bucket:text object_path:text section:text file_name:text file_type:text size_bytes:bigint uploaded_at:timestamptz status:text drive_file_id:text? drive_link:text? attempts:integer last_error:text copied_at:timestamptz?'),
    baseline('registration_applications', 'id:uuid application_code:text category:text full_name:text email:text phone:text details:jsonb document_path:text? document_name:text? status:text admin_notes:text created_at:timestamptz'),
    baseline('user_roles', 'id:uuid user_id:uuid role:app_role'),
    baseline('prototype_ai_access_state', 'model_id:text status_code:integer message:text blocked_at:timestamptz'),
    baseline('prototype_submissions', 'id:uuid idea:text prototype:text funding_goal:text eligibility_context:text ai_output:text created_at:timestamptz'),
    baseline('profiles', 'id:uuid display_name:text avatar_url:text preferences:jsonb'),
    baseline('staff_library_files', 'id:uuid owner_id:uuid object_path:text file_name:text file_type:text size_bytes:bigint ai_category:text? ai_labels:text[] ai_description:text? created_at:timestamptz updated_at:timestamptz'),
    baseline('country_logos', 'country:text theme:text file_path:text updated_at:timestamptz'),
    baseline('country_programme_fees', 'country:text currency:text amount:integer? updated_at:timestamptz'),
    baseline('young_innovators_registrations', 'id:uuid application_code:text student_name:text school_class:integer city:text guardian_name:text guardian_email:text guardian_phone:text idea_title:text idea:text guardian_consent:boolean consent_at:timestamptz fee_amount:integer gst_percent:integer status:text created_at:timestamptz'),
    // Declared by migrations of the source project; kept here because remixes start with an empty migration history.
    baseline('education_district_codes', 'state_code:text district_key:text district_name:text code:integer'),
    baseline('education_staff_access', 'user_id:uuid designation:text manager_id:uuid? referral_code:text active:boolean created_at:timestamptz'),
    baseline('crm_memberships', 'user_id:uuid role:text manager_id:uuid? active:boolean created_at:timestamptz'),
    baseline('crm_employee_profiles', 'user_id:uuid employee_code:text full_name:text phone:text designation:text photo_url:text? joining_date:date'),
    baseline('crm_customers', 'id:uuid customer_code:text full_name:text email:text phone:text company:text acknowledgement:text? owner_id:uuid? created_at:timestamptz'),
    baseline('crm_leads', 'id:uuid customer_id:uuid title:text stage:text amount:numeric source:text source_id:uuid? owner_id:uuid? next_follow_up:date? notes:text created_at:timestamptz updated_at:timestamptz referral_code:text?'),
    baseline('crm_tasks', 'id:uuid title:text owner_id:uuid customer_id:uuid? due_date:date status:text priority:text created_at:timestamptz'),
    baseline('crm_tickets', 'id:uuid ticket_code:text customer_id:uuid owner_id:uuid subject:text description:text status:text priority:text created_at:timestamptz updated_at:timestamptz'),
    baseline('crm_activities', 'id:uuid owner_id:uuid actor_id:uuid lead_id:uuid? ticket_id:uuid? kind:text body:text created_at:timestamptz'),
    baseline('crm_targets', 'id:uuid owner_id:uuid month:date revenue_target:numeric wins_target:integer calls_target:integer'),
    // Live tables whose original migration files were lost when the migration history was reset.
    baseline('customer_ticket_events', 'id:uuid ticket_id:uuid actor_id:uuid? actor_name:text action:text note:text created_at:timestamptz'),
    baseline('hr_salary_structures', 'user_id:uuid monthly_gross:numeric basic:numeric hra:numeric allowances:numeric deductions:numeric effective_from:date note:text updated_by:uuid? updated_at:timestamptz'),
    baseline('target_revisions', 'id:uuid owner_id:uuid month:date action:text old_revenue:numeric? old_wins:int4? old_calls:int4? new_revenue:numeric new_wins:int4 new_calls:int4 reason:text changed_by:uuid changed_by_name:text changed_by_role:text created_at:timestamptz'),
    baseline('user_activity_logs', 'id:uuid user_id:uuid email:text event:text dashboard:text section:text path:text user_agent:text created_at:timestamptz'),
    baseline('volunteer_verify_codes', 'volunteer_id:uuid code_hash:text set_by:uuid? updated_at:timestamptz'),
    baseline('work_request_counters', 'period:text last_serial:int4'),
    baseline('ack_form_counters', 'form_code:text form_name:text last_serial:integer'),
    baseline('coordinators', 'id:uuid full_name:text referral_code:text phone:text email:text city:text notes:text active:boolean created_at:timestamptz'),
    baseline('foundation_submissions', 'id:uuid kind:text full_name:text email:text phone:text details:jsonb status:text admin_notes:text coordinator_code:text? coordinator_id:uuid? created_at:timestamptz ack_number:text'),
    baseline('payment_options', 'key:text programme:text label:text payment_link:text? razorpay_button_id:text? sort_order:integer updated_at:timestamptz'),
    baseline('payment_provider_tokens', 'provider:text access_token:text refresh_token:text? expires_at:timestamptz'),
    baseline('programme_applications', 'id:uuid application_code:text programme:text full_name:text email:text phone:text amount_paise:integer details:jsonb status:text submission_status:text submitted_at:timestamptz? admin_notes:text coordinator_code:text? coordinator_id:uuid? created_at:timestamptz'),
    baseline('programme_payments', 'id:uuid programme:text application_id:uuid? application_kind:text? amount_paise:integer currency:text payer_name:text payer_email:text payer_phone:text provider:text provider_payment_id:text? provider_reference:text? razorpay_order_id:text? razorpay_payment_id:text? status:text paid_at:timestamptz? created_at:timestamptz'),
    baseline('sheet_mirror_queue', 'id:bigint source_table:text row_id:uuid kind:text queued_at:timestamptz attempts:integer last_error:text'),
    baseline('google_copy_settings', 'id:smallint sheet_id:text? sheet_title:text drive_folder_id:text? drive_folder_title:text updated_at:timestamptz updated_by:uuid?'),
    // Mentor module and schema loader: retained when a remix resets migration history.
    baseline('_schema_load', 'part:text req_id:bigint? body:text?'),
    baseline('mentor_profiles', 'user_id:uuid full_name:text headline:text? bio:text? photo_url:text? linkedin_url:text? expertise:text[] experience_years:integer? city:text? session_fee:numeric monthly_fee:numeric status:text rm_user_id:uuid? commission_pct:numeric created_at:timestamptz updated_at:timestamptz'),
    baseline('mentorships', 'id:uuid mentor_id:uuid client_id:uuid requested_by:text plan:text message:text? status:text created_at:timestamptz updated_at:timestamptz'),
    baseline('mentor_access', 'id:uuid mentorship_id:uuid module:text status:text note:text? created_at:timestamptz decided_at:timestamptz?'),
    baseline('mentor_access_log', 'id:uuid access_id:uuid mentorship_id:uuid module:text old_status:text? new_status:text actor:uuid? created_at:timestamptz'),
    baseline('mentor_sessions', 'id:uuid mentorship_id:uuid starts_at:timestamptz topic:text meeting_link:text? status:text rating:integer? feedback:text? created_at:timestamptz'),
    baseline('mentor_tasks', 'id:uuid mentorship_id:uuid title:text due_date:date? done:boolean created_at:timestamptz'),
    baseline('mentor_transactions', 'id:uuid mentor_id:uuid mentorship_id:uuid? kind:text gross:numeric platform_fee:numeric net:numeric status:text reference:text? note:text? created_at:timestamptz'),
    // Blind investment tables survive remixes even when their migration history does not.
    baseline('inv_activity', 'id:uuid funding_id:uuid? bid_id:uuid? actor_user_id:uuid? action:text detail:jsonb created_at:timestamptz'),
    baseline('inv_bids', 'id:uuid deal_code:text funding_id:uuid investor_user_id:uuid amount:numeric equity:numeric pre_money:numeric post_money:numeric investment_type:text conditions:text? timeline:text? offer_expiry:date? status:text shortlisted:boolean counter_offer:jsonb? closure_checklist:jsonb identity_revealed:boolean created_at:timestamptz updated_at:timestamptz'),
    baseline('inv_documents', 'id:uuid funding_id:uuid owner_user_id:uuid name:text kind:text file_path:text status:text disclosure_consent:boolean created_at:timestamptz updated_at:timestamptz'),
    baseline('inv_finance', 'id:uuid bid_id:uuid kind:text amount:numeric status:text reference:text? note:text? recorded_by:uuid created_at:timestamptz'),
    baseline('inv_funding', 'id:uuid client_id:uuid owner_user_id:uuid startup_name:text registration_id:text? industry:text? stage:text? location:text? overview:text? profile:jsonb pitch_deck:jsonb funding_required:numeric minimum_investment:numeric maximum_investment:numeric equity_min:numeric? equity_max:numeric? proposed_valuation:numeric investment_type:text? status:text verification_status:text admin_approved:boolean rm_user_id:uuid? published_at:timestamptz? created_at:timestamptz updated_at:timestamptz'),
    baseline('inv_interests', 'id:uuid funding_id:uuid investor_user_id:uuid kind:text created_at:timestamptz'),
    baseline('inv_investors', 'user_id:uuid investor_code:text full_name:text organization:text? investor_type:text phone:text? pan:text? registration_id:text? address:text? experience:text? industries:text[] preferred_stages:text[] geography:text? min_ticket:numeric max_ticket:numeric risk_preference:text? kyc_document_path:text? status:text verification_note:text? created_at:timestamptz updated_at:timestamptz'),
    baseline('inv_questions', 'id:uuid funding_id:uuid investor_user_id:uuid section:text? question:text answer:text? question_status:text answer_status:text moderated_by:uuid? created_at:timestamptz updated_at:timestamptz'),
    // HR, hiring, funding and venture tables: kept here because remixing a project can reset migration history.
    baseline('funding_applications', 'id:uuid client_id:uuid category:text stage_id:uuid? status:text funding_ask:numeric? funding_type:text use_of_funds:text next_action:text internal_notes:text created_by:uuid? created_at:timestamptz updated_at:timestamptz'),
    baseline('funding_stage_history', 'id:uuid application_id:uuid from_stage:uuid? to_stage:uuid? status:text? note:text changed_by:uuid? created_at:timestamptz'),
    baseline('funding_stages', 'id:uuid name:text position:integer description:text required_docs:text jury_round:integer? active:boolean created_at:timestamptz'),
    baseline('hr_advances', 'id:uuid user_id:uuid request_id:uuid? amount:numeric monthly_recovery:numeric start_month:date status:text note:text created_by:uuid? created_at:timestamptz'),
    baseline('hr_appraisals', 'id:uuid user_id:uuid period:text kpi_score:numeric? rating:integer? strengths:text improvements:text increment_percent:numeric status:text reviewer_id:uuid? created_at:timestamptz'),
    baseline('hr_attendance_corrections', 'id:uuid user_id:uuid day:date requested_status:text check_in:time? check_out:time? reason:text status:text reviewed_by:uuid? review_note:text reviewed_at:timestamptz? created_at:timestamptz'),
    baseline('hr_candidate_events', 'id:uuid candidate_id:uuid from_stage:text? to_stage:text actor_id:uuid? actor_name:text created_at:timestamptz'),
    baseline('hr_candidates', 'id:uuid job_id:uuid? full_name:text email:text phone:text city:text source:text source_detail:text stage:text experience_years:numeric? current_ctc:numeric? expected_ctc:numeric? offered_ctc:numeric? interview_at:timestamptz? interviewer:text rating:integer? joining_date:date? notes:text resume_path:text? application_ref:text? created_by:uuid? created_at:timestamptz updated_at:timestamptz institute_id:uuid? employee_user_id:uuid?'),
    baseline('hr_employee_master', 'user_id:uuid employee_code:text full_name:text designation:text department:text joining_date:date? employment_type:text work_location:text shift:text reporting_manager:uuid? status:text emergency_contact:text pan_last4:text bank_last4:text employee_record_id:uuid? updated_at:timestamptz'),
    baseline('hr_exits', 'id:uuid user_id:uuid resignation_date:date last_working_day:date? reason:text status:text assets_returned:boolean pending_salary:numeric leave_encashment:numeric other_dues:numeric recoveries:numeric fnf_amount:numeric? settled_at:timestamptz? updated_at:timestamptz'),
    baseline('hr_holidays', 'day:date name:text kind:text created_at:timestamptz'),
    baseline('hr_job_openings', 'id:uuid title:text department:text location:text employment_type:text openings:integer salary_range:text description:text status:text created_by:uuid? created_at:timestamptz updated_at:timestamptz'),
    baseline('hr_letter_templates', 'id:uuid name:text kind:text body:text active:boolean updated_at:timestamptz'),
    baseline('hr_letters', 'id:uuid user_id:uuid kind:text title:text body:text issued_by:uuid? issued_at:timestamptz'),
    baseline('hr_payslip_items', 'id:uuid payslip_id:uuid user_id:uuid kind:text amount:numeric label:text request_id:uuid? advance_id:uuid? created_at:timestamptz'),
    baseline('hr_payslips', 'id:uuid user_id:uuid month:date basic:numeric hra:numeric allowances:numeric gross:numeric deductions:numeric lop_days:numeric lop_amount:numeric incentive:numeric reimbursement:numeric advance_recovery:numeric net:numeric status:text paid_ref:text created_by:uuid? updated_at:timestamptz'),
    baseline('hr_roster', 'user_id:uuid day:date shift_code:text note:text updated_by:uuid? updated_at:timestamptz'),
    baseline('hr_settings', 'id:boolean card_color:text card_footer:text updated_at:timestamptz'),
    baseline('hr_shifts', 'code:text name:text start_time:time? end_time:time? is_off:boolean active:boolean sort_order:integer'),
    baseline('jury_evaluations', 'id:uuid application_id:uuid round:integer juror_id:uuid innovation:integer market:integer team:integer feasibility:integer decision:text remarks:text public_remarks:text created_at:timestamptz'),
    baseline('manpower_events', 'id:uuid client_id:uuid requirement_id:uuid? item_table:text item_id:uuid event:text happened_at:timestamptz actor_id:uuid? estimated:boolean'),
    baseline('manpower_requirements', 'id:uuid client_id:uuid role_title:text headcount:integer experience:text shift:text budget:text location:text description:text status:text filled:integer update_note:text created_at:timestamptz updated_at:timestamptz'),
    baseline('venture_clients', 'id:uuid owner_user_id:uuid? kind:text category:text name:text sector:text cin:text gst:text founder_name:text email:text phone:text city:text website:text pitch:text team_size:integer? monthly_revenue:numeric? assigned_bde:uuid? status:text internal_notes:text created_at:timestamptz updated_at:timestamptz'),
    baseline('venture_documents', 'id:uuid client_id:uuid application_id:uuid? doc_type:text file_path:text? file_name:text status:text review_note:text requested_by:uuid? uploaded_by:uuid? created_at:timestamptz updated_at:timestamptz'),
    baseline('venture_jurors', 'user_id:uuid name:text active:boolean created_at:timestamptz'),
    baseline('venture_orders', 'id:uuid client_id:uuid service_id:uuid? status:text amount:numeric? client_note:text progress_note:text assigned_to:uuid? created_at:timestamptz updated_at:timestamptz'),
    baseline('venture_services', 'id:uuid pillar:text name:text description:text price_note:text active:boolean position:integer'),
    baseline('venture_tickets', 'id:uuid client_id:uuid topic:text subject:text body:text status:text reply:text created_at:timestamptz updated_at:timestamptz'),
    baseline('visitor_form_links', 'id:bigint ip:text form:text reference:text created_at:timestamptz'),
  ].filter(t => !parsedTables.some(p => p.name === t.name)),
];
export const expectedFunctions = ['has_role', 'admin_save_employee', 'verify_employee', 'consume_form_submission_limit', 'claim_first_admin', 'first_admin_setup_status', 'admin_import_records', 'create_account_profile', 'admin_setup_metadata', 'sync_approved_application_profile', 'assign_education_ack_number', 'guard_education_approval', 'crm_role', 'crm_can_access', 'crm_owner_for_code', 'crm_intake_submission', 'crm_assign_lead'];
export const expectedTriggers = ['create_account_profile', 'sync_approved_application_profile', 'assign_education_ack', 'guard_education_approval', 'crm_intake'];
export const drizzleSchemaEmpty = !/\b(?:pgTable|pgSchema)\s*\(/.test(drizzleSource);
export function compareSchema(expected: Table[], actual: Table[]): Finding[] {
  const findings: Finding[] = [];
  for (const table of expected) {
    const live = actual.find(t => t.name === table.name);
    if (!live) { findings.push({ severity: 'error', object: table.name, expected: 'Table present', actual: 'Missing table' }); continue; }
    if (!live.rls) findings.push({ severity: 'error', object: table.name, expected: 'Row security enabled', actual: 'Disabled' });
    for (const column of table.columns) {
      const found = live.columns.find(c => c.name === column.name);
      const object = `${table.name}.${column.name}`;
      if (!found) { findings.push({ severity: 'error', object, expected: column.type, actual: 'Missing column' }); continue; }
      if (normalizeType(found.type) !== normalizeType(column.type)) findings.push({ severity: 'error', object, expected: column.type, actual: found.type });
      if (found.nullable !== column.nullable) findings.push({ severity: 'error', object, expected: column.nullable ? 'Nullable' : 'Not nullable', actual: found.nullable ? 'Nullable' : 'Not nullable' });
    }
    for (const column of live.columns) if (!table.columns.some(c => c.name === column.name)) findings.push({ severity: 'warning', object: `${table.name}.${column.name}`, expected: 'Not declared', actual: 'Additional column' });
  }
  for (const table of actual) if (!expected.some(t => t.name === table.name)) findings.push({ severity: 'warning', object: table.name, expected: 'Not declared', actual: 'Additional table' });
  return findings;
}
