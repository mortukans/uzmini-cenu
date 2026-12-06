/**
 * /d/37 — daily deep link (https://uzminicenu.lv/d/37). The daily is always
 * "today's" set, so the number is informational: redirect to the daily tab.
 */
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { neutrals } from '../../src/ui/tirgus/theme';

export default function DailyLinkScreen() {
  useEffect(() => {
    router.replace('/(tabs)/daily');
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: neutrals.light.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={neutrals.light.ink} />
    </View>
  );
}
