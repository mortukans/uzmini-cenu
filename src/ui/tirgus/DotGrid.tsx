/** The faint Tirgus dot-grid background (1.5 pt dots on an 18 pt grid, `dots` token). */
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, Pattern, Circle, Rect } from 'react-native-svg';
import { useT } from './ThemeProvider';

export function DotGrid({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useT();
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="dots" width={18} height={18} patternUnits="userSpaceOnUse">
            <Circle cx={2} cy={2} r={1.5} fill={t.dots} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#dots)" />
      </Svg>
    </View>
  );
}
