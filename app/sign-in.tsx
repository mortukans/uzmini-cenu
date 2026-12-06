/**
 * /sign-in modal: "choose a username" (screen 15; route name kept). Live
 * validation → setUsername RPC → resolveSignIn(true) and close. Below the field,
 * only while NOT linked: "or restore an existing account" + Apple/Google. A
 * linked account shows a "Linked: Apple" note instead. Tirgus styling.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveSignIn } from '../src/auth/apple';
import { describeIdentities, formatAccount } from '../src/auth/providers';
import { isAutoUsername, useAuth } from '../src/auth/store';
import { RpcError, setUsername } from '../src/api/rpc';
import { ProviderButtons, useProvidersAvailable } from '../src/ui/components';
import { TirgusThemeProvider, useT } from '../src/ui/tirgus';
import { TText } from '../src/ui/tirgus/TText';
import { StickerCard } from '../src/ui/tirgus/StickerCard';
import { StickerButton } from '../src/ui/tirgus/StickerButton';

const USERNAME_RE = /^[a-z0-9_]{3,16}$/;
type NameStatus = 'idle' | 'ok' | 'taken' | 'invalid';

function Choose() {
  const t = useT();
  const { t: tr } = useTranslation('social');
  const { t: tc } = useTranslation('common');
  const providers = useProvidersAvailable();
  const { profile, hasUsername, refreshProfile, isLinked, identities } = useAuth();
  const [name, setName] = useState(hasUsername ? profile?.username ?? '' : '');
  const [status, setStatus] = useState<NameStatus>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<TextInput>(null);
  const closed = useRef(false);

  const close = (ok: boolean) => {
    if (closed.current) return;
    closed.current = true;
    resolveSignIn(ok);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  useEffect(() => {
    if (hasUsername && !busy) close(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUsername]);

  const linked = isLinked ? describeIdentities(identities) : null;

  const onChange = (v: string) => {
    const clean = v.toLowerCase().replace(/\s+/g, '');
    setName(clean);
    setError(null);
    if (!clean) return setStatus('idle');
    setStatus(USERNAME_RE.test(clean) && !isAutoUsername(clean) ? 'ok' : 'invalid');
  };

  const save = async () => {
    if (status !== 'ok' || busy) return;
    setBusy(true); setError(null);
    try {
      await setUsername(name);
      await refreshProfile();
      setBusy(false);
      close(true);
    } catch (e) {
      setBusy(false);
      const code = e instanceof RpcError ? e.code : 'unknown';
      if (code === 'username_taken') setStatus('taken');
      else if (code === 'username_invalid') setStatus('invalid');
      else setError(tr(`err.${code}`, { defaultValue: tr('err.unknown') }));
    }
  };

  const bad = status === 'taken' || status === 'invalid';
  const hintColor = bad ? t.score.bad.textLight : status === 'ok' ? t.score.good.textLight : t.mute;
  const hint = status === 'taken' ? tr('signIn.usernameTaken')
    : status === 'invalid' ? tr('signIn.usernameInvalid')
    : status === 'ok' ? tr('signIn.usernameOk')
    : tr('signIn.usernameRules');
  const borderColor = bad ? t.score.bad.fill : status === 'ok' ? t.score.good.fill : t.line;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flex: 1, padding: 20, gap: 14 }}>
        <StickerButton fill={t.paper} radius="pill" shadow="sm" onPress={() => close(hasUsername)} accessibilityLabel={tr('cancel')} pad={0} style={{ alignSelf: 'flex-end', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerButton>

        <TText variant="display" color={t.ink} style={{ fontSize: 30 }}>{tr('signIn.usernameTitle')}</TText>
        <TText variant="body" color={t.ink}>{tr('signIn.usernameBody')}</TText>
        <View style={{ gap: 6 }}>
          {[tr('signIn.bullet1'), tr('signIn.bullet2'), tr('signIn.bullet3')].map((b) => (
            <TText key={b} variant="body" color={t.ink}>• {b}</TText>
          ))}
        </View>

        <View style={{ position: 'relative' }}>
          <View style={{ position: 'absolute', left: 3, top: 3, right: -3, bottom: -3, backgroundColor: t.line, borderRadius: t.radius.button }} />
          <TextInput
            ref={input}
            value={name}
            onChangeText={onChange}
            onSubmitEditing={() => { void save(); }}
            autoCapitalize="none" autoCorrect={false} autoFocus maxLength={16} returnKeyType="done"
            placeholder={tr('signIn.usernamePlaceholder')}
            placeholderTextColor={t.mute}
            accessibilityLabel={tr('signIn.usernameTitle')}
            style={{ position: 'relative', backgroundColor: t.paper, color: t.ink, borderRadius: t.radius.button, padding: 14, fontSize: 18, fontFamily: t.fonts.text500, borderWidth: 2.5, borderColor }}
          />
        </View>
        <TText variant="label" color={hintColor} style={{ fontFamily: t.fonts.text700 }}>{hint}</TText>
        {error ? <TText variant="label" color={t.score.bad.textLight}>{error}</TText> : null}
        <TText variant="label" color={t.mute}>{tr('signIn.privacy')}</TText>

        {linked ? (
          <View style={{ marginTop: 6, gap: 2 }}>
            <TText variant="label" color={t.mute}>{tc('auth.account_linked', { providers: linked.providers.join(', ') })}</TText>
            {linked.accounts.map((a) => (
              <TText key={a.provider} variant="label" color={t.mute} numberOfLines={1}>{formatAccount(a, tc('auth.private_relay'))}</TText>
            ))}
          </View>
        ) : providers.any && (
          <View style={{ gap: 12, marginTop: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, height: 2, backgroundColor: t.line, opacity: 0.2 }} />
              <TText variant="label" color={t.mute}>{tc('auth.restore_divider')}</TText>
              <View style={{ flex: 1, height: 2, backgroundColor: t.line, opacity: 0.2 }} />
            </View>
            <ProviderButtons onDone={({ hasUsername: restoredHasUsername }) => {
              if (restoredHasUsername) close(true); else input.current?.focus();
            }} />
          </View>
        )}

        <View style={{ flex: 1 }} />
        <StickerButton
          disabled={status !== 'ok' || busy}
          fill={status === 'ok' ? t.accent.blue : t.soft}
          outline={t.line} radius="button" shadow="md" press="submit"
          onPress={() => { void save(); }}
          style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}
        >
          {busy ? <ActivityIndicator color={t.accent.onBlue} /> : (
            <TText variant="title" color={status === 'ok' ? t.accent.onBlue : t.mute} style={{ fontFamily: t.fonts.display }}>{tr('signIn.usernameSave')}</TText>
          )}
        </StickerButton>
      </View>
    </SafeAreaView>
  );
}

export default function ChooseUsernameScreen() {
  return (
    <TirgusThemeProvider>
      <Choose />
    </TirgusThemeProvider>
  );
}
