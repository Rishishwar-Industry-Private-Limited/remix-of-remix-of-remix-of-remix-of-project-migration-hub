// "My profile": every employee completes a professional profile after first login (rules in tested
// lib/profile/staff-profile.ts). Saved straight to staff_profiles under RLS (own row only; Admin/HR read).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, Linkedin, Mail, MapPin, Phone, Sparkles, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PROFILE_STEPS, emptyStaffProfile, profileCompleteness, splitTags, staffProfileProblem, type ProfileStep, type StaffProfile } from '@/lib/profile/staff-profile';
import { MyIdCardPanel } from './my-card-target';
import { isSetupMissing } from '@/lib/setup-missing';
import { ErrorNote, Field, Loading, Panel, areaCls, inputCls } from './common';

const BUCKET = 'staff-photos';
const PROFILE_KEYS = Object.keys(emptyStaffProfile()) as (keyof StaffProfile)[];

/** Own profile row (or null) plus HR/CRM details used to prefill a new profile. */
export function useMyStaffProfile(uid: string | null | undefined) {
  return useQuery({ queryKey: ['staff-profile', uid], enabled: Boolean(uid), queryFn: async () => {
    const { data, error } = await supabase.from('staff_profiles').select('*').eq('user_id', uid!).maybeSingle();
    if (error) throw error; return data as (StaffProfile & { completed_at: string | null }) | null;
  } });
}

async function prefill(uid: string): Promise<StaffProfile> {
  const p = emptyStaffProfile();
  const [crm, hr, user] = await Promise.all([
    supabase.from('crm_employee_profiles').select('full_name,phone,designation').eq('user_id', uid).maybeSingle(),
    supabase.from('hr_employee_master').select('full_name,designation').eq('user_id', uid).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const meta = (user.data.user?.user_metadata ?? {}) as Record<string, unknown>;
  p.full_name = crm.data?.full_name || hr.data?.full_name || String(meta['full_name'] ?? meta['name'] ?? '');
  p.headline = crm.data?.designation || hr.data?.designation || null;
  p.work_phone = crm.data?.phone || null;
  return p;
}

function usePhotoUrl(path: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) { setUrl(null); return; }
    let live = true;
    void supabase.storage.from(BUCKET).createSignedUrl(path, 3600).then(({ data }) => { if (live) setUrl(data?.signedUrl ?? null); });
    return () => { live = false; };
  }, [path]);
  return url;
}

export function MyProfile({ uid }: { uid: string }) {
  return <div className="grid gap-5"><MyIdCardPanel /><MyProfileForm uid={uid} /></div>;
}

function MyProfileForm({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const q = useMyStaffProfile(uid);
  const [form, setForm] = useState<StaffProfile | null>(null);
  const [step, setStep] = useState<ProfileStep>('basic');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  const [skillsText, setSkillsText] = useState(''); const [langText, setLangText] = useState('');

  useEffect(() => {
    if (q.isPending || form) return;
    void (async () => {
      const base = q.data ? PROFILE_KEYS.reduce((o, k) => ({ ...o, [k]: (q.data as StaffProfile)[k] }), emptyStaffProfile()) : await prefill(uid);
      setForm(base); setSkillsText(base.skills.join(', ')); setLangText(base.languages.join(', '));
    })();
  }, [q.isPending, q.data, form, uid]);

  const current = useMemo(() => form ? { ...form, skills: splitTags(skillsText), languages: splitTags(langText) } : null, [form, skillsText, langText]);
  const done = profileCompleteness(current);
  const photo = usePhotoUrl(form?.photo_path ?? null);
  if (q.error && isSetupMissing(q.error)) return <ErrorNote error={q.error} />;
  if (q.isPending || !form || !current) return <Loading />;

  const set = <K extends keyof StaffProfile>(k: K, v: StaffProfile[K]) => setForm(f => f ? { ...f, [k]: v } : f);
  const text = (k: keyof StaffProfile) => ({ value: (form[k] as string | null) ?? '', onChange: (e: { target: { value: string } }) => set(k, (e.target.value || null) as never) });

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast.error('Please choose a JPG, PNG or WebP photo.'); return; }
    if (file.size > 3 * 1024 * 1024) { toast.error('Photo must be under 3 MB.'); return; }
    setBusy(true);
    const path = `${uid}/photo-${Date.now()}.${file.type.split('/')[1]}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    setBusy(false);
    if (error) { setErr(error); return; }
    set('photo_path', path); toast.success('Photo added. Press Save to keep it.');
  };

  const save = async () => {
    const problem = staffProfileProblem(current); if (problem) { setErr(new Error(problem)); return; }
    setBusy(true); setErr(null);
    const row = { ...current, user_id: uid, full_name: current.full_name.trim(), pincode: current.pincode?.trim() || null, linkedin_url: current.linkedin_url?.trim() || null,
      completed_at: done.complete ? (q.data?.completed_at ?? new Date().toISOString()) : null };
    const { error } = await supabase.from('staff_profiles').upsert(row, { onConflict: 'user_id' });
    setBusy(false);
    if (error) { setErr(error); return; }
    await qc.invalidateQueries({ queryKey: ['staff-profile', uid] });
    toast.success(done.complete ? 'Profile complete. Thank you!' : `Saved. ${done.percent}% complete.`);
    const i = PROFILE_STEPS.findIndex(s => s.key === step); if (!done.complete && i < PROFILE_STEPS.length - 1) setStep(PROFILE_STEPS[i + 1]!.key);
  };

  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
    <div className="grid gap-5">
      <Panel title="My profile">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Complete your professional profile. HR and Administrator use it for your records and ID card.</p>
          <span className={`text-sm font-semibold ${done.complete ? 'text-[var(--dash-success)]' : ''}`}>{done.percent}% complete</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={done.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${done.percent}%` }} /></div>
        {!done.complete && <p className="mt-2 text-xs text-muted-foreground">Still needed: {done.missing.join(', ')}</p>}
        <div className="mt-4 flex flex-wrap gap-2" role="tablist">{PROFILE_STEPS.map((s, i) => <Button key={s.key} role="tab" aria-selected={step === s.key} size="sm" variant={step === s.key ? 'default' : 'outline'} onClick={() => setStep(s.key)}>{i + 1}. {s.label}</Button>)}</div>
      </Panel>

      <Panel title={PROFILE_STEPS.find(s => s.key === step)!.label}>
        <div className="grid gap-4 sm:grid-cols-2">
          {step === 'basic' && <>
            <div className="flex items-center gap-4 sm:col-span-2">
              <Avatar url={photo} name={form.full_name} size="size-20" />
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"><Camera className="size-4" />{form.photo_path ? 'Change photo' : 'Upload photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={e => void upload(e.target.files?.[0])} /></label>
              <p className="text-xs text-muted-foreground">Clear, front-facing photo · JPG/PNG · under 3 MB</p>
            </div>
            <Field label="Full name *"><input className={inputCls} maxLength={120} {...text('full_name')} value={form.full_name} /></Field>
            <Field label="Preferred name"><input className={inputCls} maxLength={60} {...text('preferred_name')} /></Field>
            <Field label="Professional headline *" hint="e.g. Business Development Executive · Education sales"><input className={inputCls} maxLength={120} {...text('headline')} /></Field>
            <Field label="LinkedIn profile"><input className={inputCls} placeholder="https://www.linkedin.com/in/…" {...text('linkedin_url')} /></Field>
            <div className="sm:col-span-2"><Field label="About me *" hint={`${(form.about ?? '').length}/1500 · your work, strengths and goals`}><textarea className={areaCls} rows={4} maxLength={1500} {...text('about')} /></Field></div>
          </>}
          {step === 'contact' && <>
            <Field label="Mobile number *"><input className={inputCls} inputMode="tel" maxLength={20} {...text('personal_phone')} /></Field>
            <Field label="Work number"><input className={inputCls} inputMode="tel" maxLength={20} {...text('work_phone')} /></Field>
            <Field label="Personal email"><input className={inputCls} type="email" maxLength={160} {...text('personal_email')} /></Field>
            <Field label="Date of birth *"><input className={inputCls} type="date" {...text('date_of_birth')} /></Field>
            <Field label="Gender *"><select className={inputCls} {...text('gender')}><option value="">Choose…</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not">Prefer not to say</option></select></Field>
            <Field label="Blood group"><select className={inputCls} {...text('blood_group')}><option value="">Choose…</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(b => <option key={b}>{b}</option>)}</select></Field>
            <div className="sm:col-span-2"><Field label="Current address *"><textarea className={areaCls} rows={2} maxLength={400} {...text('current_address')} /></Field></div>
            <div className="sm:col-span-2"><Field label="Permanent address"><textarea className={areaCls} rows={2} maxLength={400} {...text('permanent_address')} /></Field>
              <button type="button" className="mt-1 text-xs text-primary underline" onClick={() => set('permanent_address', form.current_address)}>Same as current address</button></div>
            <Field label="City *"><input className={inputCls} maxLength={80} {...text('city')} /></Field>
            <Field label="State *"><input className={inputCls} maxLength={80} {...text('state')} /></Field>
            <Field label="PIN code *"><input className={inputCls} inputMode="numeric" maxLength={6} {...text('pincode')} /></Field>
          </>}
          {step === 'emergency' && <>
            <Field label="Contact person name *"><input className={inputCls} maxLength={120} {...text('emergency_name')} /></Field>
            <Field label="Relation *"><select className={inputCls} {...text('emergency_relation')}><option value="">Choose…</option>{['Father', 'Mother', 'Spouse', 'Brother', 'Sister', 'Friend', 'Other'].map(r => <option key={r}>{r}</option>)}</select></Field>
            <Field label="Contact number *"><input className={inputCls} inputMode="tel" maxLength={20} {...text('emergency_phone')} /></Field>
          </>}
          {step === 'career' && <>
            <Field label="Highest qualification *"><input className={inputCls} placeholder="e.g. MBA (Marketing)" maxLength={120} {...text('qualification')} /></Field>
            <Field label="College / university"><input className={inputCls} maxLength={160} {...text('institute')} /></Field>
            <Field label="Passing year"><input className={inputCls} type="number" min={1960} max={2100} value={form.passing_year ?? ''} onChange={e => set('passing_year', e.target.value ? Number(e.target.value) : null)} /></Field>
            <Field label="Total experience (years) *" hint="Fresher? Enter 0"><input className={inputCls} type="number" min={0} max={60} step={0.5} value={form.experience_years ?? ''} onChange={e => set('experience_years', e.target.value === '' ? null : Number(e.target.value))} /></Field>
            <div className="sm:col-span-2"><Field label="Previous employer"><input className={inputCls} maxLength={160} {...text('previous_employer')} /></Field></div>
            <div className="sm:col-span-2"><Field label="Skills *" hint="Separate with commas · e.g. Sales, Counselling, Excel"><input className={inputCls} value={skillsText} onChange={e => setSkillsText(e.target.value)} /></Field></div>
            <div className="sm:col-span-2"><Field label="Languages *" hint="e.g. Hindi, English"><input className={inputCls} value={langText} onChange={e => setLangText(e.target.value)} /></Field></div>
          </>}
        </div>
        <ErrorNote error={err} />
        <div className="mt-4 flex justify-end"><Button disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</Button></div>
      </Panel>
    </div>
    <ProfileCard p={current} photo={photo} complete={done.complete} />
  </div>;
}

function Avatar({ url, name, size }: { url: string | null; name: string; size: string }) {
  return url ? <img src={url} alt={name || 'Profile photo'} className={`${size} shrink-0 rounded-full object-cover ring-2 ring-border`} />
    : <span className={`${size} grid shrink-0 place-items-center rounded-full bg-muted text-muted-foreground`}><UserRound className="size-1/2" /></span>;
}

const Line = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <li className="flex items-start gap-2 text-sm"><span className="mt-0.5 text-muted-foreground">{icon}</span><span className="min-w-0 break-words">{children}</span></li>;

/** How the profile reads to HR and Admin. */
function ProfileCard({ p, photo, complete }: { p: StaffProfile; photo: string | null; complete: boolean }) {
  return <aside className="dash-card h-fit overflow-hidden xl:sticky xl:top-24" aria-label="Profile preview">
    <div className="h-16 bg-primary/15" />
    <div className="-mt-10 px-5 pb-5">
      <Avatar url={photo} name={p.full_name} size="size-20" />
      <h3 className="mt-3 flex items-center gap-1.5 text-lg font-semibold">{p.full_name || 'Your name'}{complete && <CheckCircle2 className="size-4 text-[var(--dash-success)]" aria-label="Profile complete" />}</h3>
      <p className="text-sm text-muted-foreground">{p.headline || 'Professional headline'}</p>
      {p.about && <p className="mt-3 line-clamp-5 text-sm">{p.about}</p>}
      <ul className="mt-4 grid gap-2">
        {p.personal_phone && <Line icon={<Phone className="size-4" />}>{p.personal_phone}</Line>}
        {p.personal_email && <Line icon={<Mail className="size-4" />}>{p.personal_email}</Line>}
        {(p.city || p.state) && <Line icon={<MapPin className="size-4" />}>{[p.city, p.state].filter(Boolean).join(', ')}</Line>}
        {p.linkedin_url && <Line icon={<Linkedin className="size-4" />}><a href={p.linkedin_url} target="_blank" rel="noreferrer" className="text-primary underline">LinkedIn</a></Line>}
        {(p.qualification || p.experience_years !== null) && <Line icon={<Sparkles className="size-4" />}>{[p.qualification, p.experience_years !== null ? `${p.experience_years} yrs experience` : null].filter(Boolean).join(' · ')}</Line>}
      </ul>
      {p.skills.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{p.skills.map(s => <span key={s} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{s}</span>)}</div>}
    </div>
  </aside>;
}

/** Banner shown on every staff dashboard until the profile is complete. */
export function ProfileNudge({ uid, onOpen }: { uid: string; onOpen: () => void }) {
  const q = useMyStaffProfile(uid);
  if (q.isPending || q.error) return null;
  const c = profileCompleteness(q.data);
  if (c.complete) return null;
  return <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
    <div className="min-w-0"><p className="font-semibold">{q.data ? `Your profile is ${c.percent}% complete` : 'Welcome! Please complete your profile'}</p>
      <p className="text-sm text-muted-foreground">Add your photo, contact, emergency contact and work details so HR has your full record.</p></div>
    <Button onClick={onOpen}>{q.data ? 'Finish my profile' : 'Complete my profile'}</Button>
  </div>;
}

/** For screens that do not carry the signed-in user id (Admin). */
export function MyProfileSelf() {
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setUid(data.user?.id ?? null)); }, []);
  return uid ? <MyProfile uid={uid} /> : <Loading />;
}
