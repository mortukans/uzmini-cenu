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
              <TText variant="label" color={t.mute} style={{ width: 54, fontFamily: t.fonts.mono500 }}>{tr('daily.info_err', { pct: r.pct })}</TText>
              <View style={{ flex: 1, height: 16, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 8, overflow: 'hidden' }}>
                <View style={{ width: `${Math.max(2, (r.pts / MAX_ROUND_SCORE) * 100)}%`, height: '100%', backgroundColor: t.score[r.b].fill }} />
              </View>
              <TText variant="bodyBold" color={t.ink} style={{ width: 44, textAlign: 'right', fontFamily: t.fonts.mono700 }}>{r.pts}</TText>
            </View>
          ))}
        </StickerCard>

        {/* legend */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['good', '≤10%'], ['ok', '≤25%'], ['bad', '>25%']] as const).map(([b, lbl]) => (
            <StickerCard key={b} fill={t.score[b].fill} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ flex: 1, paddingVertical: 8, alignItems: 'center' }}>
              <TText variant="bodyBold" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.mono700 }}>{lbl}</TText>
            </StickerCard>
          ))}
        </View>
        <TText variant="label" color={t.mute}>{tr('daily.info_colour', { defaultValue: 'Krāsa atkarīga no kļūdas, ne no punktiem.' })}</TText>

        <TText variant="body" color={t.ink}>{tr('daily.info_grid')}</TText>
        <TText variant="body" color={t.ink}>{tr('daily.info_reset')}</TText>

        <StickerButton fill={t.line} outline={t.line} radius="button" shadow="md" press="submit" onPress={() => router.back()} style={{ height: 56, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
          <TText variant="title" color={t.accent.yellow} style={{ fontFamily: t.fonts.display }}>{tr('common.close')}</TText>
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
