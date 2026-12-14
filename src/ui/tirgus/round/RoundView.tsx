/**
 * Tirgus round screen (free play / daily) — the market-stall guessing
 * view. Background is the category's world colour. Photo card with tape + title
 * ribbon, a scrolling chip row, the Cenu automāts and the lifeline row (daily
 * shows a single "Ievadīt ar cipariem" button and no hint/skip). Reads the
 * session store for the round; the guess + submit are controlled by the screen.
 */
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PhotoCarousel } from '../../components/PhotoCarousel';
import { headerFor, attributeChips } from '../../components/AttributeChips';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { band } from '../theme';
import { useSession } from '../../../game/session';
import { totalScore, pendingCombo } from '../../../game/machine';
import { CenuAutomats } from './CenuAutomats';
import { HintIcon, SkipIcon, KeypadIcon } from './lifelineIcons';
import { KeypadSheet } from './KeypadSheet';
import { AdBanner } from '../../../monetization/AdBanner';
import type { CategoryFilter } from '../../../api/types';

const WORLD: Record<string, 'auto' | 'flats' | 'houses' | 'all'> = { cars: 'auto', flats: 'flats', houses: 'houses', all: 'all' };

interface Props {
  guess: number;
  onGuessChange: (v: number) => void;
  onSubmit: () => void;
  onClose: () => void;
  onHint?: () => void;
  onSkip?: () => void;
}

export function RoundView({ guess, onGuessChange, onSubmit, onClose, onHint, onSkip }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const s = useSession();
  const round = s.rounds[0];
  const cfg = s.config;
  const [pad, setPad] = useState(false);
  if (!round || !cfg) return null;

  const category = (cfg.category ?? 'all') as CategoryFilter;
  const worldKey = round.category && WORLD[round.category] ? WORLD[round.category] : WORLD[category] ?? 'all';
  // Light: the category's world colour. Dark: the dark screen ground, per the
  // handoff (R-3 — Mārtiņš can switch this back to the world colour if he prefers).
  const bg = t.mode === 'dark' ? t.bg : t.category[worldKey];
  const isDaily = cfg.mode === 'daily';
  const total = cfg.totalRounds ?? 10;
  const disabled = s.phase !== 'GUESSING';
  const head = headerFor(round, tr);
  const chips = attributeChips(round, false, tr);
  const noHints = !onHint || s.hintTokens <= 0; // D-17: don't look tappable at 0 tokens

  // D-11: ✕ must confirm before dropping a multi-round session.
  const confirmClose = () => {
    Alert.alert(tr('round.quit_title'), isDaily ? tr('round.quit_daily') : tr('round.quit_body'), [
      { text: tr('round.quit_stay'), style: 'cancel' },
      { text: tr('round.quit_leave'), style: 'destructive', onPress: onClose },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={['top', 'left', 'right', 'bottom']}>
      {/* header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={confirmClose} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
        <RoundPips current={s.roundNo} total={total} outcomes={s.outcomes} daily={isDaily} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {pendingCombo(s) > 1 ? (
            <StickerCard fill={t.accent.heat} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
              <TText variant="mono" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>×{pendingCombo(s)}</TText>
            </StickerCard>
          ) : null}
          <StickerCard fill={t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6, minWidth: 56, alignItems: 'center' }}>
            <TText variant="mono" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{totalScore(s)}{' p.'}</TText>
          </StickerCard>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20, gap: 14 }} bounces={false} showsVerticalScrollIndicator={false}>
        {/* photo card with tape + ribbon */}
        <View style={{ marginTop: 6 }}>
          <View style={{ position: 'absolute', top: -6, left: 60, width: 64, height: 18, backgroundColor: t.accent.yellow, opacity: 0.9, transform: [{ rotate: '-3deg' }], zIndex: 3, borderRadius: 2 }} />
          <StickerCard fill={t.line} shadow="md" radius="card" outline={t.line} tilt={-1.5} pad={0} style={{ overflow: 'hidden' }}>
            <PhotoCarousel urls={round.photo_urls} category={round.category} source={tr('reveal.source', { source: round.source })} listingId={round.id} height={224} dotsPosition="top" />
          </StickerCard>
          {/* title ribbon */}
          <View style={{ position: 'absolute', bottom: -10, left: 8, zIndex: 4, transform: [{ rotate: '2deg' }] }}>
            <StickerCard fill={t.line} shadow="sm" radius="key" outline={null} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
              <TText variant="title" color={t.accent.yellow} style={{ fontFamily: t.fonts.display, fontSize: 15 }} numberOfLines={1}>
                {head.title.toUpperCase()}{head.subtitle ? ` · ${head.subtitle}` : ''}
              </TText>
            </StickerCard>
          </View>
        </View>

        {/* attribute chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
          {chips.map((c, i) => (
            <StickerCard key={i} fill={t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 7 }}>
              <TText variant="bodyBold" color={t.ink}>{c}</TText>
            </StickerCard>
          ))}
        </ScrollView>

        {/* the slot machine */}
        <View style={{ marginTop: 6 }}>
          <CenuAutomats value={guess} onChange={onGuessChange} category={category} onSubmit={onSubmit} disabled={disabled} />
        </View>

        {/* lifeline row / daily keypad button */}
        {isDaily ? (
          <StickerButton fill={t.paper} radius="button" shadow="md" onPress={() => setPad(true)} style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <KeypadIcon size={18} color={t.ink} />
            <TText variant="title" color={t.ink}>{tr('round.keypad_long')}</TText>
          </StickerButton>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
            {cfg.allowHints ? (
              <StickerButton fill={t.paper} radius="button" shadow="sm" onPress={onHint} disabled={noHints} style={{ flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                <HintIcon size={18} color={t.ink} />
                <TText variant="bodyBold" color={t.ink}>{tr('round.hint')} <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>({s.hintTokens})</TText></TText>
              </StickerButton>
            ) : null}
            {cfg.allowSkip && s.skipsUsed < 2 ? (
              <StickerButton fill={t.paper} radius="button" shadow="sm" onPress={onSkip} disabled={!onSkip} style={{ flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                <SkipIcon size={18} color={t.ink} />
                <TText variant="bodyBold" color={t.ink}>{tr('round.skip')} <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>({2 - s.skipsUsed})</TText></TText>
              </StickerButton>
            ) : null}
            <StickerButton fill={t.paper} radius="button" shadow="sm" onPress={() => setPad(true)} style={{ flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
              <KeypadIcon size={18} color={t.ink} />
              <TText variant="bodyBold" color={t.ink}>{tr('round.digits')}</TText>
            </StickerButton>
          </View>
        )}
      </ScrollView>

      {/* v0.5.1: banner ad in the free space at the bottom (nothing when ads are off / no consent / no fill) */}
      <AdBanner placement={isDaily ? 'round_daily' : 'round_' + cfg.mode} />

      <KeypadSheet visible={pad} value={guess} category={category} onApply={onGuessChange} onClose={() => setPad(false)} />
    </SafeAreaView>
  );
}

function RoundPips({ current, total, outcomes, daily }: { current: number; total: number; outcomes: { err: number }[]; daily?: boolean }) {
  const t = useT();
  const size = daily ? 22 : 14;
  const n = Math.max(total, 1);
  return (
    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>
      {Array.from({ length: n }).map((_, i) => {
        const done = i < outcomes.length;
        const isCurrent = i === current - 1 && !done;
        const col = done ? t.score[band(outcomes[i]!.err * 100)].fill : isCurrent ? t.paper : 'transparent';
        return (
          <View
            key={i}
            style={{
              width: size, height: size, borderRadius: size / 2, backgroundColor: col,
              borderWidth: isCurrent ? 2.5 : done ? 0 : 2, borderColor: t.line, borderStyle: done || isCurrent ? 'solid' : 'dashed',
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            {daily && isCurrent ? <TText variant="label" color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 12 }}>{current}</TText> : null}
          </View>
        );
      })}
    </View>
  );
}
