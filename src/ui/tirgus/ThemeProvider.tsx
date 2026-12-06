/**
 * Tirgus theme context. Wraps `useTheme` from theme.ts so the user's
 * light/dark/system setting (stored in prefs, default 'light') flows to every
 * component via `useT()`. The design is light-first; dark swaps neutrals only.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { useTheme } from './theme';

export type ThemeSetting = 'light' | 'dark' | 'system';
export type Theme = ReturnType<typeof useTheme>;

const ThemeCtx = createContext<Theme | null>(null);

export function TirgusThemeProvider({ setting = 'light', children }: { setting?: ThemeSetting; children: ReactNode }) {
  const theme = useTheme(setting);
  return <ThemeCtx.Provider value={theme}>{children}</ThemeCtx.Provider>;
}

/** The active theme (neutrals for the current mode + accents + tokens). */
export function useT(): Theme {
  const t = useContext(ThemeCtx);
  // Fallback to light so a component used outside the provider still renders.
  return t ?? useTheme('light');
}
