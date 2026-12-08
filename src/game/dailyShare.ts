/**
 * Daily share text (docs/02 §3.3), shared by the receipt and Home's "Dalīties"
 * (v0.4.9 state B). The server builds `share_text` on submit_daily; when it is
 * absent (anonymous / offline / older record) the client builds the same three
 * lines. No web link until a domain is owned (WEB_LINKS_ENABLED).
 */
import { Share } from 'react-native';
import { env } from '../env';
import { WEB_LINKS_ENABLED, stripWebLink } from '../notifications/linking';
import { track } from '../analytics';
import { haptic } from '../ui/haptics';

type Lang = 'lv' | 'ru' | 'en';

/** Exact three-line share text (docs/02 §3.3). */
export function buildShareText(number: number, total: number, grid: string, lang: Lang, streakDays: number, host = env.UNIVERSAL_LINK_HOST): string {
  const fmt = (n: number) => (lang === 'en' ? n.toLocaleString('en-US') : n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
  const streak = streakDays >= 2 ? ` · 🔥${streakDays}` : '';
  const link = host && host.trim() ? `\n${host}/d/${number}` : ''; // no web link until a domain is owned
  return `Uzmini Cenu #${number} · ${fmt(total)} / ${fmt(5000)}${streak}\n${grid}${link}`;
}

/** The text to share for a finished daily: the server's, de-linked while there is no domain, else built locally. */
export function dailyShareText(d: { number: number; total: number; grid: string; shareText?: string | null }, lang: Lang, streakDays: number): string {
  if (d.shareText != null) return WEB_LINKS_ENABLED ? d.shareText : stripWebLink(d.shareText);
  return buildShareText(d.number, d.total, d.grid, lang, streakDays);
}

/** Open the system share sheet with the daily text. `source` tags the analytics event. */
export async function shareDaily(text: string, source: 'receipt' | 'home'): Promise<void> {
  track('daily_share_tap', { method: 'sheet', source });
  void haptic.submit();
  try {
    const r = await Share.share({ message: text });
    if (r.action === Share.sharedAction) track('daily_share_complete', { activity: r.activityType ?? 'unknown', source });
  } catch { /* cancelled */ }
}
