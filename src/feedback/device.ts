/**
 * Native side of feedback: device info, screenshot picking/compression,
 * upload, and shake-to-report. Everything degrades gracefully on web.
 */
import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import versionJson from '../version.json';
import { supabase } from '../api/supabase';
import { currentLang } from '../i18n';
import { screenshotPath, type DeviceInfo } from './feedback';

const MAX_BYTES = 1_000_000;

export function deviceInfo(): DeviceInfo {
  return {
    version: versionJson.version,
    build: Application.nativeBuildVersion ?? null,
    os: Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'web',
    osVersion: Platform.OS === 'web' ? null : String(Device.osVersion ?? Platform.Version ?? ''),
    model: Device.modelName ?? null,
    lang: currentLang(),
  };
}

/** Shrink to ≤ 1 MB JPEG: scale the long edge down, then lower the quality until it fits. */
export async function compressScreenshot(uri: string): Promise<string> {
  let width = 1080;
  let quality = 0.7;
  for (let i = 0; i < 5; i++) {
    const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], { compress: quality, format: ImageManipulator.SaveFormat.JPEG });
    const size = await byteSize(out.uri);
    if (size <= MAX_BYTES) return out.uri;
    width = Math.round(width * 0.8);
    quality = Math.max(0.35, quality - 0.1);
  }
  throw new Error('screenshot_too_large');
}

async function byteSize(uri: string): Promise<number> {
  const blob = await (await fetch(uri)).blob();
  return blob.size;
}

/** Photo-library picker (PHPicker on iOS: no permission prompt for a one-off pick). One image. */
export async function pickScreenshot(): Promise<string | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (r.canceled || !r.assets?.[0]) return null;
  return compressScreenshot(r.assets[0].uri);
}

/** Upload a compressed screenshot to the private bucket; returns the object path for submit_feedback. */
export async function uploadScreenshot(uid: string, uri: string): Promise<string> {
  const path = screenshotPath(uid);
  const body = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage.from('feedback').upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

/** Best-effort capture of the current screen for shake-to-report (null on web / failure). */
export async function captureCurrentScreen(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { captureScreen } = require('react-native-view-shot') as { captureScreen: (o: object) => Promise<string> };
    const raw = await captureScreen({ format: 'jpg', quality: 0.8 });
    return await compressScreenshot(raw);
  } catch {
    return null;
  }
}
