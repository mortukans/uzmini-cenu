/**
 * Leaderboard pinned "me" row (TestFlight 0.2.0): while a period / scope tab
 * was loading, a bare "1  Tu" row sat under the skeletons because `my_rank`
 * had resolved before the board.
 */
import { describe, expect, it } from 'vitest';
import { showPinnedRank } from './leaderboardView';

describe('showPinnedRank', () => {
  it('is hidden while the board of the selected tab is still loading, even when the rank is known', () => {
    expect(showPinnedRank({ hasUsername: true, boardLoaded: false, meInList: false, rank: 1 })).toBe(false);
  });

  it('is hidden when the user is already among the visible rows', () => {
    expect(showPinnedRank({ hasUsername: true, boardLoaded: true, meInList: true, rank: 1 })).toBe(false);
  });

  it('is hidden without a rank (not on the board, rank still loading) or without a username', () => {
    expect(showPinnedRank({ hasUsername: true, boardLoaded: true, meInList: false, rank: null })).toBe(false);
    expect(showPinnedRank({ hasUsername: true, boardLoaded: true, meInList: false, rank: undefined })).toBe(false);
    expect(showPinnedRank({ hasUsername: false, boardLoaded: true, meInList: false, rank: 412 })).toBe(false);
  });

  it('shows under a loaded board the user is genuinely not part of', () => {
    expect(showPinnedRank({ hasUsername: true, boardLoaded: true, meInList: false, rank: 412 })).toBe(true);
  });
});
