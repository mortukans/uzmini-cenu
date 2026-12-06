/** Sticker album (screen 11): the 24 album stickers, locked until earned. */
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
import { getStickers, type StickerBook } from '../src/game/storage';
import { STICKERS } from '../src/game/stickers';
import { screenView } from '../src/analytics';

function Album() {
  const t = useT();
  const { t: tr } = useTranslation();
  const [book, setBook] = useState<StickerBook>({});
  useFocusEffect(useCallback(() => { screenView('album'); void getStickers().then(setBook); }, []));
  const earned = Object.keys(book).length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={() => router.back()} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
        <TText variant="title" color={t.ink}>{tr('profile.album', { defaultValue: 'Uzlīmju albums' })}</TText>
        <StickerCard fill={t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
          <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{earned}/{STICKERS.length}</TText>
        </StickerCard>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 18 }} showsVerticalScrollIndicator={false}>
        {STICKERS.map((s) => {
          const locked = !book[s.id];
          return (
            <View key={s.id} style={{ width: '31%', alignItems: 'center', gap: 6 }}>
              <StickerBadge id={s.id} size={76} locked={locked} />
              <TText variant="label" color={locked ? t.mute : t.ink} numberOfLines={2} style={{ textAlign: 'center' }}>{locked ? '???' : s.name}</TText>
            </View>
          );
        })}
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
