/**
 * Tirgus home illustrations. The stall / flame / coin SVGs from the handoff are
 * inlined as XML strings and rendered with react-native-svg's SvgXml (metro has
 * no .svg transformer). Ink-outlined sticker art; colours are baked in.
 */
import { SvgXml } from 'react-native-svg';
import type { CategoryFilter } from '../../../api/types';

const STALL: Record<string, string> = {
  flats:
    '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="62" viewBox="0 0 52 62"><rect x="4" y="8" width="44" height="52" rx="3" fill="#FFFFFF" stroke="#17132E" stroke-width="2.5"/><g fill="#FFD534" stroke="#17132E" stroke-width="2"><rect x="11" y="15" width="9" height="8"/><rect x="32" y="15" width="9" height="8"/><rect x="11" y="29" width="9" height="8"/><rect x="32" y="29" width="9" height="8"/></g></svg>',
  houses:
    '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="52" viewBox="0 0 60 52"><path d="M6 24 L30 4 L54 24 V48 H6 Z" fill="#FFFFFF" stroke="#17132E" stroke-width="2.5" stroke-linejoin="round"/><rect x="24" y="30" width="12" height="18" fill="#FF3D7F" stroke="#17132E" stroke-width="2"/></svg>',
  cars:
    '<svg xmlns="http://www.w3.org/2000/svg" width="78" height="44" viewBox="0 0 78 44"><path d="M4 32 q2-12 18-14 l10-9 q4-3 9-3 h18 q6 0 10 5 l7 8 q10 2 12 9 v6 H4 z" fill="#FFFFFF" stroke="#17132E" stroke-width="2.5" stroke-linejoin="round"/><circle cx="20" cy="35" r="6" fill="#17132E"/><circle cx="58" cy="35" r="6" fill="#17132E"/></svg>',
  all:
    '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 50 50"><rect x="6" y="6" width="38" height="38" rx="9" fill="#FFFFFF" stroke="#17132E" stroke-width="2.5" transform="rotate(10 25 25)"/><g fill="#17132E"><circle cx="17" cy="17" r="3.5"/><circle cx="25" cy="26" r="3.5"/><circle cx="33" cy="35" r="3.5"/></g></svg>',
};

const FLAME =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 0-4 1-7 2-10z" fill="#FF9F1C" stroke="#17132E" stroke-width="2" stroke-linejoin="round"/></svg>';

const COIN =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#FFD534" stroke="#17132E" stroke-width="2"/><path d="M12 7v10M9 9.5h4.5a1.75 1.75 0 0 1 0 3.5h-3a1.75 1.75 0 0 0 0 3.5H15" fill="none" stroke="#17132E" stroke-width="1.8" stroke-linecap="round"/></svg>';

export function StallIcon({ category, size = 48 }: { category: CategoryFilter; size?: number }) {
  return <SvgXml xml={STALL[category] ?? STALL.all} width={size} height={size * 0.82} />;
}
export function FlameIcon({ size = 18, color }: { size?: number; color?: string }) {
  return <SvgXml xml={color ? FLAME.replace('#FF9F1C', color) : FLAME} width={size} height={size} />;
}
export function CoinIcon({ size = 18 }: { size?: number }) {
  return <SvgXml xml={COIN} width={size} height={size} />;
}
