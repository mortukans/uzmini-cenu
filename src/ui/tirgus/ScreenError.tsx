/**
 * Route error boundary (Expo Router `export const ErrorBoundary = ScreenErrorBoundary`).
 * A JS error while rendering a game screen used to take the whole app down in a
 * release build (0.4.9 device test: a duel crashed at its start). Now the route
 * shows this recover screen instead: try again, go home, or report the problem
 * (the feedback sheet attaches the current screen and the last events).
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import { router, type ErrorBoundaryProps } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TirgusThemeProvider, useT } from './ThemeProvider';
import { TText } from './TText';
import { StickerButton } from './StickerButton';
import { BirkaMascot } from './art';
import { track } from '../../analytics';
import { openFeedback } from '../../feedback/feedback';

function Inner({ error, retry }: ErrorBoundaryProps) {
  const t = useT();
  const { t: tr } = useTranslation();
  useEffect(() => {
    track('screen_error', { message: String(error?.message ?? error).slice(0, 120) });
  }, [error]);
  const Btn = (label: string, onPress: () => void, primary = false) => (
    <StickerButton fill={primary ? t.accent.blue : t.paper} outline={t.line} radius="button" shadow="md" press={primary ? 'submit' : 'key'} onPress={onPress}
      style={{ height: 52, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="title" color={primary ? t.accent.onBlue : t.ink} style={{ fontFamily: primary ? t.fonts.display : t.fonts.text700 }}>{label}</TText>
    </StickerButton>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom', 'left', 'right']}>
      <View style={{ flex: 1, padding: 24, gap: 14, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center' }}><BirkaMascot size={90} /></View>
        <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 24, textAlign: 'center' }}>{tr('common.screenErrorTitle')}</TText>
        <TText variant="body" color={t.mute} style={{ textAlign: 'center' }}>{tr('common.screenErrorBody')}</TText>
        {Btn(tr('common.retry'), () => { void retry(); }, true)}
        {Btn(tr('tabs.play'), () => router.replace('/(tabs)'))}
        {Btn(tr('settings.feedback.bug'), () => openFeedback('bug'))}
      </View>
    </SafeAreaView>
  );
}

export function ScreenErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <TirgusThemeProvider>
      <Inner {...props} />
    </TirgusThemeProvider>
  );
}
