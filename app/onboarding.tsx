/**
 * Onboarding (screen 07): a 4-slide horizontal pager, each slide its own
 * background colour (yellow · sky · pink · mint), Tirgus sticker styling.
 *   1 welcome (logo, pitch, language chips)   2 how to play (photo → guess → points)
 *   3 daily + duel as two tilted cards         4 save progress (ProviderButtons,
 *     "Continue without account" → practice rounds). Nothing requires an account.
 * Flow rules live in src/game/onboarding.ts (persist `onboarded` on leaving
 * slide 4; practice plays real listings scored on device; a restored account
 * with a username goes straight home).
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Lang } from '../src/api/types';
import type { LinkResult } from '../src/auth/providers';
import { markOnboarded, nextAfterLink, startPracticeSession } from '../src/game/onboarding';
import { setPrefs } from '../src/game/storage';
import { SUPPORTED, currentLang, setLang } from '../src/i18n';
import { screenView, track } from '../src/analytics';
import { haptic } from '../src/ui/haptics';
import { ProviderButtons } from '../src/ui/components';
import { TirgusThemeProvider, useT } from '../src/ui/tirgus';
import { TText } from '../src/ui/tirgus/TText';
import { StickerCard } from '../src/ui/tirgus/StickerCard';
import { StickerButton } from '../src/ui/tirgus/StickerButton';
import { Lottie } from '../src/ui/tirgus/Lottie';
import { LogoMark } from '../src/ui/tirgus/art';
import { StickerMark } from '../src/ui/tirgus/StickerMark';

const SLIDES = 4;
const LOGO_DROP = require('../assets/lottie/logo-drop-swing.json');

function Onboard() {
  const t = useT();
  const { t: tr } = useTranslation();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const [page, setPage] = useState(0);
  const [lang, setLangState] = useState<Lang>(currentLang());
  const [busy, setBusy] = useState(false);

  // Dark mode (Replay intro): every slide sits on the dark ground, keeping the
  // logo + accents (D-15). Light: each slide its own world colour.
  const BG = t.mode === 'dark'
    ? [t.bg, t.bg, t.bg, t.bg]
    : [t.accent.yellow, t.category.auto, t.accent.pink, t.category.houses];

  useEffect(() => { screenView('onboarding'); track('onboarding_start'); }, []);

  const pickLang = async (l: Lang) => {
    void haptic.step();
    setLangState(l);
    await setLang(l);
    await setPrefs({ lang: l });
    track('language_set', { lang: l, source: 'onboarding' });
  };

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(SLIDES - 1, i));
    pager.current?.scrollTo({ x: next * width, animated: true });
    setPage(next);
  };
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
    if (i !== page) { setPage(i); track('onboarding_slide', { index: i }); }
  };

  const startPractice = async () => {
    if (busy) return;
    setBusy(true);
    try { await startPracticeSession(); router.replace('/play/onboarding'); } finally { setBusy(false); }
  };
  const goHome = async () => { await markOnboarded(); router.replace('/(tabs)'); };
  const skip = async () => { track('onboarding_complete', { total: 0, skipped: true }); await goHome(); };
  const onLinked = ({ result }: { result: LinkResult }) => {
    void (nextAfterLink(result) === 'home' ? goHome() : startPractice());
  };

  const last = page === SLIDES - 1;
  const onDark = page === 3; // mint; keep ink text everywhere (all grounds are light)

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG[page] }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16 }}>
        <Pressable onPress={() => { void skip(); }} style={{ paddingVertical: 12 }} accessibilityRole="button" hitSlop={8}>
          <TText variant="bodyBold" color={t.ink}>{tr('onboarding.skip')}</TText>
        </Pressable>
      </View>

      <ScrollView
        ref={pager} horizontal pagingEnabled bounces={false} showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd} style={{ flex: 1 }} contentContainerStyle={{ width: width * SLIDES }}
      >
        {/* 1 · welcome */}
        <View style={{ width, flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18, paddingHorizontal: 28 }}>
          {/* the logo tag (Lottie drops it in on device; still SVG on web / Reduce Motion) */}
          <Lottie source={LOGO_DROP} autoPlay loop={false} style={{ width: 152, height: 190 }} fallback={<LogoMark size={184} />} />
          <TText variant="display" color={t.ink} style={{ fontSize: 34 }}>Uzmini Cenu</TText>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.tagline')}</TText>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            {SUPPORTED.map((l) => (
              // Explicit height + justifyContent (D-04): a pad={0} chip with a flex:1 face
              // and no height collapses to zero on device (yoga) and hides its label.
              <StickerButton key={l} fill={lang === l ? t.line : t.paper} outline={t.line} radius="pill" shadow="sm" press="step" tilt={lang === l ? -3 : 0} onPress={() => { void pickLang(l); }} style={{ height: 46, minWidth: 68, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="bodyBold" color={lang === l ? t.accent.yellow : t.ink}>{l.toUpperCase()}</TText>
              </StickerButton>
            ))}
          </View>
        </View>

        {/* 2 · how to play */}
        <View style={{ width, flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, paddingHorizontal: 28 }}>
          <HowToPlay photo={tr('onboarding.s2_photo')} guess={tr('onboarding.s2_guess')} points={tr('onboarding.s2_points')} />
          <TText variant="h1" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s2_title')}</TText>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s2_body')}</TText>
          <View style={{ gap: 6, alignSelf: 'stretch' }}>
            {[tr('onboarding.step_photo'), tr('onboarding.step_price'), tr('onboarding.step_guess')].map((s, i) => (
              <TText key={i} variant="bodyBold" color={t.ink} style={{ textAlign: 'center' }}>{i + 1} · {s}</TText>
            ))}
          </View>
        </View>

        {/* 3 · daily + duel */}
        <View style={{ width, flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, paddingHorizontal: 28 }}>
          {/* No emoji (D-08): band-sticker dots for the daily, "VS" discs for duels. */}
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} tilt={-3} pad={0} style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 12 }}>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {(['good', 'ok', 'bad'] as const).map((b) => <StickerMark key={b} band={b} size={22} />)}
              </View>
              {/* E-01: centre the label (it wraps to two lines in LV/RU and left-aligned before). */}
              <TText variant="label" color={t.ink} style={{ textAlign: 'center' }}>{tr('home.daily')}</TText>
            </StickerCard>
            <StickerCard fill={t.accent.yellow} shadow="md" radius="card" outline={t.line} tilt={3} pad={0} style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                {['M', 'VS', 'K'].map((s, i) => (
                  <View key={i} style={{ width: s === 'VS' ? 26 : 28, height: 28, borderRadius: 14, backgroundColor: s === 'VS' ? t.accent.lever : t.paper, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
                    <TText variant="label" color={s === 'VS' ? '#FFFFFF' : t.ink} style={{ fontFamily: t.fonts.display, fontSize: 11 }}>{s}</TText>
                  </View>
                ))}
              </View>
              <TText variant="label" color={t.ink} style={{ textAlign: 'center' }}>{tr('home.duel')}</TText>
            </StickerCard>
          </View>
          <TText variant="h1" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s3_title')}</TText>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s3_daily')}</TText>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s3_duel')}</TText>
        </View>

        {/* 4 · save progress */}
        <View style={{ width, flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, paddingHorizontal: 28 }}>
          {/* No emoji (D-08): the logo tag instead of a cloud. */}
          <StickerCard fill={t.paper} shadow="hero" radius="pill" outline={t.line} pad={0} style={{ width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' }}>
            <LogoMark size={56} />
          </StickerCard>
          <TText variant="h1" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s4_title')}</TText>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{tr('onboarding.s4_body')}</TText>
          <ProviderButtons style={{ alignSelf: 'stretch', marginTop: 6 }} onDone={onLinked} />
        </View>
      </ScrollView>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 12 }} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: SLIDES, now: page + 1 }}>
        {Array.from({ length: SLIDES }, (_, i) => (
          <Pressable key={i} onPress={() => goTo(i)} hitSlop={6}>
            <View style={{ width: i === page ? 22 : 9, height: 9, borderRadius: 5, backgroundColor: i === page ? t.line : 'transparent', borderWidth: 2, borderColor: t.line }} />
          </Pressable>
        ))}
      </View>

      <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
        {last ? (
          <>
            <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="arcade" press="submit" onPress={() => { void startPractice(); }} disabled={busy} style={{ height: 60, alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('onboarding.try')}</TText>
            </StickerButton>
            <TText variant="label" color={t.ink} style={{ textAlign: 'center', marginTop: 10, opacity: 0.75 }}>{tr('onboarding.no_account')}</TText>
          </>
        ) : (
          <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={() => goTo(page + 1)} style={{ height: 60, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('onboarding.next')}</TText>
          </StickerButton>
        )}
      </View>
    </SafeAreaView>
  );
}

/** Three sticker cards: photo → guess → points, built from tokens (no images). */
function HowToPlay({ photo, guess, points }: { photo: string; guess: string; points: string }) {
  const t = useT();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <StickerCard fill={t.paper} shadow="sm" radius="key" outline={t.line} pad={0} style={{ width: 84, height: 96, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 }}>
        <View style={{ width: 60, height: 40, borderRadius: 6, backgroundColor: t.category.houses, overflow: 'hidden', borderWidth: 2, borderColor: t.line }}>
          <View style={{ position: 'absolute', top: 5, right: 7, width: 10, height: 10, borderRadius: 5, backgroundColor: t.accent.yellow, borderWidth: 1.5, borderColor: t.line }} />
          <View style={{ position: 'absolute', bottom: 0, left: 10, width: 34, height: 18, backgroundColor: t.accent.blue, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
        </View>
        <TText variant="label" color={t.mute}>{photo}</TText>
      </StickerCard>
      <TText variant="h2" color={t.ink}>→</TText>
      <StickerCard fill={t.paper} shadow="sm" radius="key" outline={t.line} pad={0} style={{ width: 84, height: 96, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 }}>
        <TText variant="h3" color={t.ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ fontFamily: t.fonts.mono700, fontSize: 15 }}>3 200 €</TText>
        <TText variant="label" color={t.mute} numberOfLines={1}>{guess}</TText>
      </StickerCard>
      <TText variant="h2" color={t.ink}>→</TText>
      <StickerCard fill={t.accent.yellow} shadow="sm" radius="key" outline={t.line} pad={0} style={{ width: 84, height: 96, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 }}>
        <TText variant="h2" color={t.ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ fontFamily: t.fonts.display, fontSize: 20 }}>+675</TText>
        <TText variant="label" color={t.ink} numberOfLines={1}>{points}</TText>
      </StickerCard>
    </View>
  );
}

export default function Onboarding() {
  return (
    <TirgusThemeProvider>
      <Onboard />
    </TirgusThemeProvider>
  );
}
