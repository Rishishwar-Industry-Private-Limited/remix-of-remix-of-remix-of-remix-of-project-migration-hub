import { describe, expect, it } from 'vitest';
import { coordinatorFromForm, defaultWorkloadColumns, parseWorkloadColumns, toggleWorkloadColumn } from './workload-columns';

describe('distribute leads columns', () => {
  it('shows applicant, contact number and coordinator by default', () => {
    expect(defaultWorkloadColumns).toEqual(expect.arrayContaining(['applicant', 'phone', 'coordinator']));
  });
  it('keeps the applicant column even if the saved choice dropped it', () => {
    expect(parseWorkloadColumns('["email"]')).toEqual(['applicant', 'email']);
  });
  it('ignores unknown or broken saved values', () => {
    expect(parseWorkloadColumns('["salary","phone"]')).toEqual(['applicant', 'phone']);
    expect(parseWorkloadColumns('not json')).toEqual(defaultWorkloadColumns);
  });
  it('adds and removes a column, but never the applicant', () => {
    expect(toggleWorkloadColumn(['applicant', 'phone'], 'coordinator')).toEqual(['applicant', 'phone', 'coordinator']);
    expect(toggleWorkloadColumn(['applicant', 'phone'], 'phone')).toEqual(['applicant']);
    expect(toggleWorkloadColumn(['applicant'], 'applicant')).toEqual(['applicant']);
  });
  it('reads the coordinator typed in an education form', () => {
    expect(coordinatorFromForm({ name: ' Nirbhay Trivedi ', mobile: '8290950872' })).toEqual({ name: 'Nirbhay Trivedi', phone: '8290950872' });
    expect(coordinatorFromForm({ name: '' })).toBeNull();
    expect(coordinatorFromForm(null)).toBeNull();
  });
});
