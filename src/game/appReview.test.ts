import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: vi.fn(), setItem: vi.fn() } }));
vi.mock('../analytics', () => ({ track: vi.fn() }));

const { shouldAskForReview } = await import('./appReview');
const now = Date.parse('2026-12-20T18:00:00Z');

describe('rate-the-app rule', () => {
  it('waits for dailies on 3 different days', () => {
    expect(shouldAskForReview({ days: ['2026-12-18', '2026-12-19'], lastAsked: null }, now)).toBe(false);
    expect(shouldAskForReview({ days: ['2026-12-19', '2026-12-19', '2026-12-20'], lastAsked: null }, now)).toBe(false);
    expect(shouldAskForReview({ days: ['2026-12-18', '2026-12-19', '2026-12-20'], lastAsked: null }, now)).toBe(true);
  });
  it('asks at most once every 120 days', () => {
    const days = ['2026-12-18', '2026-12-19', '2026-12-20'];
    expect(shouldAskForReview({ days, lastAsked: '2026-10-01T00:00:00Z' }, now)).toBe(false);
    expect(shouldAskForReview({ days, lastAsked: '2026-08-01T00:00:00Z' }, now)).toBe(true);
  });
});
