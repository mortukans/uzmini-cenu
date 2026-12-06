/**
 * /r/CODE — universal-link entry (https://uzminicenu.lv/r/KTRP, uzminicenu://r/KTRP).
 * Username gate → joinRoom(code) → replace with /room/CODE. Errors show inline with a home button.
 * Depends on: src/auth/{apple,store}, src/api/rpc.joinRoom, i18n social.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { joinRoom, RpcError } from '../../src/api/rpc';
import { useRequireSignIn } from '../../src/auth/apple';
import { useAuth } from '../../src/auth/store';
import { go } from '../../src/notifications/linking';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';

function RoomLink() {
  const th = useT();
  const { t } = useTranslation('social');
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const code = (raw ?? '').toUpperCase();
  const ready = useAuth((s) => s.ready);
  const requireSignIn = useRequireSignIn();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || !code) return;
    let cancelled = false;
    (async () => {
      if (!(await requireSignIn())) {
        if (!cancelled) router.replace('/');
        return;
      }
      try {
        await joinRoom(code);
        if (!cancelled) go(`/room/${code}`, true);
      } catch (e) {
        const c = e instanceof RpcError ? e.code : 'unknown';
        // Already a member (e.g. reopening the link) → just open the room.
        if (c === 'room_already_started' || c === 'room_full' || c === 'room_not_found') {
          if (!cancelled) setError(t(`room.err.${c}`));
        } else if (!cancelled) go(`/room/${code}`, true);
      }
    })();
    return () => { cancelled = true; };
  }, [ready, code, requireSignIn, t]);

  return (
    <View style={{ flex: 1, backgroundColor: th.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
      {error ? (
        <>
          <TText variant="h2" color={th.ink} style={{ textAlign: 'center' }}>{error}</TText>
          <StickerButton fill={th.accent.blue} outline={th.line} radius="button" shadow="md" press="submit" onPress={() => router.replace('/')} style={{ paddingHorizontal: 28, paddingVertical: 12 }}>
            <TText variant="title" color={th.accent.onBlue} style={{ fontFamily: th.fonts.display }}>{t('home')}</TText>
          </StickerButton>
        </>
      ) : (
        <>
          <ActivityIndicator color={th.ink} />
          <TText variant="body" color={th.mute}>{t('room.joining', { code })}</TText>
        </>
      )}
    </View>
  );
}

export default function RoomLinkScreen() {
  return (
    <TirgusThemeProvider>
      <RoomLink />
    </TirgusThemeProvider>
  );
}
