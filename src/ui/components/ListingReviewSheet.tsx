/**
 * Listing review sheet (screen 13): one guessed listing — photo with the score
 * stamp, title + chips, asking vs. your guess (dashed), "off by N %", the
 * still-listed status line, and Open listing / Close. Opens over the receipt or
 * summary. Tirgus styling. Used by SessionSummary and app/daily/result.
 */
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';
import * as WebBrowser from 'expo-web-browser';

import type { Category, ListingAttributes, ListingAvailability } from '../../api/types';
import { formatEur } from '../../game/format';
import { relativeDay } from '../../game/relativeTime';
import { currentLang } from '../../i18n';
import { track } from '../../analytics';
import { AttributeChips } from './AttributeChips';
import { PhotoCarousel } from './PhotoCarousel';
import { TirgusThemeProvider, useT, band } from '../tirgus';
import { TText } from '../tirgus/TText';
import { StickerCard } from '../tirgus/StickerCard';
import { StickerButton } from '../tirgus/StickerButton';

/** One reviewable listing. Built from `Outcome` (session) or `StoredOutcome` (daily). */
export interface ReviewItem {
  id: number;
  category?: Category;
  title: string;
  subtitle?: string | null;
  photoUrls: string[];
  attributes?: ListingAttributes;
  guess: number;
  price: number;
  score: number;
  cell: string;
  sourceUrl: string;
  source?: string;
  roundNo?: number;
}

export const isRemoved = (a?: ListingAvailability): boolean => a?.status === 'expired' || a?.status === 'rejected';
export const sourceLabel = (item: Pick<ReviewItem, 'source' | 'sourceUrl'>): string =>
  item.source ?? item.sourceUrl.match(/^https?:\/\/(?:www\.)?([^/?#]+)/i)?.[1] ?? '';
export const offByPct = (guess: number, price: number): number => (price > 0 ? Math.round((Math.abs(guess - price) / price) * 100) : 0);

const CELL_BAND: Record<string, 'good' | 'ok' | 'bad'> = { '🟩': 'good', '🟨': 'ok', '🟥': 'bad' };

interface Props {
  item: ReviewItem | null;
  availability?: ListingAvailability;
  onClose: () => void;
}

function Sheet({ item, availability, onClose }: Props) {
  const t = useT();
  const { t: tc } = useTranslation();
  const { t: tr } = useTranslation('review');
  const lang = currentLang();
  const removed = isRemoved(availability);
  if (!item) return null;
  const pct = offByPct(item.guess, item.price);
  const b = CELL_BAND[item.cell] ?? band(pct);
  const sc = t.score[b];

  const openListing = () => {
    const url = item.sourceUrl;
    track('review_open_listing', { listing_id: item.id, status: availability?.status ?? 'unknown' });
    WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
  };

  const status = (() => {
    if (availability?.status === 'active') {
      const when = availability.checked_at ? relativeDay(availability.checked_at, tr) : '';
      return { text: when ? `${tr('still_listed')} · ${tr('checked', { when })}` : tr('still_listed'), color: t.score.good.textLight };
    }
    if (removed) return { text: tr('removed'), color: t.score.bad.textLight };
    return { text: tr('unknown'), color: t.mute };
  })();

  return (
    <View style={{ flex: 1, backgroundColor: t.scrim, justifyContent: 'flex-end' }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={tc('common.close')} />
      <View style={{ backgroundColor: t.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 3, borderColor: t.line, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28, maxHeight: '92%' }}>
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: t.line, marginBottom: 4 }} />
          <View>
            <StickerCard fill={t.line} shadow="md" radius="card" outline={t.line} pad={0} style={{ overflow: 'hidden' }}>
              <PhotoCarousel urls={item.photoUrls} category={item.category ?? 'random'} source={sourceLabel(item)} listingId={item.id} height={200} />
            </StickerCard>
            <View style={{ position: 'absolute', top: -12, right: -6, transform: [{ rotate: '6deg' }] }}>
              <StickerCard fill={sc.fill} shadow="md" radius="pill" outline={t.line} pad={0} style={{ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="h2" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{item.score}</TText>
              </StickerCard>
            </View>
          </View>

          <TText variant="h3" color={t.ink} numberOfLines={2}>{item.title}</TText>
          {item.subtitle ? <TText variant="label" color={t.mute} numberOfLines={1}>{item.subtitle}</TText> : null}
          {item.category && item.attributes ? (
            <AttributeChips listing={{ category: item.category, attributes: item.attributes, location: null }} reveal compact />
          ) : null}

          <StickerCard fill={t.paper} shadow="sm" radius="card" outline={t.line} pad={14} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <TText variant="label" color={t.mute}>{tc('round.asking')}</TText>
              <TText variant="h3" color={t.ink} style={{ fontFamily: t.fonts.mono700 }}>{formatEur(item.price, lang)}</TText>
            </View>
            <View style={{ width: 2, backgroundColor: t.line, opacity: 0.15 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <TText variant="label" color={t.mute}>{tc('reveal.your_guess')}</TText>
              <TText variant="h3" color={t.mute} style={{ fontFamily: t.fonts.mono700 }}>{formatEur(item.guess, lang)}</TText>
              <TText variant="label" color={sc.textLight} style={{ fontFamily: t.fonts.text700 }}>{pct === 0 ? tc('reveal.perfect') : tc('reveal.off_by', { pct })}</TText>
            </View>
          </StickerCard>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: status.color, borderWidth: 1.5, borderColor: t.line }} />
            <TText variant="label" color={status.color}>{status.text}</TText>
          </View>

          <StickerButton fill={removed ? t.paper : t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={openListing} style={{ height: 54, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}>
            <TText variant="title" color={removed ? t.ink : t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{removed ? tr('open_removed') : tc('reveal.open_listing')}</TText>
          </StickerButton>
          <StickerButton fill={t.soft} outline={t.line} radius="button" shadow="sm" onPress={onClose} style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="bodyBold" color={t.ink}>{tc('common.close')}</TText>
          </StickerButton>
        </ScrollView>
      </View>
    </View>
  );
}

export function ListingReviewSheet({ item, availability, onClose }: Props) {
  return (
    <Modal visible={item != null} transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <TirgusThemeProvider>
          <Sheet item={item} availability={availability} onClose={onClose} />
        </TirgusThemeProvider>
      </GestureHandlerRootView>
    </Modal>
  );
}
