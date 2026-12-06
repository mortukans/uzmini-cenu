/**
 * Tirgus session summary (screen 05): total / max, a bias meter, the level + XP
 * row, and the "Tavi sludinājumi" list. Streak variant swaps the total for the
 * streak count. Presentational — the screen passes the data and handlers.
 * (The level disc shows the XP earned this session; lifetime level is wired in
 * the game-layer milestone.)
 */
import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';
import { xpForRound, levelFromXp, titleForLevel } from '../../../game/gameConfig';
import type { ReviewItem } from '../../components/ListingReviewSheet';
import type { ListingAvailability } from '../../../api/types';

const CELL_BAND: Record<string, 'good' | 'ok' | 'bad'> = { '🟩': 'good', '🟨': 'ok', '🟥': 'bad' };
const TITLE_LV: Record<string, string> = { spectator: 'Skatītājs', haggler: 'Kaulētājs', marketWolf: 'Tirgus vilks', oracle: 'Cenu orākuls' };

interface Props {
  mode: 'solo' | 'streak';
  total: number;
  max: number | null;
  avg: number;
  bias: number; // signed %, + = overprice
  streak?: number;
  streakBest?: number;
  /** Lifetime-accurate session XP (includes combo); falls back to a per-item estimate. */
  earnedXp?: number;
  /** The player's lifetime level AFTER this session (so the disc matches Home/Profile). */
  lifetime?: { level: number; into: number; span: number; title: string };
  items: ReviewItem[];
  availability: Record<number, ListingAvailability | undefined>;
  onReview: (item: ReviewItem) => void;
  onPlayAgain: () => void;
  onHome: () => void;
}

export function SummaryView({ mode, total, max, avg, bias, streak = 0, streakBest = 0, earnedXp: earnedXpProp, lifetime, items, availability, onReview, onPlayAgain, onHome }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const lang = currentLang();
  const earnedXp = earnedXpProp ?? items.reduce((a, i) => a + xpForRound(i.score), 0);
  const sessionLv = levelFromXp(earnedXp);
  // Prefer the lifetime level (matches Home/Profile); fall back to the session estimate.
  const lv = lifetime ?? { level: sessionLv.level, into: sessionLv.intoLevel, span: sessionLv.levelSpan, title: TITLE_LV[titleForLevel(sessionLv.level)] ?? '' };
  const title = lv.title;
  const biasAbs = Math.abs(bias);
  // bias bar: centre = precise; fill grows toward the biased side
  const biasPos = Math.max(0, Math.min(1, 0.5 + (bias / 100) * 0.5));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.accent.yellow }} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20, gap: 14 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', marginTop: 10 }}>
          <TText variant="label" color={t.mute} style={{ letterSpacing: 1.5 }}>{(mode === 'streak' ? tr('streak.over') : tr('summary.title')).toUpperCase()}</TText>
          {mode === 'streak' ? (
            <>
              <TText variant="display" color={t.ink} style={{ fontSize: 52 }}>{streak}</TText>
              <TText variant="body" color={t.mute}>{tr('streak.best', { n: Math.max(streakBest, streak) })}</TText>
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                <TText variant="display" color={t.ink} style={{ fontSize: 52 }}>{total.toLocaleString(lang === 'en' ? 'en-US' : 'lv-LV')}</TText>
                {max ? <TText variant="h3" color={t.mute} style={{ marginBottom: 8 }}>{' / '}{max.toLocaleString(lang === 'en' ? 'en-US' : 'lv-LV')}</TText> : null}
              </View>
              <TText variant="body" color={t.mute}>{tr('summary.avg', { count: avg })}</TText>
            </>
          )}
        </View>

        {/* bias meter */}
        {mode === 'solo' && items.length > 0 ? (
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={14}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
              <TText variant="bodyBold" color={t.ink}>{biasAbs < 3 ? tr('summary.bias.spot') : bias > 0 ? tr('summary.bias.over', { p: biasAbs }) : tr('summary.bias.under', { p: biasAbs })}</TText>
              <TText variant="bodyBold" color={t.score.ok.textLight} style={{ fontFamily: t.fonts.mono700 }}>{biasAbs < 3 ? '' : bias > 0 ? '+' : '−'}{biasAbs} %</TText>
            </View>
            <View style={{ height: 12, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 7, justifyContent: 'center' }}>
              <View style={{ position: 'absolute', left: '50%', top: -3, bottom: -3, width: 2.5, backgroundColor: t.line }} />
              <View style={{ position: 'absolute', left: `${Math.min(biasPos, 0.5) * 100}%`, width: `${Math.abs(biasPos - 0.5) * 100}%`, top: 1, bottom: 1, backgroundColor: t.accent.heat, borderRadius: 4 }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <TText variant="label" color={t.mute}>{tr('summary.bias.low')}</TText>
              <TText variant="label" color={t.mute}>{tr('summary.bias.exact')}</TText>
              <TText variant="label" color={t.mute}>{tr('summary.bias.high')}</TText>
            </View>
          </StickerCard>
        ) : null}

        {/* level + XP row */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <StickerCard fill={t.accent.pink} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="h3" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{lv.level}</TText>
          </StickerCard>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <TText variant="bodyBold" color={t.ink}>{title}</TText>
              <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>+{earnedXp} XP</TText>
            </View>
            <View style={{ height: 10, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 6, marginTop: 4 }}>
              <View style={{ width: `${Math.round((lv.into / lv.span) * 100)}%`, height: '100%', backgroundColor: t.accent.blue, borderRadius: 4 }} />
            </View>
          </View>
        </View>

        {/* listings */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 }}>
          <TText variant="h3" color={t.ink}>{tr('summary.your_listings', { defaultValue: 'Tavi sludinājumi' })}</TText>
          <TText variant="label" color={t.mute}>{items.length}</TText>
        </View>
        {items.map((it, idx) => {
          const b = CELL_BAND[it.cell] ?? 'bad';
          const gone = availability[it.id]?.status === 'expired' || availability[it.id]?.status === 'rejected';
          return (
            <StickerButton key={`${it.id}-${idx}`} fill={t.paper} radius="card" shadow="sm" onPress={() => onReview(it)} pad={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <StickerCard fill={t.soft} shadow="sm" radius="key" outline={t.line} pad={0} style={{ width: 52, height: 52, overflow: 'hidden' }}>
                {it.photoUrls[0] ? <Image source={{ uri: it.photoUrls[0] }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
              </StickerCard>
              <View style={{ flex: 1, minWidth: 0 }}>
                {/* category · location (D-18), as on the receipt */}
                <TText variant="bodyBold" color={t.ink} numberOfLines={1}>{it.subtitle ? `${it.title} · ${it.subtitle}` : it.title}</TText>
                <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{formatEur(it.price, lang)} · {tr('reveal.you_short', { defaultValue: 'tu' })} {formatEur(it.guess, lang)}</TText>
                {gone ? <TText variant="label" color={t.score.bad.textLight}>● {tr('review:removed', { defaultValue: 'Vairs nav pieejams' })}</TText> : null}
              </View>
              <StickerCard fill={t.score[b].fill} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6, minWidth: 52, alignItems: 'center' }}>
                <TText variant="bodyBold" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{it.score}</TText>
              </StickerCard>
            </StickerButton>
          );
        })}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 12, backgroundColor: t.accent.yellow }}>
        <StickerButton fill={t.paper} radius="button" shadow="md" onPress={onHome} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.ink}>{tr('common.home')}</TText>
        </StickerButton>
        <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" onPress={onPlayAgain} press="submit" style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{mode === 'streak' ? tr('streak.try_again') : tr('summary.play_again')}</TText>
        </StickerButton>
      </View>
    </SafeAreaView>
  );
}
