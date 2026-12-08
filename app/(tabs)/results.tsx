/**
 * Rezultāti tab (v0.4.9 §3, screen 08): the leaderboard, now a tab. Same board
 * as the v0.4.7 fix package (L-1…L-4) with these changes:
 *  - title "Rezultāti" and a "? Kā skaita punktus?" pill (opens the Info sheet); no ✕
 *  - periods Šodien · Nedēļa · Visu laiku, default Šodien; the tab remembers its
 *    last period + scope while the app runs (src/game/resultsTab)
 *  - list rows are plain (design source), places 4+ under an ink line
 *  - the pinned "Tu" bar (place, avatar, "name · Tu", score) and the few-players
 *    card both sit above the tab bar (110pt bottom padding)
 *
 * Two board states (L-2, L-3):
 *  - full (≥3 players): 2-1-3 podium whose columns grow up from the bottom, then
 *    the ranked list, rows rising in one by one. The pinned bar shows only when
 *    you are not on the board.
 *  - few (<3 players): you take your real podium column; empty places are dashed
 *    outlines ("brīva vieta"); an invite card replaces the list. No pinned bar.
 */
import { useEffect } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { leaderboard, myStanding } from '../../src/api/rpc';
import type { LeaderboardRow } from '../../src/api/types';
import { useAuth } from '../../src/auth/store';
import { isConfigured } from '../../src/env';
import { showPinnedRank } from '../../src/game/leaderboardView';
import { useResultsTab, type ResultsPeriod, type ResultsScope } from '../../src/game/resultsTab';
import { inviteLink } from '../../src/notifications/linking';
import { formatInt } from '../../src/game/format';
import { currentLang } from '../../src/i18n';
import { screenView, track } from '../../src/analytics';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';
import { useReduceMotion } from '../../src/ui/tirgus/motion';

const PEOPLE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 14.4c1.7.6 2.8 2.2 3.1 4.6"/></svg>`;
/** Clears the floating tab bar (64pt bar + 26pt gap + shadow). */
const TAB_CLEAR = 110;
const PERIOD_KEY: Record<ResultsPeriod, string> = { day: 'today', week: 'week', all: 'all' };

/** "4310" → "4 310" (lv/ru, non-breaking space) / "4,310" (en). */
const fmt = (n: number) => formatInt(n, currentLang());

/** Decorative avatar fills — by podium rank and by list index (from the design). */
const PODIUM_AV: Record<number, string> = { 1: '#FF3D7F', 2: '#8FD3FF', 3: '#7FE3C0' };
const LIST_AV = ['#FFD9C2', '#D9D2FF', '#BFE3FF', '#7FE3C0', '#FF9EBB'];

function Initial({ name, size, fill }: { name?: string | null; size: number; fill: string }) {
  const t = useT();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, borderWidth: 2, borderColor: '#17132E', alignItems: 'center', justifyContent: 'center' }}>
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

/** Plain list row (design source): "4." · avatar · name · score. Your own row gets the blue outline + "· Tu". */
function ListRow({ item, index, reduce, onTap }: { item: LeaderboardRow; index: number; reduce: boolean; onTap: (r: LeaderboardRow) => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const me = item.is_me;
  const name = me ? `${item.username} · ${tr('leaderboard.you')}` : item.username;
  return (
    <RiseIn delay={400 + index * 70} reduce={reduce}>
      <StickerButton
        onPress={() => onTap(item)} press={null} pad={0} shadow="sm" radius="key"
        fill={t.bg} outline={me ? t.accent.blue : null}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 6, borderWidth: me ? 3 : 0 }}
      >
        <TText color={t.ink} style={{ width: 30, fontFamily: t.fonts.mono700, fontSize: 13 }}>{item.rank}.</TText>
        <Initial name={item.username} size={34} fill={LIST_AV[index % LIST_AV.length]} />
        <TText variant="bodyBold" color={t.ink} numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>{name}</TText>
        <TText color={t.ink} style={{ fontFamily: t.fonts.mono700, fontSize: 14 }}>{fmt(item.total)}</TText>
      </StickerButton>
    </RiseIn>
  );
}

function InviteCard({ scope, reduce, onInvite }: { scope: ResultsScope; reduce: boolean; onInvite: () => void }) {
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

/** Pinned "Tu" bar: settles in from below (translateY 60 → −4 → 0) at 600 ms. */
function PinnedYou({ rank, total, username, reduce }: { rank: number; total: number | null; username: string | null; reduce: boolean }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const y = useSharedValue(reduce ? 0 : 60);
  const o = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    o.value = withDelay(600, withTiming(1, { duration: 200 }));
    y.value = withDelay(600, withSequence(withTiming(-4, { duration: 490, easing: Easing.out(Easing.cubic) }), withTiming(0, { duration: 210 })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: TAB_CLEAR, borderTopWidth: 2.5, borderColor: t.line, borderStyle: 'dashed' }}>
      <Animated.View style={style}>
        <StickerCard fill={t.accent.blue} outline={t.line} radius="card" shadow="md" pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 56, paddingHorizontal: 14 }}>
          <TText color={t.accent.onBlue} style={{ width: 34, fontFamily: t.fonts.mono700, fontSize: 13 }}>{rank}.</TText>
          <Initial name={username ?? '?'} size={34} fill={t.accent.pink} />
          <TText variant="bodyBold" color={t.accent.onBlue} numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>{username ? `${username} · ${tr('leaderboard.you')}` : tr('leaderboard.you')}</TText>
          {total != null ? <TText color={t.accent.onBlue} style={{ fontFamily: t.fonts.mono700, fontSize: 14 }}>{fmt(total)}</TText> : null}
        </StickerCard>
      </Animated.View>
    </View>
  );
}

function Board() {
  const t = useT();
  const { t: tr } = useTranslation();
  const hasUsername = useAuth((a) => a.hasUsername);
  const username = useAuth((a) => a.profile?.username ?? null);
  const { period, scope, setPeriod, setScope } = useResultsTab();
  const reduce = useReduceMotion();

  useEffect(() => { screenView('results'); track('leaderboard_view', { scope, period }); }, [scope, period]);

  const board = useQuery({ queryKey: ['leaderboard', scope, period], queryFn: () => leaderboard(scope, period), enabled: isConfigured });
  const standing = useQuery({ queryKey: ['standing', scope, period], queryFn: () => myStanding(scope, period), enabled: isConfigured && hasUsername });

  const boardLoading = isConfigured && board.isPending;
  const rows = board.data ?? [];
  const meInList = rows.some((r) => r.is_me);
  const full = rows.length >= 3;
  const byRank = (r: number) => rows.find((x) => x.rank === r);
  const rest = rows.slice(3);
  const onTap = (r: LeaderboardRow) => track('leaderboard_row_tap', { rank: r.rank });
  const myRankNow = standing.isSuccess ? standing.data.rank : null;

  const pinned = full && showPinnedRank({ hasUsername, boardLoaded: board.isSuccess && rows.length > 0, meInList, rank: myRankNow });

  const onInvite = () => {
    const url = inviteLink(username ?? undefined); // '' until a domain is owned
    track('leaderboard_invite', { scope });
    const message = tr('leaderboard.empty.shareText') + (url ? `\n${url}` : '');
    void Share.share(url ? { message, url } : { message });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      {/* header: title + "? Kā skaita punktus?" (opens the Info sheet). A tab has no ✕. */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, height: 52 }}>
        <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 24 }}>{tr('results.title')}</TText>
        <StickerButton fill={t.paper} outline={t.line} radius="pill" shadow="sm" press="step" pad={0}
          onPress={() => { track('daily_info_tap', { source: 'results' }); router.push('/daily/info'); }}
          accessibilityLabel={tr('results.howScored')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingLeft: 6, paddingRight: 12 }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFD534', borderWidth: 2, borderColor: '#17132E', alignItems: 'center', justifyContent: 'center' }}>
            <TText color="#17132E" style={{ fontFamily: t.fonts.display, fontSize: 13 }}>?</TText>
          </View>
          <TText color={t.ink} style={{ fontFamily: t.fonts.text700, fontSize: 13 }}>{tr('results.howScored')}</TText>
        </StickerButton>
      </View>

      {/* period segmented control: white track, ink thumb, yellow text on the selected segment */}
      <View style={{ paddingHorizontal: 16, marginTop: 10 }}>
        <StickerCard fill={t.paper} shadow="md" radius="key" outline={t.line} pad={4} style={{ flexDirection: 'row', gap: 0 }}>
          {(['day', 'week', 'all'] as ResultsPeriod[]).map((o) => {
            const on = period === o;
            return (
              <StickerButton key={o} fill={on ? t.line : 'transparent'} outline={null} radius="chipKey" shadow="sm" press="step" onPress={() => setPeriod(o)} pad={0} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="bodyBold" color={on ? t.accent.yellow : t.ink} style={{ fontSize: 14 }}>{tr(`results.period.${PERIOD_KEY[o]}`)}</TText>
              </StickerButton>
            );
          })}
        </StickerCard>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {(['global', 'friends'] as ResultsScope[]).map((o) => {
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
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 0, paddingBottom: pinned ? 16 : TAB_CLEAR }} showsVerticalScrollIndicator={false}>
          <Podium byRank={byRank} reduce={reduce} onTap={onTap} />
          <View style={{ borderTopWidth: 2.5, borderColor: t.line, marginTop: 14, paddingTop: 14, gap: 6 }}>
            {rest.map((r, i) => <ListRow key={r.user_id} item={r} index={i} reduce={reduce} onTap={onTap} />)}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 0, paddingBottom: TAB_CLEAR }} showsVerticalScrollIndicator={false}>
          <Podium byRank={byRank} reduce={reduce} onTap={onTap} />
          <View style={{ marginTop: 14 }}>
            <InviteCard scope={scope} reduce={reduce} onInvite={onInvite} />
          </View>
        </ScrollView>
      )}

      {pinned && myRankNow != null ? (
        <PinnedYou rank={myRankNow} total={standing.data?.total ?? null} username={username} reduce={reduce} />
      ) : null}
    </SafeAreaView>
  );
}

export default function ResultsTab() {
  return (
    <TirgusThemeProvider>
      <Board />
    </TirgusThemeProvider>
  );
}
