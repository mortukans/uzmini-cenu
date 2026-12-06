/** Daily tab (screen 06-adjacent): today's challenge + status, and the streak stalls. */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ScrollView } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import { CountdownText } from '../../src/ui/components';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';
import { StallIcon, FlameIcon } from '../../src/ui/tirgus/home/icons';
import { StickerMark, bandForCell } from '../../src/ui/tirgus/StickerMark';

const GLYPH: Record<string, string> = { flats: '🏢', houses: '🏠', cars: '🚗', random: '📦', land: '🌲' };
// Same order as Home's stall grid (Auto first), per F-13 polish.
const STREAK_CATS: CategoryFilter[] = ['cars', 'flats', 'houses', 'all'];
const WORLD: Record<string, 'auto' | 'flats' | 'houses' | 'all'> = { cars: 'auto', flats: 'flats', houses: 'houses', all: 'all' };

/** Loading skeleton for the daily card (R-4-of-v0.4.2 review): shimmering placeholder
 *  rows instead of a blank white box while the daily RPC is in flight. */
function DailySkeleton() {
  const t = useT();
  const pulse = useSharedValue(0.4);
  useEffect(() => { pulse.value = withRepeat(withTiming(0.85, { duration: 700 }), -1, true); }, [pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const Bar = ({ w, h = 14, mt = 0 }: { w: number | `${number}%`; h?: number; mt?: number }) => (
    <Animated.View style={[{ width: w, height: h, borderRadius: h / 2, backgroundColor: t.soft, marginTop: mt }, style]} />
  );
  return (
    <StickerCard fill={t.paper} shadow="hero" radius="card" outline={t.line} pad={18} style={{ gap: 12, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
        {[0, 1, 2, 3, 4].map((i) => <Animated.View key={i} style={[{ width: 30, height: 30, borderRadius: 8, backgroundColor: t.soft }, style]} />)}
      </View>
      <Bar w={120} h={10} mt={4} />
      <Bar w={180} h={34} mt={6} />
      <Animated.View style={[{ width: '100%', height: 60, borderRadius: 16, backgroundColor: t.soft, marginTop: 6 }, style]} />
      <Bar w={100} h={10} mt={2} />
    </StickerCard>
  );
}

function Daily() {
  const t = useT();
  const { t: tr } = useTranslation();
  const lang = currentLang();
  const uid = useAuth((a) => a.session?.user.id ?? null);
  const daily = useQuery({ queryKey: ['daily', uid], queryFn: getDaily, enabled: isConfigured, staleTime: 60_000, retry: 2 });
  const [local, setLocal] = useState<DailyLocalResult | null>(null);
  const [resume, setResume] = useState<number | null>(null);
  const [streakDays, setStreakDays] = useState(0);
  const [bests, setBests] = useState<StreakBests>({});

  useFocusEffect(useCallback(() => {
    screenView('daily_tab');
    void daily.refetch();
    setLocal(null); setResume(null); setStreakDays(0); setBests({});
    void getDailyLocalResult().then(setLocal);
    void getDailyProgress().then((p) => setResume(p && p.day === daily.data?.day ? p.outcomes.length + 1 : null));
    void getDailyStreak().then((s) => setStreakDays(s?.days ?? 0));
    void getStreakBests().then(setBests);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, daily.data?.day]));

  const start = () => { track('daily_start', { daily_no: set?.number, resume: resume != null }); router.push('/play/daily'); };
  const startStreak = (c: CategoryFilter) => { track('home_mode_tap', { mode: 'streak', category: c }); router.push(`/play/${encodeSessionId('streak', c)}`); };

  const set = daily.data;
  const localToday = set && local?.day === set.day ? local : null;
  const result = set?.result ?? localToday;
  const localUnsynced = local && local.day === rigaDay() && !local.synced ? local : null;
  const preparing = daily.isError && String((daily.error as Error)?.message ?? '').includes('daily_not_ready');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }} showsVerticalScrollIndicator={false}>
        <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('home.daily').toUpperCase()}</TText>

        {daily.isLoading && isConfigured ? (
          <DailySkeleton />
        ) : preparing || (!set && !daily.isError) ? (
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={16} style={{ gap: 12, alignItems: 'center' }}>
            <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('daily.preparing')}</TText>
            <StickerButton fill={t.soft} outline={t.line} radius="button" shadow="sm" onPress={() => { void daily.refetch(); }} style={{ paddingHorizontal: 20, paddingVertical: 10 }}><TText variant="bodyBold" color={t.ink}>{tr('common.retry')}</TText></StickerButton>
          </StickerCard>
        ) : daily.isError ? (
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={16} style={{ gap: 12, alignItems: 'center' }}>
            <TText variant="body" color={t.ink}>{tr('common.offline')}</TText>
            {localUnsynced && <TText variant="label" color={t.mute}>{tr('daily.pending_sync', { total: localUnsynced.total })}</TText>}
            <StickerButton fill={t.soft} outline={t.line} radius="button" shadow="sm" onPress={() => { void daily.refetch(); }} style={{ paddingHorizontal: 20, paddingVertical: 10 }}><TText variant="bodyBold" color={t.ink}>{tr('common.retry')}</TText></StickerButton>
          </StickerCard>
        ) : set ? (
          <>
            <TText variant="display" color={t.ink} style={{ fontSize: 30 }}>{tr('daily.title', { no: set.number })}</TText>
            <TText variant="label" color={t.mute}>{formatDay(set.day, lang)}</TText>
            <StickerCard fill={t.paper} shadow="hero" radius="card" outline={t.line} pad={18} style={{ gap: 10, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {set.rounds.map((r, i) => <StallIcon key={`${r.id}-${i}`} category={(WORLD[r.category] ? r.category : 'all') as CategoryFilter} size={30} />)}
              </View>
              <TText variant="body" color={t.mute} style={{ textAlign: 'center' }}>{tr('daily.rules')}</TText>
              {streakDays >= 2 && (
                <StickerCard fill={t.accent.heat} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 }}>
                  <FlameIcon size={16} />
                  <TText variant="bodyBold" color={t.accent.inkOnAccent}>{tr('daily.streak_days', { count: streakDays })}</TText>
                </StickerCard>
              )}
              {result ? (
                <>
                  <TText variant="display" color={t.ink} style={{ fontSize: 34 }}>{result.total} / 5 000</TText>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {Array.from(result.grid).map((cell, i) => <StickerMark key={i} band={bandForCell(cell)} size={26} />)}
                  </View>
                  <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={() => router.push('/daily/result')} style={{ height: 54, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
                    <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('daily.view_result')}</TText>
                  </StickerButton>
                </>
              ) : (
                <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="arcade" press="submit" onPress={start} style={{ height: 60, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
                  <TText variant="display" color={t.accent.onBlue} style={{ fontSize: 20 }}>{resume ? tr('daily.resume', { n: resume }) : tr('home.play')}</TText>
                </StickerButton>
              )}
              <CountdownText template={tr('home.next_in_template', { time: '{time}' })} style={{ color: t.mute, fontFamily: t.fonts.mono500, textAlign: 'center' }} />
            </StickerCard>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <StickerButton fill={t.paper} outline={t.line} radius="button" shadow="sm" onPress={() => router.push('/leaderboard')} style={{ flex: 1, paddingVertical: 12, alignItems: 'center' }}><TText variant="bodyBold" color={t.ink}>{tr('leaderboard.title')}</TText></StickerButton>
              <StickerButton fill={t.paper} outline={t.line} radius="button" shadow="sm" onPress={() => { track('daily_info_tap'); router.push('/daily/info'); }} style={{ flex: 1, paddingVertical: 12, alignItems: 'center' }}><TText variant="bodyBold" color={t.ink}>{tr('daily.how_scored')}</TText></StickerButton>
            </View>
          </>
        ) : null}

        {/* Streak (endless run per category) */}
        <TText variant="label" color={t.mute} style={{ letterSpacing: 1, marginTop: 10 }}>{tr('home.streak').toUpperCase()}</TText>
        <TText variant="body" color={t.ink}>{tr('streak.sub', { defaultValue: 'Min, cik vari — viena kļūda beidz sēriju.' })}</TText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' }}>
          {STREAK_CATS.map((c, i) => (
            <StickerButton key={c} fill={t.category[WORLD[c] ?? 'all']} outline={t.line} radius="card" shadow="md" tilt={[-1.5, 1.5, 1.5, -1.5][i]} onPress={() => startStreak(c)} pad={14} style={{ width: '47%', height: 92, justifyContent: 'space-between' }}>
              <View style={{ position: 'absolute', top: 8, right: 8, opacity: 0.95 }}><StallIcon category={c} size={40} /></View>
              <View style={{ flex: 1, justifyContent: 'flex-end' }}>
                <TText variant="h3" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{tr(`category.${c}`)}</TText>
                <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.mono500, opacity: 0.75 }}>{tr('streak.best', { n: bests[c] ?? 0 })}</TText>
              </View>
            </StickerButton>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function DailyTab() {
  return (
    <TirgusThemeProvider>
      <Daily />
    </TirgusThemeProvider>
  );
}
