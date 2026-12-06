/**
 * End of the 3-round onboarding trial (D-07): a Tirgus-styled result, not the
 * old off-system black screen. Yellow dotted ground, "TRENIŅŠ PABEIGTS", the
 * total in Unbounded, the three band stickers, a line, and a blue "Sākt" button
 * to Home. Confetti if any round was green.
 */
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { DotGrid } from '../DotGrid';
import { StickerMark, bandForCell } from '../StickerMark';
import { Lottie } from '../Lottie';
import { useReduceMotion } from '../motion';

const CONFETTI = require('../../../../assets/lottie/confetti-stickers.json');

interface Props {
  total: number;
  max: number | null;
  cells: string[];
  onStart: () => void;
}

export function OnboardingDoneView({ total, max, cells, onStart }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const hadGreen = cells.some((c) => c === '🟩');
  const maxStr = (max || 3000).toLocaleString('lv-LV');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.mode === 'dark' ? t.bg : t.accent.yellow }} edges={['top', 'left', 'right', 'bottom']}>
      <DotGrid />
      {hadGreen && !reduce ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}>
          <Lottie source={CONFETTI} autoPlay loop={false} style={{ flex: 1 }} />
        </View>
      ) : null}

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 16 }}>
        <TText variant="label" color={t.ink} style={{ letterSpacing: 1.5 }}>{tr('onboarding.done_eyebrow').toUpperCase()}</TText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
          <TText variant="display" color={t.ink} style={{ fontSize: 52 }}>{total.toLocaleString('lv-LV')}</TText>
          <TText variant="h3" color={t.mute}>{` / ${maxStr}`}</TText>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {cells.map((c, i) => <StickerMark key={i} band={bandForCell(c)} size={34} />)}
        </View>
        <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.done_body')}</TText>
      </View>

      <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
        <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="arcade" press="submit" onPress={onStart} style={{ height: 60, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('onboarding.start')}</TText>
        </StickerButton>
      </View>
    </SafeAreaView>
  );
}
