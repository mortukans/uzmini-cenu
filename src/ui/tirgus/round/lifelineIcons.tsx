/** Lifeline icons (hint / skip / keypad) from the handoff icons/, rendered via SvgXml. */
import { SvgXml } from 'react-native-svg';

const HINT = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>';
const SKIP = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l7 7-7 7M13 5l7 7-7 7"/></svg>';
const KEYPAD = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="4" height="4" rx="1"/><rect x="10" y="4" width="4" height="4" rx="1"/><rect x="16" y="4" width="4" height="4" rx="1"/><rect x="4" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="16" y="10" width="4" height="4" rx="1"/><rect x="10" y="16" width="4" height="4" rx="1"/></svg>';

export function HintIcon({ size = 18, color = '#17132E' }: { size?: number; color?: string }) {
  return <SvgXml xml={HINT} width={size} height={size} color={color} />;
}
export function SkipIcon({ size = 18, color = '#17132E' }: { size?: number; color?: string }) {
  return <SvgXml xml={SKIP} width={size} height={size} color={color} />;
}
export function KeypadIcon({ size = 18, color = '#17132E' }: { size?: number; color?: string }) {
  return <SvgXml xml={KEYPAD} width={size} height={size} color={color} />;
}
