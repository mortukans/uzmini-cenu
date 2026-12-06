/**
 * Keypad fallback for the Cenu automāts (screen 02b). A bottom sheet with a
 * read-out of the digit boxes, a 3×4 pad (1–9, 000, 0, ⌫) and "Iegriezt
 * automātā", which closes and spins the reels to the typed value. This sheet is
 * the "large, thumb-reachable number pad" the original app required.
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { keypadReduce, canTripleZero, type KeypadAction } from '../../../game/keypad';
import { reelCountFor, toDigits, thousandsGapAfter } from './reels';
import type { CategoryFilter } from '../../../api/types';

interface Props {
  visible: boolean;
  value: number;
  category: CategoryFilter;
  onApply: (v: number) => void;
  onClose: () => void;
}

const KEYS: (number | '000' | 'back')[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, '000', 0, 'back'];

export function KeypadSheet({ visible, value, category, onApply, onClose }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const [v, setV] = useState(value);
  useEffect(() => { if (visible) setV(value); }, [visible, value]);

  const count = reelCountFor(category);
  const digits = toDigits(v, count);
  const gapAfter = thousandsGapAfter(count);
  let leading = true;
  const dims = digits.map((d) => { if (d !== 0) leading = false; return leading; });

  const act = (a: KeypadAction) => setV((cur) => keypadReduce(cur, a, category));
  const apply = () => { onApply(v); onClose(); };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={apply}>
      <Pressable style={{ flex: 1, backgroundColor: t.scrim, justifyContent: 'flex-end' }} onPress={apply}>
        <Pressable onPress={() => {}} style={{}}>
          <StickerCard fill={t.paper} shadow="hero" radius="sheet" outline={t.line} pad={18} style={{ paddingBottom: 32 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <TText variant="h3" color={t.ink}>{tr('round.enter_price', { defaultValue: 'Ievadi cenu' })}</TText>
              <Pressable onPress={() => act({ type: 'clear' })} hitSlop={10}>
                <TText variant="bodyBold" color={t.accent.pinkDeep}>{tr('round.clear', { defaultValue: 'Notīrīt' })}</TText>
              </Pressable>
            </View>
            {/* read-out */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginBottom: 16 }}>
              {digits.map((d, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ width: 34, height: 46, borderRadius: 8, borderWidth: 2, borderColor: t.line, backgroundColor: t.soft, alignItems: 'center', justifyContent: 'center' }}>
                    <TText variant="display" color={dims[i] ? t.mute : t.ink} style={{ fontSize: 26 }}>{d}</TText>
                  </View>
                  {i === gapAfter ? <View style={{ width: 8 }} /> : null}
                </View>
              ))}
              <TText variant="display" color={t.ink} style={{ fontSize: 24, marginLeft: 4 }}>€</TText>
            </View>
            {/* 3×4 pad */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {KEYS.map((k) => {
                const disabled = k === '000' && !canTripleZero(v, category);
                const label = k === 'back' ? '⌫' : String(k);
                const onPress = () => act(k === 'back' ? { type: 'backspace' } : k === '000' ? { type: 'triple_zero' } : { type: 'digit', digit: k as number });
                return (
                  <StickerButton key={String(k)} fill={t.soft} radius="key" shadow="sm" disabled={disabled} onPress={onPress} press="key" style={{ width: 96, height: 54, alignItems: 'center', justifyContent: 'center' }}>
                    <TText variant="display" color={t.ink} style={{ fontSize: 22 }}>{label}</TText>
                  </StickerButton>
                );
              })}
            </View>
            <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" onPress={apply} press="submit" style={{ marginTop: 16, height: 56, alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display, fontSize: 17 }}>{tr('round.spin_in', { defaultValue: 'Iegriezt automātā' })}</TText>
            </StickerButton>
          </StickerCard>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
