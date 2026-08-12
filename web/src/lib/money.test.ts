import { describe, expect, it } from 'vitest';
import { formatDeltaPaise, formatPaise } from './money';

describe('formatPaise', () => {
  it('drops the decimals on a whole rupee amount', () => {
    expect(formatPaise(34000)).toBe('₹340');
  });

  it('keeps two decimals when there are paise', () => {
    expect(formatPaise(34050)).toBe('₹340.50');
  });

  it('groups in the Indian system', () => {
    expect(formatPaise(1_00_00_000)).toBe('₹1,00,000');
  });

  it('formats zero', () => {
    expect(formatPaise(0)).toBe('₹0');
  });
});

describe('formatDeltaPaise', () => {
  it('marks an increase', () => {
    expect(formatDeltaPaise(4000)).toBe('+₹40');
  });

  it('marks a reduction with a minus sign rather than a hyphen', () => {
    expect(formatDeltaPaise(-6000)).toBe('−₹60');
  });

  it('says nothing changes at zero', () => {
    expect(formatDeltaPaise(0)).toBe('No change');
  });
});
