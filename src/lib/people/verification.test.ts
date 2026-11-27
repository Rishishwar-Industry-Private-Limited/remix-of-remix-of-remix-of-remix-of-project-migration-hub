import {describe,expect,it} from 'vitest';
import {verificationKind,verificationLabels,verificationStatus} from './verification';
describe('Owner verification categories',()=>{
 it('uses the three approved labels',()=>{expect(Object.values(verificationLabels)).toEqual(['Verified','Non-verified','RILOYD Approved']);});
 it('unclassified profiles are never implicitly verified',()=>{expect(verificationStatus(undefined)).toBe('non_verified');expect(verificationStatus('invented')).toBe('non_verified');expect(verificationStatus('riloyd_approved')).toBe('riloyd_approved');});
});
describe('Public verification dropdown',()=>{
 it('offers employee, volunteer and letter checks only',()=>{expect(verificationKind('employee')).toBe('employee');expect(verificationKind('volunteer')).toBe('volunteer');expect(verificationKind('letter')).toBe('letter');});
 it('keeps legacy hash links and never selects the removed association check',()=>{expect(verificationKind(undefined,'#letters')).toBe('letter');expect(verificationKind(undefined,'#verify-volunteer')).toBe('volunteer');expect(verificationKind(undefined,'#affiliation')).toBe('employee');});
});
