/**
 * Static Tirgus illustrations (the price-tag logo and the Birka mascot), inlined
 * from the handoff icons/. Used as the still fallback for Lottie on web and when
 * Reduce Motion is on, so those layouts never show an empty slot (F-08).
 */
import { SvgXml } from 'react-native-svg';

const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="160" viewBox="0 0 64 80"><path d="M32 3 L56 22 V70 a7 7 0 0 1-7 7 H15 a7 7 0 0 1-7-7 V22 Z" fill="#FFFFFF" stroke="#17132E" stroke-width="2.4" stroke-linejoin="round"/><circle cx="32" cy="19" r="4" fill="#FFD534" stroke="#17132E" stroke-width="2.4"/><path d="M24.5 40 a7.5 7.5 0 1 1 10.5 6.9 c-2.4 1.1 -3 2.6 -3 5.1" fill="none" stroke="#2F4BFF" stroke-width="5.5" stroke-linecap="round"/><circle cx="32" cy="62.5" r="3.4" fill="#FF3D7F" stroke="#17132E" stroke-width="1.6"/></svg>';

const BIRKA = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="80" viewBox="0 0 64 80"><path d="M32 3 L56 22 V70 a7 7 0 0 1-7 7 H15 a7 7 0 0 1-7-7 V22 Z" fill="#FFD534" stroke="#17132E" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="20" r="4.5" fill="#FFFFFF" stroke="#17132E" stroke-width="3"/><circle cx="24" cy="42" r="4" fill="#17132E"/><circle cx="40" cy="42" r="4" fill="#17132E"/><path d="M25 55 q7 7 14 0" fill="none" stroke="#17132E" stroke-width="3" stroke-linecap="round"/></svg>';

export function LogoMark({ size = 96 }: { size?: number }) {
  return <SvgXml xml={LOGO} width={size * 0.8} height={size} />;
}

export function BirkaMascot({ size = 46 }: { size?: number }) {
  return <SvgXml xml={BIRKA} width={size * 0.8} height={size} />;
}
