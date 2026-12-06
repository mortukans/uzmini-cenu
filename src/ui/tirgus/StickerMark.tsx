/** The three score-band sticker marks (✓ / – / ✕ discs) from the handoff icons/. */
import { SvgXml } from 'react-native-svg';

const SVG: Record<'good' | 'ok' | 'bad', string> = {
  good: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="#00B67A" stroke="#17132E" stroke-width="2.5"/><path d="M8.5 14.5l3.5 3.5 7-8" fill="none" stroke="#17132E" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ok: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="#FF9F1C" stroke="#17132E" stroke-width="2.5"/><path d="M8.5 14h11" stroke="#17132E" stroke-width="2.8" stroke-linecap="round"/></svg>',
  bad: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="#FF4D5E" stroke="#17132E" stroke-width="2.5"/><path d="M9.5 9.5l9 9M18.5 9.5l-9 9" stroke="#17132E" stroke-width="2.8" stroke-linecap="round"/></svg>',
};

const CELL_BAND: Record<string, 'good' | 'ok' | 'bad'> = { '🟩': 'good', '🟨': 'ok', '🟥': 'bad' };

export function StickerMark({ band, size = 26 }: { band: 'good' | 'ok' | 'bad'; size?: number }) {
  return <SvgXml xml={SVG[band]} width={size} height={size} />;
}

/** Render a grid string ("🟩🟨🟥…") as a row of sticker marks. */
export const bandForCell = (cell: string): 'good' | 'ok' | 'bad' => CELL_BAND[cell] ?? 'bad';
