/**
 * Profile / settings (screen 09): identity, level bar, album link, stats, settings (incl. dark mode).
 * v0.4.9: stats are two tiles + "Rekordi brīvajā spēlē · no 10 000" (the best 10-round
 * free-play total per category; replaced "Labākā sērija"). v0.4.8 C-3: new "Atsauksmes"
 * section (report a problem / suggest an idea) and the "Krati, lai ziņotu" switch.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Linking, Switch, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView } from 'react-native';
import { SvgXml } from 'react-native-svg';
import versionJson from '../../src/version.json';
import { deleteMe, getDailyReminder, setDailyReminder, setUsername as saveUsernameRpc, updateProfile, RpcError } from '../../src/api/rpc';
import type { Lang } from '../../src/api/types';
import { describeIdentities, formatAccount } from '../../src/auth/providers';
import { hasNoAccount, isAutoUsername, useAuth } from '../../src/auth/store';
import { isConfigured } from '../../src/env';
import { clearAll, getDailyStreak, getHintTokens, getPrefs, getStickers, setOnboarded, setPrefs } from '../../src/game/storage';
import { useLevel } from '../../src/game/useLevel';
import { STICKERS, countOwned } from '../../src/game/stickers';
import { openFeedback } from '../../src/feedback/feedback';
import { pushPermission, registerPushIfPossible, type PushPermission } from '../../src/notifications/usePush';
import { APP_STORE_REVIEW_URL } from '../../src/game/appReview';
import { showAdPrivacyOptions, useAds } from '../../src/monetization/adsConsent';
import { useShakePref } from '../../src/feedback/useShakeToReport';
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

// The legal site is GitHub Pages (docs/14). These used `env.UNIVERSAL_LINK_HOST`, which
// pointed at a domain that was never owned and, since 0.4.9, is empty ("https:///privacy").
const SITE = 'https://mortukans.github.io/uzmini-cenu';
const CONTACT_EMAIL = 'mortukans@gmail.com';
const USERNAME_RE = /^[a-z0-9_]{3,16}$/;
/** Records card order (design 09): Dzīvokļi · Mājas · Auto · Visi. */
const BUG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="8" width="10" height="12" rx="5"/><path d="M9 8a3 3 0 0 1 6 0M12 12v8M7 13H3M21 13h-4M7 17l-3 2M17 17l3 2M7.5 9.5 5 7M16.5 9.5 19 7"/></svg>';
const BULB_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2V16h5v-.1c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';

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
  const [dailyStreak, setDailyStreak] = useState(0);
  const [tokens, setTokens] = useState(0);
  const [reminder, setReminder] = useState(true);
  const [pushState, setPushState] = useState<PushPermission>('unavailable');
  const reminderTouched = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const lv = useLevel();
  const [stickerCount, setStickerCount] = useState(0);
  const shakeOn = useShakePref((s) => s.enabled);
  const setShakeOn = useShakePref((s) => s.set);

  useEffect(() => { setUsername(hasUsername ? profile?.username ?? '' : ''); }, [profile?.username, hasUsername]);

  useFocusEffect(useCallback(() => {
    screenView('profile'); track('profile_view');
    void getPrefs().then((p) => { setHaptics(p.haptics); setHapticsEnabled(p.haptics); setShakeOn(p.shakeToReport); });
    void getDailyStreak().then((s) => setDailyStreak(s?.days ?? 0));
    void getHintTokens().then(setTokens);
    // A retired sticker (e.g. 'inferno', removed with streak mode) is not counted.
    void getStickers().then((b) => setStickerCount(countOwned(b)));
  }, [setShakeOn]));

  const changeLang = async (l: Lang) => {
    void haptic.step(); setLangState(l); await setLang(l); await setPrefs({ lang: l });
    track('setting_changed', { key: 'lang', value: l });
    if (isConfigured) { try { await updateProfile({ lang: l }); } catch { /* offline */ } }
  };
  const toggleHaptics = async (v: boolean) => {
    setHaptics(v); setHapticsEnabled(v); await setPrefs({ haptics: v });
    track('setting_changed', { key: 'haptics', value: v });
  };
  const toggleShake = async (v: boolean) => {
    setShakeOn(v); await setPrefs({ shakeToReport: v });
    track('setting_changed', { key: 'shake_to_report', value: v });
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
          if (deleting) return;
          setDeleting(true);
          // Wipe the phone ONLY after the server deleted the account. If that fails
          // (offline, server error), say so and keep everything: the player can retry.
          try { if (isConfigured) await deleteMe(); }
          catch (e) {
            const code = e instanceof RpcError ? e.code : '';
            // No account at all = nothing on the server to delete. Otherwise the same error only
            // means the token could not be refreshed just now: the account is still there.
            if (code !== 'sign_in_required' || !(await hasNoAccount())) {
              setDeleting(false);
              track('account_delete_failed', { code: String(code).slice(0, 40) });
              Alert.alert(tr('profile.delete_failed_title'), tr('profile.delete_failed_body'), [{ text: tr('common.ok') }]);
              return;
            }
          }
          await clearAll(); analyticsReset(); track('account_deleted'); await signOut(); router.replace('/onboarding');
        } },
      ]) },
    ]);
  };

  const adPrivacy = useAds((st) => st.privacyOptionsRequired);

  // Daily reminder: the server flag AND the iOS permission. The switch is on only when a reminder
  // can really arrive. Turning it on asks for the permission; if iOS has it blocked, offer Settings.
  useEffect(() => {
    const read = () => { void pushPermission().then(setPushState); };
    read();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') read(); });
    return () => sub.remove();
  }, []);
  const reminderOn = reminder && (pushState === 'granted' || pushState === 'unavailable');
  useEffect(() => {
    if (!isConfigured) return;
    let alive = true;
    reminderTouched.current = false;
    // A slow answer must not undo a tap made meanwhile.
    getDailyReminder().then((v) => { if (alive && !reminderTouched.current) setReminder(v !== false); }).catch(() => undefined);
    return () => { alive = false; };
  }, [profile?.id]);
  const toggleReminder = async (v: boolean) => {
    reminderTouched.current = true;
    const before = reminder;
    void haptic.step(); setReminder(v); track('setting_changed', { key: 'daily_reminder', value: v });
    try { if (isConfigured) await setDailyReminder(v); }
    catch { setReminder(before); Alert.alert(tr('common.error')); return; }
    if (v) {
      await registerPushIfPossible({ prompt: true });
      const perm = await pushPermission();
      setPushState(perm);
      // Only when iOS really blocks them: a failed token request (no connection) is retried later.
      if (perm === 'denied') Alert.alert(tr('profile.reminder_off_title'), tr('profile.reminder_off_body'), [
        { text: tr('common.cancel'), style: 'cancel' },
        { text: tr('profile.open_settings'), onPress: () => { void Linking.openSettings(); } },
      ]);
    }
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
              <TText variant="bodyBold" color={t.ink}>{tr('profile.level')} {lv.level} · {lv.title}</TText>
              <TText variant="label" color={t.mute} style={{ fontFamily: t.fonts.mono500 }}>{lv.intoLevel} / {lv.levelSpan} XP</TText>
            </View>
            <View style={{ height: 12, backgroundColor: t.soft, borderWidth: 2, borderColor: t.line, borderRadius: 7 }}>
              <View style={{ width: `${Math.round(lv.pct * 100)}%`, height: '100%', backgroundColor: t.accent.blue, borderRadius: 4 }} />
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

        {/* Stats (design 09): two tiles (free-play records card removed by owner 2026-12-10) */}
        <Section title={tr('profile.stats')} />
        <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 12, marginTop: 8 }}>
          {[{ n: dailyStreak, label: tr('profile.daily_streak') }, { n: tokens, label: tr('profile.hint_tokens') }].map((tile) => (
            <View key={tile.label} style={{ flex: 1 }}>
              <StickerCard stretch fill={t.paper} shadow="md" radius="card" outline={t.line} pad={14} style={{ minHeight: 96 }}>
                <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 30 }}>{tile.n}</TText>
                <TText variant="body" color={t.ink} style={{ marginTop: 4 }}>{tile.label}</TText>
              </StickerCard>
            </View>
          ))}
        </View>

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
          <Row label={tr('profile.theme', { defaultValue: 'Izskats' })}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['light', 'dark', 'system'] as ThemeSetting[]).map((s) => (
                <StickerButton key={s} fill={themeSetting === s ? t.accent.blue : t.soft} outline={t.line} radius="pill" shadow="sm" press="step" onPress={() => changeTheme(s)} pad={0} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
                  <TText variant="label" color={themeSetting === s ? t.accent.onBlue : t.ink} style={{ fontFamily: t.fonts.text700 }}>{tr(`profile.theme_${s}`, { defaultValue: s === 'light' ? 'Gaišs' : s === 'dark' ? 'Tumšs' : 'Auto' })}</TText>
                </StickerButton>
              ))}
            </View>
          </Row>
          <Row label={tr('profile.daily_reminder')}>
            <Switch value={reminderOn} onValueChange={(v) => { void toggleReminder(v); }} trackColor={{ true: t.score.good.fill, false: t.soft }} thumbColor="#FFFFFF" />
          </Row>
          <Row label={tr('profile.haptics')}>
            <Switch value={haptics} onValueChange={(v) => { void toggleHaptics(v); }} trackColor={{ true: t.score.good.fill, false: t.soft }} thumbColor="#FFFFFF" />
          </Row>
          <Row label={tr('settings.feedback.shake')}>
            <Switch value={shakeOn} onValueChange={(v) => { void toggleShake(v); }} trackColor={{ true: t.score.good.fill, false: t.soft }} thumbColor="#FFFFFF" />
          </Row>
          <Row label={tr('profile.replay_onboarding')} onPress={() => { void replayOnboarding(); }} />
        </Card>

        {/* Feedback (v0.4.8 C-3) — between Settings and Legal */}
        <Section title={tr('settings.feedback.section')} />
        <Card>
          {([
            { kind: 'bug' as const, svg: BUG_SVG, fill: '#FF4D5E', title: tr('settings.feedback.bug'), sub: tr('settings.feedback.bugSub') },
            { kind: 'idea' as const, svg: BULB_SVG, fill: '#FFD534', title: tr('settings.feedback.idea'), sub: tr('settings.feedback.ideaSub') },
          ]).map((r) => (
            <StickerButton key={r.kind} fill="transparent" outline={null} radius="card" shadow="sm" press="key" pad={0}
              onPress={() => { track('feedback_row_tap', { kind: r.kind }); openFeedback(r.kind); }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: r.fill, borderWidth: 2.5, borderColor: '#17132E', alignItems: 'center', justifyContent: 'center' }}>
                  <SvgXml xml={r.svg} width={24} height={24} color="#17132E" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <TText variant="bodyBold" color={t.ink}>{r.title}</TText>
                  <TText variant="label" color={t.mute} numberOfLines={1}>{r.sub}</TText>
                </View>
                <TText variant="h3" color={t.mute}>›</TText>
              </View>
            </StickerButton>
          ))}
        </Card>

        {/* Legal */}
        <Section title={tr('profile.legal')} />
        <Card>
          <Row label={tr('profile.rate_app')} onPress={() => { track('rate_app_tap'); void Linking.openURL(APP_STORE_REVIEW_URL); }} />
          <Row label={tr('profile.privacy')} onPress={() => { void Linking.openURL(`${SITE}/privacy.html`); }} />
          <Row label={tr('profile.terms')} onPress={() => { void Linking.openURL(`${SITE}/terms.html`); }} />
          <Row label={tr('profile.takedown')} onPress={() => { void Linking.openURL(`mailto:${CONTACT_EMAIL}`); }} />
          {adPrivacy && <Row label={tr('profile.ad_privacy')} onPress={() => { void showAdPrivacyOptions(); }} />}
          <Row label={tr('profile.delete_account')} onPress={deleteAccount} danger />
        </Card>

        <TText variant="label" color={t.mute} style={{ textAlign: 'center', marginTop: 20, opacity: 0.6 }}>v{versionJson.version}</TText>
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
