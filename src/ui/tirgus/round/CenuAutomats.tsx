/**
 * Cenu automāts — the slot-machine guess input. A pink cabinet with a marquee
 * and a window of digit reels (one per place, a gap after the thousands), a €,
 * a pay-line pointer, and the lever to the right. The value is controlled; each
 * reel edits one digit. See docs/redesign/00-START-HERE.md §5.1.
 */
import { View } from 'react-native';
import { StickerCard } from '../StickerCard';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { DigitReel } from './DigitReel';
import { Lever } from './Lever';
import { reelCountFor, toDigits, nudgeDigit, thousandsGapAfter } from './reels';
import type { CategoryFilter } from '../../../api/types';

interface Props {
  value: number;
  onChange: (v: number) => void;
  category: CategoryFilter;
  onSubmit: () => void;
  disabled?: boolean;
}

function Bulbs({ n, color }: { n: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, opacity: i % 2 ? 0.5 : 1 }} />
      ))}
    </View>
  );
}

export function CenuAutomats({ value, onChange, category, onSubmit, disabled }: Props) {
  const t = useT();
  const count = reelCountFor(category);
  const reelW = count >= 7 ? 38 : 44; // 7-reel categories (flats/houses/all) use narrower reels
  const digits = toDigits(value, count);
  const gapAfter = thousandsGapAfter(count);
  // a digit is a dimmed leading zero if it and everything more significant is zero
  let leading = true;
  const dims = digits.map((d) => { if (d !== 0) leading = false; return leading; });

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <StickerCard fill={t.accent.pink} shadow="hero" radius="hero" outline={t.line} pad={10} style={{ width: 312 }}>
        {/* marquee */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 8 }}>
          <Bulbs n={4} color={t.accent.yellow} />
          <TText variant="label" color={t.accent.yellow} style={{ fontFamily: t.fonts.display, fontSize: 13, letterSpacing: 1 }}>CENU AUTOMĀTS</TText>
          <Bulbs n={4} color={t.accent.yellow} />
        </View>
        {/* reel window */}
        <View style={{ position: 'relative' }}>
          {/* pay-line pointer on the left edge */}
          <View style={{ position: 'absolute', left: -4, top: 54, zIndex: 2, width: 0, height: 0, borderTopWidth: 9, borderBottomWidth: 9, borderLeftWidth: 11, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: t.accent.pinkDeep }} />
          <StickerCard fill={t.paper} shadow="sm" radius="key" outline={t.line} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
            {digits.map((d, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <DigitReel digit={d} width={reelW} dim={dims[i]} disabled={disabled} onNudge={(dir) => onChange(nudgeDigit(value, i, dir, category))} />
                {i === gapAfter ? <View style={{ width: 8 }} /> : null}
              </View>
            ))}
            <TText variant="display" color={t.ink} style={{ fontSize: 28, marginLeft: 4 }}>€</TText>
          </StickerCard>
        </View>
      </StickerCard>
      <View style={{ marginLeft: 4, marginTop: -30 }}>
        <Lever disabled={disabled || value <= 0} onPull={onSubmit} />
      </View>
    </View>
  );
}
