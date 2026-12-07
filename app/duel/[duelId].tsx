/**
 * /duel/[duelId] — one route, state-driven (docs/06 "Duel screen").
 * States come from deriveDuelState(row, me, local); the row arrives via
 * useDuelChannel (postgres_changes + refetch on subscribe/foreground).
 * Rounds render with RoundPanel (self-contained); reveal with RevealPanel.
 * Depends on: src/api/rpc (getDuel via channel, acceptDuel, declineDuel, duelTokens,
 * submitGuess, poke, inviteDuel, listFriends), src/auth, src/realtime/*, i18n social.
 * Known gap: no server clock-skew correction (offsetMs = 0).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { acceptDuel, declineDuel, duelTokens, inviteDuel, listFriends, poke, RpcError, submitGuess } from '../../src/api/rpc';
import type { Duel, GuessResult, RoundToken } from '../../src/api/types';
import { useRequireSignIn } from '../../src/auth/apple';
import { useAuth } from '../../src/auth/store';
import { formatEur } from '../../src/game/format';
import { currentLang } from '../../src/i18n';
import { go, WEB_BASE, WEB_LINKS_ENABLED } from '../../src/notifications/linking';
import { deriveDuelState, duelOutcome, emptyLocal, opponentOf, roleOf, roundsOf, totalFromResults, type DuelLocal } from '../../src/realtime/duelState';
import { RevealPanel, RoundPanel, type RevealPlayer } from '../../src/realtime/RoundPanel';
import { useDuelChannel } from '../../src/realtime/useDuelChannel';
import { Timer } from '../../src/ui/components/Timer';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';

const REVEAL_MS = 5000;

function Btn({ label, onPress, tone = 'accent', disabled }: { label: string; onPress: () => void; tone?: 'accent' | 'ghost' | 'danger'; disabled?: boolean }) {
  const t = useT();
  const fill = tone === 'accent' ? t.accent.blue : tone === 'danger' ? t.score.bad.fill : t.soft;
  const fg = tone === 'accent' || tone === 'danger' ? t.accent.onBlue : t.ink;
  return (
    <StickerButton fill={fill} outline={t.line} radius="button" shadow="md" press={tone === 'accent' ? 'submit' : 'key'} onPress={onPress} disabled={disabled} style={{ height: 54, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="title" color={fg} style={{ fontFamily: t.fonts.display }}>{label}</TText>
    </StickerButton>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  const t = useT();
  return <View style={{ flex: 1, backgroundColor: t.bg, padding: 24, gap: 16, justifyContent: 'center' }}>{children}</View>;
}

function DuelAvatar({ name, me, size = 72 }: { name?: string | null; me?: boolean; size?: number }) {
  const t = useT();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: me ? t.accent.pink : t.soft, borderWidth: 3, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="display" color={me ? t.accent.inkOnAccent : t.ink} style={{ fontSize: size * 0.4 }}>{(name ?? '?').slice(0, 1).toUpperCase()}</TText>
    </View>
  );
}

function Vs() {
  const t = useT();
  return (
    <StickerCard fill={t.accent.yellow} shadow="md" radius="pill" outline={t.line} pad={0} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="h3" color={t.ink} style={{ fontFamily: t.fonts.display }}>VS</TText>
    </StickerCard>
  );
}

function DuelInner() {
  const { t } = useTranslation('social');
  const lang = currentLang();
  const { duelId } = useLocalSearchParams<{ duelId: string }>();
  const { ready, session, profile } = useAuth();
  const me = session?.user.id ?? '';
  const requireSignIn = useRequireSignIn();

  const [duel, setDuel] = useState<Duel | null>(null);
  const [tokens, setTokens] = useState<RoundToken[]>([]);
  const [local, setLocal] = useState<DuelLocal>(emptyLocal);
  const [myResults, setMyResults] = useState<Record<number, GuessResult>>({});
  const [oppGuessed, setOppGuessed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [gateDone, setGateDone] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const roundStart = useRef<number>(Date.now());

  // Username gate (a push deep link may land here before a username was chosen).
  useEffect(() => {
    if (!ready) return;
    void requireSignIn().then((ok) => (ok ? setGateDone(true) : router.replace('/')));
  }, [ready, requireSignIn]);

  const onRow = useCallback((row: Duel) => {
    setDuel(row);
    setLoadError(null);
  }, []);
  const { connection, refetch, send } = useDuelChannel({
    duelId: duelId ?? '',
    myId: me,
    enabled: gateDone && Boolean(duelId) && Boolean(me),
    onRow,
    onPeer: (e) => { if (e.type === 'guessed' && e.userId !== me) setOppGuessed(e.round); },
    onError: (e) => setLoadError(e instanceof RpcError ? e.code : String(e)),
  });

  const state = useMemo(() => deriveDuelState(duel, me, local), [duel, me, local]);
  const opp = duel ? opponentOf(duel, me) : '';
  const total = duel ? roundsOf(duel) : 5;

  // Opponent display name from friends list (no profile-by-id RPC in the contract).
  const friendsQ = useQuery({ queryKey: ['friends'], queryFn: listFriends, enabled: gateDone, staleTime: 5 * 60_000 });
  const oppProfile = friendsQ.data?.find((f) => f.user_id === opp);
  const oppName = oppProfile?.username ?? t('duel.opponent');

  // Tokens once the duel is playable for me.
  const needTokens = duel && tokens.length === 0 && (duel.status === 'live' || (duel.status === 'invited' && duel.async && roleOf(duel, me) === 'challenger'));
  useEffect(() => {
    if (!needTokens || !duelId) return;
    duelTokens(duelId).then(setTokens).catch((e) => setLoadError(e instanceof RpcError ? e.code : String(e)));
  }, [needTokens, duelId]);

  // Reveal auto-advance.
  useEffect(() => {
    if (state.kind !== 'REVEAL') return;
    const n = state.round;
    const id = setTimeout(() => setLocal((l) => ({ ...l, revealSeen: Math.max(l.revealSeen, n) })), REVEAL_MS);
    return () => clearTimeout(id);
  }, [state]);

  // Reset per-round timer + opp pill when the round changes.
  useEffect(() => {
    if (state.kind === 'ROUND') { roundStart.current = Date.now(); setOppGuessed(null); }
  }, [state.kind, state.kind === 'ROUND' ? state.round : 0]);

  const markAnswered = (n: number) => setLocal((l) => { const s = new Set(l.answered); s.add(n); return { ...l, answered: s }; });

  const onAccept = async () => {
    if (!duelId) return;
    setBusy(true);
    try {
      setTokens(await acceptDuel(duelId));
      await refetch();
    } catch (e) {
      const code = e instanceof RpcError ? e.code : '';
      if (code === 'duel_not_invited') await refetch(); // already live: treat as success
      else Alert.alert(t('error'), t(`err.${code}`, { defaultValue: t('err.unknown') }));
    } finally { setBusy(false); }
  };
  const onDecline = async () => {
    if (!duelId) return;
    setBusy(true);
    try { await declineDuel(duelId); } catch { /* ignore */ }
    setBusy(false);
    router.back();
  };

  const onSubmit = async (n: number, guess: number) => {
    const tok = tokens.find((x) => x.round_no === n);
    if (!tok || !duelId) return;
    setBusy(true);
    try {
      const res = await submitGuess(tok.token, guess, Date.now() - roundStart.current);
      setMyResults((m) => ({ ...m, [n]: res }));
      markAnswered(n);
      void send({ type: 'guessed', round: n });
    } catch (e) {
      const code = e instanceof RpcError ? e.code : '';
      if (code === 'already_answered' || code === 'too_late' || code === 'round_closed') {
        markAnswered(n);
        if (code !== 'already_answered') Alert.alert(t('duel.tooLate'));
        void refetch();
      } else Alert.alert(t('error'), t(`err.${code}`, { defaultValue: t('err.unknown') }));
    } finally { setBusy(false); }
  };

  const onDeadline = useCallback(() => {
    if (!duelId) return;
    setTimeout(() => { void poke('duel', duelId).catch(() => undefined).then(() => refetch()); }, Math.random() * 500);
    setTimeout(() => void refetch(), 4000);
  }, [duelId, refetch]);

  const onRematch = async () => {
    if (!duel) return;
    setBusy(true);
    try {
      const { duel_id } = await inviteDuel(opp, 'all');
      go(`/duel/${duel_id}`, true);
    } catch (e) {
      const code = e instanceof RpcError ? e.code : '';
      Alert.alert(t('error'), code === 'rate_limited' ? t('duel.limitBody') : t(`err.${code}`, { defaultValue: t('err.unknown') }));
    } finally { setBusy(false); }
  };

  const onShare = () => {
    if (!duel) return;
    const mine = duel.scores?.[me] ?? totalFromResults(duel.results, me);
    const theirs = duel.scores?.[opp] ?? totalFromResults(duel.results, opp);
    const msg = t('duel.shareText', { me: profile?.username ?? t('you'), mine, opp: oppName, theirs });
    void Share.share({ message: WEB_LINKS_ENABLED ? `${msg} · ${WEB_BASE}` : msg });
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const confirmClose = () => Alert.alert(t('duel.leaveTitle'), t('duel.leaveBody'), [{ text: t('cancel'), style: 'cancel' }, { text: t('duel.leave'), onPress: close }]);

  const revealPlayers = (n: number): RevealPlayer[] => {
    const r = duel?.results?.[String(n)] ?? {};
    const mk = (id: string, name: string, isMe: boolean): RevealPlayer => ({
      user_id: id, username: name, avatar: isMe ? profile?.avatar ?? null : oppProfile?.avatar ?? null, isMe,
      guess: r[id]?.guess ?? (isMe ? myResults[n]?.guess_eur ?? null : null),
      score: r[id]?.score ?? (isMe ? myResults[n]?.score ?? null : null),
      total: duel?.scores?.[id] ?? totalFromResults(duel?.results, id),
    });
    return [mk(me, profile?.username ?? t('you'), true), mk(opp, oppName, false)];
  };
  const priceOf = (n: number): number | null => {
    const r = duel?.results?.[String(n)];
    const p = r ? Object.values(r).find((x) => x?.price != null)?.price : undefined;
    return p ?? myResults[n]?.price_eur ?? null;
  };
  const th = useT();
  const scoreStrip = (
    <TText variant="label" color={th.mute} style={{ textAlign: 'center', fontFamily: th.fonts.mono500 }}>
      {t('you')} {duel?.scores?.[me] ?? totalFromResults(duel?.results, me)} · {oppName} {duel?.scores?.[opp] ?? totalFromResults(duel?.results, opp)}
    </TText>
  );

  // ── render ──────────────────────────────────────────────────────────────────

  const banner = connection === 'reconnecting' ? (
    <View style={{ backgroundColor: th.soft, padding: 4, alignItems: 'center' }}>
      <TText variant="label" color={th.score.ok.textLight}>{t('reconnecting')}</TText>
    </View>
  ) : null;

  if (!gateDone || state.kind === 'LOADING') {
    return (
      <Centered>
        <ActivityIndicator color={th.ink} />
        {loadError ? <TText variant="body" color={th.score.bad.textLight} style={{ textAlign: 'center' }}>{t(`err.${loadError}`, { defaultValue: loadError })}</TText> : null}
        <Btn tone="ghost" label={t('back')} onPress={close} />
      </Centered>
    );
  }

  switch (state.kind) {
    case 'NOT_PARTICIPANT':
      return <Centered><TText variant="h2" color={th.ink} style={{ textAlign: 'center' }}>{t('duel.notYours')}</TText><Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} /></Centered>;
    case 'DECLINED':
      return <Centered><TText variant="h2" color={th.ink} style={{ textAlign: 'center' }}>{t('duel.declinedTitle', { name: oppName })}</TText><TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('duel.declinedBody')}</TText><Btn label={t('duel.rematch')} onPress={onRematch} disabled={busy} /><Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} /></Centered>;
    case 'EXPIRED':
      return <Centered><TText variant="h2" color={th.ink} style={{ textAlign: 'center' }}>{t('duel.expiredTitle')}</TText><TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('duel.expiredBody', { name: oppName })}</TText><Btn label={t('duel.rematch')} onPress={onRematch} disabled={busy} /><Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} /></Centered>;

    case 'INVITED':
      return (
        <Centered>
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
            <DuelAvatar name={oppName} />
            <Vs />
            <DuelAvatar name={profile?.username} me />
          </View>
          <TText variant="display" color={th.ink} style={{ fontSize: 28, textAlign: 'center' }}>{t('duel.inviteTitle', { name: oppName })}</TText>
          <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('duel.inviteBody', { n: total })}</TText>
          <Btn label={busy ? '…' : t('duel.play')} onPress={onAccept} disabled={busy} />
          <Btn tone="ghost" label={t('duel.later')} onPress={close} />
          <Btn tone="danger" label={t('duel.decline')} onPress={onDecline} disabled={busy} />
        </Centered>
      );

    case 'WAITING_ACCEPT':
      return (
        <Centered>
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
            <DuelAvatar name={profile?.username} me />
            <Vs />
            <DuelAvatar name={oppName} />
          </View>
          <TText variant="display" color={th.ink} style={{ fontSize: 28, textAlign: 'center' }}>{t('duel.waitingTitle', { name: oppName })}</TText>
          <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('duel.waitingBody')}</TText>
          <ActivityIndicator color={th.ink} />
          <Btn tone="ghost" label={t('duel.leaveKeep')} onPress={close} />
        </Centered>
      );

    case 'ROUND': {
      const listing = duel!.snapshot?.[state.round - 1];
      const tok = tokens.find((x) => x.round_no === state.round);
      if (!listing || !tok) {
        return <Centered><ActivityIndicator color={th.ink} />{loadError ? <TText variant="body" color={th.score.bad.textLight}>{loadError}</TText> : null}</Centered>;
      }
      return (
        <View style={{ flex: 1, backgroundColor: th.bg }}>
          {banner}
          <RoundPanel
            listing={listing} roundNo={state.round} totalRounds={total}
            deadline={state.async ? null : duel!.round_deadline} onDeadline={onDeadline}
            header={<View style={{ alignItems: 'center', gap: 2 }}>{scoreStrip}{oppGuessed === state.round ? (
              <StickerCard fill={th.score.good.fill} shadow="sm" radius="pill" outline={th.line} pad={0} style={{ paddingHorizontal: 8, paddingVertical: 3 }}>
                <TText variant="label" color={th.accent.inkOnAccent} style={{ fontFamily: th.fonts.text700 }}>{t('duel.oppGuessed', { name: oppName })}</TText>
              </StickerCard>
            ) : null}</View>}
            submitting={busy} onSubmit={(g) => void onSubmit(state.round, g)} onClose={confirmClose}
          />
        </View>
      );
    }

    case 'ROUND_WAITING':
      return (
        <View style={{ flex: 1, backgroundColor: th.bg }}>
          {banner}
          <RevealPanel
            title={t('round.counter', { n: state.round, total })}
            price={null}
            players={revealPlayers(state.round)}
            waitingLabel={t('duel.waitingOpp', { name: oppName })}
            footer={<View style={{ alignItems: 'center', gap: 12 }}><Timer deadline={duel!.round_deadline} onZero={onDeadline} /><TText variant="label" color={th.mute}>{t('duel.revealHint')}</TText></View>}
          />
        </View>
      );

    case 'REVEAL':
      return (
        <View style={{ flex: 1, backgroundColor: th.bg }}>
          {banner}
          <RevealPanel
            title={t('round.counter', { n: state.round, total })}
            price={priceOf(state.round)}
            players={revealPlayers(state.round)}
            footer={<Btn label={state.round >= total ? t('duel.toResult') : t('next')} onPress={() => setLocal((l) => ({ ...l, revealSeen: Math.max(l.revealSeen, state.round) }))} />}
          />
        </View>
      );

    case 'WAITING_OPPONENT_ASYNC':
      return (
        <Centered>
          <TText variant="display" color={th.ink} style={{ fontSize: 28, textAlign: 'center' }}>{t('duel.asyncLockedTitle', { pts: totalFromResults(duel!.results, me) || Object.values(myResults).reduce((s, r) => s + r.score, 0) })}</TText>
          <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('duel.asyncLockedBody', { name: oppName })}</TText>
          <Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} />
        </Centered>
      );

    case 'RESULT': {
      const d = duel!;
      const outcome = duelOutcome(d, me);
      const mine = d.scores?.[me] ?? totalFromResults(d.results, me);
      const theirs = d.scores?.[opp] ?? totalFromResults(d.results, opp);
      const outColor = outcome === 'win' ? th.score.good.textLight : outcome === 'lose' ? th.score.bad.textLight : th.ink;
      return (
        <ScrollView style={{ flex: 1, backgroundColor: th.bg }} contentContainerStyle={{ padding: 20, paddingTop: 36, gap: 14 }}>
          <TText variant="display" color={outColor} style={{ fontSize: 40, textAlign: 'center' }}>{t(`duel.outcome.${outcome}`)}</TText>
          <TText variant="h2" color={th.ink} style={{ textAlign: 'center', fontFamily: th.fonts.mono700 }}>{mine} : {theirs}</TText>
          <TText variant="body" color={th.mute} style={{ textAlign: 'center' }}>{t('you')} · {oppName}</TText>
          <View style={{ gap: 8 }}>
            {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
              const r = d.results?.[String(n)] ?? {};
              const price = priceOf(n);
              return (
                <StickerCard key={n} fill={th.paper} shadow="sm" radius="card" outline={th.line} pad={0} style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TText variant="bodyBold" color={th.mute} style={{ width: 20, fontFamily: th.fonts.mono700 }}>{n}</TText>
                  <View style={{ flex: 1 }}>
                    <TText variant="bodyBold" color={th.ink} style={{ fontFamily: th.fonts.mono700 }}>{price != null ? formatEur(price, lang) : '—'}</TText>
                    <TText variant="label" color={th.mute} numberOfLines={1}>{d.snapshot?.[n - 1]?.title_hint ?? d.snapshot?.[n - 1]?.location ?? ''}</TText>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <TText variant="label" color={th.ink} style={{ fontFamily: th.fonts.mono500 }}>{r[me]?.guess != null ? formatEur(r[me].guess, lang) : '—'} <TText variant="label" color={th.score.good.textLight}>+{r[me]?.score ?? 0}</TText></TText>
                    <TText variant="label" color={th.mute} style={{ fontFamily: th.fonts.mono500 }}>{r[opp]?.guess != null ? formatEur(r[opp].guess, lang) : '—'} <TText variant="label" color={th.accent.blue}>+{r[opp]?.score ?? 0}</TText></TText>
                  </View>
                </StickerCard>
              );
            })}
          </View>
          <Btn label={busy ? '…' : t('duel.rematch')} onPress={onRematch} disabled={busy} />
          <Btn tone="ghost" label={t('share')} onPress={onShare} />
          <Btn tone="ghost" label={t('home')} onPress={() => router.replace('/')} />
        </ScrollView>
      );
    }
  }
}

export default function DuelScreen() {
  return (
    <TirgusThemeProvider>
      <DuelInner />
    </TirgusThemeProvider>
  );
}
