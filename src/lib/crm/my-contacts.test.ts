import { describe, expect, it } from 'vitest';
import { categoryNameProblem, contactSchema, filterContacts, mergeContacts, normalisePhone, whatsappChatUrl } from './my-contacts';

const me = 'me';
const own = [{ id: 'c1', full_name: 'Ravi', phone: '9876543210', email: '', company: '', city: 'Indore', notes: '', category_id: 'hot', created_at: '2026-11-20' }];
const customers = [
  { id: 'k1', full_name: 'Ravi Kumar', phone: '+91 98765 43210', email: '', company: '' },
  { id: 'k2', full_name: 'Asha', phone: '9123456789', email: 'asha@x.in', company: 'Asha Labs' },
  { id: 'k3', full_name: 'Other BDE lead', phone: '9000000000', email: '', company: '' },
];
const leads = [
  { id: 'l1', title: 'Funding', stage: 'contacted', customer_id: 'k1', owner_id: me, created_at: '2026-11-21' },
  { id: 'l2', title: 'Prototype', stage: 'new', customer_id: 'k2', owner_id: me, created_at: '2026-11-22' },
  { id: 'l3', title: 'Not mine', stage: 'new', customer_id: 'k3', owner_id: 'someone', created_at: '2026-11-22' },
];

describe('My contacts list', () => {
  const rows = mergeContacts(own, customers, leads, [{ customer_id: 'k2', category_id: 'partner' }], me);
  it('shows my own contacts and the contacts of my own leads only', () => expect(rows.map(r => r.name)).toEqual(['Ravi', 'Asha']));
  it('a lead contact already in my book (same mobile) is shown once, with the lead attached', () => expect(rows[0]!.leads.map(l => l.id)).toEqual(['l1']));
  it('a lead contact keeps the category I gave it', () => expect(rows[1]).toMatchObject({ source: 'lead', categoryId: 'partner', company: 'Asha Labs' }));
  it('filters by category, "no category", source and search (name or mobile digits)', () => {
    expect(filterContacts(rows, { search: '', category: 'hot', source: 'all' }).map(r => r.name)).toEqual(['Ravi']);
    expect(filterContacts(rows, { search: '', category: 'none', source: 'all' })).toEqual([]);
    expect(filterContacts(rows, { search: '', category: '', source: 'lead' }).map(r => r.name)).toEqual(['Asha']);
    expect(filterContacts(rows, { search: '91234', category: '', source: 'all' }).map(r => r.name)).toEqual(['Asha']);
    expect(filterContacts(rows, { search: 'prototype', category: '', source: 'all' }).map(r => r.name)).toEqual(['Asha']);
  });
});

describe('contact details', () => {
  it('mobile numbers are stored as 10 digits', () => { expect(normalisePhone('+91 98765-43210')).toBe('9876543210'); expect(normalisePhone('09876543210')).toBe('9876543210'); });
  it('needs a name and a mobile or email', () => {
    expect(contactSchema.safeParse({ full_name: 'A', phone: '', email: '', company: '', city: '', notes: '', category_id: null }).success).toBe(false);
    expect(contactSchema.parse({ full_name: 'A', phone: '+91 98765 43210', email: '', company: '', city: '', notes: '', category_id: null }).phone).toBe('9876543210');
    expect(contactSchema.safeParse({ full_name: 'A', phone: '12', email: '', company: '', city: '', notes: '', category_id: null }).success).toBe(false);
  });
  it('category names: required, under 40 characters, not repeated', () => {
    expect(categoryNameProblem(' ', [])).toMatch(/Write/);
    expect(categoryNameProblem('x'.repeat(41), [])).toMatch(/40/);
    expect(categoryNameProblem(' hot ', ['Hot'])).toMatch(/already/);
    expect(categoryNameProblem('Partner', ['Hot'])).toBe('');
  });
  it('WhatsApp link adds India code to 10-digit numbers', () => expect(whatsappChatUrl('98765 43210')).toBe('https://wa.me/919876543210'));
});
