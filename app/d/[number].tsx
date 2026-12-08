/**
 * /d/37 — daily deep link. The daily is always "today's" set, so the number is
 * informational: redirect to Home, whose daily card is the daily (v0.4.9 removed
 * the Diena tab).
 */
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { neutrals } from '../../src/ui/tirgus/theme';

export default function DailyLinkScreen() {
  useEffect(() => {
    router.replace('/(tabs)');
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: neutrals.light.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={neutrals.light.ink} />
    </View>
  );
}
