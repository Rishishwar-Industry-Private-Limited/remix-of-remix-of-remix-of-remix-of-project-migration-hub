import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApplicantPortal } from './applicant-portal';

const mocks = vi.hoisted(() => ({ track: vi.fn(), pdf: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('@/lib/applications/tracker.functions', () => ({ trackApplication: mocks.track }));
vi.mock('@/lib/exam/scholarship.functions', () => ({ applicantScholarshipLetter: vi.fn().mockResolvedValue({ status: 'none', letter: null }) }));
vi.mock('@/lib/receipt-pdf', () => ({ receiptPdf: mocks.pdf }));
afterEach(() => { cleanup(); mocks.track.mockReset(); mocks.pdf.mockReset(); });

const steps = [{ label: 'Form submitted', state: 'done', note: '' }, { label: 'Payment confirmed', state: 'done', note: '' }, { label: 'Under evaluation', state: 'current', note: '' }, { label: 'Jury pitch / Shortlisted', state: 'todo', note: '' }];
const receipt = { ref: 'RIL-1', date: '24 Nov 2026', party: 'Asha Verma', amount: 1500, mode: 'Online payment · Transaction ID TXN9', utr: 'UTR55', description: 'Funding Programme fee — application RIL-1', status: 'Verified' };
function signIn() {
  render(<ApplicantPortal />);
  fireEvent.change(screen.getByLabelText('Reference / acknowledgement number'), { target: { value: 'RIL-1' } });
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9876543210' } });
  fireEvent.click(screen.getByRole('button', { name: 'Open my application' }));
}

describe('applicant portal', () => {
  it('signs in with reference + mobile and downloads the receipt of a verified payment', async () => {
    mocks.track.mockResolvedValue({ reference: 'RIL-1', programme: 'Funding Programme', firstName: 'Asha', submittedOn: '2026-11-20T05:00:00Z', steps, jury: [], payment: { state: 'paid', label: 'Payment verified', amount: 1500 }, receipt });
    signIn();
    expect(await screen.findByText('Payment verified')).toBeTruthy();
    expect(mocks.track).toHaveBeenCalledWith({ data: { reference: 'RIL-1', phone: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Download receipt (PDF)' }));
    await waitFor(() => expect(mocks.pdf).toHaveBeenCalledWith(receipt));
  });
  it('shows no receipt while the payment is being checked', async () => {
    mocks.track.mockResolvedValue({ reference: 'RIL-1', programme: 'Funding Programme', firstName: 'Asha', submittedOn: '2026-11-20T05:00:00Z', steps, jury: [], payment: { state: 'checking', label: 'Payment received — being checked', amount: 1500 }, receipt: null });
    signIn();
    expect(await screen.findByText('Payment received — being checked')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download receipt (PDF)' })).toBeNull();
  });
  it('shows the error when reference and mobile do not match', async () => {
    mocks.track.mockRejectedValue(new Error("We couldn't find an application with this reference number and mobile number. Check both and try again."));
    signIn();
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't find/);
  });
});
