/**
 * Market-stall awning (home, screen 01): full-bleed pink/white vertical stripes
 * with a row of scallops underneath, outlined in ink. Purely decorative, static.
 */
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useT } from '../ThemeProvider';

export function Awning({ width }: { width: number }) {
  const t = useT();
  const stripeW = 39;
  const n = Math.ceil(width / stripeW);
  const r = 20; // scallop radius
  const scallops = Math.ceil(width / (r * 2));
  // top edge straight; bottom edge a chain of downward semicircle bumps.
  let d = `M0 0 L${width} 0`;
  for (let i = scallops - 1; i >= 0; i--) {
    const xEnd = i * 2 * r;
    const xMid = i * 2 * r + r;
    d += ` Q${xMid} ${2 * r} ${xEnd} 0`;
  }
  d += ' Z';

  return (
    <View>
      <View style={{ height: 40, flexDirection: 'row', overflow: 'hidden' }}>
        {Array.from({ length: n }).map((_, i) => (
          // Awning is fixed in both themes: pink / white (never theme.paper, which goes dark).
          <View key={i} style={{ width: stripeW, height: 40, backgroundColor: i % 2 === 0 ? t.accent.pink : '#FFFFFF' }} />
        ))}
      </View>
      <Svg width={width} height={r + 4} style={{ marginTop: -1 }}>
        <Path d={d} fill={t.accent.pink} stroke={t.line} strokeWidth={2} />
      </Svg>
    </View>
  );
}
