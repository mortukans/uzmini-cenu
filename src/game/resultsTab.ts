/**
 * Rezultāti tab state (v0.4.9 §3). The leaderboard became a tab and remembers
 * its last period + scope while the app is running (in memory only: a cold
 * start opens on the default, Šodien · Globāli). The daily receipt's
 * "Rezultāti →" link calls openToday() before switching to the tab.
 */
import { create } from 'zustand';

export type ResultsPeriod = 'day' | 'week' | 'all';
export type ResultsScope = 'global' | 'friends';

interface ResultsTabState {
  period: ResultsPeriod;
  scope: ResultsScope;
  setPeriod: (p: ResultsPeriod) => void;
  setScope: (s: ResultsScope) => void;
  /** Šodien · Globāli (the receipt link). */
  openToday: () => void;
}

export const RESULTS_DEFAULT: { period: ResultsPeriod; scope: ResultsScope } = { period: 'day', scope: 'global' };

export const useResultsTab = create<ResultsTabState>((set) => ({
  ...RESULTS_DEFAULT,
  setPeriod: (period) => set({ period }),
  setScope: (scope) => set({ scope }),
  openToday: () => set({ ...RESULTS_DEFAULT }),
}));
