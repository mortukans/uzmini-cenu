/**
 * Friends tab (screen 10): rooms (create / join code), search, requests, friends
 * with "Challenge", open + past duels. Players without a username see a
 * "pick a username" card. Tirgus styling; logic unchanged.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDistanceToNow } from 'date-fns';
import {
  acceptFriend, createRoom, inviteDuel, joinRoom, listDuels, listFriends, removeFriend, requestFriend, RpcError, searchProfiles,
} from '../../src/api/rpc';
import type { Duel, DuelStatus } from '../../src/api/types';
import { useRequireSignIn } from '../../src/auth/apple';
import { useAuth } from '../../src/auth/store';
import { go } from '../../src/notifications/linking';
import { opponentOf, duelOutcome } from '../../src/realtime/duelState';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';

type Tone = 'good' | 'ok' | 'bad' | 'neutral';
const duelTone: Record<DuelStatus, Tone> = { invited: 'ok', live: 'good', finished: 'neutral', expired: 'neutral', declined: 'bad' };

function Friends() {
  const t = useT();
  const { t: tr } = useTranslation('social');
  const { hasUsername, ready, session, profile } = useAuth();
  const me = session?.user.id ?? '';
  const requireSignIn = useRequireSignIn();
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const signedIn = ready && hasUsername;
  const friendsQ = useQuery({ queryKey: ['friends'], queryFn: listFriends, enabled: signedIn });
  const duelsQ = useQuery({ queryKey: ['duels'], queryFn: listDuels, enabled: signedIn, refetchInterval: 30_000 });
  const searchQ = useQuery({ queryKey: ['profileSearch', query], queryFn: () => searchProfiles(query.trim()), enabled: signedIn && query.trim().length >= 2 });

  const invalidate = () => { void qc.invalidateQueries({ queryKey: ['friends'] }); void qc.invalidateQueries({ queryKey: ['duels'] }); };
  const showErr = (e: unknown) => { const code = e instanceof RpcError ? e.code : 'unknown'; Alert.alert(tr('error'), tr(`err.${code}`, { defaultValue: tr('err.unknown') })); };
  const act = useMutation({
    mutationFn: async ({ fn, id }: { fn: (id: string) => Promise<unknown>; id: string }) => { setBusy(id); await fn(id); },
    onSettled: () => { setBusy(null); invalidate(); }, onError: showErr,
  });

  const friends = friendsQ.data ?? [];
  const accepted = friends.filter((f) => f.status === 'accepted');
  const incoming = friends.filter((f) => f.status === 'pending_in');
  const outgoing = friends.filter((f) => f.status === 'pending_out');
  const knownIds = useMemo(() => new Set(friends.map((f) => f.user_id).concat(me)), [friends, me]);
  const openDuels = (duelsQ.data ?? []).filter((d) => d.status === 'invited' || d.status === 'live');
  const pastDuels = (duelsQ.data ?? []).filter((d) => d.status !== 'invited' && d.status !== 'live').slice(0, 20);
  const nameOf = (id: string) => friends.find((f) => f.user_id === id)?.username ?? tr('duel.someone');

  const challenge = async (friendId: string) => {
    setBusy(friendId);
    try { const { duel_id } = await inviteDuel(friendId, 'all'); invalidate(); go(`/duel/${duel_id}`); }
    catch (e) {
      const code = e instanceof RpcError ? e.code : '';
      if (code === 'rate_limited') Alert.alert(tr('duel.limitTitle'), tr('duel.limitBody'), [{ text: tr('ok') }]);
      else if (code === 'username_required') void requireSignIn();
      else showErr(e);
    } finally { setBusy(null); }
  };
  const onCreateRoom = async () => {
    if (!(await requireSignIn())) return;
    setBusy('room');
    try { const { code } = await createRoom('all', 5); go(`/room/${code}`); } catch (e) { showErr(e); } finally { setBusy(null); }
  };
  const onJoinRoom = async () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return;
    if (!(await requireSignIn())) return;
    setBusy('join');
    try { await joinRoom(code); setJoinCode(''); go(`/room/${code}`); } catch (e) { showErr(e); } finally { setBusy(null); }
  };

  const Avatar = ({ name }: { name?: string | null }) => (
    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
      <TText variant="bodyBold" color={t.ink} style={{ fontFamily: t.fonts.display }}>{(name ?? '?').slice(0, 1).toUpperCase()}</TText>
    </View>
  );
  const Pill = ({ label, onPress, tone = 'blue', busy: b }: { label: string; onPress: () => void; tone?: 'blue' | 'ghost' | 'danger'; busy?: boolean }) => (
    <StickerButton fill={tone === 'blue' ? t.accent.blue : tone === 'danger' ? t.score.bad.fill : t.soft} outline={t.line} radius="pill" shadow="sm" press="step" onPress={onPress} pad={0} style={{ paddingHorizontal: 14, paddingVertical: 7 }}>
      <TText variant="label" color={tone === 'blue' || tone === 'danger' ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.text700 }}>{b ? '…' : label}</TText>
    </StickerButton>
  );
  const StatusPill = ({ label, tone }: { label: string; tone: Tone }) => {
    const fill = tone === 'neutral' ? t.soft : t.score[tone].fill;
    return (
      <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: fill, borderWidth: 2, borderColor: t.line }}>
        <TText variant="label" color={tone === 'neutral' ? t.ink : t.accent.inkOnAccent} style={{ fontFamily: t.fonts.text700 }}>{label}</TText>
      </View>
    );
  };
  const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <View style={{ gap: 6 }}>
      <TText variant="label" color={t.mute} style={{ letterSpacing: 1, paddingHorizontal: 4 }}>{title.toUpperCase()}</TText>
      <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={4} style={{ gap: 2 }}>{children}</StickerCard>
    </View>
  );
  const FRow = ({ name, subtitle, onPress, onLongPress, right }: { name?: string | null; subtitle?: string; onPress?: () => void; onLongPress?: () => void; right?: ReactNode }) => {
    const inner = (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
        <Avatar name={name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <TText variant="bodyBold" color={t.ink} numberOfLines={1}>{name}</TText>
          {subtitle ? <TText variant="label" color={t.mute} numberOfLines={1}>{subtitle}</TText> : null}
        </View>
        {right}
      </View>
    );
    return onPress || onLongPress ? <StickerButton fill="transparent" outline={null} radius="card" shadow="sm" press="key" onPress={onPress} onLongPress={onLongPress} pad={0}>{inner}</StickerButton> : inner;
  };

  const duelRow = (d: Duel) => {
    const opp = opponentOf(d, me);
    const mine = d.scores?.[me] ?? 0; const theirs = d.scores?.[opp] ?? 0;
    const finished = d.status === 'finished'; const outcome = duelOutcome(d, me);
    return (
      <FRow key={d.id} name={nameOf(opp)}
        subtitle={finished ? `${tr(`duel.outcome.${outcome}`)} · ${mine} : ${theirs}` : formatDistanceToNow(new Date(d.created_at), { addSuffix: true })}
        onPress={() => go(`/duel/${d.id}`)}
        right={<StatusPill label={tr(`duel.status.${d.status}`)} tone={duelTone[d.status]} />} />
    );
  };

  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  if (!signedIn) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
        <View style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 16 }}>
          <TText variant="display" color={t.ink} style={{ fontSize: 30 }}>{tr('friends.title')}</TText>
          <TText variant="body" color={t.ink}>{tr('friends.noUsernameBody')}</TText>
          <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={() => void requireSignIn()} style={{ height: 54, alignItems: 'center', justifyContent: 'center' }}>
            <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('signIn.cta')}</TText>
          </StickerButton>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 18 }}
        refreshControl={<RefreshControl tintColor={t.ink} refreshing={friendsQ.isRefetching} onRefresh={invalidate} />} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TText variant="display" color={t.ink} style={{ fontSize: 30 }}>{tr('friends.title')}</TText>

        {/* rooms — full-width stacked cards (D-20): create (title + subtitle + "+"),
            then the code field with "Pievienoties" beside it. */}
        <View style={{ gap: 10 }}>
          <StickerButton fill={t.accent.pink} outline={t.line} radius="card" shadow="md" onPress={onCreateRoom} pad={14} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <TText variant="bodyBold" color={t.accent.inkOnAccent}>{busy === 'room' ? '…' : tr('room.create')}</TText>
              <TText variant="label" color={t.accent.inkOnAccent} style={{ opacity: 0.85 }}>{tr('room.createHint')}</TText>
            </View>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.paper, borderWidth: 2.5, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="h3" color={t.ink} style={{ fontFamily: t.fonts.display }}>+</TText>
            </View>
          </StickerButton>
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={14} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <TText variant="label" color={t.mute} style={{ letterSpacing: 1 }}>{tr('room.codeLabel', { defaultValue: 'KODS' })}</TText>
              <TextInput value={joinCode} onChangeText={(v) => setJoinCode(v.toUpperCase())} maxLength={4} autoCapitalize="characters" autoCorrect={false}
                placeholder={tr('room.codePlaceholder')} placeholderTextColor={t.mute} onSubmitEditing={onJoinRoom}
                style={{ color: t.ink, fontSize: 22, fontFamily: t.fonts.mono700, letterSpacing: 6, padding: 0, marginTop: 2 }} />
            </View>
            <StickerButton fill={joinCode.length >= 4 ? t.accent.blue : t.soft} outline={t.line} radius="button" shadow="sm" onPress={onJoinRoom} disabled={joinCode.length < 4} press="step" style={{ height: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="bodyBold" color={joinCode.length >= 4 ? t.accent.onBlue : t.mute} style={{ fontFamily: t.fonts.text700 }}>{busy === 'join' ? '…' : tr('room.join')}</TText>
            </StickerButton>
          </StickerCard>
        </View>

        {/* search */}
        <View style={{ gap: 8 }}>
          <View style={{ position: 'relative' }}>
            <View style={{ position: 'absolute', left: 3, top: 3, right: -3, bottom: -3, backgroundColor: t.line, borderRadius: t.radius.button }} />
            <TextInput value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} placeholder={tr('friends.searchPlaceholder')} placeholderTextColor={t.mute}
              style={{ position: 'relative', backgroundColor: t.paper, color: t.ink, borderRadius: t.radius.button, padding: 12, fontSize: 16, fontFamily: t.fonts.text500, borderWidth: 2.5, borderColor: t.line }} />
          </View>
          {profile?.username ? <TText variant="label" color={t.mute} style={{ paddingHorizontal: 4 }}>{tr('friends.yourName', { name: profile.username })}</TText> : null}
          {query.trim().length >= 2 && (
            <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={4} style={{ gap: 2 }}>
              {searchQ.isLoading ? <ActivityIndicator color={t.ink} style={{ padding: 12 }} /> : null}
              {(searchQ.data ?? []).filter((p) => !knownIds.has(p.id) && p.username).map((p) => (
                <FRow key={p.id} name={p.username} right={<Pill label={tr('friends.add')} busy={busy === p.id} onPress={() => act.mutate({ fn: requestFriend, id: p.id })} />} />
              ))}
              {searchQ.isSuccess && !searchQ.data.filter((p) => !knownIds.has(p.id)).length ? <TText variant="body" color={t.mute} style={{ padding: 12 }}>{tr('friends.noResults')}</TText> : null}
            </StickerCard>
          )}
        </View>

        {incoming.length > 0 && (
          <Section title={tr('friends.incoming')}>
            {incoming.map((f) => (
              <FRow key={f.user_id} name={f.username} right={
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pill label={tr('friends.accept')} onPress={() => act.mutate({ fn: acceptFriend, id: f.user_id })} />
                  <Pill tone="ghost" label={tr('friends.decline')} onPress={() => act.mutate({ fn: removeFriend, id: f.user_id })} />
                </View>} />
            ))}
          </Section>
        )}

        {openDuels.length > 0 && <Section title={tr('duel.open')}>{openDuels.map(duelRow)}</Section>}

        <Section title={tr('friends.list', { n: accepted.length })}>
          {friendsQ.isLoading ? <ActivityIndicator color={t.ink} style={{ padding: 12 }} /> : null}
          {accepted.map((f) => (
            <FRow key={f.user_id} name={f.username}
              onLongPress={() => Alert.alert(f.username, undefined, [
                { text: tr('friends.remove'), style: 'destructive', onPress: () => act.mutate({ fn: removeFriend, id: f.user_id }) },
                { text: tr('cancel'), style: 'cancel' },
              ])}
              right={<Pill label={tr('duel.challenge')} busy={busy === f.user_id} onPress={() => void challenge(f.user_id)} />} />
          ))}
          {friendsQ.isSuccess && accepted.length === 0 ? <TText variant="body" color={t.mute} style={{ padding: 12 }}>{tr('friends.empty')}</TText> : null}
        </Section>

        {outgoing.length > 0 && (
          <Section title={tr('friends.outgoing')}>
            {outgoing.map((f) => (
              <FRow key={f.user_id} name={f.username} right={<Pill tone="ghost" label={tr('friends.cancelRequest')} onPress={() => act.mutate({ fn: removeFriend, id: f.user_id })} />} />
            ))}
          </Section>
        )}

        {pastDuels.length > 0 && <Section title={tr('duel.history')}>{pastDuels.map(duelRow)}</Section>}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function FriendsScreen() {
  return (
    <TirgusThemeProvider>
      <Friends />
    </TirgusThemeProvider>
  );
}
