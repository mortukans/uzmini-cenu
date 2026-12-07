/**
 * Leaderboard (screen 08): global/friends × day/week/all.
 *
 * Two board states (L-2, L-3):
 *  - full (≥3 players): 2-1-3 podium whose columns grow up from the bottom, then
 *    a ranked list (places 4+) under an ink line, rows rising in one by one. The
 *    blue "· Tu" bar is pinned at the bottom only when you are not on the board.
 *  - few (<3 players): you take your real podium column; the empty places are
 *    dashed outlines ("brīva vieta"); below, an invite card (opens the share
 *    sheet with your invite link) replaces the list, with a footnote. No pinned bar.
 *
 * L-1: the period/scope controls carry explicit labels + colours (new
 * `leaderboard.period.*` / `leaderboard.scope.*` keys) and explicit text colours.
 */
import { useEffect, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { leaderboard, myRank } from '../src/api/rpc';
import type { LeaderboardRow } from '../src/api/types';
import { useAuth } from '../src/auth/store';
import { isConfigured } from '../src/env';
import { showPinnedRank } from '../src/game/leaderboardView';
import { inviteLink } from '../src/notifications/linking';
import { screenView, track } from '../src/analytics';
import { TirgusThemeProvider, useT } from '../src/ui/tirgus';
import { TText } from '../src/ui/tirgus/TText';
import { StickerCard } from '../src/ui/tirgus/StickerCard';
import { StickerButton } from '../src/ui/tirgus/StickerButton';
import { useReduceMotion } from '../src/ui/tirgus/motion';

type Scope = 'global' | 'friends';
type Period = 'day' | 'week' | 'all';

const PEOPLE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 14.4c1.7.6 2.8 2.2 3.1 4.6"/></svg>`;

/** "4310" → "4 310" (non-breaking thin-ish space as the thousands separator). */
const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Decorative avatar fills — by podium rank and by list index (from the design). */
const PODIUM_AV: Record<number, string> = { 1: '#FF3D7F', 2: '#8FD3FF', 3: '#7FE3C0' };
const LIST_AV = ['#FFD9C2', '#D9D2FF', '#BFE3FF', '#7FE3C0', '#FF9EBB'];

function Initial({ name, size, fill }: { name?: string | null; size: number; fill: string }) {
  const t = useT();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
      <TText color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: size * 0.4 }}>{(name ?? '?').slice(0, 1).toUpperCase()}</TText>
    </View>
  );
}

/** Grows up from the bottom (scaleY 0→1, origin bottom). Reduce Motion: static. */
function GrowUp({ delay, reduce, style, children }: { delay: number; reduce: boolean; style?: object; children: React.ReactNode }) {
  const v = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { if (!reduce) v.value = withDelay(delay, withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) })); }, [delay, reduce, v]);
  const a = useAnimatedStyle(() => ({ transform: [{ scaleY: v.value }] }));
  return <Animated.View style={[{ transformOrigin: 'center bottom' }, style, a]}>{children}</Animated.View>;
}

/** Rises in (translateY 18→0, opacity 0→1). Reduce Motion: static. */
function RiseIn({ delay, reduce, style, children }: { delay: number; reduce: boolean; style?: object; children: React.ReactNode }) {
  const v = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { if (!reduce) v.value = withDelay(delay, withTiming(1, { duration: 350, easing: Easing.out(Easing.cubic) })); }, [delay, reduce, v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 18 }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

const PODIUM = { 1: { h: 104, av: 54, num: 28 }, 2: { h: 74, av: 46, num: 20 }, 3: { h: 56, av: 46, num: 18 } } as const;
const PODIUM_DELAY: Record<number, number> = { 1: 0, 2: 150, 3: 300 };

/** One podium column — filled (a real player) or a dashed open spot. */
function Column({ rank, row, reduce, onTap }: { rank: 1 | 2 | 3; row?: LeaderboardRow; reduce: boolean; onTap: (r: LeaderboardRow) => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const spec = PODIUM[rank];
  const first = rank === 1;
  const barFill = first ? t.line : t.paper;
  const textCol = first ? t.accent.yellow : t.ink;

  if (!row) {
    // Open spot — dashed outline at 55 % opacity.
    return (
      <View style={{ flex: 1, alignItems: 'center', opacity: 0.55 }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2.5, borderColor: t.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }}>
          <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 18 }}>?</TText>
        </View>
        <TText variant="label" color={t.ink} numberOfLines={1} style={{ marginTop: 4, fontFamily: t.fonts.text700 }}>{tr('leaderboard.openSpot')}</TText>
        <View style={{ width: '100%', height: spec.h, marginTop: 6, borderWidth: 2.5, borderBottomWidth: 0, borderStyle: 'dashed', borderColor: t.line, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
          <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: spec.num }}>{rank}</TText>
          <TText color={t.ink} style={{ fontFamily: t.fonts.mono700, fontSize: 12 }}>—</TText>
        </View>
      </View>
    );
  }

  const me = row.is_me;
  const name = me ? `${row.username} · ${tr('leaderboard.you')}` : row.username;
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Initial name={row.username} size={spec.av} fill={PODIUM_AV[rank]} />
      <TText variant="label" color={t.ink} numberOfLines={1} style={{ marginTop: 4, fontFamily: t.fonts.text700, maxWidth: '100%' }}>{name}</TText>
      <GrowUp delay={PODIUM_DELAY[rank]} reduce={reduce} style={{ width: '100%', height: spec.h, marginTop: 6 }}>
        <StickerButton
          onPress={() => onTap(row)} press={null} pad={0}
          fill={barFill} outline={me ? t.accent.blue : t.line} radius="chipKey" shadow="lg"
          style={{ width: '100%', height: spec.h, alignItems: 'center', justifyContent: 'center', borderWidth: me ? 3 : undefined }}
        >
          <View style={{ alignItems: 'center' }}>
            <TText color={textCol} style={{ fontFamily: t.fonts.display, fontSize: spec.num }}>{rank}</TText>
            <TText color={textCol} style={{ fontFamily: t.fonts.mono700, fontSize: 12 }}>{fmt(row.total)}</TText>
          </View>
        </StickerButton>
      </GrowUp>
    </View>
  );
}

function Podium({ byRank, reduce, onTap }: { byRank: (r: number) => LeaderboardRow | undefined; reduce: boolean; onTap: (r: LeaderboardRow) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 190, marginTop: 14 }}>
      <Column rank={2} row={byRank(2)} reduce={reduce} onTap={onTap} />
      <Column rank={1} row={byRank(1)} reduce={reduce} onTap={onTap} />
      <Column rank={3} row={byRank(3)} reduce={reduce} onTap={onTap} />
    </View>
  );
}

function ListRow({ item, index, reduce, onTap }: { item: LeaderboardRow; index: number; reduce: boolean; onTap: (r: LeaderboardRow) => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const me = item.is_me;
  const name = me ? `${item.username} · ${tr('leaderboard.you')}` : item.username;
  return (
    <RiseIn delay={400 + index * 70} reduce={reduce}>
      <StickerButton
        onPress={() => onTap(item)} press={null} pad={0}
        fill={t.paper} outline={me ? t.accent.blue : t.line} shadow="sm" radius="key"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 10, borderWidth: me ? 3 : undefined }}
      >
        <TText color={t.mute} style={{ width: 30, fontFamily: t.fonts.mono700, fontSize: 13 }}>{item.rank}</TText>
        <Initial name={item.username} size={34} fill={LIST_AV[index % LIST_AV.length]} />
        <TText variant="bodyBold" color={t.ink} numberOfLines={1} style={{ flex: 1 }}>{name}</TText>
        <TText color={t.ink} style={{ fontFamily: t.fonts.mono700, fontSize: 14 }}>{fmt(item.total)}</TText>
      </StickerButton>
    </RiseIn>
  );
}

function InviteCard({ scope, reduce, onInvite }: { scope: Scope; reduce: boolean; onInvite: () => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  return (
    <View style={{ borderTopWidth: 2.5, borderColor: t.line, borderStyle: 'solid', paddingTop: 22 }}>
      <RiseIn delay={350} reduce={reduce}>
        <StickerCard fill={t.paper} outline={t.line} radius="card" shadow="lg" style={{ paddingTop: 40, paddingHorizontal: 20, paddingBottom: 20, alignItems: 'center' }}>
          {/* people sticker overlapping the top edge */}
          <View style={{ position: 'absolute', top: -28, alignSelf: 'center', zIndex: 2 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.accent.yellow, borderWidth: 2.5, borderColor: '#17132E', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-6deg' }] }}>
              <SvgXml xml={PEOPLE_SVG} width={30} height={30} color="#17132E" />
            </View>
          </View>
          <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 19, textAlign: 'center', lineHeight: 23 }}>{tr(`leaderboard.empty.${scope}.title`)}</TText>
          <TText variant="body" color={t.mute} style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 8 }}>{tr(`leaderboard.empty.${scope}.body`)}</TText>
          <StickerButton onPress={onInvite} fill={t.accent.blue} outline={t.line} radius="key" shadow="md" press="step" pad={0} style={{ width: '100%', height: 52, marginTop: 16, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="bodyBold" color={t.accent.onBlue} style={{ fontSize: 16 }}>{tr('leaderboard.empty.cta')}</TText>
          </StickerButton>
        </StickerCard>
      </RiseIn>
      <TText variant="body" color={t.mute} style={{ fontSize: 12, textAlign: 'center', marginTop: 14 }}>{tr('leaderboard.empty.footnote')}</TText>
    </View>
  );
}

function Board() {
  const t = useT();
  const { t: tr } = useTranslation();
  const hasUsername = useAuth((a) => a.hasUsername);
  const username = useAuth((a) => a.profile?.username);
  const [scope, setScope] = useState<Scope>('global');
  const [period, setPeriod] = useState<Period>('day');
  const reduce = useReduceMotion();

  useEffect(() => { screenView('leaderboard'); track('leaderboard_view', { scope, period }); }, [scope, period]);

  const board = useQuery({ queryKey: ['leaderboard', scope, period], queryFn: () => leaderboard(scope, period), enabled: isConfigured });
  const rank = useQuery({ queryKey: ['myRank', scope, period], queryFn: () => myRank(scope, period), enabled: isConfigured && hasUsername });

  const boardLoading = isConfigured && board.isPending;
  const rows = board.data ?? [];
  const meInList = rows.some((r) => r.is_me);
  const full = rows.length >= 3;
  const byRank = (r: number) => rows.find((x) => x.rank === r);
  const rest = rows.slice(3);
  const onTap = (r: LeaderboardRow) => track('leaderboard_row_tap', { rank: r.rank });

  const pinned = full && showPinnedRank({ hasUsername, boardLoaded: board.isSuccess && rows.length > 0, meInList, rank: rank.isSuccess ? rank.data : null });

  const onInvite = () => {
    const url = inviteLink(username); // '' until a domain is owned
    track('leaderboard_invite', { scope });
    const message = tr('leaderboard.empty.shareText') + (url ? `\n${url}` : '');
    void Share.share(url ? { message, url } : { message });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 }}>
        <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 22 }}>{tr('leaderboard.title')}</TText>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={() => router.back()} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
      </View>

      {/* period segmented control: white track, ink thumb, yellow text on the selected segment */}
      <View style={{ paddingHorizontal: 16 }}>
        <StickerCard fill={t.paper} shadow="md" radius="key" outline={t.line} pad={4} style={{ flexDirection: 'row', gap: 0 }}>
          {(['day', 'week', 'all'] as Period[]).map((o) => {
            const on = period === o;
            return (
              <StickerButton key={o} fill={on ? t.line : 'transparent'} outline={null} radius="chipKey" shadow="sm" press="step" onPress={() => setPeriod(o)} pad={0} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="bodyBold" color={on ? t.accent.yellow : t.ink} style={{ fontSize: 14 }}>{tr(`leaderboard.period.${o}`)}</TText>
              </StickerButton>
            );
          })}
        </StickerCard>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {(['global', 'friends'] as Scope[]).map((o) => {
            const on = scope === o;
            return (
              <StickerButton key={o} fill={on ? t.accent.pink : t.bg} outline={t.line} radius="pill" shadow={on ? 'md' : 'sm'} press="step" onPress={() => setScope(o)} pad={0} style={{ height: 44, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="bodyBold" color={on ? t.accent.inkOnAccent : t.ink} style={{ fontSize: 14 }}>{tr(`leaderboard.scope.${o}`)}</TText>
              </StickerButton>
            );
          })}
        </View>
      </View>

      {!hasUsername && (
        <View style={{ paddingHorizontal: 16, marginTop: 10 }}>
          <StickerButton fill={t.accent.yellow} outline={t.line} radius="card" shadow="sm" onPress={() => router.push('/sign-in')} pad={12}>
            <TText variant="bodyBold" color={t.ink} style={{ textAlign: 'center' }}>{tr('leaderboard.username_banner')}</TText>
          </StickerButton>
        </View>
      )}

      {boardLoading ? (
        <View style={{ gap: 8, padding: 16 }}>
          {Array.from({ length: 8 }).map((_, i) => <View key={i} style={{ height: 52, borderRadius: 14, backgroundColor: t.soft }} />)}
        </View>
      ) : board.isError ? (
        <View style={{ alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 16 }}>
          <TText variant="body" color={t.ink}>{tr('leaderboard.error')}</TText>
          <StickerButton fill={t.paper} radius="button" shadow="sm" onPress={() => { void board.refetch(); }} style={{ paddingHorizontal: 20, paddingVertical: 10 }}><TText variant="bodyBold" color={t.ink}>{tr('common.retry')}</TText></StickerButton>
        </View>
      ) : full ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 0, paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
          <Podium byRank={byRank} reduce={reduce} onTap={onTap} />
          <View style={{ borderTopWidth: 2.5, borderColor: t.line, marginTop: 14, paddingTop: 14, gap: 6 }}>
            {rest.map((r, i) => <ListRow key={r.user_id} item={r} index={i} reduce={reduce} onTap={onTap} />)}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 0, paddingBottom: 30 }} showsVerticalScrollIndicator={false}>
          <Podium byRank={byRank} reduce={reduce} onTap={onTap} />
          <View style={{ marginTop: 14 }}>
            <InviteCard scope={scope} reduce={reduce} onInvite={onInvite} />
          </View>
        </ScrollView>
      )}

      {pinned && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, paddingTop: 10, borderTopWidth: 2.5, borderColor: t.line, borderStyle: 'dashed' }}>
          <StickerCard fill={t.accent.blue} outline={t.line} radius="card" shadow="md" pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 56, paddingHorizontal: 14 }}>
            <TText color={t.accent.onBlue} style={{ width: 34, fontFamily: t.fonts.mono700, fontSize: 13 }}>{rank.data}.</TText>
            <Initial name={username ?? '?'} size={34} fill={t.accent.pink} />
            <TText variant="bodyBold" color={t.accent.onBlue} style={{ flex: 1 }}>{username ? `${username} · ${tr('leaderboard.you')}` : tr('leaderboard.you')}</TText>
          </StickerCard>
        </View>
      )}
    </SafeAreaView>
  );
}

export default function LeaderboardScreen() {
  return (
    <TirgusThemeProvider>
      <Board />
    </TirgusThemeProvider>
  );
}
