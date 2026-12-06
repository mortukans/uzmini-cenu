/**
 * useLevel — THE single source of the player's level/XP for the whole UI
 * (N-2). Home, Profile, the session Summary and the Album all read the level
 * from here, so the ring, the bars and the discs can never disagree again.
 *
 * It derives everything from lifetime XP (`getXp`) with the one formula in
 * gameConfig (level n→n+1 needs 500 + 250·(n−1) XP), refreshes on focus, and
 * returns the translated title plus the bar fill ratio. The Summary screen adds
 * this session's XP before SUMMARY, so reading lifetime XP here still shows the
 * level the player just reached.
 */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getXp } from './storage';
import { levelFromXp, titleForLevel } from './gameConfig';

const TITLE_IDX: Record<ReturnType<typeof titleForLevel>, number> = {
  spectator: 1, haggler: 2, marketWolf: 3, oracle: 4,
};

export interface LevelInfo {
  level: number;
  /** XP accumulated inside the current level. */
  intoLevel: number;
  /** XP the current level spans (level n→n+1). */
  levelSpan: number;
  /** XP still needed to reach the next level. */
  toNext: number;
  /** Fill ratio of the level bar, 0..1. */
  pct: number;
  /** i18n key suffix of the band title, 1..4. */
  titleIdx: number;
  /** Localised band title (Skatītājs / Kaulētājs / Tirgus vilks / Cenu orākuls). */
  title: string;
  /** Lifetime XP, raw. */
  xp: number;
}

export function useLevel(): LevelInfo {
  const { t } = useTranslation();
  const [xp, setXp] = useState(0);
  useFocusEffect(useCallback(() => { let on = true; void getXp().then((v) => { if (on) setXp(v); }); return () => { on = false; }; }, []));

  const { level, intoLevel, levelSpan } = levelFromXp(xp);
  const titleIdx = TITLE_IDX[titleForLevel(level)];
  return {
    level, intoLevel, levelSpan,
    toNext: levelSpan - intoLevel,
    pct: levelSpan > 0 ? intoLevel / levelSpan : 0,
    titleIdx,
    title: t(`level.title.${titleIdx}`),
    xp,
  };
}
