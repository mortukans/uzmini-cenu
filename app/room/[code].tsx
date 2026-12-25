/**
 * /room/[code] — lobby → live rounds → scoreboard → podium (docs/06 "Room screen").
 * Phase from deriveRoomPhase(row, me, answered, now); row + players via useRoomChannel
 * (postgres_changes + presence + broadcast, heartbeat, refetch on subscribe/foreground).
 * "Play again" creates a NEW room with the same category (no replay_room RPC in the
 * contract) and navigates; other players follow via the podium banner / link.
 * Depends on: src/api/rpc (joinRoom, startRoom, roomTokens, submitGuess, poke, createRoom),
 * src/auth, src/realtime/*, i18n social. Known gap: no clock-skew correction.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { createRoom, joinRoom, poke, roomTokens, RpcError, startRoom, submitGuess } from '../../src/api/rpc';
import type { GuessResult, Room, RoomPlayer, RoundToken } from '../../src/api/types';
import { useRequireSignIn } from '../../src/auth/apple';
import { useAuth } from '../../src/auth/store';
import { formatEur } from '../../src/game/format';
import { currentLang } from '../../src/i18n';
import { go, roomLink } from '../../src/notifications/linking';
import { deriveRoomPhase, standings } from '../../src/realtime/roomState';
import { RevealPanel, RoundPanel, type RevealPlayer } from '../../src/realtime/RoundPanel';
import { useRoomChannel } from '../../src/realtime/useRoomChannel';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';
import { ScreenErrorBoundary } from '../../src/ui/tirgus/ScreenError';

/** A render error in the room shows a recover screen instead of crashing the app. */
export const ErrorBoundary = ScreenErrorBoundary;

const openListing = (url: string | null | undefined) => { if (url) WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url)); };

function Btn({ label, onPress, tone = 'accent', disabled }: { label: string; onPress: () => void; tone?: 'accent' | 'ghost' | 'danger'; disabled?: boolean }) {
  const th = useT();
  const fill = tone === 'accent' ? th.accent.blue : tone === 'danger' ? th.score.bad.fill : th.soft;
  const fg = tone === 'accent' || tone === 'danger' ? th.accent.onBlue : th.ink;
  return (
    <StickerButton fill={fill} outline={th.line} radius="button" shadow="md" press={tone === 'accent' ? 'submit' : 'key'} onPress={onPress} disabled={disabled} style={{ height: 54, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="title" color={fg} style={{ fontFamily: th.fonts.display }}>{label}</TText>
    </StickerButton>
  );
}

function RChip({ label, tone }: { label: string; tone?: 'accent' | 'good' }) {
  const th = useT();
  const fill = tone === 'accent' ? th.accent.yellow : tone === 'good' ? th.score.good.fill : th.paper;
  return (
    <StickerCard fill={fill} shadow="sm" radius="pill" outline={th.line} pad={0} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
      <TText variant="label" color={tone === 'good' ? th.accent.inkOnAccent : th.ink} style={{ fontFamily: th.fonts.text700 }}>{label}</TText>
    </StickerCard>
  );
}

function RPlayerRow({ name, online, me, subtitle, right }: { name?: string | null; online?: boolean; me?: boolean; subtitle?: string; right?: React.ReactNode }) {
  const th = useT();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: me ? th.accent.pink : th.soft, borderWidth: 2, borderColor: th.line, alignItems: 'center', justifyContent: 'center' }}>
        <TText variant="bodyBold" color={me ? th.accent.inkOnAccent : th.ink} style={{ fontFamily: th.fonts.display }}>{(name ?? '?').slice(0, 1).toUpperCase()}</TText>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <TText variant="bodyBold" color={online ? th.score.good.textLight : th.ink} numberOfLines={1}>{name}</TText>
        {subtitle ? <TText variant="label" color={th.mute}>{subtitle}</TText> : null}
      </View>
      {right}
    </View>
  );
}

function RoomInner() {
  const { t } = useTranslation('social');
  const lang = currentLang();
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const code = (raw ?? '').toUpperCase();
  const { ready, session, profile } = useAuth();
  const me = session?.user.id ?? '';
  const requireSignIn = useRequireSignIn();

  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [tokens, setTokens] = useState<RoundToken[]>([]);
  const [answered, setAnswered] = useState<Set<number>>(new Set());
  const [guessedNow, setGuessedNow] = useState<Set<string>>(new Set());
  const [myResults, setMyResults] = useState<Record<number, GuessResult>>({});
  const [reactions, setReactions] = useState<Array<{ id: number; emoji: string; user: string }>>([]);
  const [gateDone, setGateDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // re-derive scoreboard/round phase over time
  const roundStart = useRef(Date.now());

  // Username gate, then make sure I am a member (idempotent join; errors surfaced).
  useEffect(() => {
    if (!ready || !code) return;
    let cancelled = false;
    (async () => {
      if (!(await requireSignIn())) { router.replace('/'); return; }
      try { await joinRoom(code); } catch (e) {
        const c = e instanceof RpcError ? e.code : '';
        if (c === 'room_not_found' || c === 'room_full') { if (!cancelled) setLoadError(c); return; }
        // room_already_started: I may already be a member (reconnect) → continue
      }
      if (!cancelled) setGateDone(true);
    })();
    return () => { cancelled = true; };
  }, [ready, code, requireSignIn]);

  const meta = useMemo(() => ({ userId: me, username: profile?.username ?? '', avatar: profile?.avatar ?? null, at: 0 }), [me, profile?.username, profile?.avatar]);
  const { connection, online, refetch, react, announceGuessed } = useRoomChannel({
    code, me: meta, enabled: gateDone && Boolean(me),
    onRoom: (r) => { setRoom(r); setLoadError(null); },
    onPlayers: setPlayers,
    onPeer: (e) => {
      if (e.type === 'guessed') setGuessedNow((s) => new Set(s).add(e.userId));
      if (e.type === 'reaction') {
        const id = Date.now() + Math.random();
        setReactions((r) => [...r.slice(-5), { id, emoji: e.emoji, user: e.userId }]);
        setTimeout(() => setReactions((r) => r.filter((x) => x.id !== id)), 2500);
      }
    },
    onError: (e) => setLoadError(e instanceof RpcError ? e.code : String(e)),
  });

  // Ticker for time-derived phases (scoreboard ↔ round).
  useEffect(() => {
    if (room?.status !== 'live') return;
    const id = setInterval(() => setTick((x) => x + 1), 500);
    return () => clearInterval(id);
  }, [room?.status]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const phase = useMemo(() => deriveRoomPhase(room, me, answered), [room, me, answered, tick]);
  const isHost = room?.host === me;
  const total = room?.rounds ?? room?.snapshot?.length ?? 5;

  // Tokens when live; retried until they arrive (a failed fetch left a spinner for good).
  useEffect(() => {
    if (room?.status !== 'live' || tokens.length || !code) return;
    let alive = true;
    const load = () => roomTokens(code).then((tk) => { if (alive) setTokens(tk); })
      .catch((e) => { if (alive) setLoadError(e instanceof RpcError ? e.code : String(e)); });
    void load();
    const id = setInterval(load, 3000);
    return () => { alive = false; clearInterval(id); };
  }, [room?.status, tokens.length, code]);

  // Realtime can miss an event: refetch every few seconds until the game is over (as in the duel).
  const over = room?.status === 'finished';
  useEffect(() => {
    if (!gateDone || !me || over) return;
    const id = setInterval(() => { void refetch(); }, 4000);
    return () => clearInterval(id);
  }, [gateDone, me, over, refetch]);

  // New game in the same room (status back to lobby) → reset local round state.
  useEffect(() => {
    if (room?.status === 'lobby') { setTokens([]); setAnswered(new Set()); setMyResults({}); }
  }, [room?.status]);

  useEffect(() => {
    if (phase.kind === 'ROUND') { roundStart.current = Date.now(); setGuessedNow(new Set()); }
  }, [phase.kind, phase.kind === 'ROUND' ? phase.round : 0]);

  const onSubmit = async (n: number, guess: number) => {
    const tok = tokens.find((x) => x.round_no === n);
    if (!tok) return;
    setBusy(true);
    try {
      const res = await submitGuess(tok.token, guess, Date.now() - roundStart.current);
      setMyResults((m) => ({ ...m, [n]: res }));
      setAnswered((s) => new Set(s).add(n));
      void announceGuessed(n);
    } catch (e) {
      const c = e instanceof RpcError ? e.code : '';
      if (c === 'already_answered' || c === 'too_late' || c === 'round_closed') {
        setAnswered((s) => new Set(s).add(n));
        if (c !== 'already_answered') Alert.alert(t('duel.tooLate'));
        void refetch();
      } else {
        setAttempt((x) => x + 1); // unlock the lever: the round can still be answered
        Alert.alert(t('error'), t(`err.${c}`, { defaultValue: t('err.unknown') }));
      }
    } finally { setBusy(false); }
  };

  const onDeadline = useCallback(() => {
    setTimeout(() => { void poke('room', code).catch(() => undefined).then(() => refetch()); }, Math.random() * 500);
    setTimeout(() => void refetch(), 4000);
  }, [code, refetch]);

  const onStart = async () => {
    setBusy(true);
    try { await startRoom(code); } catch (e) {
      Alert.alert(t('error'), t(`err.${e instanceof RpcError ? e.code : 'unknown'}`, { defaultValue: t('err.unknown') }));
    } finally { setBusy(false); }
  };
  const onPlayAgain = async () => {
    setBusy(true);
    try {
      const { code: next } = await createRoom(room?.category ?? 'all', (room?.rounds === 10 ? 10 : 5));
      go(`/room/${next}`, true);
    } catch (e) {
      Alert.alert(t('error'), t(`err.${e instanceof RpcError ? e.code : 'unknown'}`, { defaultValue: t('err.unknown') }));
    } finally { setBusy(false); }
  };
  const onShareLink = () => {
    const link = roomLink(code); // '' until a domain is owned
    const msg = t('room.shareText', { code }) + (link ? `\n${link}` : '');
    void Share.share(link ? { message: msg, url: link } : { message: msg });
  };
  const onCopy = () => void Share.share({ message: code }); // iOS share sheet includes "Copy"
  const leave = () => Alert.alert(t('room.leaveTitle'), t('room.leaveBody'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('room.leave'), style: 'destructive', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) },
  ]);

  const board = useMemo(() => standings(players, room?.results, phase.kind === 'SCOREBOARD' ? phase.round : undefined), [players, room?.results, phase]);
  const priceOf = (n: number): number | null => {
    const r = room?.results?.[String(n)];
    const p = r ? Object.values(r).find((x) => x?.price != null)?.price : undefined;
    return p ?? myResults[n]?.price_eur ?? null;
  };
  const revealPlayers = (n: number): RevealPlayer[] => {
    const r = room?.results?.[String(n)] ?? {};
    return board.map((s) => ({
      user_id: s.user_id, username: s.username, avatar: s.avatar, isMe: s.user_id === me, total: s.total,
      guess: r[s.user_id]?.guess ?? (s.user_id === me ? myResults[n]?.guess_eur ?? null : null),
      score: r[s.user_id]?.score ?? (s.user_id === me ? myResults[n]?.score ?? null : null),
    }));
  };

  const th = useT();
  const banner = connection === 'reconnecting' ? (
    <View style={{ backgroundColor: th.soft, padding: 4, alignItems: 'center' }}>
      <TText variant="label" color={th.score.ok.textLight}>{t('reconnecting')}</TText>
    </View>
  ) : null;
  const reactionLayer = reactions.length ? (
    <View pointerEvents="none" style={{ position: 'absolute', bottom: 120, right: 16, gap: 4 }}>
      {reactions.map((r) => <TText key={r.id} variant="display" color={th.ink} style={{ fontSize: 28 }}>{r.emoji}</TText>)}
    </View>
  ) : null;

  if (loadError && !room) {
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, padding: 24, justifyContent: 'center', gap: 16 }}>
        <TText variant="h2" color={th.ink} style={{ textAlign: 'center' }}>{t(`room.err.${loadError}`, { defaultValue: t(`err.${loadError}`, { defaultValue: loadError }) })}</TText>
        <Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} />
      </View>
    );
  }
  if (!gateDone || phase.kind === 'LOADING') {
    return <View style={{ flex: 1, backgroundColor: th.bg, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={th.ink} /></View>;
  }

  switch (phase.kind) {
    case 'LOBBY':
      return (
        <ScrollView style={{ flex: 1, backgroundColor: th.bg }} contentContainerStyle={{ padding: 20, paddingTop: 16, gap: 16 }}>
          {banner}
          <StickerButton fill={th.paper} radius="pill" shadow="sm" onPress={leave} pad={0} style={{ alignSelf: 'flex-start', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><TText variant="h3" color={th.ink}>✕</TText></StickerButton>
          <TText variant="label" color={th.mute} style={{ textAlign: 'center', letterSpacing: 1 }}>{t('room.codeLabel')}</TText>
          <StickerButton fill="transparent" outline={null} shadow="sm" onPress={onCopy} press="key" pad={0}><TText variant="display" color={th.ink} style={{ textAlign: 'center', letterSpacing: 8, fontSize: 44 }}>{code}</TText></StickerButton>
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <RChip label={t(`category.${room!.category}`)} tone="accent" />
            <RChip label={t('room.roundsChip', { n: total })} />
            <RChip label={t('room.online', { n: online.size, total: players.length })} tone="good" />
          </View>
          <Btn tone="ghost" label={t('room.shareLink')} onPress={onShareLink} />
          {players.length < 2 ? <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('room.inviteHint')}</TText> : null}

          <StickerCard fill={th.paper} shadow="md" radius="card" outline={th.line} pad={4} style={{ gap: 2 }}>
            {players.map((p) => (
              <RPlayerRow key={p.user_id} name={p.user_id === me ? t('you') : p.username} online={online.has(p.user_id)} me={p.user_id === me}
                right={p.user_id === room!.host ? <RChip label={t('room.host')} tone="accent" /> : undefined} />
            ))}
          </StickerCard>

          {isHost ? (
            <Btn label={busy ? '…' : t('room.start')} onPress={onStart} disabled={busy || players.length < 2} />
          ) : (
            <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('room.waitingHost')}</TText>
          )}
        </ScrollView>
      );

    case 'ROUND': {
      const listing = room!.snapshot?.[phase.round - 1];
      const tok = tokens.find((x) => x.round_no === phase.round);
      if (!listing || !tok) return <View style={{ flex: 1, backgroundColor: th.bg, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={th.ink} /></View>;
      const submitted = guessedNow.size + (answered.has(phase.round) ? 1 : 0);
      return (
        <View style={{ flex: 1, backgroundColor: th.bg }}>
          {banner}
          <RoundPanel
            key={`round-${phase.round}`} // fresh lever + reels per round (the lever locks itself after a pull)
            listing={listing} roundNo={phase.round} totalRounds={total} deadline={room!.round_deadline} onDeadline={onDeadline}
            header={<TText variant="label" color={th.mute} style={{ textAlign: 'center' }}>{t('room.submitted', { n: Math.min(submitted, players.length), total: players.length })}</TText>}
            submitting={busy} attempt={attempt} onSubmit={(g) => void onSubmit(phase.round, g)} onClose={leave}
          />
          {reactionLayer}
        </View>
      );
    }

    case 'ROUND_WAITING':
      return (
        <View style={{ flex: 1, backgroundColor: th.bg }}>
          {banner}
          <RevealPanel
            title={t('round.counter', { n: phase.round, total })}
            price={null}
            players={revealPlayers(phase.round).map((p) => ({ ...p, guess: p.isMe ? p.guess : guessedNow.has(p.user_id) ? 0 : null }))}
            waitingLabel={t('room.waitingOthers', { n: guessedNow.size + 1, total: players.length })}
            footer={
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12 }}>
                {['🔥', '😂', '😱', '👏'].map((e) => (
                  <StickerButton key={e} fill={th.paper} outline={th.line} radius="pill" shadow="sm" press="key" onPress={() => void react(e)} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 8 }}><TText variant="h3" color={th.ink}>{e}</TText></StickerButton>
                ))}
              </View>
            }
          />
          {reactionLayer}
        </View>
      );

    case 'SCOREBOARD':
      return (
        <View style={{ flex: 1, backgroundColor: th.bg }}>
          {banner}
          <RevealPanel
            title={t('room.scoreboardTitle', { n: phase.round })}
            price={priceOf(phase.round)}
            players={revealPlayers(phase.round)}
            onOpenListing={() => openListing(room!.snapshot?.[phase.round - 1]?.source_url)}
            footer={<TText variant="label" color={th.mute} style={{ textAlign: 'center' }}>{phase.round >= total ? t('room.finishing') : t('room.nextRoundSoon')}</TText>}
          />
          {reactionLayer}
        </View>
      );

    case 'PODIUM': {
      const top = board.slice(0, 3);
      const myRank = board.find((s) => s.user_id === me)?.rank;
      return (
        <ScrollView style={{ flex: 1, backgroundColor: th.bg }} contentContainerStyle={{ padding: 20, paddingTop: 16, gap: 16 }}>
          <TText variant="display" color={th.ink} style={{ fontSize: 30, textAlign: 'center' }}>{myRank === 1 ? t('room.youWon') : t('room.finishedTitle')}</TText>
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 16 }}>
            {[top[1], top[0], top[2]].map((s, i) => s ? (
              <View key={s.user_id} style={{ alignItems: 'center', gap: 4 }}>
                <View style={{ width: i === 1 ? 72 : 56, height: i === 1 ? 72 : 56, borderRadius: 36, backgroundColor: s.user_id === me ? th.accent.pink : th.soft, borderWidth: 3, borderColor: th.line, alignItems: 'center', justifyContent: 'center' }}>
                  <TText variant="display" color={s.user_id === me ? th.accent.inkOnAccent : th.ink} style={{ fontSize: (i === 1 ? 72 : 56) * 0.4 }}>{(s.username ?? '?').slice(0, 1).toUpperCase()}</TText>
                </View>
                <TText variant="bodyBold" color={th.ink} numberOfLines={1}>{s.user_id === me ? t('you') : s.username}</TText>
                <TText variant="h3" color={th.ink} style={{ fontFamily: th.fonts.display, fontSize: i === 1 ? 22 : 16 }}>{s.total}</TText>
                <TText variant="h3" color={th.ink}>{['🥈', '🥇', '🥉'][i]}</TText>
              </View>
            ) : <View key={i} style={{ width: 56 }} />)}
          </View>
          <StickerCard fill={th.paper} shadow="md" radius="card" outline={th.line} pad={4} style={{ gap: 2 }}>
            {board.map((s) => (
              <RPlayerRow key={s.user_id} name={s.user_id === me ? t('you') : s.username} me={s.user_id === me} subtitle={`#${s.rank}`}
                right={<TText variant="bodyBold" color={th.ink} style={{ fontFamily: th.fonts.mono700 }}>{s.total}</TText>} />
            ))}
          </StickerCard>
          <View style={{ gap: 4 }}>
            {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
              const p = priceOf(n);
              return <TText key={n} variant="label" color={th.mute}>{n}. {room!.snapshot?.[n - 1]?.title_hint ?? room!.snapshot?.[n - 1]?.location ?? ''} — {p != null ? formatEur(p, lang) : '—'}</TText>;
            })}
          </View>
          {isHost ? <Btn label={busy ? '…' : t('room.playAgain')} onPress={onPlayAgain} disabled={busy} /> : <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('room.waitingHostAgain')}</TText>}
          <Btn tone="ghost" label={t('share')} onPress={() => void Share.share({ message: t('room.shareResult', { code, list: board.slice(0, 3).map((s) => `${s.rank}. ${s.user_id === me ? t('you') : s.username} ${s.total}`).join(' · ') }) })} />
          <Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} />
        </ScrollView>
      );
    }
  }
}

/** Safe-area shell: round titles ran under the status bar (no top inset). */
function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom', 'left', 'right']}>{children}</SafeAreaView>;
}

export default function RoomScreen() {
  return (
    <TirgusThemeProvider>
      <Shell>
        <RoomInner />
      </Shell>
    </TirgusThemeProvider>
  );
}
