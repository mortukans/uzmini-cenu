/**
 * Cenu automāts — the slot-machine guess input. A pink cabinet with a marquee
 * and a clipped window of digit reels (one per place), 2 pt dividers between
 * reels and a solid ink divider + gap at the thousands break, a € inside the
 * window after the last reel, a pay-line pointer, and the lever to the right.
 * Sized so nothing clips at 375 / 390 pt. See 00-START-HERE §5.1 + F-02.
 */
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StickerCard } from '../StickerCard';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';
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

const PLACES = ['hundredThousands', 'tenThousands', 'thousands', 'hundreds', 'tens', 'units'];

export function CenuAutomats({ value, onChange, category, onSubmit, disabled }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const lang = currentLang();
  const count = reelCountFor(category);
  const reelW = count >= 7 ? 31 : 38; // keep the 7-reel categories (flats/houses/all) inside the cabinet
  const digits = toDigits(value, count);
  const gapAfter = thousandsGapAfter(count);
  let leading = true;
  const dims = digits.map((d) => { if (d !== 0) leading = false; return leading; });
  const windowInner = count * reelW + (count - 1) * 2 + 6 + 26; // reels + dividers + thousands gap + €
  const cabinetW = windowInner + 24;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <StickerCard fill={t.accent.pink} shadow="hero" radius="hero" outline={t.line} pad={10} style={{ width: cabinetW }}>
        {/* marquee */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 8 }}>
          <Bulbs n={4} color={t.accent.yellow} />
          <TText variant="label" color={t.accent.yellow} style={{ fontFamily: t.fonts.display, fontSize: 13, letterSpacing: 1 }}>{tr('round.machine.title')}</TText>
          <Bulbs n={4} color={t.accent.yellow} />
        </View>
        {/* reel window (clipped) */}
        <View style={{ position: 'relative' }}>
          {/* pay-line pointer, vertically centred on the window */}
          <View style={{ position: 'absolute', left: -5, top: 51, zIndex: 3, width: 0, height: 0, borderTopWidth: 9, borderBottomWidth: 9, borderLeftWidth: 11, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: t.accent.pinkDeep }} />
          <View
            accessibilityLabel={tr('round.reels.a11y', { price: formatEur(value, lang) })}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: t.paper, borderWidth: 3, borderColor: t.line, borderRadius: 14, overflow: 'hidden', paddingHorizontal: 4, height: 126 }}
          >
            {digits.map((d, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <DigitReel
                  digit={d} width={reelW} dim={dims[i]} disabled={disabled}
                  a11yUp={tr('round.reel.increase.a11y', { place: tr(`round.reel.place.${i >= PLACES.length ? 5 : PLACES.length - count + i}`, { defaultValue: '' }) })}
                  onNudge={(dir) => onChange(nudgeDigit(value, i, dir, category))}
                />
                {/* divider: solid ink + gap at the thousands break, faint between reels */}
                {i < count - 1 ? (
                  i === gapAfter
                    ? <View style={{ width: 6, height: 70, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 2, height: 70, backgroundColor: t.line }} /></View>
                    : <View style={{ width: 2, height: 60, backgroundColor: t.line, opacity: 0.18 }} />
                ) : null}
              </View>
            ))}
            <TText variant="display" color={t.ink} style={{ fontSize: 18, marginLeft: 3 }}>€</TText>
          </View>
        </View>
      </StickerCard>
      <View style={{ marginLeft: 2, marginTop: -24 }}>
        <Lever disabled={disabled || value <= 0} onPull={onSubmit} label={tr('round.lever.label')} a11y={tr('round.lever.a11y')} />
      </View>
    </View>
  );
}
