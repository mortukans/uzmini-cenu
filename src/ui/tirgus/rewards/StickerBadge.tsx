/** Draws one album sticker from its table row (shape + fill + mark). Ink outline. */
import { View } from 'react-native';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { StallIcon } from '../home/icons';
import { stickerById, type StickerId } from '../../../game/stickers';

export function StickerBadge({ id, size = 72, locked = false }: { id: StickerId; size?: number; locked?: boolean }) {
  const t = useT();
  const def = stickerById(id);
  const radius = def.shape === 'disc' ? size / 2 : def.shape === 'square' ? size * 0.26 : size * 0.18;
  const fill = locked ? 'transparent' : def.fill;
  const markColor = locked ? t.mute : def.markOnDark ? '#FFFFFF' : t.accent.inkOnAccent;
  const h = def.shape === 'tag' ? size * 0.78 : size;
  const rotate = def.shape === 'tag' ? [{ rotate: '-4deg' }] : [];
  return (
    // relative wrapper so a collected sticker can sit on a 3pt hard offset shadow
    <View style={{ width: size, height: h, alignItems: 'center', justifyContent: 'center', opacity: locked ? 0.5 : 1 }}>
      {/* hard shadow (N-4): collected stickers get a solid ink drop, never the locked ones */}
      {!locked ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 3, left: 3, width: size, height: h, borderRadius: radius, backgroundColor: t.line, transform: rotate }} />
      ) : null}
      <View
        style={{
          width: size, height: h,
          borderRadius: radius, backgroundColor: fill, borderWidth: 2.5, borderColor: t.line,
          borderStyle: locked ? 'dashed' : 'solid',
          alignItems: 'center', justifyContent: 'center',
          transform: rotate,
        }}
      >
        {def.shape === 'tag' ? <View style={{ position: 'absolute', top: 6, width: size * 0.12, height: size * 0.12, borderRadius: size * 0.06, backgroundColor: t.bg, borderWidth: 1.5, borderColor: t.line }} /> : null}
        {!locked && def.icon ? (
          <StallIcon category={def.icon} size={size * 0.5} />
        ) : (
          <TText variant="title" color={markColor} style={{ fontFamily: t.fonts.display, fontSize: size * 0.3, marginTop: def.shape === 'tag' ? size * 0.12 : 0 }}>
            {locked ? '?' : def.mark}
          </TText>
        )}
      </View>
    </View>
  );
}
