/** Daily result + share (docs/11 §2.8, share text per docs/02 §3.3). */
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { getDaily, myRank } from '../../src/api/rpc';
import { useAuth } from '../../src/auth/store';
import { env, isConfigured } from '../../src/env';
import { WEB_LINKS_ENABLED, stripWebLink } from '../../src/notifications/linking';
import { dailyReviewItems, pickDailyResult } from '../../src/game/dailyResult';
import { sessionActions, useSession } from '../../src/game/session';
import { TirgusThemeProvider } from '../../src/ui/tirgus';
import { ReceiptView } from '../../src/ui/tirgus/reveal/ReceiptView';
import { PushPromptSheet } from '../../src/ui/tirgus/PushPromptSheet';
import { getDailyLocalResult, getDailyStreak, wasPushAsked, setPushAsked, type DailyLocalResult } from '../../src/game/storage';
import { registerPushIfPossible } from '../../src/notifications/usePush';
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
  const link = host && host.trim() ? `\n${host}/d/${number}` : ''; // no web link until a domain is owned
  return `Uzmini Cenu #${number} · ${fmt(total)} / ${fmt(5000)}${streak}\n${grid}${link}`;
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
  const [pushPrompt, setPushPrompt] = useState(false); // E-05: Tirgus notify card
  // Today's set for THIS user (same cache entry as Home / the Daily tab): tells which daily the screen is about.
  const daily = useQuery({ queryKey: ['daily', uid], queryFn: getDaily, enabled: isConfigured, staleTime: 60_000 });

  // Ask about notifications once, here — after the player has finished a daily (D-05),
  // never on launch. An in-app Tirgus card (E-05) gates the single system prompt.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    const id = setTimeout(() => {
      void (async () => {
        if (cancelled || (await wasPushAsked())) return;
        await setPushAsked();
        if (!cancelled) setPushPrompt(true);
      })();
    }, 900);
    return () => { cancelled = true; clearTimeout(id); };
  }, []);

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

  const text = view
    ? (view.shareText != null
        ? (WEB_LINKS_ENABLED ? view.shareText : stripWebLink(view.shareText))
        : buildShareText(view.number, view.total, view.grid, lang, streakDays))
    : '';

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

  const dstr = (() => {
    const d = today?.day ?? new Date().toISOString().slice(0, 10);
    const [y, m, dd] = d.split('-');
    return `${dd}.${m}.${y}`;
  })();
  return (
    <TirgusThemeProvider>
      <ReceiptView
        number={view.number}
        dateStr={dstr}
        rows={items}
        total={view.total}
        todayRank={synced ? globalRank.data ?? null : null}
        friendsRank={synced ? friendsRank.data ?? null : null}
        host={env.UNIVERSAL_LINK_HOST}
        copied={copied}
        nextIn={<CountdownText template={t('home.next_in_template', { time: '{time}' })} style={{ color: '#17132E', fontFamily: 'JetBrainsMono_700Bold', fontSize: 13 }} />}
        onClose={() => router.dismissTo('/(tabs)')}
        onInfo={() => router.push('/daily/info')}
        onCopy={() => { void copy(); }}
        onShare={() => { void share(); }}
        onLeaderboard={() => router.push('/leaderboard')}
        onRow={review}
      />
      <ListingReviewSheet item={selected} availability={selected ? availability[selected.id] : undefined} onClose={() => setSelected(null)} />
      <PushPromptSheet
        visible={pushPrompt}
        onYes={() => { setPushPrompt(false); void registerPushIfPossible({ prompt: true }); }}
        onLater={() => setPushPrompt(false)}
      />
    </TirgusThemeProvider>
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
