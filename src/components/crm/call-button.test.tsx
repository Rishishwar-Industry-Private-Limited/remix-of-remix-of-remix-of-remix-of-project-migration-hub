import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CallButton } from './call-button';

const mocks = vi.hoisted(() => ({ action: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/crm.functions', () => ({ crmAction: mocks.action }));
const leadId = '33333333-3333-4333-8333-333333333333';
const show = (phone: string) => render(<QueryClientProvider client={new QueryClient()}><CallButton leadId={leadId} phone={phone} customer="Asha Verma" /></QueryClientProvider>);
afterEach(() => { cleanup(); mocks.action.mockReset(); });

describe('one-tap Call button', () => {
  it('opens the dialler, logs one call, then saves the result as a note', async () => {
    mocks.action.mockResolvedValue({ ok: true });
    show('98765 43210');
    const link = screen.getByRole('link', { name: 'Call Asha Verma' });
    expect(link.getAttribute('href')).toBe('tel:+919876543210');
    link.addEventListener('click', e => e.preventDefault());
    fireEvent.click(link);
    expect(mocks.action).toHaveBeenCalledTimes(1);
    expect(mocks.action.mock.calls[0]?.[0].data.data).toMatchObject({ leadId, kind: 'call' });
    fireEvent.click(await screen.findByLabelText('No answer', {}, { timeout: 2000 }));
    fireEvent.change(screen.getByPlaceholderText('What did they say? Next step?'), { target: { value: 'Try after 6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save result' }));
    await waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(2));
    expect(mocks.action.mock.calls[1]?.[0]).toEqual({ data: { kind: 'activity', data: { leadId, kind: 'note', body: 'Call result: No answer\nTry after 6' } } });
  });
  it('shows no Call button without a usable number', () => {
    show('123');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
