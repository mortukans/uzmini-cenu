/**
 * Auth store:
 * - `justRestored` is set only when a provider sign-in RESTORED an account that
 *   already has a chosen username, and is reset on every attempt.
 * - `identities` / `isLinked` survive auth-event session snapshots that come
 *   without identities; only auth.getUser() may downgrade them.
 * - linkOutcome(): which alert a link / restore deserves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, User, UserIdentity } from '@supabase/supabase-js';

type AuthHandler = (event: string, session: Session | null) => void;

const providers = vi.hoisted(() => ({
  linkOrSignIn: vi.fn(),
  linkedProviders: (ids: Array<{ provider: string }>) => ids.map((i) => i.provider).filter((p) => p === 'apple' || p === 'google'),
}));
const rpc = vi.hoisted(() => ({ getMyProfile: vi.fn() }));
const supabase = vi.hoisted(() => {
  const appleIdentity = { provider: 'apple', identity_id: 'ident-1', id: 'sub-1', user_id: 'apple-user', identity_data: { email: 'x@privaterelay.appleid.com' } };
  const appleUser = { id: 'apple-user', is_anonymous: false, identities: [appleIdentity] };
  const state: { handler: AuthHandler | null } = { handler: null };
  return {
    appleIdentity,
    appleUser,
    state,
    auth: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      getSession: vi.fn(async (): Promise<any> => ({ data: { session: { user: appleUser } } })),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      getUser: vi.fn(async (): Promise<any> => ({ data: { user: appleUser }, error: null })),
      onAuthStateChange: vi.fn((cb: AuthHandler) => { state.handler = cb; return { data: { subscription: { unsubscribe: () => {} } } }; }),
      signInAnonymously: vi.fn(),
      signOut: vi.fn(),
    },
  };
});

vi.mock('./providers', () => providers);
vi.mock('../api/rpc', () => rpc);
vi.mock('../api/supabase', () => ({ supabase }));
vi.mock('../env', () => ({ isConfigured: true, env: {} }));

import { BOOTSTRAP_CAP_MS, SESSION_RETRY_MS, accountSnapshot, hasNoAccount, linkOutcome, sameIdentities, useAuth, type AccountSnapshot } from './store';

const profile = (username: string, id = 'apple-user') => ({ id, username, avatar: null, lang: 'lv' as const, is_premium: false, created_at: '' });
const sessionOf = (user: Partial<User>) => ({ user } as unknown as Session);
const ids = (...list: Array<Partial<UserIdentity>>) => list as UserIdentity[];
/** Let the deferred (setTimeout 0) onAuthStateChange refresh and its getUser() settle. */
const flush = () => new Promise<void>((r) => { setTimeout(r, 5); });

beforeEach(() => {
  providers.linkOrSignIn.mockReset();
  rpc.getMyProfile.mockReset();
  rpc.getMyProfile.mockResolvedValue(null);
  supabase.auth.getSession.mockReset();
  supabase.auth.getSession.mockResolvedValue({ data: { session: sessionOf(supabase.appleUser) } });
  supabase.auth.getUser.mockReset();
  supabase.auth.getUser.mockResolvedValue({ data: { user: supabase.appleUser as unknown as User }, error: null });
  useAuth.setState({ session: null, justRestored: false, hasUsername: false, profile: null, identities: [], isLinked: false, isAnonymous: true });
});

describe('justRestored', () => {
  it('is true after restoring an account that already has a username', async () => {
    providers.linkOrSignIn.mockResolvedValueOnce('restored');
    rpc.getMyProfile.mockResolvedValueOnce(profile('martins'));
    await expect(useAuth.getState().signInWithApple()).resolves.toBe('restored');
    expect(useAuth.getState().hasUsername).toBe(true);
    expect(useAuth.getState().isLinked).toBe(true);
    expect(useAuth.getState().justRestored).toBe(true);
    useAuth.getState().clearJustRestored();
    expect(useAuth.getState().justRestored).toBe(false);
  });

  it('stays false for a restored account with a placeholder username', async () => {
    providers.linkOrSignIn.mockResolvedValueOnce('restored');
    rpc.getMyProfile.mockResolvedValueOnce(profile('player_a1b2c3'));
    await useAuth.getState().signInWithGoogle();
    expect(useAuth.getState().hasUsername).toBe(false);
    expect(useAuth.getState().justRestored).toBe(false);
  });

  it('stays false for a plain link, and a new attempt resets a stale true', async () => {
    useAuth.setState({ justRestored: true });
    providers.linkOrSignIn.mockResolvedValueOnce('linked');
    rpc.getMyProfile.mockResolvedValueOnce(profile('martins'));
    await useAuth.getState().signInWithApple();
    expect(useAuth.getState().justRestored).toBe(false);
  });
});

describe('identities survive auth-event snapshots', () => {
  it('SIGNED_IN with identities → USER_UPDATED without identities: isLinked stays true', async () => {
    await useAuth.getState().bootstrap();
    const handler = supabase.state.handler!;
    expect(handler).toBeTypeOf('function');

    handler('SIGNED_IN', sessionOf(supabase.appleUser));
    await flush();
    expect(useAuth.getState().isLinked).toBe(true);
    const linked = useAuth.getState().identities;

    // Snapshot for the same user, no `identities` at all (TOKEN_REFRESHED / USER_UPDATED shape).
    handler('USER_UPDATED', sessionOf({ id: 'apple-user', is_anonymous: false }));
    expect(useAuth.getState().isLinked).toBe(true);          // synchronously: no downgrade from a snapshot
    expect(useAuth.getState().identities).toBe(linked);      // memoized: same reference
    await flush();                                           // getUser() confirms
    expect(useAuth.getState().isLinked).toBe(true);
    expect(useAuth.getState().identities).toBe(linked);

    // Same with an explicitly empty array in the snapshot.
    handler('TOKEN_REFRESHED', sessionOf({ id: 'apple-user', is_anonymous: false, identities: [] }));
    await flush();
    expect(useAuth.getState().isLinked).toBe(true);
    expect(useAuth.getState().identities).toBe(linked);
  });

  it('refreshProfile after set_username keeps the linked state (getUser is authoritative)', async () => {
    useAuth.getState().setSession(sessionOf(supabase.appleUser));
    rpc.getMyProfile.mockResolvedValueOnce(profile('test1'));
    await useAuth.getState().refreshProfile();
    expect(useAuth.getState().hasUsername).toBe(true);
    expect(useAuth.getState().isLinked).toBe(true);
    expect(useAuth.getState().identities).toHaveLength(1);
  });

  it('only getUser() may downgrade: identities [] for the same user → isLinked false', async () => {
    useAuth.getState().setSession(sessionOf(supabase.appleUser));
    expect(useAuth.getState().isLinked).toBe(true);
    supabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'apple-user', is_anonymous: false, identities: [] } as unknown as User }, error: null });
    await useAuth.getState().syncUser();
    expect(useAuth.getState().isLinked).toBe(false);
    expect(useAuth.getState().identities).toEqual([]);
  });

  it('a failed / stale getUser() answer never touches the store', async () => {
    useAuth.getState().setSession(sessionOf(supabase.appleUser));
    supabase.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('offline') });
    await useAuth.getState().syncUser();
    expect(useAuth.getState().isLinked).toBe(true);
    // answer for a different user than the current session
    supabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'someone-else', is_anonymous: true, identities: [] } as unknown as User }, error: null });
    await useAuth.getState().syncUser();
    expect(useAuth.getState().isLinked).toBe(true);
  });

  it('a snapshot for a DIFFERENT user replaces the identities', () => {
    useAuth.getState().setSession(sessionOf(supabase.appleUser));
    useAuth.getState().setSession(sessionOf({ id: 'anon-2', is_anonymous: true, identities: [] }));
    expect(useAuth.getState().isLinked).toBe(false);
    expect(useAuth.getState().isAnonymous).toBe(true);
  });

  it('a snapshot that ADDS a provider for the same user is taken', () => {
    useAuth.getState().setSession(sessionOf(supabase.appleUser));
    const both = ids(supabase.appleIdentity as Partial<UserIdentity>, { provider: 'google', identity_id: 'ident-2', id: 'sub-2', identity_data: { email: 'a@gmail.com' } });
    useAuth.getState().setSession(sessionOf({ id: 'apple-user', is_anonymous: false, identities: both }));
    expect(useAuth.getState().identities).toHaveLength(2);
  });

  it('sameIdentities ignores order and reference', () => {
    const a = ids({ provider: 'apple', identity_id: '1' }, { provider: 'google', identity_id: '2' });
    const b = ids({ provider: 'google', identity_id: '2' }, { provider: 'apple', identity_id: '1' });
    expect(sameIdentities(a, b)).toBe(true);
    expect(sameIdentities(a, ids({ provider: 'apple', identity_id: '1' }))).toBe(false);
  });
});

describe('linkOutcome', () => {
  const snap = (p: Partial<AccountSnapshot>): AccountSnapshot => ({ userId: 'u', username: null, providers: [], ...p });
  const anonNamed = snap({ userId: 'anon', username: 'test1' });
  const appleNamed = snap({ userId: 'apple-user', username: 'test1', providers: ['apple'] });

  it('unchanged / plain link / plain restore', () => {
    expect(linkOutcome('apple', 'unchanged', anonNamed, anonNamed)).toEqual({ kind: 'unchanged' });
    expect(linkOutcome('apple', 'linked', snap({ userId: 'anon' }), snap({ userId: 'apple-user', providers: ['apple'] }))).toEqual({ kind: 'linked' });
    expect(linkOutcome('google', 'restored', snap({ userId: 'anon' }), snap({ userId: 'g', username: 'hshs', providers: ['google'] }))).toEqual({ kind: 'restored' });
  });

  it('switched: a named user lands on a different named account (old one still reachable via its provider)', () => {
    expect(linkOutcome('google', 'restored', appleNamed, snap({ userId: 'g', username: 'hshs', providers: ['google'] })))
      .toEqual({ kind: 'switched', username: 'hshs', oldUsername: 'test1', oldProviders: ['apple'] });
    // anonymous previous account: gone
    expect(linkOutcome('google', 'restored', anonNamed, snap({ userId: 'g', username: 'hshs', providers: ['google'] })))
      .toEqual({ kind: 'switched', username: 'hshs', oldUsername: 'test1', oldProviders: [] });
  });

  it('restored account without a username is a plain restore even for a named user', () => {
    expect(linkOutcome('google', 'restored', appleNamed, snap({ userId: 'g', providers: ['google'] }))).toEqual({ kind: 'restored' });
  });

  it('merged_from_linked: a linked account moved onto a new provider account', () => {
    expect(linkOutcome('google', 'linked', appleNamed, snap({ userId: 'g', username: 'test1', providers: ['google'] })))
      .toEqual({ kind: 'merged_from_linked', provider: 'google', oldProviders: ['apple'] });
  });

  it('accountSnapshot reads the store shape', () => {
    expect(accountSnapshot({
      session: sessionOf({ id: 'apple-user' }), profile: profile('test1'), hasUsername: true,
      identities: ids({ provider: 'apple' }, { provider: 'email' }),
    })).toEqual({ userId: 'apple-user', username: 'test1', providers: ['apple'] });
    expect(accountSnapshot({ session: null, profile: profile('player_abcdef'), hasUsername: false, identities: [] }))
      .toEqual({ userId: null, username: null, providers: [] });
  });
});

describe('bootstrap without a connection', () => {
  const offline = { data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' } };
  beforeEach(() => { vi.useFakeTimers(); supabase.auth.signInAnonymously.mockReset(); useAuth.setState({ ready: false }); });
  afterEach(() => { vi.useRealTimers(); });

  it('a session that cannot be refreshed is never replaced by a new anonymous account, and is retried', async () => {
    supabase.auth.getSession.mockResolvedValueOnce(offline);
    await useAuth.getState().bootstrap();
    expect(useAuth.getState().ready).toBe(true);
    expect(useAuth.getState().session).toBeNull();
    expect(supabase.auth.signInAnonymously).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS + 10); // back online: the default mock has the session
    expect(useAuth.getState().session?.user.id).toBe('apple-user');
    expect(supabase.auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('first launch offline: the anonymous account is created once the connection is back', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    supabase.auth.signInAnonymously
      .mockResolvedValueOnce({ data: { session: null }, error: { message: 'Failed to fetch' } })
      .mockResolvedValueOnce({ data: { session: sessionOf({ id: 'anon-1' }) }, error: null });
    await useAuth.getState().bootstrap();
    expect(useAuth.getState().session).toBeNull();
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS + 10);
    expect(useAuth.getState().session?.user.id).toBe('anon-1');
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS * 3);
    expect(supabase.auth.signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it('the app opens after the cap while the token refresh is still retrying', async () => {
    let done!: (v: unknown) => void;
    supabase.auth.getSession.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const p = useAuth.getState().bootstrap();
    await vi.advanceTimersByTimeAsync(BOOTSTRAP_CAP_MS - 100);
    expect(useAuth.getState().ready).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(useAuth.getState().ready).toBe(true);
    done({ data: { session: sessionOf(supabase.appleUser) }, error: null });
    await p;
    expect(useAuth.getState().session?.user.id).toBe('apple-user');
  });

  it('Apple sign-in while the anonymous sign-up is still in flight waits for it (its late answer would replace the Apple session)', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    let answer!: (v: unknown) => void;
    supabase.auth.signInAnonymously.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const boot = useAuth.getState().bootstrap();
    await vi.advanceTimersByTimeAsync(BOOTSTRAP_CAP_MS + 100);
    expect(useAuth.getState().ready).toBe(true); // the app is open, the player taps Apple
    providers.linkOrSignIn.mockImplementationOnce(async () => {
      supabase.auth.getSession.mockResolvedValue({ data: { session: sessionOf(supabase.appleUser) }, error: null });
      return 'linked';
    });
    const link = useAuth.getState().signInWithApple();
    await vi.advanceTimersByTimeAsync(1000);
    expect(providers.linkOrSignIn).not.toHaveBeenCalled();
    answer({ data: { session: sessionOf({ id: 'anon-1' }) }, error: null });
    await boot; await link;
    expect(useAuth.getState().session?.user.id).toBe('apple-user');
  });

  it('no anonymous account is created while the Apple sheet is open; a cancel resumes the retries', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    supabase.auth.signInAnonymously.mockResolvedValue({ data: { session: null }, error: { message: 'Failed to fetch' } });
    await useAuth.getState().bootstrap();
    expect(supabase.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    let cancel!: (e: Error) => void;
    providers.linkOrSignIn.mockReturnValueOnce(new Promise((_, rej) => { cancel = rej; }));
    const link = useAuth.getState().signInWithApple().catch(() => 'cancelled');
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS * 4);
    expect(supabase.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    supabase.auth.signInAnonymously.mockResolvedValue({ data: { session: sessionOf({ id: 'anon-1' }) }, error: null });
    cancel(new Error('cancelled'));
    expect(await link).toBe('cancelled');
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS + 10);
    expect(useAuth.getState().session?.user.id).toBe('anon-1');
  });

  it('hasNoAccount: a session that could not be refreshed is still an account', async () => {
    supabase.auth.getSession.mockResolvedValueOnce(offline);
    expect(await hasNoAccount()).toBe(false);
    supabase.auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    expect(await hasNoAccount()).toBe(true);
  });

  it('a profile that could not be loaded at launch is loaded once the connection is back', async () => {
    rpc.getMyProfile.mockRejectedValueOnce(new Error('network')).mockResolvedValue(profile('martins'));
    await useAuth.getState().bootstrap();
    expect(useAuth.getState().hasUsername).toBe(false);
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS + 10);
    expect(useAuth.getState().hasUsername).toBe(true);
  });

  it("a failed profile load keeps the same user's name, never the previous user's", async () => {
    useAuth.getState().setSession(sessionOf(supabase.appleUser));
    useAuth.setState({ profile: profile('martins'), hasUsername: true });
    rpc.getMyProfile.mockRejectedValue(new Error('network'));
    await useAuth.getState().refreshProfile();
    expect(useAuth.getState().hasUsername).toBe(true);
    useAuth.getState().setSession(sessionOf({ id: 'other' }));
    await useAuth.getState().refreshProfile();
    expect(useAuth.getState().hasUsername).toBe(false);
    expect(useAuth.getState().profile).toBeNull();
    useAuth.setState({ session: null });
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS + 10);
  });
});
