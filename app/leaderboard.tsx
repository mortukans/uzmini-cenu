/** Leaderboard (screen 08): global/friends × day/week/all — podium + ranked list. */
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { leaderboard, myRank } from '../src/api/rpc';
import type { LeaderboardRow } from '../src/api/types';
import { useAuth } from '../src/auth/store';
import { isConfigured } from '../src/env';
import { showPinnedRank } from '../src/game/leaderboardView';
import { screenView, track } from '../src/analytics';
import { TirgusThemeProvider, useT } from '../src/ui/tirgus';
import { TText } from '../src/ui/tirgus/TText';
import { StickerCard } from '../src/ui/tirgus/StickerCard';
import { StickerButton } from '../src/ui/tirgus/StickerButton';

type Scope = 'global' | 'friends';
type Period = 'day' | 'week' | 'all';

function Avatar({ name, size = 34, me }: { name?: string | null; size?: number; me?: boolean }) {
  const t = useT();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: me ? t.accent.blue : t.soft, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="bodyBold" color={me ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.display, fontSize: size * 0.4 }}>{(name ?? '?').slice(0, 1).toUpperCase()}</TText>
    </View>
  );
}

function Podium({ rows, onTap }: { rows: LeaderboardRow[]; onTap: (r: LeaderboardRow) => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const by = (rank: number) => rows.find((r) => r.rank === rank);
  const col = (rank: number, h: number) => {
    const r = by(rank);
    if (!r) return <View style={{ flex: 1 }} />;
    const first = rank === 1;
    return (
      <StickerButton onPress={() => onTap(r)} fill={first ? t.line : t.paper} outline={t.line} radius="card" shadow={first ? 'hero' : 'md'} press={null} pad={0} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: h, paddingVertical: 10, gap: 4 }}>
        <Avatar name={r.username} size={first ? 42 : 34} />
        <TText variant="label" color={first ? t.accent.yellow : t.ink} numberOfLines={1} style={{ maxWidth: '92%' }}>{r.is_me ? tr('leaderboard.you') : r.username}</TText>
        <TText variant="title" color={first ? t.accent.yellow : t.ink} style={{ fontFamily: t.fonts.display }}>{r.total.toLocaleString('lv-LV')}</TText>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: first ? t.accent.yellow : t.soft, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="label" color={t.ink} style={{ fontFamily: t.fonts.display }}>{rank}</TText>
        </View>
      </StickerButton>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 14 }}>
      {col(2, 150)}
      {col(1, 184)}
      {col(3, 132)}
    </View>
  );
}

function Row({ item, onTap }: { item: LeaderboardRow; onTap: (r: LeaderboardRow) => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  return (
    <StickerButton onPress={() => onTap(item)} fill={item.is_me ? t.accent.blue : t.paper} outline={t.line} radius="card" shadow="sm" press={null} pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 12 }}>
      <TText variant="bodyBold" color={item.is_me ? t.accent.onBlue : t.mute} style={{ width: 28, fontFamily: t.fonts.mono700 }}>{item.rank}</TText>
      <Avatar name={item.username} me={item.is_me} />
      <TText variant="bodyBold" color={item.is_me ? t.accent.onBlue : t.ink} numberOfLines={1} style={{ flex: 1 }}>{item.is_me ? tr('leaderboard.you') : item.username}</TText>
      <TText variant="bodyBold" color={item.is_me ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.mono700 }}>{item.total.toLocaleString('lv-LV')}</TText>
    </StickerButton>
  );
}

function Board() {
  const t = useT();
  const { t: tr } = useTranslation();
  const hasUsername = useAuth((a) => a.hasUsername);
  const [scope, setScope] = useState<Scope>('global');
  const [period, setPeriod] = useState<Period>('day');

  useEffect(() => { screenView('leaderboard'); track('leaderboard_view', { scope, period }); }, [scope, period]);

  const board = useQuery({ queryKey: ['leaderboard', scope, period], queryFn: () => leaderboard(scope, period), enabled: isConfigured });
  const rank = useQuery({ queryKey: ['myRank', scope, period], queryFn: () => myRank(scope, period), enabled: isConfigured && hasUsername });

  const boardLoading = isConfigured && board.isPending;
  const meInList = board.data?.some((r) => r.is_me) ?? false;
  const pinned = showPinnedRank({ hasUsername, boardLoaded: board.isSuccess && (board.data?.length ?? 0) > 0, meInList, rank: rank.isSuccess ? rank.data : null });
  const onTap = (r: LeaderboardRow) => track('leaderboard_row_tap', { rank: r.rank });

  const rows = board.data ?? [];
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 }}>
        <TText variant="display" color={t.ink} style={{ fontSize: 28 }}>{tr('leaderboard.title')}</TText>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={() => router.back()} accessibilityLabel={tr('common.close')} pad={0} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>
      </View>

      {/* period segmented control (ink thumb) */}
      <View style={{ paddingHorizontal: 16 }}>
        <StickerCard fill={t.soft} shadow="sm" radius="button" outline={t.line} pad={3} style={{ flexDirection: 'row' }}>
          {(['day', 'week', 'all'] as Period[]).map((o) => (
            <StickerButton key={o} fill={period === o ? t.line : 'transparent'} outline={null} radius="key" shadow={period === o ? 'sm' : 'sm'} press="step" onPress={() => setPeriod(o)} pad={0} style={{ flex: 1, paddingVertical: 9, alignItems: 'center' }}>
              <TText variant="bodyBold" color={period === o ? t.accent.yellow : t.mute}>{tr(`leaderboard.${o}`)}</TText>
            </StickerButton>
          ))}
        </StickerCard>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {(['global', 'friends'] as Scope[]).map((o) => (
            <StickerButton key={o} fill={scope === o ? t.accent.pink : t.paper} outline={t.line} radius="pill" shadow="sm" press="step" onPress={() => setScope(o)} pad={0} style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
              <TText variant="bodyBold" color={scope === o ? t.accent.inkOnAccent : t.ink}>{tr(`leaderboard.${o}`)}</TText>
            </StickerButton>
          ))}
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
      ) : rows.length === 0 ? (
        <View style={{ alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 16 }}>
          <TText variant="body" color={t.ink} style={{ textAlign: 'center' }}>{scope === 'friends' ? tr('leaderboard.no_friends') : tr('leaderboard.empty')}</TText>
          {scope === 'friends' && <StickerButton fill={t.accent.pink} outline={t.line} radius="button" shadow="sm" onPress={() => router.push('/friends')} style={{ paddingHorizontal: 20, paddingVertical: 10 }}><TText variant="bodyBold" color={t.accent.inkOnAccent}>{tr('leaderboard.add_friends')}</TText></StickerButton>}
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 20, gap: 8 }} showsVerticalScrollIndicator={false}>
          {top.length > 0 ? <Podium rows={top} onTap={onTap} /> : null}
          <View style={{ gap: 8, marginTop: 6 }}>
            {rest.map((r) => <Row key={r.user_id} item={r} onTap={onTap} />)}
          </View>
        </ScrollView>
      )}

      {pinned && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4 }}>
          <StickerCard fill={t.accent.blue} outline={t.line} radius="card" shadow="md" pad={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12 }}>
            <TText variant="bodyBold" color={t.accent.onBlue} style={{ width: 28, fontFamily: t.fonts.mono700 }}>{rank.data}</TText>
            <Avatar name={tr('leaderboard.you')} me />
            <TText variant="bodyBold" color={t.accent.onBlue} style={{ flex: 1 }}>{tr('leaderboard.you')}</TText>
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
