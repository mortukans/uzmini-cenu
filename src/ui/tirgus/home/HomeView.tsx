/**
 * Tirgus home (screen 01): the market stall. HUD (level ring + streak/hint
 * pills), a decorative awning, the daily "shop window" (neon sign, countdown,
 * clothesline of 5 tags, arcade SPĒLĒT button) and the 2×2 "Izvēlies stendu"
 * grid of category stalls. Presentational — the route passes data + handlers.
 */
import { useEffect } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { useReduceMotion } from '../motion';
import { Awning } from './Awning';
import { Clothesline, type TagState } from './Clothesline';
import { StallIcon, FlameIcon, CoinIcon } from './icons';
import { CountdownText } from '../../components/CountdownText';
import { DotGrid } from '../DotGrid';
import type { CategoryFilter } from '../../../api/types';

export type DailyState = 'new' | 'progress' | 'done' | 'loading' | 'error';

interface Props {
  username: string;
  level: number;
  intoLevel: number;
  levelSpan: number;
  title: string;
  streakDays: number;
  hintTokens: number;
  dailyNumber?: number;
  dailyState: DailyState;
  tags: TagState[];
  nextInSeconds?: number | null;
  stalls: { key: CategoryFilter; label: string; record: number }[];
  onDaily: () => void;
  onRetryDaily: () => void;
  onProfile: () => void;
  onStall: (c: CategoryFilter) => void;
  onLeaderboard: () => void;
  /** E-03: the stall whose round is being fetched before navigation (pressed + spinner). */
  busyStall?: CategoryFilter | null;
}

/** Small spinning ring, shown on a stall while its round loads (E-03). */
function BusyDot() {
  const t = useT();
  const spin = useSharedValue(0);
  useEffect(() => { spin.value = withRepeat(withTiming(1, { duration: 700 }), -1, false); }, [spin]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));
  return (
    <Animated.View style={[{ width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: t.line, borderTopColor: 'transparent' }, style]} />
  );
}

function LevelRing({ level, pct }: { level: number; pct: number }) {
  const t = useT();
  const size = 44;
  const r = (size - 5) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.soft} strokeWidth={4} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.accent.blue} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} />
      </Svg>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.accent.pink, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
        <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: 13 }}>{level}</TText>
      </View>
    </View>
  );
}

function NeonSign({ text }: { text: string }) {
  const t = useT();
  const reduce = useReduceMotion();
  const buzz = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    buzz.value = withRepeat(withSequence(
      withTiming(1, { duration: 3600 }),
      withTiming(0.6, { duration: 60 }), withTiming(1, { duration: 60 }),
      withTiming(0.7, { duration: 80 }), withTiming(1, { duration: 140 }),
    ), -1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  const style = useAnimatedStyle(() => ({ opacity: buzz.value }));
  return (
    <View style={{ alignSelf: 'flex-start', transform: [{ rotate: '-2deg' }] }}>
      <StickerCard fill={t.line} shadow="sm" radius="key" outline={null} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
        <Animated.View style={style}>
          <TText variant="title" color={t.accent.yellow} style={{ fontFamily: t.fonts.display }}>{text}</TText>
        </Animated.View>
      </StickerCard>
    </View>
  );
}

const STALL_TILT = [-1.5, 1.5, -1, 1.5];
const STALL_BG: Record<string, 'auto' | 'flats' | 'houses' | 'all'> = { cars: 'auto', flats: 'flats', houses: 'houses', all: 'all' };

export function HomeView(p: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const { width } = useWindowDimensions();

  const dailyBtn =
    p.dailyState === 'done' ? tr('daily.view_result')
    : p.dailyState === 'progress' ? tr('daily.continue', { defaultValue: 'Turpināt' })
    : tr('home.play');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <DotGrid />
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {/* HUD */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12, gap: 10 }}>
          <Pressable onPress={p.onProfile} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('tabs.profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
            <LevelRing level={p.level} pct={p.levelSpan > 0 ? p.intoLevel / p.levelSpan : 0} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <TText variant="bodyBold" color={t.ink} numberOfLines={1}>{p.username}</TText>
              <TText variant="label" color={t.mute} numberOfLines={1}>{p.title}</TText>
            </View>
          </Pressable>
          <StickerCard fill={t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6 }}>
            <FlameIcon size={16} />
            <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{p.streakDays}</TText>
          </StickerCard>
          <StickerCard fill={t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6 }}>
            <CoinIcon size={16} />
            <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{p.hintTokens}</TText>
          </StickerCard>
        </View>

        {/* Awning + shop window */}
        <View style={{ paddingHorizontal: 12 }}>
          <Awning width={width - 24} />
          <View style={{ marginTop: -6 }}>
            <StickerCard fill={t.paper} shadow="hero" radius="card" outline={t.line} pad={16}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <NeonSign text={tr('home.awning.sign', { n: p.dailyNumber ?? '' }).replace(/\s*#\s*$/, '').toUpperCase()} />
                <View style={{ alignItems: 'flex-end' }}>
                  <TText variant="label" color={t.mute}>{tr('home.next_in')}</TText>
                  <CountdownText serverSecondsUntilNext={p.nextInSeconds} style={{ color: t.ink, fontFamily: t.fonts.mono700, fontSize: 15, marginTop: 2 }} />
                </View>
              </View>

              <View style={{ marginTop: 16, marginBottom: 6 }}>
                <Clothesline tags={p.tags} />
              </View>

              {p.dailyState === 'loading' ? (
                <View style={{ height: 66, borderRadius: 16, backgroundColor: t.soft, marginTop: 10 }} />
              ) : p.dailyState === 'error' ? (
                <StickerButton fill={t.paper} radius="button" shadow="md" onPress={p.onRetryDaily} style={{ height: 60, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}>
                  <TText variant="title" color={t.ink}>{tr('common.retry')}</TText>
                </StickerButton>
              ) : (
                <View style={{ marginTop: 10 }}>
                  <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="arcade" onPress={p.onDaily} press="submit" style={{ height: 66, alignItems: 'center', justifyContent: 'center' }}>
                    {/* glossy highlight bar */}
                    <View pointerEvents="none" style={{ position: 'absolute', left: 14, right: 14, top: 6, height: 10, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.28)' }} />
                    <TText variant="display" color={t.accent.onBlue} style={{ fontSize: 22 }}>{dailyBtn}{p.dailyState === 'new' ? ' ▶' : ''}</TText>
                  </StickerButton>
                </View>
              )}
              <TText variant="label" color={t.mute} style={{ textAlign: 'center', marginTop: 10 }}>{tr('home.rules')}</TText>
            </StickerCard>
          </View>
        </View>

        {/* Izvēlies stendu */}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 22, marginBottom: 10 }}>
          <TText variant="h3" color={t.ink}>{tr('home.stalls.title')}</TText>
          <TText variant="label" color={t.mute}>{tr('home.stalls.subtitle')}</TText>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 12, justifyContent: 'center' }}>
          {p.stalls.map((st, i) => (
            <StickerButton key={st.key} fill={t.category[STALL_BG[st.key] ?? 'all']} outline={t.line} radius="card" shadow="md" tilt={STALL_TILT[i % 4]} disabled={Boolean(p.busyStall) && p.busyStall !== st.key} onPress={() => p.onStall(st.key)} pad={14} style={{ width: (width - 36) / 2, height: 104, justifyContent: 'space-between' }}>
              <View style={{ position: 'absolute', top: 8, right: 8, opacity: 0.95 }}>
                {p.busyStall === st.key ? <BusyDot /> : <StallIcon category={st.key} size={46} />}
              </View>
              <View style={{ flex: 1, justifyContent: 'flex-end' }}>
                <TText variant="h3" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{st.label}</TText>
                <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.mono500, opacity: 0.75 }}>{tr('home.stall.record', { n: st.record, defaultValue: `rekords ${st.record}` })}</TText>
              </View>
            </StickerButton>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
