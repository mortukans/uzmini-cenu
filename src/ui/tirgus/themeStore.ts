/**
 * Global Tirgus theme setting (light / dark / system). Screens wrap in
 * TirgusThemeProvider without a `setting` prop, so they follow this store;
 * initialised from prefs at app bootstrap and updated by the Profile toggle.
 */
import { create } from 'zustand';
import type { ThemeSetting } from './ThemeProvider';
import { getPrefs, setPrefs } from '../../game/storage';

interface ThemeState {
  setting: ThemeSetting;
  setSetting: (s: ThemeSetting) => void;
  load: () => Promise<void>;
}

export const useThemeSetting = create<ThemeState>((set) => ({
  setting: 'light',
  setSetting: (setting) => { set({ setting }); void setPrefs({ theme: setting }); },
  load: async () => { set({ setting: (await getPrefs()).theme }); },
}));
