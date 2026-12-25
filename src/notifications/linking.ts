/**
 * Deep-link helpers: `uzminicenu://` scheme and https universal links
 * (`https://uzminicenu.lv/r/CODE`, `/d/NUMBER`). Expo Router maps both to the
 * file routes app/r/[code].tsx and app/d/[number].tsx automatically; this
 * module only builds/parses URLs and maps push payloads to routes.
 */
import * as Linking from 'expo-linking';
import { router, type Href } from 'expo-router';
import { env } from '../env';
import type { PushData } from '../api/types';

export const SCHEME = 'uzminicenu';
const HOST = (env.UNIVERSAL_LINK_HOST ?? '').trim();
/** Web (https) links only exist once a domain is configured. Empty host ⇒ off. */
export const WEB_LINKS_ENABLED = HOST.length > 0;
export const WEB_BASE = WEB_LINKS_ENABLED ? `https://${HOST}` : '';

export const roomLink = (code: string) => (WEB_LINKS_ENABLED ? `${WEB_BASE}/r/${code.toUpperCase()}` : '');
export const dailyLink = (n: number | string) => (WEB_LINKS_ENABLED ? `${WEB_BASE}/d/${n}` : '');
/** Invite link carrying the inviter's username so the opener can add them back. '' when web links are off. */
export const inviteLink = (username?: string | null) =>
  WEB_LINKS_ENABLED && username ? `${WEB_BASE}/u/${encodeURIComponent(username)}` : '';
export const duelSchemeUrl = (id: string) => `${SCHEME}://duel/${id}`;

/**
 * Strip a configured-host (or bare uzminicenu.lv) web link from text, plus any
 * now-dangling trailing separator/whitespace. Used to sanitise server-built
 * share text while no domain is owned.
 */
export function stripWebLink(s: string | null | undefined): string {
  if (!s) return '';
  const hostPart = HOST ? `|${HOST.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` : '';
  const re = new RegExp(`(https?://)?(www\\.)?(uzminicenu\\.lv${hostPart})(/\\S*)?`, 'gi');
  return s.replace(re, '').replace(/[ \t·|\-–—]+(?=\n|$)/g, '').replace(/\n{2,}/g, '\n').replace(/\s+$/g, '');
}

/** Superset of PushData: the send-push function also emits duel_result/duel_async/room_invite/daily (docs/06). */
type LoosePush = { type?: PushData['type'] | string; duelId?: string; code?: string; url?: string };

/** Push `data` → in-app route. Accepts the docs/06 aliases too (duel_result, daily, room_invite). */
export function routeForPush(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as LoosePush;
  switch (d.type) {
    case 'duel_invite':
    case 'duel_accepted':
    case 'duel_finished':
    case 'duel_result':
    case 'duel_async':
    case 'duel_declined':
    case 'duel_expired':
      return d.duelId ? `/duel/${d.duelId}` : null;
    case 'room_invite':
      return d.code ? `/room/${d.code}` : null;
    case 'daily_ready':
    case 'daily':
      return '/(tabs)'; // v0.4.9: the Diena tab is gone — the daily card lives on Home (state A)
    case 'friend_request':
      return '/(tabs)/friends';
    default:
      return d.url ? routeForUrl(d.url) : null;
  }
}

/** `uzminicenu://duel/x`, `https://uzminicenu.lv/r/KTRP` → in-app path or null. */
export function routeForUrl(url: string): string | null {
  try {
    const { path } = Linking.parse(url);
    if (!path) return null;
    const p = '/' + path.replace(/^\/+/, '');
    if (/^\/(duel|room|r|d)\/[^/]+$/.test(p)) return p;
    return null;
  } catch {
    return null;
  }
}

/**
 * Open a tapped notification. A tab (daily, friends) goes BACK to the existing tabs:
 * pushing them on top of an open round or yesterday's receipt modal showed a second
 * copy of the app inside that sheet.
 */
export function openPushPath(path: string) {
  if (path.startsWith('/(tabs)')) router.dismissTo(path as Href);
  else go(path);
}

/** Navigate by string path (typed routes are generated at build; keep call sites untyped). */
export const go = (path: string, replace = false) =>
  replace ? router.replace(path as Href) : router.push(path as Href);
