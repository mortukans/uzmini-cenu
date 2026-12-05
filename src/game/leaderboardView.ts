/**
 * Leaderboard "me" row pinned under the list (app/leaderboard.tsx): only once
 * the board of the selected tab has loaded and the user is genuinely not among
 * its rows. 0.2.0 drew a bare "1  Tu" under the skeletons while switching tabs,
 * because `my_rank` resolved before the board did.
 */
export function showPinnedRank(a: { hasUsername: boolean; boardLoaded: boolean; meInList: boolean; rank: number | null | undefined }): boolean {
  return a.hasUsername && a.boardLoaded && !a.meInList && a.rank != null;
}
