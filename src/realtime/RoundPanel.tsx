/**
 * RoundPanel / RevealPanel — self-contained round UI for the duel and room
 * screens, in the Tirgus look. Independent of the core round screen (those
 * props are the seam: listing, deadline, onSubmit, header). Each wraps its body
 * in a TirgusThemeProvider so it themes correctly from any caller.
 *
 * Depends on: expo-image, src/game/format, src/ui/tirgus/*, src/ui/components/Timer, i18n `social`.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import type { Category, CategoryFilter, ListingAttributes, StrippedListing } from '../api/types';
import { formatEur } from '../game/format';
import { currentLang } from '../i18n';
import { Timer } from '../ui/components/Timer';
import { TirgusThemeProvider, useT } from '../ui/tirgus';
import { TText } from '../ui/tirgus/TText';
import { StickerCard } from '../ui/tirgus/StickerCard';
import { StickerButton } from '../ui/tirgus/StickerButton';
import { CenuAutomats } from '../ui/tirgus/round/CenuAutomats';
import { KeypadSheet } from '../ui/tirgus/round/KeypadSheet';

// ─── helpers ─────────────────────────────────────────────────────────────────

export function attributeChips(a: ListingAttributes, category: Category): string[] {
  const out: string[] = [];
  const push = (v: unknown, fmt: (x: never) => string = String) => {
    if (v !== undefined && v !== null && v !== '') out.push(fmt(v as never));
  };
  if (category === 'cars') {
    push(a.make && a.model ? `${a.make} ${a.model}` : a.make ?? a.model);
    push(a.year);
    push(a.engine_l, (x: number) => `${x} L`);
    push(a.fuel);
    push(a.gearbox);
    push(a.km, (x: number) => `${x.toLocaleString('lv-LV')} km`);
    push(a.body);
    push(a.color);
  } else {
    push(a.town ?? a.district);
    push(a.rooms, (x: number) => `${x} ist.`);
    push(a.m2, (x: number) => `${x} m²`);
    push(a.land_m2, (x: number) => `${x} m² zeme`);
    if (a.floor) push(`${a.floor}${a.floors_total ? `/${a.floors_total}` : ''} st.`);
    push(a.series);
    push(a.house_type);
    push(a.subcategory);
    push(a.condition);
    push(a.manufacturer);
  }
  return out.slice(0, 8);
}

function Chip({ label, accent }: { label: string; accent?: boolean }) {
  const t = useT();
  return (
    <StickerCard fill={accent ? t.accent.yellow : t.paper} shadow="sm" radius="pill" outline={t.line} pad={0} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
      <TText variant="label" color={t.ink} style={{ fontFamily: t.fonts.text700 }}>{label}</TText>
    </StickerCard>
  );
}

// ─── RoundPanel ──────────────────────────────────────────────────────────────

interface RoundPanelProps {
  listing: StrippedListing;
  roundNo: number;
  totalRounds: number;
  deadline?: string | null;
  offsetMs?: number;
  onDeadline?: () => void;
  header?: ReactNode;
  disabled?: boolean;
  submitting?: boolean;
  /** Bump after a failed submit: a fresh lever (it locks after a pull), the guess stays. */
  attempt?: number;
  onSubmit: (guessEur: number) => void;
  onClose?: () => void;
}

function RoundInner({ listing, roundNo, totalRounds, deadline, offsetMs = 0, onDeadline, header, disabled, submitting, attempt = 0, onSubmit, onClose }: RoundPanelProps) {
  const t = useT();
  const { t: tr } = useTranslation('social');
  const { width } = useWindowDimensions();
  const [value, setValue] = useState(0);
  const [pad, setPad] = useState(false);
  const [photo, setPhoto] = useState(0);
  const cat = listing.category;
  const catFilter = (['cars', 'flats', 'houses', 'all'].includes(cat) ? cat : 'all') as CategoryFilter;
  const chips = useMemo(() => attributeChips(listing.attributes ?? {}, cat), [listing, cat]);
  const photos = listing.photo_urls?.length ? listing.photo_urls : [];
  const photoW = width - 32;
  const busy = disabled || submitting;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 10 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={onClose} disabled={!onClose} accessibilityLabel={tr('close', { defaultValue: '✕' })} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>{onClose ? '✕' : ' '}</TText>
        </StickerButton>
        <TText variant="title" color={t.ink}>{tr('round.counter', { n: roundNo, total: totalRounds })}</TText>
        <View style={{ flex: 1, alignItems: 'center' }}>{header}</View>
        {deadline ? <Timer deadline={deadline} offsetMs={offsetMs} onZero={onDeadline} compact /> : null}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16, gap: 14 }} bounces={false}>
        <View style={{ marginHorizontal: 16 }}>
          <StickerCard fill={t.line} shadow="md" radius="card" outline={t.line} pad={0} style={{ overflow: 'hidden' }}>
            {photos.length ? (
              <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPhoto(Math.round(e.nativeEvent.contentOffset.x / photoW))}>
                {photos.slice(0, 6).map((u) => (
                  <Image key={u} source={{ uri: u }} cachePolicy="disk" recyclingKey={String(listing.id)} contentFit="cover" style={{ width: photoW, height: 220 }} />
                ))}
              </ScrollView>
            ) : (
              <View style={{ height: 220, alignItems: 'center', justifyContent: 'center' }}><TText variant="body" color={t.accent.yellow}>{tr('round.noPhoto')}</TText></View>
            )}
          </StickerCard>
          {photos.length > 1 && (
            <View style={{ position: 'absolute', right: 8, bottom: 8 }}>
              <Chip label={`${photo + 1}/${Math.min(photos.length, 6)}`} />
            </View>
          )}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 16 }}>
          <Chip label={tr(`category.${cat}`)} accent />
          {listing.location ? <Chip label={listing.location} /> : null}
          {chips.map((c, i) => <Chip key={i} label={c} />)}
        </View>

        {/* the slot machine — same input model as free play (F-21) */}
        <View style={{ marginTop: 2 }}>
          <CenuAutomats key={attempt} value={value} onChange={setValue} category={catFilter} onSubmit={() => { if (!busy && value > 0) onSubmit(value); }} disabled={busy} />
        </View>

        <View style={{ paddingHorizontal: 16 }}>
          <StickerButton fill={t.paper} radius="button" shadow="sm" onPress={() => setPad(true)} disabled={busy} style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="bodyBold" color={t.ink}>{tr('round.digits', { ns: 'common' })}</TText>
          </StickerButton>
        </View>
      </ScrollView>

      <KeypadSheet visible={pad} value={value} category={catFilter} onApply={setValue} onClose={() => setPad(false)} />
    </View>
  );
}

export function RoundPanel(props: RoundPanelProps) {
  return <TirgusThemeProvider><RoundInner {...props} /></TirgusThemeProvider>;
}

// ─── RevealPanel ─────────────────────────────────────────────────────────────

export interface RevealPlayer {
  user_id: string;
  username: string;
  avatar: string | null;
  guess: number | null;
  score: number | null;
  total: number;
  isMe: boolean;
}

interface RevealPanelProps {
  title: string;
  price: number | null;
  players: RevealPlayer[];
  waitingLabel?: string;
  footer?: ReactNode;
  /** Once the price is shown: a link that opens the listing on the source portal. */
  onOpenListing?: () => void;
}

function RevealInner({ title, price, players, waitingLabel, footer, onOpenListing }: RevealPanelProps) {
  const t = useT();
  const { t: tr } = useTranslation('social');
  const lang = currentLang();
  const lo = Math.min(...players.map((p) => p.guess ?? Infinity), price ?? Infinity);
  const hi = Math.max(...players.map((p) => p.guess ?? -Infinity), price ?? -Infinity);
  const pos = (v: number) => (hi > lo ? ((v - lo) / (hi - lo)) * 90 + 5 : 50);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, padding: 16, gap: 14 }}>
      <TText variant="h2" color={t.ink}>{title}</TText>
      <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={16} style={{ alignItems: 'center', gap: 4 }}>
        <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('reveal.asking').toUpperCase()}</TText>
        <TText variant="display" color={price != null ? t.ink : t.mute} style={{ fontSize: 36 }}>{price != null ? formatEur(price, lang) : '▒▒▒▒▒ €'}</TText>
        {price == null && waitingLabel ? <TText variant="body" color={t.mute}>{waitingLabel}</TText> : null}
        {price != null && onOpenListing ? (
          <StickerButton fill="transparent" outline={null} shadow="sm" press={null} pad={0} onPress={onOpenListing} style={{ paddingVertical: 6, paddingHorizontal: 8 }}>
            <TText variant="bodyBold" color={t.ink} style={{ textDecorationLine: 'underline' }}>{tr('reveal.open_listing', { ns: 'common' })} ↗</TText>
          </StickerButton>
        ) : null}
      </StickerCard>

      {price != null && Number.isFinite(lo) && (
        <View style={{ height: 30, justifyContent: 'center' }}>
          <View style={{ height: 4, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 4 }} />
          <View style={{ position: 'absolute', left: `${pos(price)}%`, top: -4, width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderBottomWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: t.line, marginLeft: -6 }} />
          {players.map((p) =>
            p.guess != null ? (
              <View key={p.user_id} style={{ position: 'absolute', left: `${pos(p.guess)}%`, top: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: p.isMe ? t.score.good.fill : t.accent.blue, borderWidth: 2, borderColor: t.line, marginLeft: -7 }} />
            ) : null,
          )}
        </View>
      )}

      <View style={{ gap: 8 }}>
        {players.map((p) => (
          <StickerCard key={p.user_id} fill={p.isMe ? t.accent.blue : t.paper} shadow="sm" radius="card" outline={t.line} pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: p.isMe ? t.accent.onBlue : t.soft, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.display }}>{(p.username ?? '?').slice(0, 1).toUpperCase()}</TText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <TText variant="bodyBold" color={p.isMe ? t.accent.onBlue : t.ink} numberOfLines={1}>{p.isMe ? tr('you') : p.username}</TText>
              <TText variant="label" color={p.isMe ? t.accent.onBlue : t.mute} style={{ fontFamily: t.fonts.mono500 }}>{p.guess != null ? formatEur(p.guess, lang) : tr('reveal.thinking')}</TText>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <TText variant="bodyBold" color={p.isMe ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.mono700 }}>{p.score != null ? `+${p.score}` : '—'}</TText>
              <TText variant="label" color={p.isMe ? t.accent.onBlue : t.mute} style={{ fontFamily: t.fonts.mono500 }}>{p.total}</TText>
            </View>
          </StickerCard>
        ))}
      </View>
      <View style={{ flex: 1 }} />
      {footer}
    </View>
  );
}

export function RevealPanel(props: RevealPanelProps) {
  return <TirgusThemeProvider><RevealInner {...props} /></TirgusThemeProvider>;
}
