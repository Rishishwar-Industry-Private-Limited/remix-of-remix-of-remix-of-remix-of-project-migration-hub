import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CallCoachPanel } from './call-coach';
import type { CallCoachResult } from '@/lib/crm/call-coach';

const mocks = vi.hoisted(() => ({ suggest: vi.fn(), action: vi.fn(), move: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/crm/call-coach.functions', () => ({ suggestCallFollowUp: mocks.suggest }));
vi.mock('@/lib/crm.functions', () => ({ crmAction: mocks.action, moveCrmLead: mocks.move }));

const leadId = '33333333-3333-4333-8333-333333333333';
const ownerId = '11111111-1111-4111-8111-111111111111';
const result: CallCoachResult = {
  summary: 'Customer needs an availability confirmation.', interest: 'warm',
  nextStep: 'Confirm availability with the operations team.', followUpInDays: 2,
  followUpChannel: 'email', followUpMessage: 'We will confirm availability. Team RILOYD',
  suggestedStage: 'qualified', stageReason: 'Needs identified.',
};
function openCoach() {
  render(<QueryClientProvider client={new QueryClient()}><CallCoachPanel initialLeadId={leadId} d={{
    role: 'BDE', userId: ownerId, today: '2026-11-22', customers: [],
    leads: [{ id: leadId, owner_id: ownerId, title: 'Manpower enquiry', customer_id: '22222222-2222-4222-8222-222222222222',
      amount: 5000, campaign_id: null, created_at: '2026-11-22', next_follow_up: null, notes: '',
      referral_code: null, source: 'website', source_id: null, stage: 'contacted', support_intake_pending: false, website_lead_at: null, updated_at: '2026-11-22' }],
  }} /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Lead information'), { target: { value: 'Needs two workers by Friday' } });
  fireEvent.change(screen.getByLabelText('Call notes'), { target: { value: 'Asked to confirm availability and send an email' } });
}
beforeEach(() => {
  vi.clearAllMocks(); mocks.suggest.mockResolvedValue({ result, error: null });
  mocks.action.mockResolvedValue({}); mocks.move.mockResolvedValue({});
});
afterEach(cleanup);
describe('CRM follow-up review', () => {
  it('sends lead information and notes together, then saves the reviewed draft without moving stage', async () => {
    openCoach();
    fireEvent.click(screen.getByRole('button', { name: 'Suggest next step' }));
    await screen.findByLabelText('Next step');
    expect(mocks.suggest).toHaveBeenCalledWith({ data: { leadId, leadDetails: 'Needs two workers by Friday', kind: 'call', notes: 'Asked to confirm availability and send an email', language: 'English' } });
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    fireEvent.change(screen.getByLabelText('Follow-up message'), { target: { value: 'Confirmed Friday availability. Team RILOYD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to lead + create follow-up' }));
    await waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(2));
    expect(mocks.action).toHaveBeenNthCalledWith(1, { data: { kind: 'activity', data: { leadId, kind: 'call', body: 'Lead information: Needs two workers by Friday\n\nAsked to confirm availability and send an email\n\nSummary: Customer needs an availability confirmation.\nNext step: Confirm availability with the operations team.\nFollow-up draft: Confirmed Friday availability. Team RILOYD' } } });
    expect(mocks.action).toHaveBeenNthCalledWith(2, { data: { kind: 'task', data: { title: 'Manpower enquiry: Confirm availability with the operations team.', ownerId, dueDate: '2026-11-24', priority: 'normal' } } });
    expect(mocks.move).not.toHaveBeenCalled();
  });
  it('preserves notes when AI access is denied and never saves automatically', async () => {
    mocks.suggest.mockResolvedValue({ result: null, error: 'AI access is not available for this workspace.' });
    openCoach(); fireEvent.click(screen.getByRole('button', { name: 'Suggest next step' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Call notes')).toHaveValue('Asked to confirm availability and send an email');
    expect(screen.getByLabelText('Lead information')).toHaveValue('Needs two workers by Friday');
    expect(mocks.action).not.toHaveBeenCalled();
  });
  it('discards a stale suggestion when conversation notes change', async () => {
    openCoach(); fireEvent.click(screen.getByRole('button', { name: 'Suggest next step' }));
    await screen.findByLabelText('Next step');
    fireEvent.change(screen.getByLabelText('Call notes'), { target: { value: 'Customer has now postponed hiring until January' } });
    expect(screen.queryByLabelText('Next step')).toBeNull();
    expect(mocks.action).not.toHaveBeenCalled();
  });
});