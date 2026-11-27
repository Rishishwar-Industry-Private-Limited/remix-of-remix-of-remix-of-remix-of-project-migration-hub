import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MyContacts } from './my-contacts';

const db = vi.hoisted(() => ({ inserts: [] as { table: string; row: unknown }[], deletes: [] as string[] }));
vi.mock('@/integrations/supabase/client', () => {
  const rows: Record<string, unknown[]> = {
    crm_contact_categories: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Hot prospect', color: 'red' }],
    crm_my_contacts: [{ id: 'c1', full_name: 'Ravi', phone: '9876543210', email: '', company: '', city: 'Indore', notes: '', category_id: '11111111-1111-4111-8111-111111111111', created_at: '2026-11-20' }],
    crm_lead_contact_tags: [],
  };
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    const done = { data: rows[table], error: null };
    for (const m of ['select', 'order', 'limit', 'eq']) q[m] = () => q;
    q['then'] = (r: (v: typeof done) => unknown) => Promise.resolve(done).then(r);
    q['insert'] = (row: unknown) => { db.inserts.push({ table, row }); return Promise.resolve({ error: null }); };
    q['delete'] = () => { db.deletes.push(table); return { eq: () => Promise.resolve({ error: null }) }; };
    return q;
  };
  return { supabase: { from: chain } };
});

const wrap = () => render(<QueryClientProvider client={new QueryClient()}><MyContacts userId="me"
  leads={[{ id: 'l1', title: 'Prototype funding', stage: 'new', customer_id: 'k1', owner_id: 'me', created_at: '2026-11-22' }, { id: 'l2', title: 'Someone else', stage: 'new', customer_id: 'k2', owner_id: 'other', created_at: '2026-11-22' }]}
  customers={[{ id: 'k1', full_name: 'Asha', phone: '9123456789', email: '', company: 'Asha Labs' }, { id: 'k2', full_name: 'Not mine', phone: '9000000000', email: '', company: '' }]} /></QueryClientProvider>);

beforeEach(() => { db.inserts = []; db.deletes = []; vi.spyOn(window, 'confirm').mockReturnValue(true); });
afterEach(cleanup);

describe('Sales "My contacts"', () => {
  it('shows my own contacts and the contacts of my own leads, not other people’s leads', async () => {
    wrap();
    expect(await screen.findByText('Ravi')).toBeTruthy();
    expect(screen.getByText('Asha')).toBeTruthy();
    expect(screen.queryByText('Not mine')).toBeNull();
    expect(screen.getByText(/Prototype funding/)).toBeTruthy();
  });
  it('adds a new category and removes one (contacts stay)', async () => {
    wrap();
    await screen.findByText('Ravi');
    fireEvent.click(screen.getByRole('button', { name: /Categories/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('New category name'), { target: { value: 'College contacts' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Add/ }));
    await vi.waitFor(() => expect(db.inserts).toEqual([{ table: 'crm_contact_categories', row: { name: 'College contacts', color: 'blue' } }]));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove category Hot prospect' }));
    await vi.waitFor(() => expect(db.deletes).toEqual(['crm_contact_categories']));
  });
  it('refuses a category name I already have', async () => {
    wrap();
    await screen.findByText('Ravi');
    fireEvent.click(screen.getByRole('button', { name: /Categories/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('New category name'), { target: { value: 'hot prospect' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Add/ }));
    expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent', 'You already have this category.');
    expect(db.inserts).toEqual([]);
  });
});
