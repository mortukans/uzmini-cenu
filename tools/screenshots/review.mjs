/**
 * Designer review screens: REAL app screens from the web build, named by the
 * designer's screen codes, for the review loop (see the design packages'
 * "Please send back"). Not mockups — only two things are stubbed in the
 * browser, never on the server: a ≥3-player leaderboard (the live one is
 * tiny) and the feedback send (so no production row is written).
 *
 *   npx expo start --web --port 8081   (or the uzmini-web preview)
 *   APP_URL=http://localhost:8081 node tools/screenshots/review.mjs
 *
 * Output: tools/screenshots/review/*.png at 390×844 @2x (the design canvas).
 * Plays today's daily as a throwaway anonymous account — no username, so
 * nothing reaches the leaderboard — guessing round 1 exactly (JACKPOT; the
 * price is read from Postgres via .env.local SUPABASE_DB_URL), and deletes the
 * account at the end. Animations that need a device (coin Lottie, haptics,
 * kill + reopen) are not covered: record those on a phone.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.resolve(import.meta.dirname, 'review');
const BASE = process.env.APP_URL ?? 'http://localhost:8081';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const readEnv = (file) => Object.fromEntries(
  fs.readFileSync(path.join(ROOT, file), 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);
const env = { ...readEnv('.env'), ...readEnv('.env.local') };

const db = new pg.Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const priceFor = async (sourceUrl) => (await db.query('select price_eur from public.listings where source_url = $1', [sourceUrl])).rows[0]?.price_eur ?? null;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  locale: 'lv-LV', timezoneId: 'Europe/Riga', colorScheme: 'light',
});
const page = await context.newPage();

const roundsByPhoto = new Map();
page.on('response', async (res) => {
  if (!/\/rest\/v1\/rpc\/get_daily/.test(res.url()) || res.request().method() !== 'POST') return;
  try { const body = await res.json(); for (const r of body?.rounds ?? []) for (const u of r.photo_urls ?? []) roundsByPhoto.set(u, r); } catch { /* ignore */ }
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const btn = (name, exact = true) => page.getByRole('button', { name, exact }).first();
const tab = (name) => page.getByRole('button', { name, exact: true }).last(); // the HUD also labels "Profils"
const settle = async (ms = 600) => { await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {}); await sleep(ms); };
const shots = [];
async function shot(code, note) {
  const file = path.join(OUT, `${code}.png`);
  await page.screenshot({ path: file });
  shots.push({ code, note });
  console.log('  shot', code);
}
/** Run one step; a failing step is logged and skipped, never aborts the run. */
async function step(name, fn) {
  try { console.log(name); await fn(); } catch (e) { console.warn(`  ! ${name} failed: ${String(e).split('\n')[0]}`); }
}

async function currentRound() {
  const srcs = await page.evaluate(() => Array.from(document.images)
    .filter((i) => i.getBoundingClientRect().width > 100).map((i) => i.currentSrc || i.src));
  for (const s of srcs) for (const [u, r] of roundsByPhoto) if (s === u || s.includes(u) || u.includes(s)) return r;
  return null;
}
async function waitPhotos() {
  await page.waitForFunction(() => Array.from(document.images).some((i) => i.naturalWidth > 0 && /ss\.(com|lv)/.test(i.src) && i.getBoundingClientRect().width > 100), null, { timeout: 15_000 }).catch(() => {});
  await sleep(500);
}
async function enterGuess(value) {
  await page.getByRole('button', { name: 'Ievadīt ar cipariem', exact: true }).first().click();
  await sleep(450); // the sheet slides in
  for (const d of String(Math.round(value))) { await page.getByRole('button', { name: d, exact: true }).first().click(); await sleep(60); }
  await btn('Iegriezt automātā').click();
  await sleep(800);
}
async function playRound(factor) {
  await page.getByRole('button', { name: 'Ievadīt ar cipariem', exact: true }).first().waitFor({ timeout: 30_000 });
  await waitPhotos();
  const round = await currentRound();
  const price = round ? await priceFor(round.source_url) : null;
  const guess = price ? Math.round(price * factor) : 25_000;
  console.log(`  ${round?.category ?? '?'} price=${price} guess=${guess}`);
  await enterGuess(guess);
  await page.getByRole('button', { name: /Velc sviru/ }).first().click();
  await Promise.race([btn('Nākamais').waitFor({ timeout: 30_000 }), btn('Rezultāts').waitFor({ timeout: 30_000 })]);
}
const next = async () => { if (await btn('Rezultāts').isVisible()) await btn('Rezultāts').click(); else await btn('Nākamais').click(); };

const DEMO_BOARD = [['liga_riga', 4310], ['kristaps_b', 4150], ['andris77', 4020], ['ieva.k', 3955], ['janis_ss', 3910], ['purvciema_karalis', 3870], ['dzintars', 3820], ['olga_m', 3790]]
  .map(([u, total], i) => ({ rank: i + 1, user_id: `demo-${i}`, username: u, avatar: null, total, is_me: false }));

try {
  await step('Home A', async () => {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await btn('Izlaist').waitFor({ timeout: 90_000 });
    await btn('Izlaist').click();
    await page.getByRole('button', { name: /SPĒLĒT/ }).first().waitFor({ timeout: 30_000 });
    await settle(900);
    await shot('01-home-daily-not-played', 'Home, state A (unchanged); tab bar Sākums · Rezultāti · Draugi · Profils');
  });

  await step('Rezultāti', async () => {
    await tab('Rezultāti').click();
    await btn('Kā skaita punktus?').waitFor({ timeout: 20_000 });
    await settle(1600);
    await shot('08b-rezultati-live-today', 'Rezultāti tab, live board today (few players → open spots + invite card)');
    await page.route('**/rpc/leaderboard**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DEMO_BOARD) }));
    await btn('Nedēļa').click();
    await page.getByText('liga_riga').first().waitFor({ timeout: 15_000 });
    await sleep(1600);
    await shot('08-rezultati-tab', 'Rezultāti full board (leaderboard RPC stubbed in the browser: 8 demo rows)');
    await page.unroute('**/rpc/leaderboard**');
    await btn('Šodien').click();
    await btn('Kā skaita punktus?').click();
    await sleep(900);
    await shot('08c-ka-skaita-punktus', '"? Kā skaita punktus?" opens the existing Info sheet');
    await page.goBack();
    await sleep(500);
  });

  await step('Profile', async () => {
    await tab('Profils').click();
    await page.getByText('Rekordi brīvajā spēlē').first().waitFor({ timeout: 15_000 });
    await settle(500);
    await shot('09-profile-records', 'Profile: stats tiles + "Rekordi brīvajā spēlē · no 10 000"');
    await page.getByText('ATSAUKSMES').first().scrollIntoViewIfNeeded();
    await sleep(400);
    await shot('09-profile-feedback-rows', 'Profile: Atsauksmes section + "Krati, lai ziņotu" switch');
  });

  await step('Feedback', async () => {
    await btn(/Ziņot par problēmu/, false).click();
    await page.getByText('KUR TAS NOTIKA?').first().waitFor({ timeout: 10_000 });
    await sleep(600);
    await btn('Atklāšana').click();
    await page.getByRole('textbox').first().fill('Kad uzminu precīzi (1000 punkti), skaitlis neietilpst aplī un pārklājas ar malu.');
    await sleep(300);
    await shot('18-report-problem', 'Feedback sheet, Problēma tab (device line shows exactly what is sent; reply switch only for accounts with an email)');
    await page.getByRole('tab', { name: 'Ideja' }).click();
    await sleep(400);
    await shot('18b-suggest-idea', 'Feedback sheet, Ideja tab');
    await page.getByRole('tab', { name: 'Problēma' }).click();
    await page.route('**/rpc/submit_feedback**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ ticket_id: 417, ticket: 'UC-0417' }]) }));
    await btn('Nosūtīt').click();
    await page.getByText('Paldies! Saņēmām.').first().waitFor({ timeout: 10_000 });
    await sleep(900);
    await shot('18c-feedback-sent', 'Sent state (send stubbed in the browser; the real RPC was tested against production separately)');
    await page.unroute('**/rpc/submit_feedback**');
    await btn('Gatavs').click();
    await sleep(500);
  });

  await step('Daily with a JACKPOT', async () => {
    await tab('Sākums').click();
    await page.getByRole('button', { name: /SPĒLĒT/ }).first().click();
    await playRound(1); // exact → 1000
    await sleep(800);
    await shot('16-reveal-jackpot-0.8s', 'JACKPOT reveal mid-sequence (web: no coin Lottie, no haptics)');
    await sleep(2600);
    await shot('16-reveal-jackpot-final', 'JACKPOT reveal settled: gold disc 1000 / MAKS., crown, rays, DŽEKPOTS!');
    const verdicts = [[1.021, '16b-verdict-tuvu', 'TUVU! (2–10 %)'], [1.007, '16c-verdict-trapits', 'TRĀPĪTS! (≤ 2 %)'], [1.2, '16d-verdict-gandriz', 'GANDRĪZ (10–25 %)'], [1.56, '16e-verdict-garam', 'GARĀM (> 25 %)']];
    for (const [f, code, note] of verdicts) {
      await next();
      await playRound(f);
      await sleep(1800);
      await shot(code, note);
    }
    await next();
    await page.getByText('KOPĀ').first().waitFor({ timeout: 20_000 });
    await sleep(3500); // let the reward toast pass
    await shot('06-receipt-jackpot-star', 'Receipt: gold ★ on the 1000 row; footer without a dangling "/d/342"');
  });

  await step('Home A → B', async () => {
    await btn('Aizvērt').click();
    await sleep(450);
    await shot('01c-transition-0.45s', 'A → B transition, early (tags flipping)');
    await sleep(700);
    await shot('01c-transition-1.15s', 'A → B transition, later (score counting, stamp about to slam)');
    await sleep(2000);
    await shot('01b-home-daily-done', 'Home, state B (no username → stamp says "izvēlies vārdu"; with a username: "12. vieta / no 318 šodien")');
  });

  await step('Album', async () => {
    await page.goto(`${BASE}/album`, { waitUntil: 'domcontentloaded' });
    await page.getByText('Tirgus karalis').first().waitFor({ timeout: 20_000 });
    await settle(900);
    await shot('11-album-new-sticker', 'Album: Ugunsgrēks gone, Tirgus karalis (8k) in its place; "Acs kā lāzers" unlocked by the jackpot');
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByText('TAVS REZULTĀTS').first().waitFor({ timeout: 30_000 });
    await sleep(800);
    await shot('01b-home-daily-done-after-reload', '"Kill and reopen" stand-in: a full reload opens Home straight in state B, no animation');
  });

  await step('Dark', async () => {
    await tab('Profils').click();
    await btn('Tumšs').click();
    await sleep(500);
    await tab('Sākums').click();
    await sleep(900);
    await shot('dark-01b-home-daily-done', 'Dark mode: Home state B');
    await tab('Rezultāti').click();
    await sleep(1500);
    await shot('dark-08-rezultati', 'Dark mode: Rezultāti');
    await tab('Profils').click();
    await btn('Gaišs').click();
    await sleep(400);
  });

  await step('RU', async () => {
    await btn('RU').click();
    await sleep(600);
    await tab('Главная').click();
    await sleep(900);
    await shot('ru-01b-home-daily-done', 'RU: Home state B');
    await tab('Результаты').click();
    await sleep(1500);
    await shot('ru-08-rezultati', 'RU: Rezultāti');
    await tab('Профиль').click();
    await sleep(600);
    await shot('ru-09-profile', 'RU: Profile');
  });

  await step('EN', async () => {
    await btn('EN').click();
    await sleep(600);
    await tab('Home').click();
    await sleep(900);
    await shot('en-01b-home-daily-done', 'EN: Home state B');
  });
} finally {
  const token = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith('sb-') && k.endsWith('-auth-token')) { try { return JSON.parse(localStorage.getItem(k)).access_token; } catch { return null; } }
    }
    return null;
  }).catch(() => null);
  if (token) {
    const sb = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { error } = await sb.rpc('delete_me');
    console.log(error ? `  delete_me failed: ${error.message}` : '  deleted the throwaway account');
  }
  fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(shots, null, 2));
  await browser.close();
  await db.end();
}
console.log(`done: ${shots.length} screens in ${OUT}`);
