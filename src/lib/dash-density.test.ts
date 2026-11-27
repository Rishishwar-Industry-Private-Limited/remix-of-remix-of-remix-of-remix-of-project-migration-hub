import { describe, expect, it } from 'vitest';
import { readDashDensity } from './dash-density';

describe('dashboard density preference', () => {
  it('defaults to 85% (15% smaller)', () => {
    expect(readDashDensity(null)).toBe('85');
    expect(readDashDensity(undefined)).toBe('85');
  });
  it('retains standard and extra compact choices', () => {
    expect(readDashDensity('100')).toBe('100');
    expect(readDashDensity('75')).toBe('75');
  });
  it('rejects invalid or extreme stored sizes', () => {
    expect(readDashDensity('0')).toBe('85');
    expect(readDashDensity('500')).toBe('85');
  });
});