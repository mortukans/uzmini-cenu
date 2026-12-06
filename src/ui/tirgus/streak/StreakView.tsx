/**
 * Streak screen (screen 06): a big flame by tier with the count on it, a warming
 * ground, the three tier cards against the allowed margin, the "Pēdējais
 * minējums" card, and the "streak over" state. Shown at the end of a streak run
 * (and as the over state). The existing single margin is kept, so all three tier
 * cards show the same margin (02-ANSWERS #8).
 */
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { Lottie } from '../Lottie';
import { useT } from '../ThemeProvider';
import { FlameIcon } from '../home/icons';

const FLAME = {
  1: require('../../../../assets/lottie/streak-spark.json'),
  2: require('../../../../assets/lottie/streak-flame.json'),
  3: require('../../../../assets/lottie/streak-inferno.json'),
};

export function tierFor(streak: number): 1 | 2 | 3 {
  if (streak >= 10) return 3;
  if (streak >= 5) return 2;
  return 1;
}

interface Props {
  streak: number;
  best: number;
  over: boolean;
  marginPct: number; // the allowed error % to continue (single margin)
  last?: { guess: number; price: number } | null;
  onContinue?: () => void; // between rounds (not over)
  onPlayAgain: () => void;
  onHome: () => void;
}

export function StreakView({ streak, best, over, marginPct, last, onContinue, onPlayAgain, onHome }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const tier = tierFor(streak);
  // warming ground: spark = yellow, flame = heat, inferno = lever red. The ground
  // stays warm even when the streak is over (R-5: the flame must not look dead).
  const ground = [t.accent.yellow, t.accent.heat, t.accent.lever][tier - 1];
  const tierNames = [tr('streak.tier.1'), tr('streak.tier.2'), tr('streak.tier.3')];
  const tierRanges = ['1–4', '5–9', '10+'];
  // last guess vs the asking price, as an error % against the allowed margin
  const lastPct = last && last.price > 0 ? Math.round((Math.abs(last.guess - last.price) / last.price) * 100) : 0;
  const barMax = Math.max(marginPct * 2, lastPct + 4, 25); // 0..barMax %, margin sits left of centre

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ground }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 10, gap: 14 }}>
        {/* big heading (R-5): "Streak over" + best when over, else "Sērija: N" + to-record */}
        <View style={{ alignItems: 'center', gap: 2, marginTop: 4 }}>
          <TText variant="display" color={t.ink} style={{ fontSize: 24, textAlign: 'center' }}>{over ? tr('streak.over') : tr('streak.current', { n: streak })}</TText>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{over ? tr('streak.best', { n: Math.max(best, streak) }) : tr('streak.to_record', { n: Math.max(1, best + 1 - streak) })}</TText>
        </View>

        {/* big flame with the count on it. Over: the flame desaturates to grey — the
            fire is out (R-5). In progress: a live pink flame by tier. */}
        <View style={{ alignItems: 'center', justifyContent: 'center', height: 164 }}>
          {over ? (
            <FlameIcon size={150} color="#9A93B5" />
          ) : (
            <Lottie source={FLAME[tier]} autoPlay loop style={{ width: 150, height: 150 }} fallback={<FlameIcon size={150} color={t.accent.pink} />} />
          )}
          <View style={{ position: 'absolute' }}>
            <TText variant="display" color={over ? '#FFFFFF' : t.accent.yellow} style={{ fontSize: 56 }}>{streak}</TText>
          </View>
        </View>

        {/* three tier cards: range + the allowed margin */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[1, 2, 3].map((n) => (
            <StickerCard key={n} fill={tier === n ? t.line : t.paper} shadow="sm" radius="card" outline={t.line} pad={10} style={{ flex: 1, alignItems: 'center', gap: 3, opacity: streak >= [1, 5, 10][n - 1] ? 1 : 0.55 }}>
              <TText variant="label" color={tier === n ? t.accent.yellow : t.mute} style={{ fontFamily: t.fonts.mono700 }}>{tierRanges[n - 1]}</TText>
              <TText variant="label" color={tier === n ? '#FFFFFF' : t.ink} style={{ fontFamily: t.fonts.text700, textAlign: 'center' }} numberOfLines={1}>{tierNames[n - 1]}</TText>
              <TText variant="label" color={tier === n ? '#FFFFFF' : t.mute} style={{ fontFamily: t.fonts.mono500, opacity: 0.85 }}>±{marginPct} %</TText>
            </StickerCard>
          ))}
        </View>

        {/* last guess: error % + a bar against the margin */}
        {last ? (
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={14} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('streak.last_guess').toUpperCase()}</TText>
              <TText variant="bodyBold" color={lastPct <= marginPct ? t.score.good.textLight : t.score.bad.textLight} style={{ fontFamily: t.fonts.text700 }}>{tr('streak.off_by', { pct: lastPct })}</TText>
            </View>
            {/* margin bar: green up to the margin, red after; a marker at the guess error */}
            <View style={{ height: 12, borderRadius: 7, borderWidth: 2, borderColor: t.line, backgroundColor: t.score.bad.fill, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, (marginPct / barMax) * 100)}%`, backgroundColor: t.score.good.fill }} />
              <View style={{ position: 'absolute', top: -3, left: `${Math.min(100, (lastPct / barMax) * 100)}%`, width: 4, height: 16, marginLeft: -2, backgroundColor: t.line, borderRadius: 2 }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>0 %</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{tr('streak.limit', { p: marginPct })}</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{barMax} %</TText>
            </View>
          </StickerCard>
        ) : null}

        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', gap: 10, paddingBottom: 12 }}>
          <StickerButton fill={t.paper} radius="button" shadow="md" onPress={onHome} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="title" color={t.ink}>{tr('common.home')}</TText>
          </StickerButton>
          <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={over ? onPlayAgain : (onContinue ?? onPlayAgain)} style={{ flex: 1.4, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{over ? tr('streak.again') : tr('reveal.next')}</TText>
          </StickerButton>
        </View>
      </View>
    </SafeAreaView>
  );
}
