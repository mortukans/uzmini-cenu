/**
 * Tirgus daily result (screen 04): a till receipt. Printer-slot bar, a receipt
 * with serrated torn edges and a hard shadow, mono type, 5 rows with band
 * stickers, KOPĀ total, ranks, a barcode, the share-URL footer, and the
 * Kopēt / Dalīties buttons. Presentational — the screen passes data + handlers.
 */
import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';
import type { ReviewItem } from '../../components/ListingReviewSheet';
import { JACKPOT } from './Jackpot';

const CELL = { '🟩': { band: 'good', mark: '✓' }, '🟨': { band: 'ok', mark: '−' }, '🟥': { band: 'bad', mark: '✕' } } as const;

function Serration({ color, down }: { color: string; down?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', height: 8, overflow: 'hidden' }}>
      {Array.from({ length: 22 }).map((_, i) => (
        <View key={i} style={{ width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9, borderLeftColor: 'transparent', borderRightColor: 'transparent', ...(down ? { borderTopWidth: 8, borderTopColor: color } : { borderBottomWidth: 8, borderBottomColor: color }) }} />
      ))}
    </View>
  );
}

function Barcode({ color }: { color: string }) {
  const bars = Array.from({ length: 48 }, (_, i) => 1 + ((i * 7) % 4));
  return (
    <View style={{ flexDirection: 'row', height: 36, alignItems: 'stretch', gap: 1, marginVertical: 8 }}>
      {bars.map((w, i) => <View key={i} style={{ width: w, backgroundColor: i % 5 === 0 ? 'transparent' : color }} />)}
    </View>
  );
}

interface Props {
  number: number;
  dateStr: string;
  rows: ReviewItem[];
  total: number;
  todayRank?: number | null;
  friendsRank?: number | null;
  host: string;
  copied?: boolean;
  nextIn?: ReactNode;
  onClose: () => void;
  onInfo: () => void;
  onCopy: () => void;
  onShare: () => void;
  onLeaderboard: () => void;
  onRow: (item: ReviewItem) => void;
}

export function ReceiptView({ number, dateStr, rows, total, todayRank, friendsRank, host, copied, nextIn, onClose, onInfo, onCopy, onShare, onLeaderboard, onRow }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const lang = currentLang();
  const dash = '– – – – – – – – – – – – – – – – – – – –';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.accent.yellow }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={onClose} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
        <TText variant="title" color={t.ink}>Uzmini Cenu #{number}</TText>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={onInfo} accessibilityLabel={tr('daily.how_scored')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>?</TText>
        </StickerButton>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
        {/* printer slot: the bar sits above the paper, inset 8pt each side */}
        <View style={{ height: 10, backgroundColor: t.line, borderRadius: 5, marginBottom: -3, marginHorizontal: 8, zIndex: 2 }} />
        <View style={{ position: 'relative' }}>
          {/* hard drop shadow so the paper doesn't float */}
          <View style={{ position: 'absolute', left: 4, top: 5, right: -4, bottom: -5, backgroundColor: t.line }} />
          <Serration color={t.paper} />
          <View style={{ backgroundColor: t.paper, paddingHorizontal: 16, paddingVertical: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <TText variant="label" color={t.ink} style={{ fontFamily: t.fonts.mono700, letterSpacing: 1 }}>{tr('receipt.header')}</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{dateStr}</TText>
            </View>
            <TText variant="label" color={t.mute} numberOfLines={1}>{dash}</TText>
            {rows.map((it, i) => {
              const c = CELL[it.cell as keyof typeof CELL] ?? CELL['🟥'];
              return (
                <StickerButton key={`${it.id}-${i}`} fill={t.paper} outline={null} shadow="sm" radius="key" onPress={() => onRow(it)} press={null} pad={0} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
                  <TText variant="monoBold" color={t.ink} style={{ width: 20 }}>{i + 1}</TText>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <TText variant="bodyBold" color={t.ink} numberOfLines={1}>{it.subtitle ? `${it.title} · ${it.subtitle}` : it.title}</TText>
                    <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{tr('receipt.row.guess', { real: formatEur(it.price, lang), guess: formatEur(it.guess, lang) })}</TText>
                  </View>
                  {/* v0.4.8 C-1: a jackpot (1000) row gets a small gold star next to the points */}
                  {it.score >= 1000 ? <TText variant="monoBold" color={JACKPOT.ring} style={{ marginRight: 3 }}>★</TText> : null}
                  <TText variant="monoBold" color={t.ink} style={{ marginRight: 8 }}>{it.score}</TText>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.score[c.band].fill, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
                    <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{c.mark}</TText>
                  </View>
                </StickerButton>
              );
            })}
            <TText variant="label" color={t.mute} numberOfLines={1}>{dash}</TText>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 8 }}>
              <TText variant="title" color={t.ink} style={{ fontFamily: t.fonts.display }}>{tr('receipt.total')}</TText>
              <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                <TText variant="display" color={t.ink} style={{ fontSize: 30 }}>{total.toLocaleString(lang === 'en' ? 'en-US' : 'lv-LV')}</TText>
                <TText variant="body" color={t.mute}>{' / 5 000'}</TText>
              </View>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{todayRank != null ? tr('receipt.rank.today', { n: todayRank }) : tr('receipt.rank.today_none')}</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{friendsRank != null ? tr('receipt.rank.friends', { n: friendsRank }) : tr('receipt.rank.friends_none')}</TText>
            </View>
            <Barcode color={t.line} />
            {/* No domain yet → no "/d/342" fragment (0.4.9 showed a dangling path); fall back to the number. */}
            <TText variant="label" color={t.mute} style={{ textAlign: 'center', fontFamily: t.fonts.mono500 }}>{host && host.trim() ? `${host}/d/${number}` : `#${number}`} · {tr('receipt.thanks')}</TText>
          </View>
          <Serration color={t.paper} down />
        </View>
      </ScrollView>

      {/* D-13: give the footer row real height (min 44pt) so the link isn't clipped. */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 6, minHeight: 44 }}>
        {nextIn ?? <View />}
        <StickerButton fill={'transparent'} outline={null} shadow="sm" onPress={onLeaderboard} pad={0} press={null} style={{ paddingVertical: 10 }}>
          <TText variant="bodyBold" color={t.ink} style={{ textDecorationLine: 'underline' }}>{tr('results.title')} →</TText>
        </StickerButton>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12 }}>
        <StickerButton fill={t.paper} radius="button" shadow="md" onPress={onCopy} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.ink}>{copied ? tr('receipt.copied', { defaultValue: '✓' }) : tr('receipt.copy')}</TText>
        </StickerButton>
        <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" onPress={onShare} press="submit" style={{ flex: 1.6, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('receipt.share')}</TText>
        </StickerButton>
      </View>
    </SafeAreaView>
  );
}
