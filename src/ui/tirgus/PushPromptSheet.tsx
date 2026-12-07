/**
 * PushPromptSheet (E-05) — the "notify me about the daily" pre-prompt, in the app's
 * own Tirgus style instead of a translucent iOS alert. Shown once after the first
 * daily (app/daily/result.tsx). A white paper card slides up from the bottom with a
 * bell sticker that bounces in; "Jā" leads to the single system permission prompt,
 * "Vēlāk" (or a tap on the scrim) dismisses. Must be rendered inside a Tirgus theme.
 */
import { useEffect } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SvgXml } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { TText } from './TText';
import { StickerButton } from './StickerButton';
import { useT } from './ThemeProvider';

const BELL = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 4.5 1.5 5.5 2.2 6.3.4.4.1 1.2-.5 1.2H4.3c-.6 0-.9-.8-.5-1.2C4.5 14.5 6 13.5 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';

interface Props {
  visible: boolean;
  onYes: () => void;
  onLater: () => void;
}

export function PushPromptSheet({ visible, onYes, onLater }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const sheet = useSharedValue(1); // 1 = below the screen, 0 = in place
  const scrim = useSharedValue(0);
  const bell = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    sheet.value = 1; scrim.value = 0; bell.value = 0;
    scrim.value = withTiming(1, { duration: 180 });
    sheet.value = withSpring(0, t.motion.spring.sheet);
    bell.value = withDelay(140, withSpring(1, { damping: 7, stiffness: 240, mass: 0.9 }));
  }, [visible]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: sheet.value * 420 }] }));
  const bellStyle = useAnimatedStyle(() => ({ transform: [{ scale: bell.value }, { rotate: '-6deg' }] }));

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onLater}>
      {/* scrim: ink @45% (not the browser/iOS dim), tap = Vēlāk */}
      <Pressable style={{ flex: 1, justifyContent: 'flex-end' }} onPress={onLater}>
        <Animated.View style={[{ ...StyleSheetAbsoluteFill, backgroundColor: 'rgba(23,19,46,0.45)' }, scrimStyle]} pointerEvents="none" />
        <Animated.View style={[{ paddingHorizontal: 16, paddingBottom: 28 }, sheetStyle]}>
          {/* the card — swallow taps so a tap on it doesn't dismiss */}
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: t.paper, borderWidth: 3, borderColor: t.line, borderRadius: 24,
              paddingHorizontal: 20, paddingTop: 36, paddingBottom: 18, alignItems: 'center',
              // hard offset shadow, no blur
              shadowColor: '#17132E', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 1, shadowRadius: 0, elevation: 8,
            }}
          >
            {/* bell sticker overlapping the top edge */}
            <Animated.View
              style={[{
                position: 'absolute', top: -28, width: 56, height: 56, borderRadius: 28,
                backgroundColor: t.accent.yellow, borderWidth: 3, borderColor: t.line,
                alignItems: 'center', justifyContent: 'center',
              }, bellStyle]}
            >
              <SvgXml xml={BELL} width={28} height={28} color={t.accent.inkOnAccent} />
            </Animated.View>

            <TText variant="display" color={t.ink} style={{ fontSize: 22, textAlign: 'center' }}>{tr('push.ask_title')}</TText>
            <TText variant="body" color={t.mute} style={{ fontSize: 15, textAlign: 'center', marginTop: 8 }}>{tr('push.ask_body')}</TText>

            <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 20 }}>
              <StickerButton fill={t.paper} outline={t.line} radius="button" shadow="md" press="step" onPress={onLater} style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="title" color={t.ink} style={{ fontSize: 16 }}>{tr('push.ask_later')}</TText>
              </StickerButton>
              <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={onYes} style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                {/* ink text on blue, per spec */}
                <TText variant="title" color={t.accent.inkOnAccent} style={{ fontSize: 16, fontFamily: t.fonts.display }}>{tr('push.ask_yes')}</TText>
              </StickerButton>
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const StyleSheetAbsoluteFill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
