/** Tab bar (screen 01): Tirgus — paper bar, ink top border, pink active tint. */
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { type ColorValue, useColorScheme } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { neutrals, accent, fonts } from '../../src/ui/tirgus/theme';
import { useThemeSetting } from '../../src/ui/tirgus/themeStore';

const ICON: Record<string, string> = {
  home: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l7 6v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8z"/><circle cx="12" cy="8.5" r="1.4"/><path d="M10 14.5a2 2 0 1 1 2.6 1.9V18"/></svg>',
  daily: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="12" cy="15.5" r="1.6" fill="currentColor"/></svg>',
  friends: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9.5" r="2.5"/><path d="M17 14.5a5 5 0 0 1 4.5 5"/></svg>',
  profile: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/><path d="M8.5 14.5q3.5 3 7 0"/></svg>',
};

const icon = (name: keyof typeof ICON) => ({ color }: { color: ColorValue }) => <SvgXml xml={ICON[name]} width={26} height={26} color={color as string} />;

export default function TabsLayout() {
  const { t } = useTranslation();
  const setting = useThemeSetting((s) => s.setting);
  const os = useColorScheme();
  const mode = setting === 'system' ? (os ?? 'light') : setting;
  const n = mode === 'dark' ? neutrals.dark : neutrals.light;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: n.paper, borderTopColor: n.line, borderTopWidth: 2, height: 62, paddingTop: 6, paddingBottom: 8 },
        tabBarActiveTintColor: accent.pink,
        tabBarInactiveTintColor: n.mute,
        tabBarLabelStyle: { fontFamily: fonts.text700, fontSize: 11 },
        sceneStyle: { backgroundColor: n.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.play'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="daily" options={{ title: t('tabs.daily'), tabBarIcon: icon('daily') }} />
      <Tabs.Screen name="friends" options={{ title: t('tabs.friends'), tabBarIcon: icon('friends') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}
