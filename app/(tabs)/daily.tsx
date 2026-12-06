/** Daily tab: intro or status (docs/11 §2.7). The full intro lives in daily/index. */
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { getDaily } from '../../src/api/rpc';
import { useAuth } from '../../src/auth/store';
import { isConfigured } from '../../src/env';
import { getDailyLocalResult, getDailyProgress, getDailyStreak, getStreakBests, type DailyLocalResult, type StreakBests } from '../../src/game/storage';
import { encodeSessionId } from '../../src/game/machine';
import { type CategoryFilter } from '../../src/api/types';
import { formatDay, rigaDay } from '../../src/game/time';
import { currentLang } from '../../src/i18n';
import { screenView, track } from '../../src/analytics';
import { Button, CountdownText, Screen, Skeleton } from '../../src/ui/components';
import { colors, radius, spacing, type } from '../../src/ui/theme';

export default function DailyTab() {
  const { t } = useTranslation();
  const lang = currentLang();
  // get_daily is server truth per user (`already_played` / `result`): the query
  // is keyed by the auth user id so a link / restore / sign-out never shows the
  // previous account's result, and it is re-fetched on every focus.
  const uid = useAuth((a) => a.session?.user.id ?? null);
  const daily = useQuery({ queryKey: ['daily', uid], queryFn: getDaily, enabled: isConfigured, staleTime: 60_000, retry: 2 });
  const [local, setLocal] = useState<DailyLocalResult | null>(null);
  const [resume, setResume] = useState<number | null>(null);
  const [streakDays, setStreakDays] = useState(0);
  const [bests, setBests] = useState<StreakBests>({});

  useFocusEffect(useCallback(() => {
    screenView('daily_tab');
    void daily.refetch();
    // Per-user local state: drop the previous values, then read them for the current uid.
    setLocal(null); setResume(null); setStreakDays(0);
    void getDailyLocalResult().then(setLocal);
    void getDailyProgress().then((p) => setResume(p && p.day === daily.data?.day ? p.outcomes.length + 1 : null));
    void getDailyStreak().then((s) => setStreakDays(s?.days ?? 0));
    setBests({});
    void getStreakBests().then(setBests);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, daily.data?.day]));

  const startStreak = (c: CategoryFilter) => {
    track('home_mode_tap', { mode: 'streak', category: c });
    router.push(`/play/${encodeSessionId('streak', c)}`);
  };

  const set = daily.data;
  // Server truth first; the local (per-user) result only stands in for an anonymous/offline play of
  // today's set. It is only ever used when it is for the day shown: the record keeps the last played
  // day's result until the next one is finished, and must not appear under another day's number.
  const localToday = set && local?.day === set.day ? local : null;
  const result = set?.result ?? localToday;
  // Offline: get_daily is unknown, so "today" is the Riga day by the device clock.
  const localUnsynced = local && local.day === rigaDay() && !local.synced ? local : null;
  const preparing = daily.isError && String((daily.error as Error)?.message ?? '').includes('daily_not_ready');

  const start = () => {
    track('daily_start', { daily_no: set?.number, resume: resume != null });
    router.push('/play/daily');
  };

  return (
    <Screen scroll>
      <Text style={styles.eyebrow}>{t('home.daily').toUpperCase()}</Text>
      {daily.isLoading && isConfigured ? (
        <>
          <Skeleton height={36} width="60%" style={{ marginTop: spacing.md }} />
          <Skeleton height={18} width="40%" style={{ marginTop: spacing.sm }} />
          <Skeleton height={120} round={radius.xl} style={{ marginTop: spacing.xl }} />
        </>
      ) : preparing || (!set && !daily.isError) ? (
        <View style={styles.card}>
          <Text style={styles.body}>{t('daily.preparing')}</Text>
          <Button title={t('common.retry')} variant="secondary" small onPress={() => { void daily.refetch(); }} style={{ marginTop: spacing.md }} />
        </View>
      ) : daily.isError ? (
        <View style={styles.card}>
          <Text style={styles.body}>{t('common.offline')}</Text>
          {localUnsynced && <Text style={styles.muted}>{t('daily.pending_sync', { total: localUnsynced.total })}</Text>}
          <Button title={t('common.retry')} variant="secondary" small onPress={() => { void daily.refetch(); }} style={{ marginTop: spacing.md }} />
        </View>
      ) : set ? (
        <>
          <Text style={styles.title}>{t('daily.title', { no: set.number })}</Text>
          <Text style={styles.muted}>{formatDay(set.day, lang)}</Text>
          <View style={styles.card}>
            <View style={styles.icons}>
              {set.rounds.map((r, i) => <Text key={`${r.id}-${i}`} style={styles.icon}>{GLYPH[r.category] ?? '📦'}</Text>)}
            </View>
            <Text style={styles.body}>{t('daily.rules')}</Text>
            {streakDays >= 2 && <Text style={styles.flame}>🔥 {t('daily.streak_days', { count: streakDays })}</Text>}
            {result ? (
              <>
                <Text style={styles.score}>{result.total} / 5 000</Text>
                <Text style={styles.grid}>{result.grid}</Text>
                <Button title={t('daily.view_result')} onPress={() => router.push('/daily/result')} style={{ marginTop: spacing.md }} />
              </>
            ) : (
              <Button title={resume ? t('daily.resume', { n: resume }) : t('home.play')} onPress={start} style={{ marginTop: spacing.lg }} />
            )}
            <CountdownText template={t('home.next_in', { time: '{time}' })} style={{ marginTop: spacing.md, textAlign: 'center' }} />
          </View>
          <Button title={t('leaderboard.title')} variant="ghost" onPress={() => router.push('/leaderboard')} style={{ marginTop: spacing.md }} />
          <Button title={t('daily.how_scored')} variant="ghost" onPress={() => { track('daily_info_tap'); router.push('/daily/info'); }} />
        </>
      ) : null}

      {/* Streak (its home: free-play endless run per category) */}
      <Text style={[styles.eyebrow, { marginTop: spacing.xl }]}>{t('home.streak').toUpperCase()}</Text>
      <Text style={styles.muted}>{t('streak.sub', { defaultValue: 'Min, cik vari — viena kļūda beidz sēriju.' })}</Text>
      <View style={styles.streakGrid}>
        {STREAK_CATS.map((c) => (
          <Pressable key={c} onPress={() => startStreak(c)} style={styles.streakChip} accessibilityRole="button">
            <Text style={styles.streakCat}>{t(`category.${c}`)}</Text>
            <Text style={styles.streakBest}>{t('streak.best', { n: bests[c] ?? 0 })}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const STREAK_CATS: CategoryFilter[] = ['flats', 'houses', 'cars', 'all'];

const GLYPH: Record<string, string> = { flats: '🏢', houses: '🏠', cars: '🚗', random: '📦', land: '🌲' };

const styles = StyleSheet.create({
  eyebrow: { ...type.small, color: colors.accent, letterSpacing: 1, fontWeight: '700', marginTop: spacing.lg },
  title: { ...type.h1, color: colors.text, marginTop: spacing.xs },
  muted: { ...type.small, color: colors.textMuted, marginTop: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, marginTop: spacing.xl, alignItems: 'center' },
  icons: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  icon: { fontSize: 28 },
  body: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  flame: { ...type.body, color: colors.accent, marginTop: spacing.sm },
  score: { ...type.h1, color: colors.text, marginTop: spacing.lg, fontVariant: ['tabular-nums'] },
  grid: { fontSize: 24, marginTop: 4 },
  streakGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md },
  streakChip: { width: '47.5%', backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, minHeight: 72, justifyContent: 'space-between' },
  streakCat: { ...type.h3, color: colors.text },
  streakBest: { ...type.small, color: colors.textMuted, marginTop: spacing.sm },
});
