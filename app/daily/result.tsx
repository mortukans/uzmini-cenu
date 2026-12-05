/** Daily result + share (docs/11 §2.8, share text per docs/02 §3.3). */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { getDaily, myRank } from '../../src/api/rpc';
import { useAuth } from '../../src/auth/store';
import { env, isConfigured } from '../../src/env';
import { dailyReviewItems, pickDailyResult } from '../../src/game/dailyResult';
import { sessionActions, useSession } from '../../src/game/session';
import { getDailyLocalResult, getDailyStreak, type DailyLocalResult } from '../../src/game/storage';
import { rigaDay } from '../../src/game/time';
import { currentLang } from '../../src/i18n';
import { screenView, track } from '../../src/analytics';
import { haptic } from '../../src/ui/haptics';
import { Button, CountdownText, ListingReviewSheet, Screen, SessionReviewList, Skeleton, useListingAvailability, type ReviewItem } from '../../src/ui/components';
import { colors, radius, spacing, type } from '../../src/ui/theme';

/** Exact three-line share text (docs/02 §3.3). */
export function buildShareText(number: number, total: number, grid: string, lang: 'lv' | 'ru' | 'en', streakDays: number, host = env.UNIVERSAL_LINK_HOST): string {
  const fmt = (n: number) => (lang === 'en' ? n.toLocaleString('en-US') : n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
  const streak = streakDays >= 2 ? ` · 🔥${streakDays}` : '';
  return `Uzmini Cenu #${number} · ${fmt(total)} / ${fmt(5000)}${streak}\n${grid}\n${host}/d/${number}`;
}

export default function DailyResult() {
  const { t } = useTranslation();
  const lang = currentLang();
  const hasUsername = useAuth((a) => a.hasUsername);
  const uid = useAuth((a) => a.session?.user.id ?? null);
  const session = useSession();
  // undefined = not read yet (not the same as null: read, nothing stored).
  const [local, setLocal] = useState<DailyLocalResult | null | undefined>(undefined);
  const [streakDays, setStreakDays] = useState(0);
  const [copied, setCopied] = useState(false);
  // Today's set for THIS user (same cache entry as Home / the Daily tab): tells which daily the screen is about.
  const daily = useQuery({ queryKey: ['daily', uid], queryFn: getDaily, enabled: isConfigured, staleTime: 60_000 });

  useEffect(() => {
    screenView('daily_result');
    // Local result / streak are per user (src/game/storage): re-read when the auth user
    // changes, and once submit_daily has finished (the stored record is then final).
    let alive = true;
    setLocal(undefined); setStreakDays(0);
    void getDailyLocalResult().then((r) => { if (alive) setLocal(r); });
    void getDailyStreak().then((s) => { if (alive) setStreakDays(s?.days ?? 0); });
    return () => { alive = false; };
  }, [session.dailySubmitted, uid]);

  // The session store is not per user: only trust it when its rounds were issued to the current one.
  const sessionMode = session.config?.mode ?? null;
  const ownSession = sessionMode === 'daily' && sessionActions.poolOwner() === uid;
  const today = daily.data;
  // One daily on screen, never a mix of two (src/game/dailyResult). null = nothing for it (yet).
  const view = useMemo(() => pickDailyResult({
    session: ownSession ? { mode: sessionMode, phase: session.phase, daily: session.daily, outcomes: session.outcomes, submitted: session.dailySubmitted } : null,
    local: local ?? null,
    today: today ? { day: today.day, number: today.number, result: today.result } : null,
    clockDay: rigaDay(),
  }), [ownSession, sessionMode, session.phase, session.daily, session.outcomes, session.dailySubmitted, local, today]);
  // Still reading storage / get_daily: a neutral skeleton, not "no result".
  const settling = local === undefined || (isConfigured && daily.isLoading);
  const synced = view?.synced ?? false;

  const items = useMemo(() => dailyReviewItems(view, t), [view, t]);
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const availability = useListingAvailability(ids);
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const review = (item: ReviewItem) => {
    track('review_open_item', { listing_id: item.id, mode: 'daily', status: availability[item.id]?.status ?? 'unknown' });
    setSelected(item);
  };

  const globalRank = useQuery({ queryKey: ['myRank', 'global', 'day'], queryFn: () => myRank('global', 'day'), enabled: isConfigured && hasUsername && synced });
  const friendsRank = useQuery({ queryKey: ['myRank', 'friends', 'day'], queryFn: () => myRank('friends', 'day'), enabled: isConfigured && hasUsername && synced });

  const text = view ? view.shareText ?? buildShareText(view.number, view.total, view.grid, lang, streakDays) : '';

  const share = async () => {
    track('daily_share_tap', { method: 'sheet' });
    void haptic.submit();
    try {
      const r = await Share.share({ message: text });
      if (r.action === Share.sharedAction) track('daily_share_complete', { activity: r.activityType ?? 'unknown' });
    } catch { /* cancelled */ }
  };

  const copy = async () => {
    track('daily_share_tap', { method: 'copy' });
    await Clipboard.setStringAsync(text);
    setCopied(true);
    void haptic.success();
    setTimeout(() => setCopied(false), 1500);
  };

  const close = (
    <Pressable onPress={() => router.dismissTo('/(tabs)')} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
      <Text style={styles.closeText}>✕</Text>
    </Pressable>
  );

  if (!view) {
    return (
      <Screen scroll edges={['top', 'left', 'right', 'bottom']}>
        {close}
        {settling ? (
          <View style={styles.loading}>
            <Skeleton height={24} width="55%" />
            <Skeleton height={48} width="70%" />
            <Skeleton height={36} width="45%" />
            <View style={styles.loadingRows}>
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} height={72} round={radius.md} />)}
            </View>
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.muted}>{daily.isError ? t('home.daily_error') : t('daily.no_result')}</Text>
            {daily.isError && <Button title={t('common.retry')} variant="secondary" small onPress={() => { void daily.refetch(); }} />}
          </View>
        )}
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'left', 'right', 'bottom']}>
      {close}
      <Text style={styles.title}>{t('daily.title', { no: view.number })}</Text>
      <Text style={styles.total}>{view.total.toLocaleString(lang === 'en' ? 'en-US' : 'lv-LV')} / 5 000</Text>
      <Text style={styles.grid}>{view.grid}</Text>
      {streakDays >= 2 && <Text style={styles.flame}>🔥 {t('daily.streak_days', { count: streakDays })}</Text>}

      {items.length > 0 && <SessionReviewList items={items} availability={availability} onPress={review} />}

      <View style={styles.ranks}>
        {!hasUsername ? (
          <Pressable onPress={() => router.push('/sign-in')} accessibilityRole="button">
            <Text style={styles.link}>{t('daily.username_rank')}</Text>
          </Pressable>
        ) : view.pending ? (
          // submit_daily in flight: neither "unsynced" nor a rank is true yet.
          <Skeleton height={18} width="45%" />
        ) : !synced ? (
          <Text style={styles.muted}>{t('daily.unsynced')}</Text>
        ) : (
          <>
            {globalRank.data != null && <Text style={styles.muted}>{t('daily.rank_global', { rank: globalRank.data })}</Text>}
            {friendsRank.data != null && <Text style={styles.muted}>{t('daily.rank_friends', { rank: friendsRank.data })}</Text>}
          </>
        )}
      </View>

      <Button title={copied ? t('daily.copied') : t('daily.copy')} variant="secondary" onPress={() => { void copy(); }} style={{ marginTop: spacing.xl }} />
      <Button title={t('daily.share')} onPress={() => { void share(); }} style={{ marginTop: spacing.sm }} />
      <Button title={t('leaderboard.title')} variant="ghost" onPress={() => router.push('/leaderboard')} style={{ marginTop: spacing.sm }} />
      <CountdownText template={t('home.next_in', { time: '{time}' })} style={{ textAlign: 'center', marginTop: spacing.md }} />
      <ListingReviewSheet item={selected} availability={selected ? availability[selected.id] : undefined} onClose={() => setSelected(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { alignSelf: 'flex-start', paddingVertical: spacing.sm },
  closeText: { color: colors.textMuted, fontSize: 22 },
  title: { ...type.h2, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
  total: { ...type.display, color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
  grid: { fontSize: 32, textAlign: 'center', marginTop: spacing.xs },
  flame: { ...type.body, color: colors.accent, textAlign: 'center', marginTop: spacing.sm },
  ranks: { marginTop: spacing.lg, gap: 4, alignItems: 'center' },
  muted: { ...type.body, color: colors.textMuted },
  link: { ...type.body, color: colors.accent, fontWeight: '600' },
  loading: { alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  loadingRows: { alignSelf: 'stretch', gap: 6, marginTop: spacing.lg },
  empty: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl },
});
