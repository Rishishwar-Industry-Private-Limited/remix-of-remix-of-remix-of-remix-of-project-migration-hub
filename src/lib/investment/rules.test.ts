import { describe, expect, it } from 'vitest';
import { calculateValuation, canInvestorSeeCounter, canInvestorWithdraw, canPublishFunding, canRevealIdentity, canStartupDecideOffer, investmentReceived } from './rules';

describe('investment valuation', () => {
  it('calculates ₹50 lakh for 10% as ₹5 crore post-money and ₹4.5 crore pre-money', () => {
    expect(calculateValuation(5_000_000, 10)).toEqual({ preMoney: 45_000_000, postMoney: 50_000_000 });
  });
  it('rejects zero amount and equity above 100%', () => {
    expect(() => calculateValuation(0, 10)).toThrow('amount');
    expect(() => calculateValuation(5_000_000, 101)).toThrow('Equity');
  });
});

describe('blind investor identity', () => {
  const complete = { agreements: true, conditions: true, compliance: true };
  it('does not reveal identity merely because an offer was accepted', () => {
    expect(canRevealIdentity({ status: 'accepted_in_principle', identityRevealed: false, checklist: complete, confirmedFunds: 5_000_000, offerAmount: 5_000_000 })).toBe(false);
  });
  it('reveals only after authorized closure, full confirmed funds and every checklist item', () => {
    expect(canRevealIdentity({ status: 'deal_closed', identityRevealed: true, checklist: complete, confirmedFunds: 5_000_000, offerAmount: 5_000_000 })).toBe(true);
    expect(canRevealIdentity({ status: 'deal_closed', identityRevealed: true, checklist: { ...complete, agreements: false }, confirmedFunds: 5_000_000, offerAmount: 5_000_000 })).toBe(false);
    expect(canRevealIdentity({ status: 'deal_closed', identityRevealed: true, checklist: complete, confirmedFunds: 4_999_999, offerAmount: 5_000_000 })).toBe(false);
  });
});

describe('RM-controlled offer and publication states', () => {
  it('does not let a startup decide while the bid awaits RM review', () => {
    expect(canStartupDecideOffer('rm_review')).toBe(false);
    expect(canStartupDecideOffer('startup_review')).toBe(true);
  });
  it('allows withdrawal only while the offer is still negotiable', () => {
    expect(canInvestorWithdraw('rm_review')).toBe(true);
    expect(canInvestorWithdraw('counter_rm_review')).toBe(true);
    expect(canInvestorWithdraw('deal_closed')).toBe(false);
  });
  it('shows counter terms only after RM releases them', () => {
    expect(canInvestorSeeCounter('counter_rm_review')).toBe(false);
    expect(canInvestorSeeCounter('counter_offer')).toBe(true);
  });
  it('requires both RILOYD Approved status and explicit admin approval to publish', () => {
    expect(canPublishFunding({ adminApproved: true, verificationStatus: 'riloyd_approved' })).toBe(true);
    expect(canPublishFunding({ adminApproved: false, verificationStatus: 'riloyd_approved' })).toBe(false);
    expect(canPublishFunding({ adminApproved: true, verificationStatus: 'verified' })).toBe(false);
  });
});

describe('confirmed investment funds', () => {
  it('counts confirmed receipts and tranches less refunds, never bids or pending receipts', () => {
    expect(investmentReceived([
      { kind: 'receipt', status: 'confirmed', amount: 3_000_000 },
      { kind: 'tranche', status: 'confirmed', amount: 2_500_000 },
      { kind: 'refund', status: 'confirmed', amount: 500_000 },
      { kind: 'receipt', status: 'pending', amount: 9_000_000 },
      { kind: 'commitment', status: 'confirmed', amount: 8_000_000 },
    ])).toBe(5_000_000);
  });
});
