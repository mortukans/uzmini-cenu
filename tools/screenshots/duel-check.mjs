/**
 * Duel regression check: a full 5-round duel as the CHALLENGER in the web build with
 * Realtime BLOCKED (every push event missed), the opponent scripted over the same RPCs.
 * The screen must still load, open every round, reveal (with the listing link) and end on
 * the result screen with tappable rows — via the polling fallback (0.4.9 device test:
 * the duel hung at its start when the private channel never subscribed).
 *
 *   APP_URL=http://localhost:8081 node tools/screenshots/duel-check.mjs [outDir]
 *
 * Uses two throwaway anonymous accounts on production and deletes both at the end.
 */
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const out = process.argv[2] ?? path.resolve(import.meta.dirname, 'duel-check');
const BASE = process.env.APP_URL ?? 'http://localhost:8081';
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const { chromium } = await import('playwright');
const { createClient } = await import('@supabase/supabase-js');
const readEnv = (f) => Object.fromEntries(fs.readFileSync(path.join(root, f), 'utf8').split(/\r?\n/)
  .filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const env = { ...readEnv('.env'), ...readEnv('.env.local') };
const URL_ = env.EXPO_PUBLIC_SUPABASE_URL, KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const ok = (c, m) => { log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };

const B = createClient(URL_, KEY, { auth: { persistSession: false } });
const bId = must(await B.auth.signInAnonymously(), 'B sign-in').user.id;
must(await B.rpc('set_username', { p_username: `nrtb_${bId.slice(0, 5).replace(/-/g, '')}` }), 'B username');

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'lv-LV', timezoneId: 'Europe/Riga' });
const page = await ctx.newPage();
let wsBlocked = 0;
await page.routeWebSocket(/realtime/, () => { wsBlocked++; }); // never connects to the server: no Realtime at all
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); log('!! pageerror', e.message); });
let n = 0;
const shot = async (name) => { await page.screenshot({ path: path.join(out, `${String(++n).padStart(2, '0')}-${name}.png`) }); };
const lever = () => page.getByRole('button', { name: /Velc sviru/ }).first();
const waitFor = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return Date.now() - t; await sleep(250); } return -1; };

let A = null, duelId = null;
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Izlaist', exact: true }).waitFor({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Izlaist', exact: true }).click();
  await page.getByRole('button', { name: /SPĒLĒT/ }).first().waitFor({ timeout: 30_000 });
  const token = await page.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('sb-') && k.endsWith('-auth-token')) return JSON.parse(localStorage.getItem(k)).access_token; } return null; });
  A = createClient(URL_, KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const aId = must(await A.auth.getUser(token), 'A user').user.id;
  must(await A.rpc('set_username', { p_username: `nrta_${aId.slice(0, 5).replace(/-/g, '')}` }), 'A username');
  must(await A.rpc('request_friend', { p_friend: bId }), 'friend req');
  must(await B.rpc('accept_friend', { p_friend: aId }), 'friend accept');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /SPĒLĒT/ }).first().waitFor({ timeout: 60_000 });
  duelId = must(await A.rpc('invite_duel', { p_opponent: bId, p_category: 'all' }), 'invite').duel_id;
  await page.goto(`${BASE}/duel/${duelId}`, { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  await shot('waiting-accept');
  log('realtime websocket attempts blocked so far:', wsBlocked);

  const tokB = must(await B.rpc('accept_duel', { p_duel: duelId }), 'accept');
  const ms = await waitFor(async () => (await lever().count()) > 0, 15_000);
  ok(ms >= 0, `challenger reached round 1 WITHOUT Realtime (${ms} ms after the accept; poll every 4 s)`);
  await shot('round1-no-realtime');

  for (let r = 1; r <= 5; r++) {
    if (r > 1) {
      const ms2 = await waitFor(async () => (await lever().count()) > 0 && (await page.getByText(new RegExp(`^${r}\\. kārta no 5`)).count()) > 0, 20_000);
      ok(ms2 >= 0, `round ${r} opened without Realtime (${ms2} ms)`);
      if (ms2 < 0) { await shot(`stuck-before-round-${r}`); break; }
    }
    must(await B.rpc('submit_guess', { p_token: tokB.find((x) => x.round_no === r).token, p_guess: 40000 + r * 1000, p_time_ms: 2000 }), `B r${r}`);
    await page.getByRole('button', { name: 'Cipari', exact: true }).first().click();
    await sleep(450);
    for (const d of String(45000 + r * 1000)) { await page.getByRole('button', { name: d, exact: true }).first().click(); await sleep(50); }
    await page.getByRole('button', { name: 'Iegriezt automātā', exact: true }).click();
    await sleep(700);
    await lever().click();
    // my guess lands, the round closes (both answered) → reveal must appear without Realtime
    const rv = r === 5 ? 0 : await waitFor(async () => (await page.getByText('PRASA').count()) > 0 && (await page.getByText(/€/).count()) > 0 && (await page.getByText('Atvērt sludinājumu ↗').count()) > 0, 20_000);
    if (r < 5) ok(rv >= 0, `round ${r}: reveal with price + "Atvērt sludinājumu ↗" (${rv} ms)`);
    if (r === 1) await shot('reveal-r1');
    const btn = r < 5 ? 'Tālāk' : null;
    if (btn && (await page.getByRole('button', { name: btn, exact: true }).count())) await page.getByRole('button', { name: btn, exact: true }).first().click();
    else if (r === 5) { const toRes = page.getByRole('button', { name: /rezultāt/i }).first(); if (await toRes.count()) await toRes.click(); }
  }
  const res = await waitFor(async () => (await page.getByRole('button', { name: /Atvērt sludinājumu/ }).count()) >= 5, 20_000);
  ok(res >= 0, 'RESULT: 5 round rows are buttons that open the listing');
  await sleep(800);
  await shot('result');
} catch (e) {
  log('SCRIPT ERROR', String(e).split('\n')[0]);
  await shot('script-error').catch(() => {});
} finally {
  ok(errors.length === 0, `no JS errors (${errors.length})`);
  if (A) { const d = await A.rpc('delete_me'); log('cleanup A', d.error ? d.error.message : 'ok'); }
  { const d = await B.rpc('delete_me'); log('cleanup B', d.error ? d.error.message : 'ok'); }
  await browser.close();
}
