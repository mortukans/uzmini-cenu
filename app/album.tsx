/** Sticker album (screen 11): a level card, then the 24 stickers (collected first). */
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TirgusThemeProvider, useT } from '../src/ui/tirgus';
import { TText } from '../src/ui/tirgus/TText';
import { StickerButton } from '../src/ui/tirgus/StickerButton';
import { StickerCard } from '../src/ui/tirgus/StickerCard';
import { StickerBadge } from '../src/ui/tirgus/rewards/StickerBadge';
import { getStickers, getXp, type StickerBook } from '../src/game/storage';
import { STICKERS, STICKER_EARN } from '../src/game/stickers';
import { levelFromXp, titleForLevel } from '../src/game/gameConfig';
import { screenView } from '../src/analytics';

const TITLE_IDX: Record<string, number> = { spectator: 1, haggler: 2, marketWolf: 3, oracle: 4 };

function Album() {
  const t = useT();
  const { t: tr } = useTranslation();
  const [book, setBook] = useState<StickerBook>({});
  const [xp, setXp] = useState(0);
  useFocusEffect(useCallback(() => { screenView('album'); void getStickers().then(setBook); void getXp().then(setXp); }, []));
  const earned = Object.keys(book).length;
  const lv = levelFromXp(xp);
  const title = tr(`level.title.${TITLE_IDX[titleForLevel(lv.level)]}`);
  // collected first, then locked
  const ordered = [...STICKERS].sort((a, b) => (book[b.id] ? 1 : 0) - (book[a.id] ? 1 : 0));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={() => router.back()} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
        <TText variant="title" color={t.ink}>{tr('album.title')}</TText>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30, gap: 16 }} showsVerticalScrollIndicator={false}>
        {/* level card */}
        <StickerCard fill={t.line} shadow="md" radius="card" outline={t.line} pad={16} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: t.accent.pink, borderWidth: 2.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="h2" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{lv.level}</TText>
            </View>
            <View style={{ flex: 1 }}>
              <TText variant="h3" color={t.accent.yellow} style={{ fontFamily: t.fonts.display }}>{title}</TText>
              <TText variant="label" color="#FFFFFF" style={{ opacity: 0.85 }}>{tr('level.to_next', { xp: lv.levelSpan - lv.intoLevel, n: lv.level + 1 })}</TText>
            </View>
          </View>
          <View style={{ height: 12, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 7 }}>
            <View style={{ width: `${Math.round((lv.intoLevel / lv.levelSpan) * 100)}%`, height: '100%', backgroundColor: t.accent.yellow, borderRadius: 7 }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {[1, 2, 3, 4].map((n) => <TText key={n} variant="label" color="#FFFFFF" style={{ fontFamily: t.fonts.mono500, opacity: lv.level >= [1, 5, 10, 20][n - 1] ? 1 : 0.5, fontSize: 10 }}>{tr(`level.title.${n}`)}</TText>)}
          </View>
        </StickerCard>

        <TText variant="bodyBold" color={t.ink}>{tr('album.collected')} {earned} / {STICKERS.length}</TText>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 }}>
          {ordered.map((s) => {
            const locked = !book[s.id];
            return (
              <View key={s.id} style={{ width: '31%', alignItems: 'center', gap: 4 }}>
                <StickerBadge id={s.id} size={72} locked={locked} />
                <TText variant="label" color={locked ? t.mute : t.ink} numberOfLines={2} style={{ textAlign: 'center', fontFamily: t.fonts.text700 }}>{s.name}</TText>
                <TText variant="label" color={t.mute} numberOfLines={2} style={{ textAlign: 'center', fontSize: 10, opacity: 0.85 }}>{STICKER_EARN[s.id]}</TText>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function AlbumScreen() {
  return (
    <TirgusThemeProvider>
      <Album />
    </TirgusThemeProvider>
  );
}
