#!/usr/bin/env node
/**
 * Replace the 6.7" App Store screenshots for a version with the composed PNGs.
 *   node tools/asc/screenshots.mjs 0.4.9 tools/screenshots/out
 *
 * Deletes the existing APP_IPHONE_67 screenshots (ASC copies the previous
 * version's into a new one) and uploads 01..06 in order via the reserve →
 * PUT → commit flow. Images must be 1290x2796 (6.7"). Uses the ASC API key.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { asc, APP_ID } from './client.mjs';

const ver = process.argv[2];
const dir = process.argv[3] ?? 'tools/screenshots/out';
const DISPLAY = 'APP_IPHONE_67';
const FILES = ['01-home.png', '02-round.png', '03-reveal.png', '04-daily.png', '05-cars.png', '06-leaderboard.png'];
if (!ver) throw new Error('usage: screenshots.mjs <ver> [dir]');

const v = await asc('GET', `/apps/${APP_ID}/appStoreVersions?filter[versionString]=${ver}&filter[platform]=IOS&limit=1`);
if (!v.data[0]) throw new Error(`no version ${ver}`);
const locs = await asc('GET', `/appStoreVersions/${v.data[0].id}/appStoreVersionLocalizations`);
const loc = locs.data.find((l) => l.attributes.locale === 'en-US') ?? locs.data[0];

const sets = await asc('GET', `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets`);
let set = sets.data.find((s) => s.attributes.screenshotDisplayType === DISPLAY);
if (!set) {
  set = (await asc('POST', '/appScreenshotSets', { data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: DISPLAY }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: loc.id } } } } })).data;
  console.log('created', DISPLAY, 'set');
}

const old = await asc('GET', `/appScreenshotSets/${set.id}/appScreenshots`);
for (const s of old.data) { await asc('DELETE', `/appScreenshots/${s.id}`); console.log('deleted old', s.attributes.fileName ?? s.id); }

const ids = [];
for (const name of FILES) {
  const bytes = readFileSync(path.resolve(dir, name));
  const create = await asc('POST', '/appScreenshots', { data: { type: 'appScreenshots', attributes: { fileName: name, fileSize: bytes.length }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } } } });
  const sid = create.data.id;
  for (const op of create.data.attributes.uploadOperations) {
    const headers = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]));
    const chunk = bytes.subarray(op.offset, op.offset + op.length);
    const put = await fetch(op.url, { method: op.method, headers, body: chunk });
    if (!put.ok) throw new Error(`upload ${name} chunk → ${put.status} ${await put.text()}`);
  }
  const md5 = createHash('md5').update(bytes).digest('hex');
  await asc('PATCH', `/appScreenshots/${sid}`, { data: { type: 'appScreenshots', id: sid, attributes: { uploaded: true, sourceFileChecksum: md5 } } });
  console.log('uploaded', name, `(${bytes.length} B)`);
  ids.push(sid);
}

await asc('PATCH', `/appScreenshotSets/${set.id}/relationships/appScreenshots`, { data: ids.map((id) => ({ type: 'appScreenshots', id })) });
console.log(`ordered ${ids.length} screenshots in ${DISPLAY}`);
