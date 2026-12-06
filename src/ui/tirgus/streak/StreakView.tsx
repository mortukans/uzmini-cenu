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
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';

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
  const lang = currentLang();
  const tier = tierFor(streak);
  // warming ground: spark = yellow, flame = heat, inferno = lever red
  const ground = over ? t.bg : [t.accent.yellow, t.accent.heat, t.accent.lever][tier - 1];
  const tierNames = [tr('streak.tier.1'), tr('streak.tier.2'), tr('streak.tier.3')];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ground }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 10, gap: 16 }}>
        <TText variant="label" color={t.ink} style={{ textAlign: 'center', letterSpacing: 1.5 }}>{(over ? tr('streak.over') : tierNames[tier - 1]).toUpperCase()}</TText>

        {/* big flame with the count on it */}
        <View style={{ alignItems: 'center', justifyContent: 'center', height: 180 }}>
          <Lottie source={FLAME[tier]} autoPlay loop style={{ width: 160, height: 160 }} fallback={<FlameIcon size={150} />} />
          <View style={{ position: 'absolute' }}>
            <TText variant="display" color={t.accent.inkOnAccent} style={{ fontSize: 64 }}>{streak}</TText>
          </View>
        </View>

        <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('streak.best', { n: Math.max(best, streak) })}</TText>

        {/* three tier cards, each showing the single margin */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[1, 2, 3].map((n) => (
            <StickerCard key={n} fill={tier === n ? t.paper : t.soft} shadow="sm" radius="card" outline={t.line} pad={10} style={{ flex: 1, alignItems: 'center', gap: 4, opacity: streak >= [1, 5, 10][n - 1] ? 1 : 0.55 }}>
              <FlameIcon size={20} />
              <TText variant="label" color={t.ink} style={{ fontFamily: t.fonts.text700, textAlign: 'center' }} numberOfLines={1}>{tierNames[n - 1]}</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>±{marginPct} %</TText>
            </StickerCard>
          ))}
        </View>

        {/* last guess */}
        {last ? (
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={14}>
            <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('streak.last_guess').toUpperCase()}</TText>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 }}>
              <TText variant="h3" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{formatEur(last.guess, lang)}</TText>
              <TText variant="bodyBold" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{formatEur(last.price, lang)}</TText>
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
