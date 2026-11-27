// Sales "My contacts": own contact book + contacts of the person's leads, with their own categories. Browser-safe; tested in my-contacts.test.ts.
import { z } from 'zod';

export const CATEGORY_COLORS = ['blue', 'green', 'orange', 'red', 'purple', 'grey'] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];
export const categoryColorVar: Record<CategoryColor, string> = {
  blue: 'var(--primary)', green: 'var(--dash-success)', orange: 'var(--dash-warning)', red: 'var(--dash-danger)', purple: 'var(--chart-4, var(--primary))', grey: 'var(--muted-foreground)',
};
/** Starter categories offered with one tap when someone has none yet. */
export const SUGGESTED_CATEGORIES = ['Hot prospect', 'Follow up', 'Partner', 'Family & friends', 'Old customer'] as const;

/** Indian mobile numbers to 10 digits (drops +91 / 0); other numbers keep their digits. */
export function normalisePhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

export const contactSchema = z.object({
  full_name: z.string().trim().min(1, 'Write the name.').max(120),
  phone: z.string().trim().max(20).refine(v => !v || /^\d{7,15}$/.test(normalisePhone(v)), 'Write a valid mobile number.').transform(normalisePhone),
  email: z.string().trim().max(254).refine(v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Write a valid email.'),
  company: z.string().trim().max(150), city: z.string().trim().max(80), notes: z.string().trim().max(1000),
  category_id: z.string().uuid().nullable(),
}).refine(v => v.phone || v.email, { message: 'Add a mobile number or an email.', path: ['phone'] });
export type ContactInput = z.input<typeof contactSchema>;

/** A category name is 1–40 characters and not already used by this person (ignoring case and spaces). */
export function categoryNameProblem(name: string, existing: string[]): string {
  const n = name.trim();
  if (!n) return 'Write a category name.';
  if (n.length > 40) return 'Keep the category name under 40 characters.';
  if (existing.some(e => e.trim().toLowerCase() === n.toLowerCase())) return 'You already have this category.';
  return '';
}

export type OwnContact = { id: string; full_name: string; phone: string; email: string; company: string; city: string; notes: string; category_id: string | null; created_at: string };
export type LeadCustomer = { id: string; full_name: string; phone: string; email: string; company: string };
export type LeadRef = { id: string; title: string; stage: string; customer_id: string; owner_id: string | null; created_at: string };
export type ContactRow = {
  key: string; source: 'mine' | 'lead'; id: string; name: string; phone: string; email: string; company: string; city: string; notes: string;
  categoryId: string | null; leads: { id: string; title: string; stage: string }[]; createdAt: string;
};

/**
 * One list: my own contacts first, then contacts of leads I own (newest lead first). A lead contact whose mobile is
 * already in my book is shown once, on my contact, with the lead attached.
 */
export function mergeContacts(own: OwnContact[], customers: LeadCustomer[], leads: LeadRef[], tags: { customer_id: string; category_id: string }[], me: string): ContactRow[] {
  const mine: ContactRow[] = own.map(c => ({ key: `m:${c.id}`, source: 'mine', id: c.id, name: c.full_name, phone: c.phone, email: c.email, company: c.company, city: c.city, notes: c.notes, categoryId: c.category_id, leads: [], createdAt: c.created_at }));
  const byPhone = new Map(mine.filter(c => c.phone).map(c => [normalisePhone(c.phone), c]));
  const cust = new Map(customers.map(c => [c.id, c]));
  const tag = new Map(tags.map(t => [t.customer_id, t.category_id]));
  const fromLeads = new Map<string, ContactRow>();
  for (const l of [...leads].filter(l => l.owner_id === me).sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const c = cust.get(l.customer_id); if (!c) continue;
    const ref = { id: l.id, title: l.title, stage: l.stage };
    const same = c.phone ? byPhone.get(normalisePhone(c.phone)) : undefined;
    if (same) { if (!same.leads.some(x => x.id === l.id)) same.leads.push(ref); continue; }
    const row = fromLeads.get(c.id);
    if (row) { row.leads.push(ref); continue; }
    fromLeads.set(c.id, { key: `l:${c.id}`, source: 'lead', id: c.id, name: c.full_name, phone: c.phone, email: c.email, company: c.company, city: '', notes: '', categoryId: tag.get(c.id) ?? null, leads: [ref], createdAt: l.created_at });
  }
  return [...mine.sort((a, b) => a.name.localeCompare(b.name)), ...fromLeads.values()];
}

export type ContactFilter = { search: string; category: string | 'none' | ''; source: 'all' | 'mine' | 'lead' };
export function filterContacts(rows: ContactRow[], f: ContactFilter): ContactRow[] {
  const q = f.search.trim().toLowerCase(); const qd = q.replace(/\D/g, '');
  return rows.filter(r =>
    (f.source === 'all' || r.source === f.source) &&
    (!f.category || (f.category === 'none' ? !r.categoryId : r.categoryId === f.category)) &&
    (!q || `${r.name} ${r.email} ${r.company} ${r.city} ${r.leads.map(l => l.title).join(' ')}`.toLowerCase().includes(q) || (qd.length >= 3 && normalisePhone(r.phone).includes(qd))));
}

/** WhatsApp chat link for a contact (Indian 10-digit numbers get the 91 country code). */
export function whatsappChatUrl(phone: string): string {
  const d = normalisePhone(phone);
  return d ? `https://wa.me/${d.length === 10 ? `91${d}` : d}` : '';
}
