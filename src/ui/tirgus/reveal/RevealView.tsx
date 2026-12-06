/**
 * Tirgus reveal (screen 03): the price-tag card with the score stamp that counts
 * up, the band verdict word, a range bar, the mascot + XP chip, a photo strip,
 * and the Open listing / Next buttons. Reads s.lastOutcome from the session.
 */
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { Lottie } from '../Lottie';
import { BirkaMascot } from '../art';
import { useT } from '../ThemeProvider';
import { band } from '../theme';
import { useReduceMotion } from '../motion';
import { attributeChips } from '../../components/AttributeChips';
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';
import { useSession, sessionActions } from '../../../game/session';
import { isLastRound } from '../../../game/machine';
import { xpForRound } from '../../../game/gameConfig';

const BIRKA = {
  good: require('../../../../assets/lottie/birka-happy.json'),
  ok: require('../../../../assets/lottie/birka-meh.json'),
  bad: require('../../../../assets/lottie/birka-oops.json'),
};
const CONFETTI = require('../../../../assets/lottie/confetti-stickers.json');
const VERDICT_FALLBACK = { good: 'TUVU!', ok: 'GANDRĪZ', bad: 'GARĀM' } as const;

/** Count a number up from 0 to `to` over `ms`, honouring Reduce Motion. */
function useCountUp(to: number, ms: number, reduce: boolean): number {
  const [v, setV] = useState(reduce ? to : 0);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (reduce) { setV(to); return; }
    const start = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [to, ms, reduce]);
  return v;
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
  const score = useCountUp(o?.score ?? 0, t.motion.durationMs.countUp, reduce);
  // The session waits in REVEALING until the reveal signals it is done; the stamp
  // animation runs here, so release it on mount (the old RevealCard did this).
  useEffect(() => { if (useSession.getState().phase === 'REVEALING') sessionActions.revealDone(); }, []);
  if (!o || !round) return null;

  const priceStr = formatEur(o.price, lang);
  const priceSize = priceStr.length >= 9 ? 30 : priceStr.length >= 8 ? 34 : priceStr.length >= 7 ? 39 : 44;
  const b = band(o.err * 100);
  const sc = t.score[b];
  const scoreText = b === 'bad' ? sc.textLight : t.mode === 'dark' ? sc.textDark : sc.textLight;
  const verdict = tr(`reveal.verdict.${b}`, { defaultValue: VERDICT_FALLBACK[b] });
  const quip = tr(`reveal.quip.${b}`, { defaultValue: tr('reveal.soft_miss', { defaultValue: '' }) });
  const combo = o.combo ?? 1;
  const xp = xpForRound(o.score ?? 0, combo);
  const last = isLastRound(s) || s.streakOver;
  const photos = round.photo_urls ?? [];
  const chips = attributeChips(round, true, tr);

  // range bar: log position of guess between min/max
  const lo = Math.max(1, Math.round(o.price * 0.1));
  const hi = Math.round(o.price * 3.4);
  const pos = (x: number) => Math.max(0, Math.min(1, (Math.log(Math.max(1, x)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))));

  return (
    // Light: the sunny price-tag yellow. Dark: the dark screen ground, so the quote,
    // chips and "Source" stay readable instead of pale-on-yellow (R-2).
    <SafeAreaView style={{ flex: 1, backgroundColor: t.mode === 'dark' ? t.bg : t.accent.yellow }} edges={['top', 'left', 'right', 'bottom']}>
      {/* confetti on a green result (D-10): full-width overlay, non-interactive, once */}
      {b === 'good' && !reduce ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}>
          <Lottie source={CONFETTI} autoPlay loop={false} style={{ flex: 1 }} />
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

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 14 }} showsVerticalScrollIndicator={false}>
        {/* price-tag card */}
        <View style={{ marginTop: 6 }}>
          <StickerCard fill={t.paper} shadow="hero" radius="card" outline={t.line} pad={18}>
            {/* the price must never run under the stamp (top-right): keep 84pt clear on the right */}
            <View style={{ paddingRight: 84 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line }} />
                <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('reveal.asking').toUpperCase()}</TText>
              </View>
              {/* Deterministic size by length so the price fits on web too (RN-Web ignores
                  adjustsFontSizeToFit and would ellipsize "€255,000"); adjustsFontSizeToFit
                  stays as the on-device backstop. Keeps 84pt clear of the stamp (F-03). */}
              <TText variant="display" color={t.ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ fontSize: priceSize, marginTop: 4 }}>{priceStr}</TText>
            </View>
            <View style={{ alignSelf: 'flex-start', marginTop: 8, borderWidth: 2.5, borderColor: sc.fill, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, transform: [{ rotate: '-3deg' }] }}>
              <TText variant="title" color={scoreText} style={{ fontFamily: t.fonts.display }}>{verdict}</TText>
            </View>
            <View style={{ height: 1, backgroundColor: t.line, opacity: 0.12, marginVertical: 14 }} />
            <Row label={tr('reveal.your_guess')} value={formatEur(o.guess, lang)} t={t} />
            <Row label={tr('reveal.off_by_label', { defaultValue: tr('reveal.off_by', { pct: Math.round(o.err * 100) }) })} value={`${Math.round(o.err * 100)} %`} color={scoreText} t={t} />
            {/* range bar */}
            <View style={{ marginTop: 14 }}>
              <View style={{ height: 8, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 6 }}>
                <View style={{ position: 'absolute', left: `${pos(o.price) * 100}%`, top: -5, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: t.line, marginLeft: -7 }} />
                <View style={{ position: 'absolute', left: `${pos(o.guess) * 100}%`, top: -7, width: 18, height: 18, borderRadius: 9, backgroundColor: sc.fill, borderWidth: 2.5, borderColor: t.line, marginLeft: -9 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                <TText variant="label" color={t.mute}>{formatEur(lo, lang)}</TText>
                <TText variant="label" color={t.mute}>{formatEur(hi, lang)}</TText>
              </View>
            </View>
            {/* score stamp */}
            <View style={{ position: 'absolute', top: -14, right: -8, transform: [{ rotate: '6deg' }] }}>
              <StickerCard fill={sc.fill} shadow="md" radius="pill" outline={t.line} pad={0} style={{ width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="display" color={t.accent.inkOnAccent} style={{ fontSize: 34 }}>{score}</TText>
                <TText variant="label" color={t.accent.inkOnAccent}>{tr('reveal.points')}</TText>
              </StickerCard>
            </View>
          </StickerCard>
        </View>

        {/* mascot + XP chip */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Lottie source={BIRKA[b]} autoPlay loop={false} style={{ width: 44, height: 52 }} fallback={<BirkaMascot size={50} />} />
          {quip ? (
            <StickerCard fill={t.paper} shadow="sm" radius="card" outline={t.line} pad={10} style={{ flex: 1, minWidth: 0 }}>
              <TText variant="body" color={t.ink}>{quip}</TText>
            </StickerCard>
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

      {/* buttons */}
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12 }}>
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
