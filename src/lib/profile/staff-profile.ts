// Employee "My profile": which details make a profile complete, and checks before saving.
// Browser-safe; tested in staff-profile.test.ts. The database re-checks lengths and formats.

export type StaffProfile = {
  photo_path: string | null; full_name: string; preferred_name: string | null; headline: string | null; about: string | null;
  work_phone: string | null; personal_phone: string | null; personal_email: string | null; date_of_birth: string | null;
  gender: string | null; blood_group: string | null; current_address: string | null; permanent_address: string | null;
  city: string | null; state: string | null; pincode: string | null; emergency_name: string | null; emergency_relation: string | null;
  emergency_phone: string | null; qualification: string | null; institute: string | null; passing_year: number | null;
  experience_years: number | null; previous_employer: string | null; skills: string[]; languages: string[]; linkedin_url: string | null;
};

export const emptyStaffProfile = (): StaffProfile => ({
  photo_path: null, full_name: '', preferred_name: null, headline: null, about: null, work_phone: null, personal_phone: null,
  personal_email: null, date_of_birth: null, gender: null, blood_group: null, current_address: null, permanent_address: null,
  city: null, state: null, pincode: null, emergency_name: null, emergency_relation: null, emergency_phone: null,
  qualification: null, institute: null, passing_year: null, experience_years: null, previous_employer: null,
  skills: [], languages: [], linkedin_url: null,
});

/** Details every employee must fill for a complete profile, grouped by step. */
export const REQUIRED_PROFILE_FIELDS: { key: keyof StaffProfile; label: string; step: ProfileStep }[] = [
  { key: 'photo_path', label: 'Profile photo', step: 'basic' },
  { key: 'full_name', label: 'Full name', step: 'basic' },
  { key: 'headline', label: 'Professional headline', step: 'basic' },
  { key: 'about', label: 'About me', step: 'basic' },
  { key: 'personal_phone', label: 'Mobile number', step: 'contact' },
  { key: 'date_of_birth', label: 'Date of birth', step: 'contact' },
  { key: 'gender', label: 'Gender', step: 'contact' },
  { key: 'current_address', label: 'Current address', step: 'contact' },
  { key: 'city', label: 'City', step: 'contact' },
  { key: 'state', label: 'State', step: 'contact' },
  { key: 'pincode', label: 'PIN code', step: 'contact' },
  { key: 'emergency_name', label: 'Emergency contact name', step: 'emergency' },
  { key: 'emergency_relation', label: 'Emergency contact relation', step: 'emergency' },
  { key: 'emergency_phone', label: 'Emergency contact number', step: 'emergency' },
  { key: 'qualification', label: 'Highest qualification', step: 'career' },
  { key: 'experience_years', label: 'Total experience', step: 'career' },
  { key: 'skills', label: 'Skills', step: 'career' },
  { key: 'languages', label: 'Languages', step: 'career' },
];
export type ProfileStep = 'basic' | 'contact' | 'emergency' | 'career';
export const PROFILE_STEPS: { key: ProfileStep; label: string }[] = [
  { key: 'basic', label: 'Basic details' }, { key: 'contact', label: 'Contact & address' },
  { key: 'emergency', label: 'Emergency contact' }, { key: 'career', label: 'Education & experience' },
];

const filled = (v: unknown) => Array.isArray(v) ? v.length > 0 : typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined;

/** Percent complete (0–100, whole number) and the labels still missing. */
export function profileCompleteness(p: Partial<StaffProfile> | null | undefined) {
  const missing = REQUIRED_PROFILE_FIELDS.filter(f => !filled(p?.[f.key])).map(f => f.label);
  const total = REQUIRED_PROFILE_FIELDS.length;
  return { percent: Math.floor((total - missing.length) / total * 100), missing, complete: missing.length === 0 };
}

const PHONE = /^\+?[0-9]{10,13}$/;
const clean = (s: string | null | undefined) => (s ?? '').replace(/[\s-]/g, '');

/** First problem that stops saving, or null. Empty optional fields are fine. */
export function staffProfileProblem(p: StaffProfile, today = new Date().toISOString().slice(0, 10)): string | null {
  if (p.full_name.trim().length < 2) return 'Please enter your full name.';
  for (const [v, label] of [[p.personal_phone, 'Mobile number'], [p.work_phone, 'Work number'], [p.emergency_phone, 'Emergency contact number']] as const)
    if (v && !PHONE.test(clean(v))) return `${label} should be 10 to 13 digits.`;
  if (p.personal_phone && p.emergency_phone && clean(p.personal_phone) === clean(p.emergency_phone)) return 'Emergency contact number must be different from your own number.';
  if (p.personal_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.personal_email.trim())) return 'Personal email looks wrong.';
  if (p.pincode && !/^[0-9]{6}$/.test(p.pincode.trim())) return 'PIN code should be 6 digits.';
  if (p.date_of_birth) {
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    const adult = `${y - 18}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (p.date_of_birth > adult) return 'You must be at least 18 years old.';
    if (p.date_of_birth < '1940-01-01') return 'Please check your date of birth.';
  }
  if (p.linkedin_url && !/^https:\/\/([a-z]+\.)?linkedin\.com\//.test(p.linkedin_url.trim())) return 'LinkedIn link should start with https://www.linkedin.com/';
  if (p.experience_years !== null && (p.experience_years < 0 || p.experience_years > 60)) return 'Experience should be between 0 and 60 years.';
  if (p.passing_year !== null && (p.passing_year < 1960 || p.passing_year > Number(today.slice(0, 4)) + 6)) return 'Please check the passing year.';
  if ((p.about ?? '').length > 1500) return 'About me can be at most 1500 characters.';
  if (p.skills.length > 30) return 'Add at most 30 skills.';
  return null;
}

/** "Sales, Excel , , CRM" → ["Sales","Excel","CRM"], no duplicates (case-insensitive). */
export function splitTags(text: string): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const t of text.split(',').map(s => s.trim()).filter(Boolean)) { const k = t.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(t.slice(0, 40)); } }
  return out;
}
