/**
 * How is it scored? (screen 14): the error→points curve drawn as bars (bar
 * colour = band), a colour legend with the band stickers, and the daily reset
 * rule. The numbers come from the real scoring function so they can never drift.
 */
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TirgusThemeProvider, useT, band } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';
import { StickerMark } from '../../src/ui/tirgus/StickerMark';
import { score, MAX_ROUND_SCORE } from '../../src/game/scoring';

const ERRORS = [0, 5, 10, 15, 25, 50, 100];
const pointsForErr = (pct: number) => score(1 + pct / 100, 1); // price 1, guess 1+e → error = e

function Info() {
  const t = useT();
  const { t: tr } = useTranslation();
  const rows = ERRORS.map((pct) => ({ pct, pts: pointsForErr(pct), b: band(pct) }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 14 }} showsVerticalScrollIndicator={false}>
        <TText variant="display" color={t.ink} style={{ fontSize: 30 }}>{tr('daily.how_scored')}</TText>
        <TText variant="body" color={t.ink}>{tr('daily.info_body')}</TText>

        <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={14}>
          {rows.map((r) => (
            <View key={r.pct} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 }}>
              <TText variant="label" color={t.mute} numberOfLines={1} style={{ width: 104, fontFamily: t.fonts.mono500 }}>{tr('info.row', { p: r.pct })}</TText>
              <View style={{ flex: 1, height: 16, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 8, overflow: 'hidden' }}>
                <View style={{ width: `${Math.max(2, (r.pts / MAX_ROUND_SCORE) * 100)}%`, height: '100%', backgroundColor: t.score[r.b].fill }} />
              </View>
              <TText variant="bodyBold" color={t.ink} style={{ width: 44, textAlign: 'right', fontFamily: t.fonts.mono700 }}>{r.pts}</TText>
            </View>
          ))}
        </StickerCard>

        {/* legend: sticker icon + text, three rows */}
        <View style={{ gap: 8 }}>
          {([['good', '≤ 10 %'], ['ok', '≤ 25 %'], ['bad', '> 25 %']] as const).map(([b, lbl]) => (
            <View key={b} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <StickerMark band={b} size={24} />
              <TText variant="bodyBold" color={t.ink}>{lbl}</TText>
            </View>
          ))}
        </View>
        <TText variant="label" color={t.mute}>{tr('info.color_rule')}</TText>
        <TText variant="body" color={t.ink}>{tr('daily.info_reset')}</TText>

        <StickerButton fill={t.soft} outline={t.line} radius="button" shadow="md" onPress={() => router.back()} style={{ height: 56, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
          <TText variant="title" color={t.ink}>{tr('common.close')}</TText>
        </StickerButton>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function DailyInfo() {
  return (
    <TirgusThemeProvider>
      <Info />
    </TirgusThemeProvider>
  );
}
