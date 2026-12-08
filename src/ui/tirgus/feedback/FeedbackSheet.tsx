/**
 * Feedback sheet (v0.4.8 C-3, designs 18 / 18b / 18c): "Ziņot par problēmu" /
 * "Ieteikt ideju". Mounted once in app/_layout; opened from Profile →
 * Atsauksmes or by shaking the phone (src/feedback/useShakeToReport).
 *
 * Bottom sheet 58pt from the top, radius 28, grabber, scrim rgba(23,19,46,.45).
 * Swipe down or ✕ closes it; with text typed it asks "Atmest?" first.
 * Problem tab: area chips, text, one screenshot (≤ 1 MB JPEG), device-info
 * switch (on, shows exactly what is sent) and, silently, the current screen +
 * last 20 analytics events. Both tabs: "Atbildēt man e-pastā" (off; shown only
 * when the account has an email — the server attaches it, never the client).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { TirgusThemeProvider, useT } from '../ThemeProvider';
import { TText } from '../TText';
import { StickerCard } from '../StickerCard';
import { StickerButton } from '../StickerButton';
import { Lottie } from '../Lottie';
import { BirkaMascot } from '../art';
import { useReduceMotion } from '../motion';
import { useAuth } from '../../../auth/store';
import { isConfigured } from '../../../env';
import { RpcError, submitFeedback } from '../../../api/rpc';
import type { FeedbackKind } from '../../../api/types';
import { currentScreen, recentEvents, track } from '../../../analytics';
import { AREAS, MAX_TEXT, deviceLine, textProblem, useFeedbackSheet } from '../../../feedback/feedback';
import { deviceInfo, pickScreenshot, uploadScreenshot } from '../../../feedback/device';

const BIRKA_HAPPY = require('../../../../assets/lottie/birka-happy.json');
const SCRIM = 'rgba(23,19,46,0.45)';
const INK = '#17132E';

type ErrorKey = 'tooShort' | 'error' | 'rateLimited' | null;

function SentState({ kind, ticket, onDone }: { kind: FeedbackKind; ticket: string; onDone: () => void }) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const pop = useSharedValue(reduce ? 1 : 0);
  const bob = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    pop.value = withSpring(1, { damping: 9, stiffness: 160 });
    bob.value = withRepeat(withSequence(withTiming(-5, { duration: 700, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.sin) })), -1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }, { translateY: bob.value }] }));
  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }}>
      <View style={{ alignItems: 'center', paddingTop: 70, paddingHorizontal: 12, gap: 12 }}>
        <Animated.View style={style}>
          <Lottie source={BIRKA_HAPPY} autoPlay loop={false} style={{ width: 120, height: 140 }} fallback={<BirkaMascot size={120} />} />
        </Animated.View>
        <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 24, textAlign: 'center' }}>{tr(kind === 'bug' ? 'feedback.sent.bugTitle' : 'feedback.sent.ideaTitle')}</TText>
        <TText variant="body" color={t.mute} style={{ textAlign: 'center', lineHeight: 22 }}>{tr(kind === 'bug' ? 'feedback.sent.bugBody' : 'feedback.sent.ideaBody')}</TText>
        <StickerCard fill={t.soft} outline={t.line} radius="pill" shadow="sm" pad={0} style={{ paddingHorizontal: 14, paddingVertical: 6, marginTop: 4 }}>
          <TText color={t.ink} style={{ fontFamily: t.fonts.mono700, fontSize: 13 }}>{tr('feedback.sent.ticket', { id: ticket })}</TText>
        </StickerCard>
      </View>
      <StickerButton fill={t.paper} outline={t.line} radius="button" shadow="md" press="submit" onPress={onDone} style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}>
        <TText color={t.ink} style={{ fontFamily: t.fonts.display, fontSize: 17 }}>{tr('feedback.done')}</TText>
      </StickerButton>
    </View>
  );
}

function Sheet() {
  const t = useT();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const { visible, kind: openedKind, screenshotUri: openedShot, hide } = useFeedbackSheet();
  const uid = useAuth((a) => a.session?.user.id ?? null);
  const email = useAuth((a) => a.session?.user.email ?? null);

  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [area, setArea] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [shot, setShot] = useState<string | null>(null);
  const [deviceOn, setDeviceOn] = useState(true);
  const [reply, setReply] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ErrorKey>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const info = useMemo(() => deviceInfo(), []);

  // Fresh form each time the sheet opens (shake may pre-attach a screenshot).
  useEffect(() => {
    if (!visible) return;
    setKind(openedKind); setArea(null); setText(''); setShot(openedShot); setDeviceOn(true);
    setReply(false); setSending(false); setError(null); setTicket(null);
    track('feedback_open', { kind: openedKind, screen: currentScreen() ?? 'unknown', prefilled_shot: Boolean(openedShot) });
  }, [visible, openedKind, openedShot]);

  const textRef = useRef(text);
  textRef.current = text;
  const sentRef = useRef(false);
  sentRef.current = ticket != null;

  const close = () => {
    if (!sentRef.current && textRef.current.trim().length > 0) {
      Alert.alert(tr('feedback.discard'), tr('feedback.discardBody'), [
        { text: tr('common.cancel'), style: 'cancel' },
        { text: tr('feedback.discardConfirm'), style: 'destructive', onPress: hide },
      ]);
      return;
    }
    hide();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  // Swipe down on the header/grabber closes (through the same discard check).
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (_e, g) => { if (g.dy > 110 || g.vy > 1.2) closeRef.current(); },
  }), []);

  const switchKind = (k: FeedbackKind) => { if (k === kind) return; setKind(k); setArea(null); setError(null); };

  const addShot = async () => {
    try { const uri = await pickScreenshot(); if (uri) setShot(uri); } catch { setError('error'); }
  };

  const send = async () => {
    if (sending) return;
    if (textProblem(text)) { setError('tooShort'); return; }
    if (!uid || !isConfigured) { setError('error'); return; }
    setSending(true); setError(null);
    try {
      const bug = kind === 'bug';
      const screenshotPath = bug && shot ? await uploadScreenshot(uid, shot) : null;
      const r = await submitFeedback({
        kind, area, text: text.trim(), screenshotPath,
        device: bug && deviceOn ? { version: info.version, build: info.build ?? '', os: `${info.os} ${info.osVersion ?? ''}`.trim(), model: info.model ?? '', lang: info.lang } : null,
        screen: bug ? currentScreen() : null,
        events: bug ? recentEvents() : null,
        reply: Boolean(email) && reply,
      });
      track('feedback_sent', { kind, area: area ?? 'none', has_screenshot: Boolean(screenshotPath), reply });
      setTicket(r.ticket);
    } catch (e) {
      const code = e instanceof RpcError ? e.code : '';
      setError(code === 'rate_limited' ? 'rateLimited' : code === 'too_short' ? 'tooShort' : 'error');
      track('feedback_failed', { kind, code: code || 'network' });
    } finally {
      setSending(false);
    }
  };

  const bug = kind === 'bug';
  const errColor = t.mode === 'dark' ? t.score.bad.textDark : t.score.bad.textLight;
  // A render helper, not a component: a component declared here would remount every render.
  const label = (text: string) => (
    <TText variant="label" color={t.ink} style={{ letterSpacing: 1.5, fontFamily: t.fonts.text700, marginTop: 18, marginBottom: 10 }}>{text.toUpperCase()}</TText>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: SCRIM }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, marginTop: 58 }}>
          <View style={{ flex: 1, backgroundColor: t.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 2.5, borderBottomWidth: 0, borderColor: t.line, overflow: 'hidden' }}>
            {/* grabber + header (drag area) */}
            <View {...pan.panHandlers} style={{ paddingTop: 10, paddingHorizontal: 20 }}>
              <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: t.mute, opacity: 0.35 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
                <TText color={t.ink} numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, fontFamily: t.fonts.display, fontSize: 24 }}>
                  {tr(bug ? 'settings.feedback.bug' : 'settings.feedback.idea')}
                </TText>
                <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={tr('common.close')} style={{ paddingLeft: 12 }}>
                  <TText color={t.ink} style={{ fontSize: 26 }}>✕</TText>
                </Pressable>
              </View>
            </View>

            {ticket ? (
              <View style={{ flex: 1, paddingHorizontal: 20, paddingBottom: 16 + insets.bottom }}>
                <SentState kind={kind} ticket={ticket} onDone={hide} />
              </View>
            ) : (
              <>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
                  {/* tabs */}
                  <View style={{ flexDirection: 'row', backgroundColor: t.paper, borderWidth: 2.5, borderColor: t.line, borderRadius: 18, padding: 4, marginTop: 16 }}>
                    {(['bug', 'idea'] as FeedbackKind[]).map((k) => {
                      const on = kind === k;
                      return (
                        <Pressable key={k} onPress={() => switchKind(k)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                          style={{ flex: 1, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : 'transparent' }}>
                          <TText color={on ? t.accent.yellow : t.ink} style={{ fontFamily: t.fonts.text700, fontSize: 15 }}>{tr(`feedback.tab.${k}`)}</TText>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* area chips: one, optional (tap again to clear) */}
                  {label(tr(bug ? 'feedback.bug.where' : 'feedback.idea.about'))}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {AREAS[kind].map((a) => {
                      const on = area === a;
                      return (
                        <Pressable key={a} onPress={() => setArea(on ? null : a)} accessibilityRole="button" accessibilityState={{ selected: on }}
                          style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 2.5, borderColor: t.line, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : 'transparent' }}>
                          <TText color={on ? t.accent.yellow : t.ink} style={{ fontFamily: t.fonts.text700, fontSize: 14 }}>{tr(`feedback.area.${a}`)}</TText>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* text */}
                  {label(tr(bug ? 'feedback.bug.what' : 'feedback.idea.what'))}
                  <View style={{ backgroundColor: t.soft, borderWidth: 2.5, borderColor: t.line, borderRadius: 16, minHeight: 132, padding: 14 }}>
                    <TextInput
                      value={text}
                      onChangeText={(v) => { setText(v); if (error === 'tooShort' && !textProblem(v)) setError(null); }}
                      placeholder={tr(bug ? 'feedback.bug.placeholder' : 'feedback.idea.placeholder')}
                      placeholderTextColor={t.mute}
                      multiline
                      maxLength={MAX_TEXT}
                      textAlignVertical="top"
                      style={{ minHeight: 84, color: t.ink, fontFamily: t.fonts.text500, fontSize: 16, lineHeight: 22, padding: 0 }}
                      accessibilityLabel={tr(bug ? 'feedback.bug.what' : 'feedback.idea.what')}
                    />
                    <TText color={t.mute} style={{ alignSelf: 'flex-end', fontFamily: t.fonts.mono500, fontSize: 12, marginTop: 6 }}>{text.length} / {MAX_TEXT}</TText>
                  </View>
                  {error === 'tooShort' ? <TText variant="label" color={errColor} style={{ marginTop: 6 }}>{tr('feedback.tooShort')}</TText> : null}

                  {bug ? (
                    <>
                      {/* screenshot: one image, ≤ 1 MB JPEG */}
                      <View style={{ flexDirection: 'row', gap: 12, marginTop: 16, alignItems: 'stretch' }}>
                        {shot ? (
                          <View style={{ width: 66, height: 66, borderRadius: 14, borderWidth: 2.5, borderColor: t.line, overflow: 'hidden', backgroundColor: t.soft }}>
                            <Image source={{ uri: shot }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                            <Pressable onPress={() => setShot(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('feedback.removeScreenshot')}
                              style={{ position: 'absolute', top: 3, right: 3, width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center' }}>
                              <TText color={INK} style={{ fontSize: 12, fontFamily: t.fonts.text700 }}>✕</TText>
                            </Pressable>
                          </View>
                        ) : null}
                        <Pressable onPress={() => { void addShot(); }} accessibilityRole="button"
                          style={{ flex: 1, minHeight: 66, borderRadius: 16, borderWidth: 2.5, borderStyle: 'dashed', borderColor: t.line, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
                          <TText color={t.ink} style={{ fontSize: 22 }}>+</TText>
                          <TText color={t.ink} style={{ fontFamily: t.fonts.text700, fontSize: 15 }}>{tr('feedback.screenshot')}</TText>
                        </Pressable>
                      </View>
                      {/* device info (shows exactly what is sent) */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 }}>
                        <Switch value={deviceOn} onValueChange={setDeviceOn} trackColor={{ true: t.score.good.fill, false: t.soft }} thumbColor="#FFFFFF" accessibilityLabel={tr('feedback.deviceInfo')} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <TText color={t.ink} style={{ fontFamily: t.fonts.text700, fontSize: 15 }}>{tr('feedback.deviceInfo')}</TText>
                          <TText color={t.mute} numberOfLines={2} style={{ fontFamily: t.fonts.mono500, fontSize: 12, marginTop: 2, opacity: deviceOn ? 1 : 0.5 }}>{deviceLine(info)}</TText>
                        </View>
                      </View>
                    </>
                  ) : null}

                  {email ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 }}>
                      <Switch value={reply} onValueChange={setReply} trackColor={{ true: t.score.good.fill, false: t.soft }} thumbColor="#FFFFFF" accessibilityLabel={tr('feedback.reply')} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <TText color={t.ink} style={{ fontFamily: t.fonts.text700, fontSize: 15 }}>{tr('feedback.reply')}</TText>
                        <TText color={t.mute} style={{ fontSize: 13, marginTop: 2 }}>{tr('feedback.replySub')}</TText>
                      </View>
                    </View>
                  ) : null}
                </ScrollView>

                {/* send */}
                <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 + insets.bottom }}>
                  {error === 'error' || error === 'rateLimited' ? (
                    <TText variant="label" color={errColor} style={{ textAlign: 'center', marginBottom: 8 }}>{tr(error === 'rateLimited' ? 'feedback.rateLimited' : 'feedback.error')}</TText>
                  ) : null}
                  <StickerButton fill={t.accent.blue} outline={t.line} radius="button" shadow="md" press="submit" disabled={sending} onPress={() => { void send(); }}
                    style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}>
                    {sending ? <ActivityIndicator color={t.accent.onBlue} /> : (
                      <TText color={t.accent.onBlue} style={{ fontFamily: t.fonts.display, fontSize: 18 }}>{tr('feedback.send')}</TText>
                    )}
                  </StickerButton>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export function FeedbackSheet() {
  return (
    <TirgusThemeProvider>
      <Sheet />
    </TirgusThemeProvider>
  );
}
