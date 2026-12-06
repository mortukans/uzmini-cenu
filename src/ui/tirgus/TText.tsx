/** Themed text. Display = Unbounded Black; body = Onest; ticking numbers = JetBrains Mono. */
import { Text, type TextProps } from 'react-native';
import { useT } from './ThemeProvider';

export type TextVariant =
  | 'display' | 'h1' | 'h2' | 'h3' | 'title' | 'body' | 'bodyBold' | 'label' | 'mono' | 'monoBold';

const MAP: Record<TextVariant, { font: keyof ReturnType<typeof useT>['fonts']; size: number }> = {
  display: { font: 'display', size: 40 },
  h1: { font: 'display', size: 30 },
  h2: { font: 'display', size: 24 },
  h3: { font: 'display', size: 19 },
  title: { font: 'text700', size: 17 },
  body: { font: 'text400', size: 15 },
  bodyBold: { font: 'text700', size: 15 },
  label: { font: 'text500', size: 13 },
  mono: { font: 'mono500', size: 15 },
  monoBold: { font: 'mono700', size: 17 },
};

export function TText({ variant = 'body', color, style, ...rest }: TextProps & { variant?: TextVariant; color?: string }) {
  const t = useT();
  const m = MAP[variant];
  return <Text {...rest} style={[{ fontFamily: t.fonts[m.font], fontSize: m.size, color: color ?? t.ink }, style]} />;
}
