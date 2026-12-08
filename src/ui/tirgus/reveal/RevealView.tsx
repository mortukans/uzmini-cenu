/**
 * Tirgus reveal (screen 03): the price-tag card with the score disc that counts
 * up, the verdict stamp, a range bar, the mascot + XP chip, a photo strip,
 * and the Open listing / Next buttons. Reads s.lastOutcome from the session.
 *
 * v0.4.8 C-1: explicit verdicts (src/game/scoring verdictFor) and the JACKPOT
 * moment for an exact guess (1000 points), timeline from mount:
 *   500  sunburst rays fade/scale in behind the card, then rotate (14 s/turn)
 *   500  coin-flip disc, number counts 0 → 1000 during the flip, crown on top
 *   1000 "DŽEKPOTS!" stamp rises in
 *   1050 disc lands: success haptic + 3 heavy (+110/+220/+330), coin-burst Lottie once
 *   1600 card outline pulses a white 8pt ring ×3
 *   1700 first exact guess ever → unlock "Acs kā lāzers", toast above the buttons (2.6 s)
 * Reduce Motion: no ray rotation, no flip (disc fades in), no Lottie; gold disc,
 * stamp and haptics stay. Same celebration in the daily.
 */
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { Lottie } from '../Lottie';
import { BirkaMascot } from '../art';
import { useT } from '../ThemeProvider';
import { useReduceMotion } from '../motion';
import { StickerBadge } from '../rewards/StickerBadge';
import { attributeChips } from '../../components/AttributeChips';
import { haptic } from '../../haptics';
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';
import { useSession, sessionActions } from '../../../game/session';
import { isLastRound } from '../../../game/machine';
import { xpForRound } from '../../../game/gameConfig';
import { verdictFor, verdictBand } from '../../../game/scoring';
import { addStickers, getStickers } from '../../../game/storage';
import { track } from '../../../analytics';
import { DISC, JACKPOT, JT, PulseRing, ScoreDisc, Sunburst } from './Jackpot';

const BIRKA = {
  good: require('../../../../assets/lottie/birka-happy.json'),
  ok: require('../../../../assets/lottie/birka-meh.json'),
  bad: require('../../../../assets/lottie/birka-oops.json'),
};
const CONFETTI = require('../../../../assets/lottie/confetti-stickers.json');
const COINS = require('../../../../assets/lottie/jackpot-coins.json');
/** The coin-burst Lottie is 390×844 with its burst origin at (300, 150). */
const COINS_W = 390;
const COINS_H = 844;
const COINS_ORIGIN = { x: 300, y: 150 };
const VERDICT_FALLBACK = { jackpot: 'DŽEKPOTS!', perfect: 'TRĀPĪTS!', good: 'TUVU!', ok: 'GANDRĪZ', bad: 'GARĀM' } as const;

/** Count a number up from 0 to `to` over `ms` after `delay`, honouring Reduce Motion. */
function useCountUp(to: number, ms: number, reduce: boolean, delay = 0): number {
  const [v, setV] = useState(reduce ? to : 0);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (reduce) { setV(to); return; }
    let start = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    const id = setTimeout(() => { start = Date.now(); raf.current = requestAnimationFrame(tick); }, delay);
    return () => { clearTimeout(id); if (raf.current) cancelAnimationFrame(raf.current); };
  }, [to, ms, reduce, delay]);
  return v;
}

/** Verdict stamp that rises in (jackpot: pink fill + ink, Unbounded 19, at t = 1000). */
function VerdictStamp({ text, jackpot, color, border, reduce }: { text: string; jackpot: boolean; color: string; border: string; reduce: boolean }) {
  const t = useT();
  const v = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    v.value = withDelay(jackpot ? JT.stamp : 150, withTiming(1, { duration: 320, easing: Easing.out(Easing.back(1.6)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce, jackpot]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 14 }, { rotate: '-3deg' }] }));
  return (
    <Animated.View style={[{
      alignSelf: 'flex-start', marginTop: 8, borderWidth: 2.5, borderColor: jackpot ? t.line : border, borderRadius: 10,
      paddingHorizontal: 10, paddingVertical: 4, backgroundColor: jackpot ? JACKPOT.pink : 'transparent',
    }, style]}>
      <TText variant="title" color={jackpot ? JACKPOT.ink : color} style={{ fontFamily: t.fonts.display, fontSize: jackpot ? 19 : undefined }}>{text}</TText>
    </Animated.View>
  );
}

/** "Jauna uzlīme" toast that slides up above the bottom buttons, stays 2.6 s, then hides. */
function StickerToast({ name, bottom, onDone }: { name: string; bottom: number; onDone: () => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const y = useSharedValue(reduce ? 0 : 40);
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withSequence(withTiming(1, { duration: 220 }), withDelay(2600, withTiming(0, { duration: 220 })));
    if (!reduce) y.value = withSequence(withTiming(0, { duration: 260, easing: Easing.out(Easing.back(1.4)) }), withDelay(2560, withTiming(40, { duration: 220 })));
    const id = setTimeout(onDone, 3100);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 16, right: 16, bottom, zIndex: 40 }, style]}>
      <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <StickerBadge id="bullseye" size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('rewards.new_sticker').toUpperCase()}</TText>
          <TText variant="bodyBold" color={t.ink} numberOfLines={1}>{name}</TText>
        </View>
      </StickerCard>
    </Animated.View>
  );
}

interface Props { onNext: () => void; onOpenListing: (url: string) => void; }

export function RevealView({ onNext, onOpenListing }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const lang = currentLang();
  const reduce = useReduceMotion();
  const s = useSession();
  const o = s.lastOutcome;
  const round = o?.round ?? s.rounds[0];
  const finalScore = o?.score ?? 0;
  const verdict = verdictFor(finalScore, o?.err ?? 1);
  const jackpot = verdict === 'jackpot';
  // Jackpot: the number counts 0 → 1000 during the coin flip (from t = 500, 1100 ms).
  const score = useCountUp(finalScore, jackpot ? JT.flip : t.motion.durationMs.countUp, reduce, jackpot ? JT.start : 0);

  const rootRef = useRef<View>(null);
  const cardRef = useRef<View>(null);
  const [cardW, setCardW] = useState(0);
  const [coinsAt, setCoinsAt] = useState<{ left: number; top: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // The session waits in REVEALING until the reveal signals it is done; the stamp
  // animation runs here, so release it on mount (the old RevealCard did this).
  useEffect(() => { if (useSession.getState().phase === 'REVEALING') sessionActions.revealDone(); }, []);

  // Jackpot timeline side effects (haptics, coin burst, sticker unlock).
  useEffect(() => {
    if (!jackpot) return;
    track('reveal_jackpot', { listing_id: round?.id, mode: s.config?.mode });
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => {
      void haptic.success();
      for (const ms of [110, 220, 330]) timers.push(setTimeout(() => { void haptic.heavy(); }, ms));
      if (!reduce) {
        // Put the Lottie's burst origin on the disc centre.
        rootRef.current?.measureInWindow((rx, ry) => {
          cardRef.current?.measureInWindow((cx, cy, cw) => {
            const discX = cx - rx + cw + 8 - DISC / 2;
            const discY = cy - ry - 14 + DISC / 2;
            setCoinsAt({ left: discX - COINS_ORIGIN.x, top: discY - COINS_ORIGIN.y });
          });
        });
      }
    }, JT.land));
    timers.push(setTimeout(() => {
      void (async () => {
        const book = await getStickers();
        if (book.bullseye) return;
        await addStickers(['bullseye']);
        track('sticker_unlock', { id: 'bullseye', source: 'jackpot' });
        setToast(tr('sticker.bullseye.name', { defaultValue: 'Acs kā lāzers' }));
      })();
    }, JT.sticker));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jackpot]);

  if (!o || !round) return null;

  const priceStr = formatEur(o.price, lang);
  const priceSize = priceStr.length >= 9 ? 30 : priceStr.length >= 8 ? 34 : priceStr.length >= 7 ? 39 : 44;
  const b = verdictBand(verdict);
  const sc = t.score[b];
  const scoreText = b === 'bad' ? sc.textLight : t.mode === 'dark' ? sc.textDark : sc.textLight;
  const verdictText = tr(`reveal.verdict.${verdict}`, { defaultValue: VERDICT_FALLBACK[verdict] });
  const quip = tr(`reveal.quip.${verdict}`, { defaultValue: tr('reveal.soft_miss', { defaultValue: '' }) });
  const combo = o.combo ?? 1;
  const xp = xpForRound(o.score ?? 0, combo);
  const last = isLastRound(s);
  const photos = round.photo_urls ?? [];
  const chips = attributeChips(round, true, tr);
  const discFill = jackpot ? JACKPOT.gold : sc.fill;
  const mascot = b === 'good' ? 'good' : b;

  // range bar: log position of guess between min/max
  const lo = Math.max(1, Math.round(o.price * 0.1));
  const hi = Math.round(o.price * 3.4);
  const pos = (x: number) => Math.max(0, Math.min(1, (Math.log(Math.max(1, x)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))));

  return (
    // Light: the sunny price-tag yellow. Dark: the dark screen ground, so the quote,
    // chips and "Source" stay readable instead of pale-on-yellow (R-2).
    <SafeAreaView ref={rootRef} style={{ flex: 1, backgroundColor: t.mode === 'dark' ? t.bg : t.accent.yellow }} edges={['top', 'left', 'right', 'bottom']}>
      {/* confetti on a green (non-jackpot) result (D-10): full-width overlay, non-interactive, once */}
      {b === 'good' && !jackpot && !reduce ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}>
          <Lottie source={CONFETTI} autoPlay loop={false} style={{ flex: 1 }} />
        </View>
      ) : null}
      {/* jackpot coin burst: once, above everything except the buttons */}
      {coinsAt ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: coinsAt.left, top: coinsAt.top, width: COINS_W, height: COINS_H, zIndex: 20 }}>
          <Lottie source={COINS} autoPlay loop={false} style={{ width: COINS_W, height: COINS_H }} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={onNext} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
        <TText variant="title" color={t.ink}>{tr('round.round_of', { n: o.roundNo, total: s.config?.totalRounds ?? 5, defaultValue: `${o.roundNo}.` })}</TText>
        {/* header total counts up with the stamp (D-16), not a jump to the final value */}
        <TText variant="mono" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{s.outcomes.reduce((a, x) => a + x.score, 0) - (o.score ?? 0) + score} p.</TText>
      </View>

      {/* paddingTop: the disc pokes 14pt above the card and the jackpot crown sits on its rim;
          the ScrollView clips its content, so leave room or both get cut flat (seen in 0.4.x). */}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: 24, gap: 14 }} showsVerticalScrollIndicator={false}>
        {/* price-tag card */}
        <View ref={cardRef} onLayout={(e) => setCardW(e.nativeEvent.layout.width)}>
          {/* jackpot rays: behind the card, centred on the disc (top -14, right -8, 104pt) */}
          {jackpot && cardW > 0 ? <Sunburst cx={cardW + 8 - DISC / 2} cy={-14 + DISC / 2} reduce={reduce} /> : null}
          {jackpot ? <PulseRing radius={t.radius.card} reduce={reduce} /> : null}
          <StickerCard fill={t.paper} shadow="hero" radius="card" outline={t.line} pad={18}>
            {/* the price must never run under the disc (top-right): keep 84pt clear on the right */}
            <View style={{ paddingRight: 84 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line }} />
                <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('reveal.asking').toUpperCase()}</TText>
              </View>
              {/* Deterministic size by length so the price fits on web too (RN-Web ignores
                  adjustsFontSizeToFit and would ellipsize "€255,000"); adjustsFontSizeToFit
                  stays as the on-device backstop. Keeps 84pt clear of the disc (F-03). */}
              <TText variant="display" color={t.ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ fontSize: priceSize, marginTop: 4 }}>{priceStr}</TText>
            </View>
            <VerdictStamp text={verdictText} jackpot={jackpot} color={scoreText} border={sc.fill} reduce={reduce} />
            <View style={{ height: 1, backgroundColor: t.line, opacity: 0.12, marginVertical: 14 }} />
            <Row label={tr('reveal.your_guess')} value={formatEur(o.guess, lang)} t={t} />
            <Row label={tr('reveal.off_by_label', { defaultValue: tr('reveal.off_by', { pct: Math.round(o.err * 100) }) })} value={`${Math.round(o.err * 100)} %`} color={scoreText} t={t} />
            {/* range bar */}
            <View style={{ marginTop: 14 }}>
              <View style={{ height: 8, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 6 }}>
                <View style={{ position: 'absolute', left: `${pos(o.price) * 100}%`, top: -5, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: t.line, marginLeft: -7 }} />
                <View style={{ position: 'absolute', left: `${pos(o.guess) * 100}%`, top: -7, width: 18, height: 18, borderRadius: 9, backgroundColor: discFill, borderWidth: 2.5, borderColor: t.line, marginLeft: -9 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                <TText variant="label" color={t.mute}>{formatEur(lo, lang)}</TText>
                <TText variant="label" color={t.mute}>{formatEur(hi, lang)}</TText>
              </View>
            </View>
            {/* score disc: always one line (C-1a); gold coin-flip on a jackpot */}
            <View style={{ position: 'absolute', top: -14, right: -8, transform: [{ rotate: '6deg' }] }}>
              <ScoreDisc value={score} finalScore={finalScore} fill={discFill} jackpot={jackpot} reduce={reduce}
                label={jackpot ? tr('reveal.pointsMax', { defaultValue: 'MAKS.' }) : tr('reveal.points')} />
            </View>
          </StickerCard>
        </View>

        {/* mascot + XP chip */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Lottie source={BIRKA[mascot]} autoPlay loop={false} style={{ width: 44, height: 52 }} fallback={<BirkaMascot size={50} />} />
          {/* StickerCard's own flex doesn't reach its wrapper (see the photo strip), so wrap it:
              otherwise a long quip (the jackpot one) runs off-screen and pushes the XP chip out. */}
          {quip ? (
            <View style={{ flex: 1, minWidth: 0 }}>
              <StickerCard fill={t.paper} shadow="sm" radius="card" outline={t.line} pad={10}>
                <TText variant="body" color={t.ink}>{quip}</TText>
              </StickerCard>
            </View>
          ) : <View style={{ flex: 1 }} />}
          <StickerCard fill={t.line} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6 }}>
            {combo > 1 ? <TText variant="label" color={t.accent.heat} style={{ fontFamily: t.fonts.display }}>×{combo}</TText> : null}
            <TText variant="label" color={t.accent.yellow} style={{ fontFamily: t.fonts.mono700 }}>+{xp} XP</TText>
          </StickerCard>
        </View>

        {/* photo strip: equal-width cells (StickerCard's flex doesn't reach its wrapper, so wrap each) */}
        {photos.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {photos.slice(0, 2).map((u, i) => (
              <View key={i} style={{ flex: 1 }}>
                <StickerCard fill={t.line} shadow="sm" radius="key" outline={t.line} pad={0} style={{ height: 84, overflow: 'hidden' }}>
                  <Image source={{ uri: u }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                </StickerCard>
              </View>
            ))}
            {photos.length > 2 ? (
              <View style={{ flex: 1 }}>
                <StickerButton fill={t.line} radius="key" shadow="sm" onPress={() => onOpenListing(o.sourceUrl)} style={{ height: 84, alignItems: 'center', justifyContent: 'center' }}>
                  <TText variant="bodyBold" color={t.accent.yellow}>{tr('reveal.more_photos', { count: photos.length - 2 })}</TText>
                </StickerButton>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* description + chips */}
        {round.title_hint ? <TText variant="body" color={t.ink} style={{ fontStyle: 'italic' }}>“{round.title_hint}”</TText> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {chips.map((c, i) => (
            <StickerCard key={i} fill={t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 10, paddingVertical: 5 }}>
              <TText variant="label" color={t.ink}>{c}</TText>
            </StickerCard>
          ))}
        </View>
        <TText variant="label" color={t.mute}>{tr('reveal.source', { source: round.source })}</TText>
      </ScrollView>

      {toast ? <StickerToast name={toast} bottom={84} onDone={() => setToast(null)} /> : null}

      {/* buttons (above the coin burst) */}
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12, zIndex: 30 }}>
        <StickerButton fill={t.paper} radius="button" shadow="md" onPress={() => onOpenListing(o.sourceUrl)} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.ink}>{tr('reveal.open_listing')}</TText>
        </StickerButton>
        <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" onPress={onNext} press="submit" style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{last ? tr('reveal.result') : tr('reveal.next')}</TText>
        </StickerButton>
      </View>
    </SafeAreaView>
  );
}

function Row({ label, value, color, t }: { label: string; value: string; color?: string; t: ReturnType<typeof useT> }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 3 }}>
      <TText variant="body" color={t.mute}>{label}</TText>
      <TText variant="bodyBold" color={color ?? t.ink} style={{ fontFamily: t.fonts.mono700 }}>{value}</TText>
    </View>
  );
}
