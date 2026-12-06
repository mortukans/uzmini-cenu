/** Home (screen 01): the Tirgus market stall — daily shop window + stall grid. */
import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { getDaily } from '../../src/api/rpc';
import { type CategoryFilter } from '../../src/api/types';
import { useAuth } from '../../src/auth/store';
import { encodeSessionId } from '../../src/game/machine';
import { getDailyLocalResult, getDailyProgress, getHintTokens, getDailyStreak, getPrefs, getStreakBests, getXp, isOnboarded, setPrefs, type StreakBests } from '../../src/game/storage';
import { levelFromXp, titleForLevel } from '../../src/game/gameConfig';
import { isConfigured } from '../../src/env';
import { screenView, track } from '../../src/analytics';
import { TirgusThemeProvider } from '../../src/ui/tirgus';
import { HomeView, type DailyState } from '../../src/ui/tirgus/home/HomeView';
import type { TagState } from '../../src/ui/tirgus/home/Clothesline';

const CATEGORIES: CategoryFilter[] = ['cars', 'flats', 'houses', 'all'];
const CELL_BAND: Record<string, 'good' | 'ok' | 'bad'> = { '🟩': 'good', '🟨': 'ok', '🟥': 'bad' };
const TITLE_LV: Record<string, string> = { spectator: 'Skatītājs', haggler: 'Kaulētājs', marketWolf: 'Tirgus vilks', oracle: 'Cenu orākuls' };

const tagsFromGrid = (grid: string): TagState[] => Array.from(grid).map((c) => ({ band: CELL_BAND[c] }));

export default function HomeScreen() {
  const { t } = useTranslation();
  const profile = useAuth((a) => a.profile);
  // Per-user local state is keyed by the auth user id: a link / restore /
  // sign-out / delete must never show the previous account's values.
  const uid = useAuth((a) => a.session?.user.id ?? null);
  const [bests, setBests] = useState<StreakBests>({});
  const [local, setLocal] = useState<{ day: string; total: number; grid: string } | null>(null);
  const [progress, setProgress] = useState<{ day: string; cells: string[] } | null>(null);
  const [xp, setXp] = useState(0);
  const [streakDays, setStreakDays] = useState(0);
  const [hintTokens, setHintTokens] = useState(0);

  const daily = useQuery({ queryKey: ['daily', uid], queryFn: getDaily, enabled: isConfigured, staleTime: 60_000 });

  useEffect(() => {
    void (async () => { if (!(await isOnboarded())) router.replace('/onboarding'); })();
  }, []);

  useFocusEffect(useCallback(() => {
    screenView('home');
    setBests({}); setLocal(null); setProgress(null); setXp(0); setStreakDays(0); setHintTokens(0);
    void getStreakBests().then(setBests);
    void getDailyLocalResult().then(setLocal);
    void getDailyProgress().then((p) => setProgress(p ? { day: p.day, cells: p.outcomes.map((o) => o.cell) } : null));
    void getXp().then(setXp);
    void getDailyStreak().then((s) => setStreakDays(s?.days ?? 0));
    void getHintTokens().then(setHintTokens);
    void daily.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]));

  // Server truth first; the per-user local result only covers an anonymous/offline play of today's set.
  const localIsToday = Boolean(local && daily.data && local.day === daily.data.day);
  const dailyResult = daily.data?.result ?? (localIsToday ? local : null);
  const progressToday = progress && daily.data && progress.day === daily.data.day ? progress : null;
  const resumeRound = progressToday ? progressToday.cells.length + 1 : null;

  const onDaily = () => {
    track('home_daily_tap', { state: dailyResult ? 'played' : daily.isError ? 'error' : 'not_played' });
    if (dailyResult) { router.push('/daily/result'); return; }
    if (!daily.data) { router.push('/daily'); return; }
    track('daily_start', { daily_no: daily.data.number, resume: resumeRound != null });
    router.push('/play/daily');
  };

  const onStall = (c: CategoryFilter) => {
    void setPrefs({ category: c });
    track('home_mode_tap', { mode: 'solo', category: c });
    router.push(`/play/${encodeSessionId('solo', c)}`);
  };

  const dailyState: DailyState =
    daily.isLoading && isConfigured ? 'loading'
    : dailyResult ? 'done'
    : resumeRound ? 'progress'
    : daily.isError ? 'error'
    : 'new';

  const tags: TagState[] = dailyResult ? tagsFromGrid(dailyResult.grid)
    : progressToday ? tagsFromGrid(progressToday.cells.join(''))
    : [];

  const lv = levelFromXp(xp);

  return (
    <TirgusThemeProvider>
      <HomeView
        username={profile?.username ?? '—'}
        level={lv.level}
        intoLevel={lv.intoLevel}
        levelSpan={lv.levelSpan}
        title={TITLE_LV[titleForLevel(lv.level)] ?? ''}
        streakDays={streakDays}
        hintTokens={hintTokens}
        dailyNumber={daily.data?.number}
        dailyState={dailyState}
        tags={tags}
        nextInSeconds={null}
        stalls={CATEGORIES.map((c) => ({ key: c, label: t(`category.${c}`), record: bests[c] ?? 0 }))}
        onDaily={onDaily}
        onRetryDaily={() => { void daily.refetch(); }}
        onProfile={() => router.push('/profile')}
        onStall={onStall}
        onLeaderboard={() => { track('home_leaderboard_tap'); router.push('/leaderboard'); }}
      />
    </TirgusThemeProvider>
  );
}
