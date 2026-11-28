import { describe, expect, it } from 'vitest';
import { eligibleJuryStaff, initialFormDrafts, validateDraft, type FormDraft } from './configuration';
const staff = [{ user_id: 'sales', full_name: 'Sales staff', department: 'Sales', active: true }, { user_id: 'hr', full_name: 'HR staff', department: 'HR', active: true }, { user_id: 'inactive', full_name: 'Former employee', department: 'HR', active: false }];
const base: FormDraft = { id: 'funding', name: 'Funding', source: 'funding-programme', department: 'Sales', juryRequired: true, evaluationRequired: true, fields: [], stages: [], jury: [] };
describe('form configuration rules', () => {
 it('allows active Sales and HR employees as juries', () => expect(validateDraft({ ...base, jury: ['sales', 'hr'] }, staff)).toBeNull());
 it('rejects an external jury member', () => expect(validateDraft({ ...base, jury: ['external-investor'] }, staff)).not.toBeNull());
 it('rejects inactive company staff', () => expect(validateDraft({ ...base, jury: ['inactive'] }, staff)).not.toBeNull());
 it('excludes inactive staff from the picker', () => expect(eligibleJuryStaff(staff).map(s => s.user_id)).toEqual(['sales', 'hr']));
 it('prevents Education jury stages', () => expect(validateDraft({ ...base, source: 'education' }, staff)).not.toBeNull());
 it('prevents Education evaluation even without a jury', () => expect(validateDraft({ ...base, source: 'education', juryRequired: false }, staff)).not.toBeNull());
 it('starts Education without evaluation or jury configuration', () => { const edu = initialFormDrafts().find(f => f.source === 'education'); expect(edu?.juryRequired).toBe(false); expect(edu?.evaluationRequired).toBe(false); expect(edu?.stages).toEqual([]); });
 it('does not allow an external evaluator', () => expect(validateDraft({ ...base, stages: [{ id: 's', name: 'Review', kind: 'evaluation', department: 'HR', evaluator: 'external', approver: 'primary-admin' }] }, staff)).not.toBeNull());
});
