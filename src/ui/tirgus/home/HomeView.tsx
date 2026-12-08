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
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming } from 'react-native-reanimated';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { Awning } from './Awning';
import { type TagState } from './Clothesline';
import { DailyCard, type DailyDone, type DailyState } from './DailyCard';
import { StallIcon, FlameIcon, CoinIcon } from './icons';
import { DotGrid } from '../DotGrid';
import type { CategoryFilter } from '../../../api/types';
import { formatInt } from '../../../game/format';
import { currentLang } from '../../../i18n';

export type { DailyState } from './DailyCard';

interface Props {
  username: string;
  level: number;
  intoLevel: number;
  levelSpan: number;
  title: string;
  /** Days in a row the daily was played (the 🔥 chip — not the removed streak mode). */
  streakDays: number;
  hintTokens: number;
  dailyNumber?: number;
  dailyState: DailyState;
  tags: TagState[];
  nextInSeconds?: number | null;
  /** State B data (today's daily finished). */
  dailyDone?: DailyDone | null;
  /** Play the one-time A → B card transition. */
  animateDailyReveal: boolean;
  onDailyRevealDone: () => void;
  /** Free-play records: best 10-round total per category (out of 10 000). */
  stalls: { key: CategoryFilter; label: string; record: number }[];
  onDaily: () => void;
  onRetryDaily: () => void;
  onReceipt: () => void;
  onShareDaily: () => void;
  onRankTap: () => void;
  onCountdownZero: () => void;
  onProfile: () => void;
  onStall: (c: CategoryFilter) => void;
  /** E-03: the stall whose round is being fetched before navigation (pressed + spinner). */
  busyStall?: CategoryFilter | null;
}

const fmt = (n: number) => formatInt(n, currentLang());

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

const STALL_TILT = [-1.5, 1.5, -1, 1.5];
const STALL_BG: Record<string, 'auto' | 'flats' | 'houses' | 'all'> = { cars: 'auto', flats: 'flats', houses: 'houses', all: 'all' };

export function HomeView(p: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const { width } = useWindowDimensions();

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
            <DailyCard
              dailyNumber={p.dailyNumber}
              state={p.dailyState}
              tags={p.tags}
              nextInSeconds={p.nextInSeconds}
              done={p.dailyDone}
              animateReveal={p.animateDailyReveal}
              onRevealDone={p.onDailyRevealDone}
              onDaily={p.onDaily}
              onRetry={p.onRetryDaily}
              onReceipt={p.onReceipt}
              onShare={p.onShareDaily}
              onRankTap={p.onRankTap}
              onCountdownZero={p.onCountdownZero}
            />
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
                <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.mono500, opacity: 0.75 }}>{tr('home.stall.record', { score: fmt(st.record), defaultValue: `rekords ${fmt(st.record)}` })}</TText>
              </View>
            </StickerButton>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
