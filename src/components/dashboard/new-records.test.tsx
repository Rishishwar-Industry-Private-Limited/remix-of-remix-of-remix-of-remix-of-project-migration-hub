import { describe, expect, it, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { NewRecordTag, NewRecordsBar, NewRecordsProvider, useNewRecords } from './new-records';

const recent = new Date(Date.now() - 3_600_000).toISOString();
const old = new Date(Date.now() - 100 * 3_600_000).toISOString();
const rows = [{ id: 'a', createdAt: recent, label: 'Lead A' }, { id: 'b', createdAt: recent, label: 'Lead B' }, { id: 'c', createdAt: old, label: 'Lead C' }];

function List() {
  const fresh = useNewRecords('test-leads');
  return <div>
    <NewRecordsBar what="leads" count={fresh.count(rows)} onSeeAll={fresh.seeAll} />
    {rows.map(r => <button key={r.id} type="button" onClick={() => fresh.open(r.id)}>{r.label}{fresh.isNew(r.id, r.createdAt) && <NewRecordTag />}</button>)}
  </div>;
}
const tagged = () => screen.queryAllByRole('button').filter(b => b.querySelector('[aria-label="New"]')).map(b => b.textContent);

describe('New tags in a dashboard list', () => {
  beforeEach(() => window.localStorage.clear());
  it('tags only recent unopened records, and opening one removes its tag', () => {
    render(<NewRecordsProvider uid="u1"><List /></NewRecordsProvider>);
    expect(tagged()).toEqual(['Lead A', 'Lead B']);
    expect(screen.getByRole('status').textContent).toContain('2 new leads');
    act(() => { fireEvent.click(screen.getByText('Lead A')); });
    expect(tagged()).toEqual(['Lead B']);
  });
  it('"Mark all as seen" clears every tag and is remembered for the same person', () => {
    const { unmount } = render(<NewRecordsProvider uid="u1"><List /></NewRecordsProvider>);
    act(() => { fireEvent.click(screen.getByText('Mark all as seen')); });
    expect(tagged()).toEqual([]);
    unmount();
    render(<NewRecordsProvider uid="u1"><List /></NewRecordsProvider>);
    expect(tagged()).toEqual([]);
  });
  it('another person on the same device still sees the tags', () => {
    const { unmount } = render(<NewRecordsProvider uid="u1"><List /></NewRecordsProvider>);
    act(() => { fireEvent.click(screen.getByText('Mark all as seen')); });
    unmount();
    render(<NewRecordsProvider uid="u2"><List /></NewRecordsProvider>);
    expect(tagged()).toEqual(['Lead A', 'Lead B']);
  });
  it('the word "New" is not part of the row text, so table downloads skip it', () => {
    render(<NewRecordsProvider uid="u1"><List /></NewRecordsProvider>);
    expect(screen.getByText('Lead A').textContent).toBe('Lead A');
  });
});
