/**
 * End-of-session summary for free play, streak and onboarding practice.
 * Extracted from app/play/[sessionId].tsx so the session review can grow
 * without touching the round screen. Rendered by the play route when the
 * session phase is SUMMARY (mode !== daily).
 *
 * Session review: every listing the player guessed on is listed
 * (`SessionReviewList`); tapping one opens `ListingReviewSheet` with the
 * original ad link and its current availability (`get_listing_status`).
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { maxScore, totalScore } from '../../game/machine';
import { STREAK_TOLERANCE } from '../../game/scoring';
import { reviewItemForOutcome } from '../../game/review';
import { sessionActions, useSession } from '../../game/session';
import { getXp, setOnboarded } from '../../game/storage';
import { rigaDay } from '../../game/time';
import { currentLang } from '../../i18n';
import { screenView, track } from '../../analytics';
import { Button, ListingReviewSheet, Screen, SessionReviewList, useListingAvailability, type ReviewItem } from '../components';
import { TirgusThemeProvider } from '../tirgus';
import { SummaryView } from '../tirgus/reveal/SummaryView';
import { StreakView } from '../tirgus/streak/StreakView';
import { xpForRound, levelFromXp, titleForLevel } from '../../game/gameConfig';
import { colors, spacing, type } from '../theme';

/** `Outcome` → the generic review row/sheet item (pure builder in src/game/review, shared with the daily result). */
export const reviewItemFor = reviewItemForOutcome;

export function SessionSummary({ isOnboarding, sessionId }: { isOnboarding: boolean; sessionId: string }) {
  const { t } = useTranslation();
  const { t: tr } = useTranslation('review');
  const lang = currentLang();
  const s = useSession();
  const cfg = s.config;
  const total = totalScore(s);
  const max = maxScore(s);
  const avg = s.outcomes.length ? Math.round(total / s.outcomes.length) : 0;
  // Geometric mean of guess/real − 1 (F-16): the arithmetic mean of signed % errors
  // cancels out (−40 %, +64 % → "1 %"), telling a player who missed every time they were spot on.
  const guessed = s.outcomes.filter((o) => o.guess > 0 && o.price > 0);
  const bias = guessed.length
    ? Math.round((Math.exp(guessed.reduce((a, o) => a + Math.log(o.guess / o.price), 0) / guessed.length) - 1) * 100)
    : 0;
  const last = s.outcomes[s.outcomes.length - 1];

  // Lifetime level AFTER this session (XP is added before SUMMARY), so the disc matches Home/Profile.
  const [xp, setXp] = useState<number | null>(null);
  useEffect(() => { void getXp().then(setXp); }, []);
  const TITLE_IDX: Record<string, number> = { spectator: 1, haggler: 2, marketWolf: 3, oracle: 4 };
  const lifetime = xp != null ? (() => { const l = levelFromXp(xp); return { level: l.level, into: l.intoLevel, span: l.levelSpan, title: t(`level.title.${TITLE_IDX[titleForLevel(l.level)]}`) }; })() : undefined;

  const items = useMemo(() => s.outcomes.map((o) => reviewItemFor(o, t)), [s.outcomes, t]);
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  // Onboarding practice rounds are a local fixture set: never ask the server about them.
  const availability = useListingAvailability(isOnboarding ? [] : ids);
  const [selected, setSelected] = useState<ReviewItem | null>(null);

  useEffect(() => { screenView(isOnboarding ? 'onboarding_summary' : cfg?.mode === 'streak' ? 'streak_over' : 'session_summary'); }, [isOnboarding, cfg?.mode]);

  const finishOnboarding = async () => {
    await setOnboarded(true);
    track('onboarding_complete', { total, skipped: false });
    sessionActions.reset();
    router.replace('/(tabs)');
  };

  const playAgain = () => {
    track('summary_play_again', { mode: cfg?.mode });
    void sessionActions.startSession({ mode: cfg?.mode ?? 'solo', category: cfg?.category, sessionId });
  };

  const home = () => { sessionActions.reset(); router.replace('/(tabs)'); };

  const review = (item: ReviewItem) => {
    track('review_open_item', { listing_id: item.id, mode: cfg?.mode, status: availability[item.id]?.status ?? 'unknown' });
    setSelected(item);
  };

  const sheet = (
    <ListingReviewSheet item={selected} availability={selected ? availability[selected.id] : undefined} onClose={() => setSelected(null)} />
  );

  if (isOnboarding) {
    return (
      <Screen edges={['top', 'left', 'right', 'bottom']}>
        <View style={[styles.body, styles.center]}>
          <Text style={styles.summaryEyebrow}>{t('onboarding.done_eyebrow')}</Text>
          <Text style={styles.big}>{t('practice.started_with', { count: total })}</Text>
          <Text style={styles.grid}>{s.outcomes.map((o) => o.cell).join('')}</Text>
          <Text style={styles.summarySub}>{t('onboarding.done_body')}</Text>
        </View>
        <Button title={t('onboarding.start')} onPress={() => { void finishOnboarding(); }} />
      </Screen>
    );
  }

  const summaryMode = cfg?.mode === 'streak' ? 'streak' : 'solo';
  if (summaryMode === 'streak') {
    return (
      <TirgusThemeProvider>
        <StreakView
          streak={s.streak}
          best={s.streakBest}
          over={s.streakOver}
          marginPct={Math.round(STREAK_TOLERANCE * 100)}
          last={last ? { guess: last.guess, price: last.price } : null}
          onPlayAgain={playAgain}
          onHome={home}
        />
      </TirgusThemeProvider>
    );
  }
  return (
    <TirgusThemeProvider>
      <SummaryView
        mode={summaryMode}
        total={total}
        max={max}
        avg={avg}
        bias={bias}
        streak={s.streak}
        streakBest={s.streakBest}
        earnedXp={s.outcomes.reduce((a, o) => a + xpForRound(o.score, o.combo ?? 1), 0)}
        lifetime={lifetime}
        items={items}
        availability={availability}
        onReview={review}
        onPlayAgain={playAgain}
        onHome={home}
      />
      {sheet}
    </TirgusThemeProvider>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: spacing.lg },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  summaryEyebrow: { ...type.small, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginTop: spacing.xl, textAlign: 'center' },
  big: { ...type.display, color: colors.text, textAlign: 'center', marginTop: spacing.sm, fontVariant: ['tabular-nums'] },
  grid: { fontSize: 28, textAlign: 'center', marginTop: spacing.sm },
  summarySub: { ...type.body, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xs },
  dayFoot: { ...type.small, color: colors.border, textAlign: 'center', marginTop: spacing.xl },
});
