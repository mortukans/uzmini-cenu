/**
 * The core "sticker" primitive of the Tirgus look: an ink-outlined surface with
 * a HARD offset shadow (no blur). The shadow is a sibling View filled with the
 * `line` colour, offset down-right — never `shadow*`/`elevation`, which blur.
 * See docs/redesign/00-START-HERE.md §4.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle, type DimensionValue } from 'react-native';
import { type ReactNode } from 'react';
import { useT } from './ThemeProvider';

export type StickerSize = keyof ReturnType<typeof useT>['shadowOffset']; // sm | md | lg | hero | arcade

interface Props {
  children?: ReactNode;
  /** Surface fill. Defaults to the theme's paper. Pass an accent for a colour sticker. */
  fill?: string;
  /** Offset-shadow size token; default 'md' (3 pt). Hero cards use 'hero' (6 pt). */
  shadow?: StickerSize;
  /** Corner radius token; default 'card'. */
  radius?: keyof ReturnType<typeof useT>['radius'];
  /** Outline colour; default the theme `line`. Pass null for no outline. */
  outline?: string | null;
  /** Hand-stuck tilt in degrees (−2…2 typical). */
  tilt?: number;
  /** Inner padding (pt). */
  pad?: number;
  width?: DimensionValue;
  style?: StyleProp<ViewStyle>;
  /** Fill the parent along the flex axis (e.g. equal-height tiles in a row). */
  stretch?: boolean;
}

export function StickerCard({ children, fill, shadow = 'md', radius = 'card', outline, tilt = 0, pad, width, style, stretch }: Props) {
  const t = useT();
  const off = t.shadowOffset[shadow];
  const r = t.radius[radius];
  const line = outline === undefined ? t.line : outline;
  const bg = fill ?? t.paper;
  // Margins belong on the outer wrapper: left on the inner surface they push the
  // card away from its absolutely-positioned shadow, which then shows as a dark slab.
  const { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, ...inner } = StyleSheet.flatten(style) ?? {};
  const outerMargin = { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical };
  return (
    <View style={[{ position: 'relative', width }, outerMargin, stretch ? { flex: 1 } : null, tilt ? { transform: [{ rotate: `${tilt}deg` }] } : null]}>
      {/* hard shadow: a solid sibling behind, offset down-right (only with an outline) */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: off, top: off, right: -off, bottom: -off, backgroundColor: line ?? 'transparent', borderRadius: r }}
      />
      <View
        style={[
          { backgroundColor: bg, borderRadius: r },
          line ? { borderWidth: t.border.default, borderColor: line } : null,
          pad != null ? { padding: pad } : null,
          stretch ? { flex: 1 } : null,
          inner,
        ]}
      >
        {children}
      </View>
    </View>
  );
}
