/**
 * Home (screen 01): the Tirgus market stall — daily shop window + stall grid.
 *
 * v0.4.9: the daily card has two states. A (not played / in progress) is
 * unchanged; B (finished today) replaces the old Diena tab's score card: result
 * tags with points, "TAVS REZULTĀTS", the rank stamp (public.my_standing:
 * "12. vieta / no 318 šodien") and Skatīt čeku / Dalīties. The A → B
 * transition plays once, the first time Home shows a daily that was just
 * finished in this app run (src/game/homeDaily). Stall "rekords" = best
 * 10-round free-play total per category.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { getDaily, myStanding } from '../../src/api/rpc';
import { type CategoryFilter } from '../../src/api/types';
import { useAuth } from '../../src/auth/store';
import { encodeSessionId } from '../../src/game/machine';
import { sessionActions, useSession } from '../../src/game/session';
import { getDailyLocalResult, getDailyProgress, getHintTokens, getDailyStreak, getSoloBests, isOnboarded, setPrefs, type DailyLocalResult, type SoloBests } from '../../src/game/storage';
import { useHomeDaily } from '../../src/game/homeDaily';
import { dailyShareText, shareDaily } from '../../src/game/dailyShare';
import { useLevel } from '../../src/game/useLevel';
import { isConfigured } from '../../src/env';
import { currentLang } from '../../src/i18n';
import { screenView, track } from '../../src/analytics';
import { TirgusThemeProvider } from '../../src/ui/tirgus';
import { HomeView, type DailyState } from '../../src/ui/tirgus/home/HomeView';
import type { DailyDone } from '../../src/ui/tirgus/home/DailyCard';
import type { TagState } from '../../src/ui/tirgus/home/Clothesline';

const CATEGORIES: CategoryFilter[] = ['cars', 'flats', 'houses', 'all'];
const CELL_BAND: Record<string, 'good' | 'ok' | 'bad'> = { '🟩': 'good', '🟨': 'ok', '🟥': 'bad' };

const tagsFromGrid = (grid: string, points?: (number | null)[]): TagState[] =>
  Array.from(grid).map((c, i) => ({ band: CELL_BAND[c], points: points?.[i] ?? null }));

export default function HomeScreen() {
  const { t } = useTranslation();
  const profile = useAuth((a) => a.profile);
  const hasUsername = useAuth((a) => a.hasUsername);
  // Per-user local state is keyed by the auth user id: a link / restore /
  // sign-out / delete must never show the previous account's values.
  const uid = useAuth((a) => a.session?.user.id ?? null);
  const [bests, setBests] = useState<SoloBests>({});
  const [local, setLocal] = useState<DailyLocalResult | null>(null);
  const [progress, setProgress] = useState<{ day: string; cells: string[] } | null>(null);
  const lv = useLevel();
  const [streakDays, setStreakDays] = useState(0);
  const [hintTokens, setHintTokens] = useState(0);
  const [busyStall, setBusyStall] = useState<CategoryFilter | null>(null); // E-03

  const daily = useQuery({ queryKey: ['daily', uid], queryFn: getDaily, enabled: isConfigured, staleTime: 60_000 });

  useEffect(() => {
    void (async () => { if (!(await isOnboarded())) router.replace('/onboarding'); })();
  }, []);

  const reloadLocal = useCallback(() => {
    void getSoloBests().then(setBests);
    void getDailyLocalResult().then(setLocal);
    void getDailyProgress().then((p) => setProgress(p ? { day: p.day, cells: p.outcomes.map((o) => o.cell) } : null));
    void getDailyStreak().then((s) => setStreakDays(s?.days ?? 0));
    void getHintTokens().then(setHintTokens);
  }, []);

  // Clear the per-user values only when the auth user changes (never show the previous
  // account's state); a plain refocus just re-reads them. Clearing on every focus made a
  // local-only finished daily drop to state A for a frame and replay its A → B transition.
  const shownUid = useRef<string | null | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    screenView('home');
    if (shownUid.current !== uid) {
      shownUid.current = uid;
      setBests({}); setLocal(null); setProgress(null); setStreakDays(0); setHintTokens(0);
    }
    setBusyStall(null);
    reloadLocal();
    void daily.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]));

  // A daily finished today that never reached the summary / the board: complete it while Home is on
  // screen: on focus, on return to the app, and once the username is known (it loads late on a weak
  // connection, and nothing is sent without it).
  useFocusEffect(useCallback(() => {
    const settle = () => { void sessionActions.settleDaily().then((changed) => { if (changed) { reloadLocal(); void daily.refetch(); } }); };
    settle();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') settle(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, hasUsername]));

  // A new day's set arrived (foreground refetch), or a daily was submitted while Home is on screen.
  const submitted = useSession((st) => st.dailySubmitted);
  const setDay = daily.data?.day;
  useEffect(() => { reloadLocal(); }, [setDay, submitted, reloadLocal]);
  useEffect(() => {
    if (submitted?.synced) void daily.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted]);

  // Server truth first; the per-user local result only covers an anonymous/offline play of today's set.
  const localIsToday = Boolean(local && daily.data && local.day === daily.data.day);
  const serverResult = daily.data?.result ?? null;
  const dailyResult = serverResult ?? (localIsToday ? local : null);
  const progressToday = progress && daily.data && progress.day === daily.data.day ? progress : null;
  const resumeRound = progressToday ? progressToday.cells.length + 1 : null;

  // Rank stamp: only a synced (server) result is on the board.
  const standing = useQuery({
    queryKey: ['standing', 'global', 'day', uid],
    queryFn: () => myStanding('global', 'day'),
    enabled: isConfigured && hasUsername && Boolean(serverResult),
    staleTime: 30_000,
  });

  const onDaily = () => {
    track('home_daily_tap', { state: dailyResult ? 'played' : daily.isError ? 'error' : 'not_played' });
    if (dailyResult) { router.push('/daily/result'); return; }
    // No set yet (preparing / offline): retry here — the Diena tab no longer exists (v0.4.9).
    if (!daily.data) { void daily.refetch(); return; }
    track('daily_start', { daily_no: daily.data.number, resume: resumeRound != null });
    router.push('/play/daily');
  };

  // E-03: fetch round 1 + prefetch its photo before navigating, so the round arrives
  // complete (no dark skeleton). The tile shows a pressed spinner; after 1.5 s at most
  // we navigate anyway (the round screen then shows its on-theme loading state).
  const onStall = (c: CategoryFilter) => {
    if (busyStall) return;
    void setPrefs({ category: c });
    track('home_mode_tap', { mode: 'solo', category: c });
    const sid = encodeSessionId('solo', c);
    setBusyStall(c);
    void sessionActions.prepareAndWait({ mode: 'solo', category: c, sessionId: sid }).finally(() => {
      router.push(`/play/${sid}`);
    });
  };

  const dailyState: DailyState =
    daily.isLoading && isConfigured ? 'loading'
    : dailyResult ? 'done'
    : resumeRound ? 'progress'
    : daily.isError ? 'error'
    : 'new';

  // Per-round points under the tags: server receipt rows, else the local outcomes.
  const points = useMemo<(number | null)[] | undefined>(() => {
    if (serverResult?.rows?.length) return [...serverResult.rows].sort((a, b) => a.round_no - b.round_no).map((r) => r.score);
    if (localIsToday && local?.outcomes?.length) return [...local.outcomes].sort((a, b) => a.round_no - b.round_no).map((o) => o.score);
    return undefined;
  }, [serverResult, localIsToday, local]);

  const tags: TagState[] = dailyResult ? tagsFromGrid(dailyResult.grid, points)
    : progressToday ? tagsFromGrid(progressToday.cells.join(''))
    : [];

  const dailyDone: DailyDone | null = dailyResult ? {
    total: dailyResult.total,
    rank: standing.data?.rank ?? null,
    players: standing.data?.players ?? null,
    rankState: !hasUsername ? 'needsName' : standing.data?.rank != null ? 'ok' : 'pending',
  } : null;

  // One-time A → B transition: decided on the first render that shows this day as done,
  // and switched off for good once it has played (a remount or refocus shows B statically).
  const day = daily.data?.day ?? null;
  const revealFor = useRef<string | null>(null);
  const [revealPlayed, setRevealPlayed] = useState<string | null>(null);
  if (dailyState === 'done' && day && revealFor.current !== day && useHomeDaily.getState().pendingReveal === day) {
    revealFor.current = day;
  }
  const animateReveal = dailyState === 'done' && day != null && revealFor.current === day && revealPlayed !== day;
  const onRevealDone = () => {
    if (!day) return;
    useHomeDaily.getState().consume(day);
    setRevealPlayed(day);
  };

  const onShareDaily = () => {
    if (!dailyResult || !daily.data) return;
    const text = dailyShareText({ number: daily.data.number, total: dailyResult.total, grid: dailyResult.grid }, currentLang(), streakDays);
    void shareDaily(text, 'home');
  };

  // Midnight rollover while Home is open: back to state A with the new market number.
  const onCountdownZero = () => {
    revealFor.current = null;
    setTimeout(() => { reloadLocal(); void daily.refetch(); }, 1500);
  };

  return (
    <TirgusThemeProvider>
      <HomeView
        username={profile?.username ?? '—'}
        level={lv.level}
        intoLevel={lv.intoLevel}
        levelSpan={lv.levelSpan}
        title={lv.title}
        streakDays={streakDays}
        hintTokens={hintTokens}
        dailyNumber={daily.data?.number}
        dailyState={dailyState}
        tags={tags}
        nextInSeconds={null}
        dailyDone={dailyDone}
        animateDailyReveal={animateReveal}
        onDailyRevealDone={onRevealDone}
        stalls={CATEGORIES.map((c) => ({ key: c, label: t(`category.${c}`), record: bests[c] ?? 0 }))}
        onDaily={onDaily}
        onRetryDaily={() => { void daily.refetch(); }}
        onReceipt={() => { track('home_receipt_tap'); router.push('/daily/result'); }}
        onShareDaily={onShareDaily}
        onRankTap={() => router.push('/sign-in')}
        onCountdownZero={onCountdownZero}
        onProfile={() => router.push('/profile')}
        onStall={onStall}
        busyStall={busyStall}
      />
    </TirgusThemeProvider>
  );
}
