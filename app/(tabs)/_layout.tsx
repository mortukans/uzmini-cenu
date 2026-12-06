/** Tab bar (screen 01, "Common pieces"): a floating ink pill with a yellow block behind the selected tab. */
import { Tabs } from 'expo-router';
import { Pressable, View, useColorScheme } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { neutrals, accent, fonts } from '../../src/ui/tirgus/theme';
import { useThemeSetting } from '../../src/ui/tirgus/themeStore';
import { TText } from '../../src/ui/tirgus/TText';

const ICON: Record<string, string> = {
  index: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l7 6v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8z"/><circle cx="12" cy="8.5" r="1.4"/><path d="M10 14.5a2 2 0 1 1 2.6 1.9V18"/></svg>',
  daily: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="12" cy="15.5" r="1.6" fill="currentColor"/></svg>',
  friends: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9.5" r="2.5"/><path d="M17 14.5a5 5 0 0 1 4.5 5"/></svg>',
  profile: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/><path d="M8.5 14.5q3.5 3 7 0"/></svg>',
};

interface TabBarProps {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<string, { options: { title?: string } }>;
  navigation: { emit: (e: { type: string; target: string; canPreventDefault: boolean }) => { defaultPrevented: boolean }; navigate: (name: string) => void };
}

function TirgusTabBar({ state, descriptors, navigation }: TabBarProps) {
  const inset = useSafeAreaInsets();
  const setting = useThemeSetting((s) => s.setting);
  const os = useColorScheme();
  const dark = (setting === 'system' ? (os ?? 'light') : setting) === 'dark';
  // D-14: the ink pill (#17132E) vanishes on the dark ground (#14112B). In dark the
  // bar uses `paper` with a faint light border and no hard shadow; light is unchanged.
  const ink = neutrals.light.line;
  const barBg = dark ? neutrals.dark.paper : ink;
  const barBorder = dark ? 'rgba(255,255,255,0.12)' : ink;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 18, right: 18, bottom: 26 + inset.bottom }}>
      {/* hard shadow (light only) */}
      {!dark && <View style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: ink, borderRadius: 24 }} />}
      <View style={{ height: 64, flexDirection: 'row', backgroundColor: barBg, borderRadius: 24, borderWidth: dark ? 1 : 2.5, borderColor: barBorder, paddingHorizontal: 6, alignItems: 'center' }}>
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const { options } = descriptors[route.key];
          const label = (options.title ?? route.name) as string;
          const onPress = () => {
            const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable key={route.key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: focused }}
              style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2, marginHorizontal: 6, borderRadius: 16, paddingVertical: 7, backgroundColor: focused ? accent.yellow : 'transparent' }}>
              <SvgXml xml={ICON[route.name] ?? ICON.index} width={24} height={24} color={focused ? accent.inkOnAccent : '#FFFFFF'} />
              <TText variant="label" color={focused ? accent.inkOnAccent : '#FFFFFF'} style={{ fontSize: 11, fontFamily: focused ? fonts.text700 : fonts.text500 }}>{label}</TText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs tabBar={(props) => <TirgusTabBar {...(props as unknown as TabBarProps)} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: neutrals.light.bg } }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.play') }} />
      <Tabs.Screen name="daily" options={{ title: t('tabs.daily') }} />
      <Tabs.Screen name="friends" options={{ title: t('tabs.friends') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile') }} />
    </Tabs>
  );
}
