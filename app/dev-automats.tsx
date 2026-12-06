/**
 * DEV harness for the Cenu automāts (Tirgus redesign M2). Not linked from the
 * app; open /dev-automats in the web preview or a dev build to exercise the
 * reels, the lever and the keypad sheet. Remove before release.
 */
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TirgusThemeProvider, useT, StickerButton, TText } from '../src/ui/tirgus';
import { CenuAutomats } from '../src/ui/tirgus/round/CenuAutomats';
import { KeypadSheet } from '../src/ui/tirgus/round/KeypadSheet';
import { formatEur } from '../src/game/format';
import type { CategoryFilter } from '../src/api/types';

const CATS: CategoryFilter[] = ['flats', 'houses', 'cars', 'all'];

function Inner() {
  const t = useT();
  const [cat, setCat] = useState<CategoryFilter>('cars');
  const [value, setValue] = useState(0);
  const [pad, setPad] = useState(false);
  const [locked, setLocked] = useState<number | null>(null);
  const world = t.category[cat === 'all' ? 'all' : cat === 'flats' ? 'flats' : cat === 'houses' ? 'houses' : 'auto'];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: world }}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 16, alignItems: 'center' }}>
        <TText variant="h2" color={t.ink}>Cenu automāts</TText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {CATS.map((c) => (
            <StickerButton key={c} fill={c === cat ? t.accent.blue : t.paper} radius="pill" shadow="sm" onPress={() => { setCat(c); setValue(0); setLocked(null); }} pad={0} style={{ paddingHorizontal: 14, paddingVertical: 8 }}>
              <TText variant="bodyBold" color={c === cat ? t.accent.onBlue : t.ink}>{c}</TText>
            </StickerButton>
          ))}
        </View>
        <TText variant="mono" color={t.ink}>value: {formatEur(value, 'lv')}{locked != null ? `  ·  LOCKED ${formatEur(locked, 'lv')}` : ''}</TText>

        <CenuAutomats value={value} onChange={setValue} category={cat} onSubmit={() => setLocked(value)} />

        <StickerButton fill={t.paper} radius="button" shadow="md" onPress={() => setPad(true)} style={{ paddingHorizontal: 18, paddingVertical: 12 }}>
          <TText variant="bodyBold" color={t.ink}>Cipari</TText>
        </StickerButton>
      </ScrollView>
      <KeypadSheet visible={pad} value={value} category={cat} onApply={setValue} onClose={() => setPad(false)} />
    </SafeAreaView>
  );
}

export default function DevAutomats() {
  return (
    <TirgusThemeProvider setting="light">
      <Inner />
    </TirgusThemeProvider>
  );
}
