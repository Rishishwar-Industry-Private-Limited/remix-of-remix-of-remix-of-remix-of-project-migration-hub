import { describe, expect, it } from 'vitest';
import { enquiryCoordinator, needsServiceTicket, waitsForSupport } from './enquiry-routing';
import { splitEvenly } from './distribute';

describe('service enquiry routing', () => {
  it.each(['mentor', 'investor', 'startup', 'business'])('%s receives a service ticket', category => expect(needsServiceTicket('registration', category)).toBe(true));
  it.each(['funding', 'prototype'])('%s programme is excluded', category => expect(needsServiceTicket('registration', category)).toBe(false));
  it.each(['programme', 'young_innovators', 'education'])('%s is excluded', source => expect(needsServiceTicket(source)).toBe(false));
  it('contact never accepts referral attribution', () => expect(enquiryCoordinator('contact', 'BDE-001')).toBe(''));
  it('contact always waits for support', () => expect(waitsForSupport('contact', 'employee')).toBe(true));
  it('service keeps an employee referral', () => expect(enquiryCoordinator('service', 'bde-001')).toBe('BDE-001'));
  it('service without resolved referral waits with support', () => expect(waitsForSupport('service', null)).toBe(true));
  it('referred service stays with its employee', () => expect(waitsForSupport('service', 'employee')).toBe(false));
  it('consecutive batches share seven sales enquiries equally', () => {
    const counts = [...splitEvenly([1,2,3,4,5,6,7], ['a','b','c']).values()].map(v => v.length);
    expect(counts).toEqual([3,2,2]);
  });
});