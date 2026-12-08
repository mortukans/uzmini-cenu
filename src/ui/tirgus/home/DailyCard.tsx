/**
 * Home's daily card (the shop window under the awning), v0.4.9 §1.
 *
 * State A (not played / in progress): neon badge + countdown, the clothesline of
 * 5 tags, the arcade SPĒLĒT button and the rules line.
 * State B (finished today — replaces the old Diena tab's score card): same header
 * (the countdown keeps ticking), result tags with each round's points, the score
 * row ("TAVS REZULTĀTS" 2 269 / 5 000) with the tilted rank stamp, and the
 * Skatīt čeku / Dalīties buttons. No rules line.
 *
 * A → B plays ONCE (the first time Home shows the finished daily after its
 * summary; gated by src/game/homeDaily). From its start:
 *   0     SPĒLĒT shrinks to 0.96 and fades (150 ms)
 *   150   the card height animates to B (layout transition, 300 ms)
 *   200+120·i  tag i flips ("?" → result), light haptic at the swap
 *   500+120·i  tag i's points rise in
 *   700   score row fades in, the score counts 0 → total over 900 ms
 *   1250  rank stamp slams in (scale 1.8 → 1, spring 12/260), medium haptic
 *   1400  buttons rise in, 60 ms apart
 * Reduce Motion: no flips, no count-up — a 250 ms crossfade A → B.
 * Midnight rollover crossfades B → A (250 ms) with the new market number.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { useReduceMotion } from '../motion';
import { haptic } from '../../haptics';
import { CountdownText } from '../../components/CountdownText';
import { formatInt } from '../../../game/format';
import { currentLang } from '../../../i18n';
import { Clothesline, type TagState } from './Clothesline';

export type DailyState = 'new' | 'progress' | 'done' | 'loading' | 'error';
export type RankState = 'ok' | 'pending' | 'needsName';

export interface DailyDone {
  total: number;
  rank: number | null;
  players: number | null;
  rankState: RankState;
}

interface Props {
  dailyNumber?: number;
  state: DailyState;
  tags: TagState[];
  nextInSeconds?: number | null;
  done?: DailyDone | null;
  /** Play the one-time A → B transition now (state must be 'done'). */
  animateReveal: boolean;
  onRevealDone: () => void;
  onDaily: () => void;
  onRetry: () => void;
  onReceipt: () => void;
  onShare: () => void;
  onRankTap: () => void;
  onCountdownZero: () => void;
}

/** B-section times are relative to B mounting at t = 150. */
const B_AT = { score: 700 - 150, stamp: 1250 - 150, buttons: 1400 - 150, end: 1700 } as const;
const fmt = (n: number) => formatInt(n, currentLang());
const SHARE_SVG = 'M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6';

export function NeonSign({ text }: { text: string }) {
  const t = useT();
  const reduce = useReduceMotion();
  // Below Pro Max widths (375 / 390 / 393 / 402pt) "DIENAS TIRGUS #342" at 17pt runs under
  // "Nākamais pēc" (and the longer RU "Следующий через") — size it down.
  const narrow = useWindowDimensions().width < 420;
  const buzz = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    buzz.value = withRepeat(withSequence(
      withTiming(1, { duration: 3600 }),
      withTiming(0.6, { duration: 60 }), withTiming(1, { duration: 60 }),
      withTiming(0.7, { duration: 80 }), withTiming(1, { duration: 140 }),
    ), -1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  const style = useAnimatedStyle(() => ({ opacity: buzz.value }));
  return (
    <View style={{ alignSelf: 'flex-start', transform: [{ rotate: '-2deg' }] }}>
      <StickerCard fill={t.line} shadow="sm" radius="key" outline={null} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
        <Animated.View style={style}>
          <TText variant="title" color={t.accent.yellow} numberOfLines={1} style={{ fontFamily: t.fonts.display, fontSize: narrow ? 14 : 17 }}>{text}</TText>
        </Animated.View>
      </StickerCard>
    </View>
  );
}

/** Count 0 → `to` over `ms` after `delay` (ease-out). `animate` false → the final value at once. */
function useCount(to: number, animate: boolean, delay: number, ms = 900): number {
  const [v, setV] = useState(animate ? 0 : to);
  useEffect(() => {
    if (!animate) { setV(to); return; }
    let raf: number | null = null;
    let start = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    const id = setTimeout(() => { start = Date.now(); raf = requestAnimationFrame(tick); }, delay);
    return () => { clearTimeout(id); if (raf) cancelAnimationFrame(raf); };
  }, [to, animate, delay, ms]);
  return v;
}

/** Fade + rise in after `delay` when `animate`; static otherwise. */
function Rise({ animate, delay, children, style }: { animate: boolean; delay: number; children: React.ReactNode; style?: object }) {
  const v = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) { v.value = 1; return; }
    v.value = withDelay(delay, withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, delay]);
  const a = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 10 }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** Ink rank stamp (−4°, pink hard shadow). Slams in on the transition, or when a pending rank arrives. */
function RankStamp({ done, animate, onPress }: { done: DailyDone; animate: boolean; onPress: () => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const scale = useSharedValue(animate && !reduce ? 1.8 : 1);
  const op = useSharedValue(animate && !reduce ? 0 : 1);
  const pulse = useSharedValue(1);
  const prevState = useRef<RankState>(done.rankState);

  const slam = (delay: number) => {
    if (reduce) { scale.value = 1; op.value = 1; return; }
    scale.value = 1.8; op.value = 0;
    op.value = withDelay(delay, withTiming(1, { duration: 80 }));
    scale.value = withDelay(delay, withSpring(1, { damping: 12, stiffness: 260 }));
    setTimeout(() => { void haptic.submit(); }, delay + 60);
  };

  useEffect(() => { if (animate) slam(B_AT.stamp); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [animate]);
  // pending → known: update in place, then play the stamp animation
  useEffect(() => {
    if (prevState.current === 'pending' && done.rankState === 'ok') slam(0);
    prevState.current = done.rankState;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done.rankState]);
  useEffect(() => {
    if (done.rankState === 'pending' && !reduce) {
      pulse.value = withRepeat(withSequence(withTiming(0.55, { duration: 650 }), withTiming(1, { duration: 650 })), -1, false);
    } else {
      pulse.value = 1;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done.rankState, reduce]);

  const style = useAnimatedStyle(() => ({ opacity: op.value * pulse.value, transform: [{ scale: scale.value }, { rotate: '-4deg' }] }));
  const top = done.rankState === 'ok' && done.rank != null ? tr('home.dailyCard.rank', { rank: done.rank })
    : done.rankState === 'needsName' ? '—' : tr('home.dailyCard.rankPending');
  const sub = done.rankState === 'ok' && done.players != null ? tr('home.dailyCard.rankOf', { total: done.players })
    : done.rankState === 'needsName' ? tr('home.dailyCard.rankNeedsName') : null;

  return (
    <Pressable onPress={onPress} disabled={done.rankState !== 'needsName'} accessibilityRole={done.rankState === 'needsName' ? 'button' : undefined}>
      <Animated.View style={style}>
        {/* pink hard shadow 3 3 0 */}
        <View style={{ position: 'absolute', left: 3, top: 3, right: -3, bottom: -3, borderRadius: 12, backgroundColor: '#FF3D7F' }} />
        <View style={{ backgroundColor: '#17132E', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, alignItems: 'center', minWidth: 104 }}>
          <TText color="#FFD534" numberOfLines={1} style={{ fontFamily: t.fonts.display, fontSize: done.rankState === 'ok' ? 15 : 12 }}>{top}</TText>
          {sub ? <TText color="#FFF3BF" numberOfLines={1} style={{ fontFamily: t.fonts.mono500, fontSize: 10, marginTop: 1 }}>{sub}</TText> : null}
        </View>
      </Animated.View>
    </Pressable>
  );
}

function SectionB({ done, animate, onReceipt, onShare, onRankTap }: { done: DailyDone; animate: boolean; onReceipt: () => void; onShare: () => void; onRankTap: () => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const anim = animate && !reduce;
  const score = useCount(done.total, anim, B_AT.score);
  return (
    <View
      accessible={false}
      accessibilityLabel={tr('home.dailyCard.a11yDone', { score: done.total, rank: done.rank ?? '—' })}
    >
      {/* score row */}
      <Rise animate={anim} delay={B_AT.score} style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 8, gap: 8 }}>
        <View style={{ flexShrink: 1 }}>
          <TText color={t.mute} style={{ fontFamily: t.fonts.text700, fontSize: 11, letterSpacing: 11 * 0.12 }}>{tr('home.dailyCard.yourScore').toUpperCase()}</TText>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <TText color={t.ink} numberOfLines={1} style={{ fontFamily: t.fonts.display, fontSize: 34 }}>{fmt(score)}</TText>
            <TText color={t.mute} style={{ fontFamily: t.fonts.display, fontSize: 14, marginLeft: 4 }}>{tr('home.dailyCard.outOf')}</TText>
          </View>
        </View>
        <View style={{ marginBottom: 6 }}>
          <RankStamp done={done} animate={animate} onPress={onRankTap} />
        </View>
      </Rise>
      {/* buttons */}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <Rise animate={anim} delay={B_AT.buttons} style={{ flex: 1.7 }}>
          <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={onReceipt} style={{ height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <TText color={t.accent.onBlue} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: t.fonts.display, fontSize: 17 }}>{tr('home.dailyCard.receipt')}</TText>
          </StickerButton>
        </Rise>
        <Rise animate={anim} delay={B_AT.buttons + 60} style={{ flex: 1 }}>
          <StickerButton fill={t.paper} outline={t.line} radius="button" shadow="md" press="submit" onPress={onShare} style={{ height: 52, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={18} height={18} viewBox="0 0 24 24"><Path d={SHARE_SVG} stroke={t.ink} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
            <TText color={t.ink} numberOfLines={1} style={{ fontFamily: t.fonts.text700, fontSize: 15 }}>{tr('home.dailyCard.share')}</TText>
          </StickerButton>
        </Rise>
      </View>
    </View>
  );
}

export function DailyCard(p: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const done = p.state === 'done' && p.done ? p.done : null;
  // The transition starts with B content hidden (state A visuals), then swaps at t = 150.
  const [showB, setShowB] = useState(Boolean(done) && !p.animateReveal);
  const [animating, setAnimating] = useState(false);
  const btnScale = useSharedValue(1);
  const btnOp = useSharedValue(1);

  useEffect(() => {
    if (!done) { setShowB(false); btnScale.value = 1; btnOp.value = 1; return; }
    if (!p.animateReveal) { setShowB(true); return; }
    if (reduce) { setShowB(true); p.onRevealDone(); return; }
    setAnimating(true);
    btnScale.value = withTiming(0.96, { duration: 150 });
    btnOp.value = withTiming(0, { duration: 150 });
    const swap = setTimeout(() => setShowB(true), 150);
    const end = setTimeout(() => { setAnimating(false); p.onRevealDone(); }, B_AT.end);
    return () => { clearTimeout(swap); clearTimeout(end); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(done), p.animateReveal]);

  const btnStyle = useAnimatedStyle(() => ({ opacity: btnOp.value, transform: [{ scale: btnScale.value }] }));

  const dailyBtn =
    p.state === 'progress' ? tr('daily.continue', { defaultValue: 'Turpināt' })
    : tr('home.dailyCard.play');

  // Tags: in the transition they flip from "?" to the result; before B shows, A tags are blank.
  const tags = done ? p.tags : p.state === 'progress' ? p.tags.map((x) => ({ band: x.band })) : [];

  return (
    <StickerCard fill={t.paper} shadow="hero" radius="card" outline={t.line} pad={16}>
      <Animated.View layout={reduce ? undefined : LinearTransition.duration(300)}>
        {/* The countdown never shrinks; on narrow phones (375pt) the badge gives way instead. */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flexShrink: 1, marginRight: 8 }}>
            <NeonSign text={tr('home.dailyCard.badge', { n: p.dailyNumber ?? '' }).replace(/\s*#\s*$/, '').toUpperCase()} />
          </View>
          <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
            <TText variant="label" color={t.mute}>{tr('home.dailyCard.next')}</TText>
            <CountdownText serverSecondsUntilNext={p.nextInSeconds} onZero={p.onCountdownZero} style={{ color: t.ink, fontFamily: t.fonts.mono700, fontSize: 15, marginTop: 2 }} />
          </View>
        </View>

        <View style={{ marginTop: 14, marginBottom: done ? 0 : 6 }}>
          <Clothesline tags={tags} flip={Boolean(done) && (animating || (p.animateReveal && !showB))} />
        </View>

        {showB && done ? (
          <Animated.View key="B" entering={animating ? undefined : FadeIn.duration(250)} exiting={FadeOut.duration(250)}>
            <SectionB done={done} animate={animating} onReceipt={p.onReceipt} onShare={p.onShare} onRankTap={p.onRankTap} />
          </Animated.View>
        ) : (
          <Animated.View key="A" entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
            {p.state === 'loading' ? (
              <View style={{ height: 66, borderRadius: 16, backgroundColor: t.soft, marginTop: 10 }} />
            ) : p.state === 'error' ? (
              <StickerButton fill={t.paper} radius="button" shadow="md" onPress={p.onRetry} style={{ height: 60, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}>
                <TText variant="title" color={t.ink}>{tr('common.retry')}</TText>
              </StickerButton>
            ) : (
              <Animated.View style={[{ marginTop: 10 }, btnStyle]}>
                <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="arcade" onPress={p.onDaily} press="submit" disabled={Boolean(done)} style={{ height: 66, alignItems: 'center', justifyContent: 'center' }}>
                  {/* glossy highlight bar */}
                  <View pointerEvents="none" style={{ position: 'absolute', left: 14, right: 14, top: 6, height: 10, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.28)' }} />
                  <TText variant="display" color={t.accent.onBlue} style={{ fontSize: 22 }}>{dailyBtn}{p.state === 'new' ? ' ▶' : ''}</TText>
                </StickerButton>
              </Animated.View>
            )}
            {/* rules line: state A only (B's countdown already says when the next market opens) */}
            <TText variant="label" color={t.mute} style={{ textAlign: 'center', marginTop: 10 }}>{tr('home.dailyCard.rules')}</TText>
          </Animated.View>
        )}
      </Animated.View>
    </StickerCard>
  );
}
