/**
 * A tiny queue of celebratory reward events (level-up moments, sticker unlocks)
 * surfaced by the global <RewardOverlay>. The game layer pushes; the overlay
 * shows them one at a time and shifts when each is dismissed.
 */
import { create } from 'zustand';
import type { StickerId } from './stickers';
import type { LevelTitleKey } from './gameConfig';

export type RewardEvent =
  | { kind: 'level'; level: number; title: LevelTitleKey }
  | { kind: 'sticker'; id: StickerId };

interface RewardState {
  queue: RewardEvent[];
  push: (events: RewardEvent[]) => void;
  shift: () => void;
}

export const useRewards = create<RewardState>((set) => ({
  queue: [],
  push: (events) => set((s) => (events.length ? { queue: [...s.queue, ...events] } : s)),
  shift: () => set((s) => ({ queue: s.queue.slice(1) })),
}));

export const pushRewards = (events: RewardEvent[]) => useRewards.getState().push(events);
