import { describe, expect, it } from 'vitest';
import { isMenuGroupOpen, readClosedGroups, toggleMenuGroup } from './dash-menu';

describe('side-menu drop-down sections', () => {
  it('a closed section stays closed', () => {
    expect(isMenuGroupOpen(['Sales'], 'Sales', ['pipeline', 'inbox'], 'overview')).toBe(false);
  });
  it('the section holding the open page is always shown, even if closed', () => {
    expect(isMenuGroupOpen(['Sales'], 'Sales', ['pipeline', 'inbox'], 'inbox')).toBe(true);
  });
  it('sections start open', () => {
    expect(isMenuGroupOpen([], 'Sales', ['pipeline'], 'overview')).toBe(true);
  });
  it('clicking a section header opens and closes it', () => {
    expect(toggleMenuGroup([], 'Sales')).toEqual(['Sales']);
    expect(toggleMenuGroup(['Sales', 'Team'], 'Sales')).toEqual(['Team']);
  });
  it('ignores broken saved values', () => {
    expect(readClosedGroups('not json')).toEqual([]);
    expect(readClosedGroups('{"a":1}')).toEqual([]);
    expect(readClosedGroups('["Sales",3]')).toEqual(['Sales']);
  });
});
