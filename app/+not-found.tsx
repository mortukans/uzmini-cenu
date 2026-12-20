/**
 * Unknown route (a broken or outdated link / push / QR). Replaces Expo Router's
 * default English "Unmatched Route" page with a branded screen and a way home.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TirgusThemeProvider, useT } from '../src/ui/tirgus';
import { TText } from '../src/ui/tirgus/TText';
import { StickerButton } from '../src/ui/tirgus/StickerButton';
import { BirkaMascot } from '../src/ui/tirgus/art';
import { track } from '../src/analytics';

function NotFound() {
  const t = useT();
  const { t: tr } = useTranslation();
  const path = usePathname();
  useEffect(() => { track('not_found', { path: String(path).slice(0, 80) }); }, [path]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom', 'left', 'right']}>
      <View style={{ flex: 1, padding: 24, gap: 14, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center' }}><BirkaMascot size={90} /></View>
        <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 24, textAlign: 'center' }}>{tr('common.notFoundTitle')}</TText>
        <TText variant="body" color={t.mute} style={{ textAlign: 'center' }}>{tr('common.notFoundBody')}</TText>
        <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={() => router.replace('/(tabs)')}
          style={{ height: 52, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('common.home')}</TText>
        </StickerButton>
      </View>
    </SafeAreaView>
  );
}

export default function NotFoundScreen() {
  return (
    <TirgusThemeProvider>
      <NotFound />
    </TirgusThemeProvider>
  );
}
