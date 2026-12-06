/**
 * Short UI sounds (reel tick, lever clunk, stamp thud, receipt print, unlock).
 * Default ON (owner's choice), gated by one switch, mirrored to prefs. The audio
 * asset files are wired in the core-loop milestone (expo-audio); until then every
 * call is a safe no-op so nothing breaks and the API is stable.
 */
let enabled = true;
export const setSoundEnabled = (v: boolean) => { enabled = v; };
export const soundEnabled = () => enabled;

export type SoundName = 'press' | 'tick' | 'lever' | 'stamp' | 'receipt' | 'unlock';

export async function playSound(_name: SoundName): Promise<void> {
  if (!enabled) return;
  // TODO(core-loop): load assets/audio/*.m4a once added and play via expo-audio.
}
