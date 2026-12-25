/** linkOrSignIn on a weak connection: the progress is never left behind in the old account. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getSession: vi.fn(), signInWithIdToken: vi.fn(), getUser: vi.fn() }));
const rpcCall = vi.hoisted(() => vi.fn());
const migrateLocalUser = vi.hoisted(() => vi.fn(async () => {}));
const from = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-apple-authentication', () => ({
  signInAsync: vi.fn(async () => ({ identityToken: 'id-token' })), isAvailableAsync: vi.fn(async () => true),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
vi.mock('@react-native-google-signin/google-signin', () => ({ GoogleSignin: {}, isErrorWithCode: () => false, statusCodes: {} }));
vi.mock('../api/supabase', () => ({ supabase: { auth, rpc: rpcCall, from } }));
vi.mock('../env', () => ({ isConfigured: true, env: {} }));
vi.mock('../game/storage', () => ({ migrateLocalUser }));
vi.mock('../i18n', () => ({ currentLang: () => 'lv' }));

import { getMyProfile } from '../api/rpc';
import { linkOrSignIn } from './providers';

const lost = { data: null, error: { message: 'TypeError: Network request failed' } };
const code = (message: string) => ({ data: null, error: { message } });
const calls = (fn: string) => rpcCall.mock.calls.filter((c) => c[0] === fn).length;
let prepare: unknown[]; let claim: unknown[];

beforeEach(() => {
  vi.useFakeTimers();
  prepare = [{ data: 'merge-token', error: null }]; claim = [{ data: { merged: true }, error: null }];
  rpcCall.mockReset().mockImplementation(async (fn: string) => (fn === 'prepare_merge' ? prepare.shift() : claim.shift()));
  auth.getSession.mockReset().mockResolvedValue({ data: { session: { user: { id: 'anon' } } }, error: null });
  auth.signInWithIdToken.mockReset().mockResolvedValue({ data: { user: { id: 'apple' } }, error: null });
  auth.getUser.mockReset().mockResolvedValue({ data: { user: null }, error: null });
  migrateLocalUser.mockClear();
});
afterEach(() => { vi.useRealTimers(); });

const link = async () => {
  const p = linkOrSignIn('apple').then((r) => r as string, (e: Error) => `error:${e.message}`);
  await vi.advanceTimersByTimeAsync(20_000);
  return p;
};

describe('linkOrSignIn on a weak connection', () => {
  it('links normally', async () => { expect(await link()).toBe('linked'); });

  it('stops before the sign-in when the current session cannot be refreshed', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'offline' } });
    expect(await link()).toBe('error:network');
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('stops before the sign-in when the merge could not be prepared', async () => {
    prepare = [lost];
    expect(await link()).toBe('error:network');
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('a lost claim_merge is sent again', async () => {
    claim = [lost, lost, { data: { merged: true }, error: null }];
    expect(await link()).toBe('linked');
    expect(migrateLocalUser).toHaveBeenCalledWith('anon', 'apple');
  });

  it('claim_merge arrived but its answer was lost: the repeat says merge_expired, the link is done', async () => {
    claim = [lost, code('merge_expired')];
    expect(await link()).toBe('linked');
    expect(migrateLocalUser).toHaveBeenCalledWith('anon', 'apple');
  });

  it('a real refusal is not repeated', async () => {
    claim = [code('merge_expired')];
    expect(await link()).toBe('error:merge_expired');
    expect(calls('claim_merge')).toBe(1);
  });
});

describe('getMyProfile', () => {
  it('no connection is an error, not "no profile"', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthRetryableFetchError' } });
    await expect(getMyProfile()).rejects.toThrow('network');
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthSessionMissingError' } });
    await expect(getMyProfile()).resolves.toBeNull();
  });
});
