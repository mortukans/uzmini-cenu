/** Profile / settings (screen 09): identity, level bar, album link, stats, settings (incl. dark mode). */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, Linking, Switch, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView } from 'react-native';
import Constants from 'expo-constants';
import { deleteMe, setUsername as saveUsernameRpc, updateProfile, RpcError } from '../../src/api/rpc';
import type { Lang } from '../../src/api/types';
import { describeIdentities, formatAccount } from '../../src/auth/providers';
import { isAutoUsername, useAuth } from '../../src/auth/store';
import { env, isConfigured } from '../../src/env';
import { clearAll, getDailyStreak, getHintTokens, getPrefs, getStickers, getStreakBests, getXp, setOnboarded, setPrefs, type StreakBests } from '../../src/game/storage';
import { levelFromXp, titleForLevel } from '../../src/game/gameConfig';
import { STICKERS } from '../../src/game/stickers';
import { SUPPORTED, currentLang, setLang } from '../../src/i18n';
import { analyticsReset, screenView, track } from '../../src/analytics';
import { haptic, setHapticsEnabled } from '../../src/ui/haptics';
import { ProviderButtons, useProvidersAvailable } from '../../src/ui/components';
import { TirgusThemeProvider, useT } from '../../src/ui/tirgus';
import { useThemeSetting } from '../../src/ui/tirgus/themeStore';
import type { ThemeSetting } from '../../src/ui/tirgus/ThemeProvider';
import { TText } from '../../src/ui/tirgus/TText';
import { StickerCard } from '../../src/ui/tirgus/StickerCard';
import { StickerButton } from '../../src/ui/tirgus/StickerButton';

const TAKEDOWN_EMAIL = `takedown@${env.UNIVERSAL_LINK_HOST}`;
const USERNAME_RE = /^[a-z0-9_]{3,16}$/;
const TITLE_LV: Record<string, string> = { spectator: 'Skatītājs', haggler: 'Kaulētājs', marketWolf: 'Tirgus vilks', oracle: 'Cenu orākuls' };

function Profile() {
  const t = useT();
  const { t: tr } = useTranslation();
  const { profile, hasUsername, refreshProfile, signOut, identities, isLinked } = useAuth();
  const providers = useProvidersAvailable();
  const themeSetting = useThemeSetting((s) => s.setting);
  const setThemeSetting = useThemeSetting((s) => s.setSetting);
  const [lang, setLangState] = useState<Lang>(currentLang());
  const [haptics, setHaptics] = useState(true);
  const [username, setUsername] = useState(profile?.username ?? '');
  const [editing, setEditing] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [bests, setBests] = useState<StreakBests>({});
  const [dailyStreak, setDailyStreak] = useState(0);
  const [tokens, setTokens] = useState(0);
  const [xp, setXp] = useState(0);
  const [stickerCount, setStickerCount] = useState(0);

  useEffect(() => { setUsername(hasUsername ? profile?.username ?? '' : ''); }, [profile?.username, hasUsername]);

  useFocusEffect(useCallback(() => {
    screenView('profile'); track('profile_view');
    void getPrefs().then((p) => { setHaptics(p.haptics); setHapticsEnabled(p.haptics); });
    void getStreakBests().then(setBests);
    void getDailyStreak().then((s) => setDailyStreak(s?.days ?? 0));
    void getHintTokens().then(setTokens);
    void getXp().then(setXp);
    void getStickers().then((b) => setStickerCount(Object.keys(b).length));
  }, []));

  const lv = levelFromXp(xp);

  const changeLang = async (l: Lang) => {
    void haptic.step(); setLangState(l); await setLang(l); await setPrefs({ lang: l });
    track('setting_changed', { key: 'lang', value: l });
    if (isConfigured) { try { await updateProfile({ lang: l }); } catch { /* offline */ } }
  };
  const toggleHaptics = async (v: boolean) => {
    setHaptics(v); setHapticsEnabled(v); await setPrefs({ haptics: v });
    track('setting_changed', { key: 'haptics', value: v });
  };
  const changeTheme = (s: ThemeSetting) => { void haptic.step(); setThemeSetting(s); track('setting_changed', { key: 'theme', value: s }); };

  const saveUsername = async () => {
    const name = username.trim().toLowerCase();
    if (!USERNAME_RE.test(name) || isAutoUsername(name)) { setNameError(tr('profile.username_invalid')); return; }
    setSaving(true); setNameError(null);
    try { await saveUsernameRpc(name); await refreshProfile(); track('username_changed'); setEditing(false); }
    catch (e) {
      const code = e instanceof RpcError ? e.code : '';
      setNameError(code === 'username_taken' ? tr('profile.username_taken') : code === 'username_invalid' ? tr('profile.username_invalid') : tr('common.error'));
    } finally { setSaving(false); }
  };

  const confirmSignOut = () => Alert.alert(tr('auth.sign_out_title'), tr('auth.sign_out_body'), [
    { text: tr('common.cancel'), style: 'cancel' },
    { text: tr('auth.sign_out'), style: 'destructive', onPress: async () => { track('sign_out'); await signOut(); } },
  ]);
  const replayOnboarding = async () => { await setOnboarded(false); router.replace('/onboarding'); };
  const deleteAccount = () => {
    track('account_delete_start');
    Alert.alert(tr('profile.delete_title'), tr('profile.delete_body'), [
      { text: tr('common.cancel'), style: 'cancel' },
      { text: tr('profile.delete_confirm'), style: 'destructive', onPress: () => Alert.alert(tr('profile.delete_title2'), tr('profile.delete_body2'), [
        { text: tr('common.cancel'), style: 'cancel' },
        { text: tr('profile.delete_confirm2'), style: 'destructive', onPress: async () => {
          try { if (isConfigured) await deleteMe(); } catch { /* proceed with local wipe */ }
          await clearAll(); analyticsReset(); track('account_deleted'); await signOut(); router.replace('/onboarding');
        } },
      ]) },
    ]);
  };

  const linked = isLinked ? describeIdentities(identities) : null;

  const Section = ({ title }: { title: string }) => <TText variant="label" color={t.mute} style={{ marginTop: 20, marginBottom: 8, letterSpacing: 1 }}>{title.toUpperCase()}</TText>;
  const Row = ({ label, value, onPress, danger, children }: { label: string; value?: string; onPress?: () => void; danger?: boolean; children?: ReactNode }) => {
    const body = (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, minHeight: 48, gap: 10 }}>
        <TText variant="body" color={danger ? (t.mode === 'dark' ? t.score.bad.textDark : t.score.bad.textLight) : t.ink} style={{ flex: 1 }}>{label}</TText>
        {value != null ? <TText variant="bodyBold" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{value}</TText> : null}
        {children}
        {onPress && value == null && !children ? <TText variant="h3" color={t.mute}>›</TText> : null}
      </View>
    );
    return onPress ? <StickerButton fill="transparent" outline={null} radius="card" shadow="sm" press="key" onPress={onPress} pad={0}>{body}</StickerButton> : body;
  };
  const Card = ({ children }: { children: ReactNode }) => <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={4} style={{ marginTop: 8 }}>{children}</StickerCard>;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <TText variant="display" color={t.ink} style={{ fontSize: 30, marginBottom: 4 }}>{tr('tabs.profile')}</TText>

        {/* Identity + level bar */}
        <Card>
          {!hasUsername ? (
            <View style={{ padding: 12, gap: 12 }}>
              <TText variant="body" color={t.ink}>{tr('profile.no_username_card')}</TText>
              <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" onPress={() => router.push('/sign-in')} style={{ height: 50, alignItems: 'center', justifyContent: 'center' }}>
                <TText variant="title" color={t.accent.onBlue} style={{ fontFamily: t.fonts.display }}>{tr('auth.pick_username')}</TText>
              </StickerButton>
            </View>
          ) : editing ? (
            <View style={{ padding: 10, gap: 8 }}>
              <View style={{ position: 'relative' }}>
                <View style={{ position: 'absolute', left: 3, top: 3, right: -3, bottom: -3, backgroundColor: t.line, borderRadius: t.radius.button }} />
                <TextInput value={username} onChangeText={(v) => setUsername(v.toLowerCase().replace(/\s+/g, ''))} autoCapitalize="none" autoCorrect={false} maxLength={16} placeholder={tr('profile.username')} placeholderTextColor={t.mute}
                  style={{ position: 'relative', backgroundColor: t.paper, color: t.ink, borderRadius: t.radius.button, padding: 12, fontSize: 17, fontFamily: t.fonts.text500, borderWidth: 2.5, borderColor: t.line }} accessibilityLabel={tr('profile.username')} />
              </View>
              {nameError ? <TText variant="label" color={t.score.bad.textLight}>{nameError}</TText> : null}
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <StickerButton fill={t.soft} outline={t.line} radius="button" shadow="sm" onPress={() => { setEditing(false); setUsername(profile?.username ?? ''); }} style={{ paddingHorizontal: 16, paddingVertical: 8 }}><TText variant="bodyBold" color={t.ink}>{tr('common.cancel')}</TText></StickerButton>
                <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="sm" press="submit" disabled={saving} onPress={() => { void saveUsername(); }} style={{ paddingHorizontal: 16, paddingVertical: 8 }}><TText variant="bodyBold" color={t.accent.onBlue}>{tr('common.save')}</TText></StickerButton>
              </View>
            </View>
          ) : (
            <StickerButton fill="transparent" outline={null} radius="card" shadow="sm" press="key" onPress={() => setEditing(true)} pad={0}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
                <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.accent.pink, borderWidth: 2.5, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
                  <TText variant="h2" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display }}>{(profile?.username ?? '?').slice(0, 1).toUpperCase()}</TText>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <TText variant="h3" color={t.ink} numberOfLines={1}>{profile?.username ?? tr('profile.username')}</TText>
                  <TText variant="label" color={t.mute}>{tr('profile.edit_username')}</TText>
                </View>
              </View>
            </StickerButton>
          )}
          {/* level bar */}
          <View style={{ paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <TText variant="bodyBold" color={t.ink}>{tr('profile.level')} {lv.level} · {TITLE_LV[titleForLevel(lv.level)] ?? ''}</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{lv.intoLevel} / {lv.levelSpan} XP</TText>
            </View>
            <View style={{ height: 12, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 7 }}>
              <View style={{ width: `${Math.round((lv.intoLevel / lv.levelSpan) * 100)}%`, height: '100%', backgroundColor: t.accent.blue, borderRadius: 4 }} />
            </View>
            <StickerButton fill={t.soft} outline={t.line} radius="button" shadow="sm" press="key" onPress={() => router.push('/album')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, marginTop: 4 }}>
              <TText variant="bodyBold" color={t.ink}>{tr('profile.album')}</TText>
              <TText variant="bodyBold" color={t.accent.pinkDeep}>{stickerCount} / {STICKERS.length} →</TText>
            </StickerButton>
          </View>
        </Card>

        {/* Account */}
        {(isLinked || providers.any) && (
          <>
            <Section title={tr('auth.account')} />
            <Card>
              {linked ? (
                <>
                  <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 2 }}>
                    <TText variant="body" color={t.ink}>{tr('auth.account_linked', { providers: linked.providers.join(', ') })}</TText>
                    {linked.accounts.map((a) => <TText key={a.provider} variant="label" color={t.mute} numberOfLines={1}>{formatAccount(a, tr('auth.private_relay'))}</TText>)}
                  </View>
                  <Row label={tr('auth.sign_out')} onPress={confirmSignOut} />
                </>
              ) : (
                <View style={{ padding: 12, gap: 12 }}>
                  <TText variant="label" color={t.mute}>{tr('auth.account_not_linked')}</TText>
                  <ProviderButtons />
                </View>
              )}
            </Card>
          </>
        )}

        {/* Stats */}
        <Section title={tr('profile.stats')} />
        <Card>
          <Row label={tr('profile.daily_streak')} value={String(dailyStreak)} />
          <Row label={tr('profile.hint_tokens')} value={String(tokens)} />
          {(['flats', 'houses', 'cars', 'all'] as const).map((c) => (
            <Row key={c} label={tr('profile.best_streak_in', { category: tr(`category.${c}`) })} value={String(bests[c] ?? 0)} />
          ))}
        </Card>

        {/* Settings */}
        <Section title={tr('profile.settings')} />
        <Card>
          <Row label={tr('profile.language')}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {SUPPORTED.map((l) => (
                <StickerButton key={l} fill={lang === l ? t.accent.blue : t.soft} outline={t.line} radius="pill" shadow="sm" press="step" onPress={() => { void changeLang(l); }} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
                  <TText variant="label" color={lang === l ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.text700 }}>{l.toUpperCase()}</TText>
                </StickerButton>
              ))}
            </View>
          </Row>
          <Row label={tr('profile.theme', { defaultValue: 'Tumšais režīms' })}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['light', 'dark', 'system'] as ThemeSetting[]).map((s) => (
                <StickerButton key={s} fill={themeSetting === s ? t.accent.blue : t.soft} outline={t.line} radius="pill" shadow="sm" press="step" onPress={() => changeTheme(s)} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
                  <TText variant="label" color={themeSetting === s ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.text700 }}>{tr(`profile.theme_${s}`, { defaultValue: s === 'light' ? 'Gaišs' : s === 'dark' ? 'Tumšs' : 'Auto' })}</TText>
                </StickerButton>
              ))}
            </View>
          </Row>
          <Row label={tr('profile.haptics')}>
            <Switch value={haptics} onValueChange={(v) => { void toggleHaptics(v); }} trackColor={{ true: t.score.good.fill, false: t.soft }} thumbColor="#FFFFFF" />
          </Row>
          <Row label={tr('profile.replay_onboarding')} onPress={() => { void replayOnboarding(); }} />
        </Card>

        {/* Legal */}
        <Section title={tr('profile.legal')} />
        <Card>
          <Row label={tr('profile.privacy')} onPress={() => { void Linking.openURL(`https://${env.UNIVERSAL_LINK_HOST}/privacy`); }} />
          <Row label={tr('profile.terms')} onPress={() => { void Linking.openURL(`https://${env.UNIVERSAL_LINK_HOST}/terms`); }} />
          <Row label={tr('profile.takedown')} onPress={() => { void Linking.openURL(`mailto:${TAKEDOWN_EMAIL}`); }} />
          <Row label={tr('profile.delete_account')} onPress={deleteAccount} danger />
        </Card>

        <TText variant="label" color={t.mute} style={{ textAlign: 'center', marginTop: 20, opacity: 0.6 }}>v{Constants.expoConfig?.version ?? 'dev'}</TText>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function ProfileScreen() {
  return (
    <TirgusThemeProvider>
      <Profile />
    </TirgusThemeProvider>
  );
}
