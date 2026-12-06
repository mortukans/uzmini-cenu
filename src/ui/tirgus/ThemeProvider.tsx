/**
 * Tirgus theme context. Wraps `useTheme` from theme.ts so the user's
 * light/dark/system setting (stored in prefs, default 'light') flows to every
 * component via `useT()`. The design is light-first; dark swaps neutrals only.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { useTheme } from './theme';
import { useThemeSetting } from './themeStore';

export type ThemeSetting = 'light' | 'dark' | 'system';
export type Theme = ReturnType<typeof useTheme>;

const ThemeCtx = createContext<Theme | null>(null);

/** Pass `setting` to force a mode; omit it to follow the global theme store. */
export function TirgusThemeProvider({ setting, children }: { setting?: ThemeSetting; children: ReactNode }) {
  const global = useThemeSetting((s) => s.setting);
  const theme = useTheme(setting ?? global);
  return <ThemeCtx.Provider value={theme}>{children}</ThemeCtx.Provider>;
}

/** The active theme (neutrals for the current mode + accents + tokens). */
export function useT(): Theme {
  const t = useContext(ThemeCtx);
  // Fallback to light so a component used outside the provider still renders.
  return t ?? useTheme('light');
}
