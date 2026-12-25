/**
 * Browser check against a FAKE backend: every Supabase request is answered here, nothing
 * reaches production. Covers what broke silently before 0.5.2 (build 54):
 *   1. a finished daily shows on the already opened Results tab without a pull;
 *   2. a daily guess the server already has (lost answer) does not lock the round;
 *   3. a duel guess that failed on the network can be sent again (the lever unlocks);
 *   4. an offline launch with an expired session opens the app within a few seconds,
 *      keeps the account, and recovers when the connection returns;
 *   5. a finished daily that never reached the board is sent from Home once back online.
 *
 *   npx expo start --web --port 8097
 *   APP_URL=http://localhost:8097 node tools/screenshots/fake-check.mjs [outDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '../..');
const BASE = process.env.APP_URL ?? 'http://localhost:8097';
const out = process.argv[2] ?? path.resolve(import.meta.dirname, 'out/fake-check');
fs.mkdirSync(out, { recursive: true });
const photo = fs.readFileSync(path.join(root, 'assets/icon.png'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

const ME = '11111111-1111-4111-8111-111111111111', OPP = '22222222-2222-4222-8222-222222222222';
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Riga' }).format(new Date());
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = { id: ME, aud: 'authenticated', role: 'authenticated', is_anonymous: true, identities: [], app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const sessionFor = (sec) => { const exp = Math.floor(Date.now() / 1000) + sec; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, exp, role: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: sec, expires_at: exp, user }; };
const listing = (id) => ({ id, category: 'flats', region: 'riga', location: 'Teika', attributes: { m2: 50, rooms: 2 }, title_hint: null, photo_urls: [`https://i.ss.com/${id}.800.jpg`], source: 'ss.com', source_url: 'https://www.ss.com/' });
const rounds = [1, 2, 3, 4, 5].map((n) => ({ ...listing(n), round_no: n, token: `t${n}` }));

async function world({ expired = false } = {}) {
  const w = { offline: false, guessed: new Set(), done: false, calls: [], signups: 0, failGuess: 0, duel: null };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'lv-LV', timezoneId: 'Europe/Riga', reducedMotion: w.reduce });
  const page = await ctx.newPage();
  await page.routeWebSocket(/realtime/, () => {});
  const ref = 'szlqqshbuswezepvnzsb';
  await ctx.addInitScript(([k, s]) => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, s);
    localStorage.setItem('uc.onboarded', 'true');
  }, [`sb-${ref}-auth-token`, JSON.stringify(sessionFor(expired ? -7200 : 3600))]);
  await page.route(/i\.ss\.com/, (r) => r.fulfill({ body: photo, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    const send = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return send({});
    if (w.offline) return route.abort('internetdisconnected');
    const p = u.pathname; const args = (() => { try { return req.postDataJSON(); } catch { return null; } })();
    if (p.endsWith('/signup')) { w.signups++; return send(sessionFor(3600)); }
    if (p.endsWith('/token')) return send(sessionFor(3600));
    if (p.endsWith('/user')) return send(user);
    const fn = p.split('/rpc/')[1]; if (fn) w.calls.push(fn);
    const total = 4000, grid = '🟩🟩🟩🟩🟩';
    switch (fn) {
      case 'get_daily': return send({ day, number: 359, rounds, already_played: w.done, result: w.done ? { day, user_id: ME, total, grid, rows: [] } : null });
      case 'submit_guess': {
        if (w.failGuess > 0) { w.failGuess--; return route.abort('internetdisconnected'); }
        const t = args.p_token;
        if (w.guessed.has(t)) return send({ message: 'already_answered', code: 'P0001' }, 400);
        w.guessed.add(t);
        if (w.loseAnswer === t) { w.loseAnswer = null; return route.abort('connectionreset'); }
        return send({ price_eur: 50000, score: 800, guess_eur: args.p_guess, source_url: 'https://www.ss.com/' });
      }
      case 'submit_daily':
        if (w.guessed.size < 5) return send({ message: 'daily_incomplete' }, 400);
        w.done = true; return send({ total, grid, share_text: '' });
      case 'leaderboard': return send(w.done ? [{ rank: 1, user_id: ME, username: 'tester', avatar: null, total, is_me: true }] : []);
      case 'my_standing': return send([{ rank: w.done ? 1 : null, players: w.done ? 1 : 0, total: w.done ? total : null }]);
      case 'my_rank': return send(1);
      case 'get_daily_reminder': return send(true);
      case 'list_friends': return send([{ user_id: OPP, username: 'pretinieks', avatar: null, status: 'accepted' }]);
      case 'duel_tokens': return send(rounds.map((r) => ({ round_no: r.round_no, listing_id: r.id, token: `d${r.round_no}` })));
      case undefined: break;
      default: return send([]);
    }
    if (p.endsWith('/profiles')) return send({ id: ME, username: 'tester', avatar: null, lang: 'lv', is_premium: false, created_at: user.created_at });
    if (p.endsWith('/duels')) return send(w.duel ?? []);
    return send([]);
  });
  const btn = (name, exact = false) => page.getByRole('button', { name, exact });
  return { w, browser, page, btn, shot: (n) => page.screenshot({ path: path.join(out, `${n}.png`) }) };
}
const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return Date.now() - t; await sleep(150); } return -1; };

async function guess({ page, btn }) {
  await btn(/Ievadīt ar cipariem|Cipari/).first().click();
  for (const d of ['5', '0', '0', '0', '0']) await page.getByRole('button', { name: d, exact: true }).last().click();
  await btn('Iegriezt automātā').click();
  await sleep(500);
  await btn(/Velc sviru/).first().click({ force: true });
}

{ // 1 + 2
  const x = await world(); const { w, page, btn } = x;
  await page.goto(BASE);
  await btn(/SPĒLĒT/).first().waitFor({ timeout: 120_000 });
  await btn('Rezultāti', true).last().click(); await sleep(1500);
  await btn('Sākums', true).last().click(); await sleep(500);
  await btn(/SPĒLĒT/).first().click();
  w.loseAnswer = 't2'; // the server stores guess 2, its answer never arrives
  let stuck = false;
  for (let i = 1; i <= 5 && !stuck; i++) {
    await btn(/Velc sviru/).first().waitFor({ timeout: 20_000 });
    await sleep(700);
    await guess(x);
    if (i === 2) {
      const t = await until(async () => w.guessed.has('t2') && !(await page.getByText('Mēģināt vēlreiz').count()) && (await btn(/Velc sviru/).count()) > 0 && w.calls.filter((c) => c === 'submit_guess').length >= 3, 12_000);
      await sleep(2500);
      stuck = (await page.getByText(/Mēģin/).count()) > 0;
      await x.shot('daily-after-lost-answer');
      ok(t >= 0 && !stuck, 'daily: a guess whose answer was lost does not lock the set');
      continue;
    }
    const nx = btn(/Nākam|rezultāt|Rezultāt|čeku/i).first();
    await nx.waitFor({ timeout: 20_000 }); await sleep(500); await nx.click(); await sleep(800);
  }
  if (!stuck) {
    ok((await until(async () => page.url().includes('/daily/result'), 15_000)) >= 0, 'daily: finishes on the receipt');
    await sleep(1500); await x.shot('daily-receipt');
    await btn(/Aizvērt/).first().click(); await sleep(1200); await x.shot('home-done');
    await btn('Rezultāti', true).last().click();
    const seen = await until(async () => (await page.getByText(/tester · Tu|^4[ \u00a0\u202f]?000$/).filter({ visible: true }).count()) > 0, 6000);
    await sleep(1500); await x.shot('results-after-daily');
    ok(seen >= 0, 'results tab, opened before the daily, shows the new score without a pull');
  }
  await x.browser.close();
}
{ // 3
  const x = await world(); const { w, page, btn } = x;
  w.duel = { id: '33333333-3333-4333-8333-333333333333', challenger: ME, opponent: OPP, listing_ids: [1, 2, 3, 4, 5], snapshot: [1, 2, 3, 4, 5].map(listing), status: 'live', scores: {}, current_round: 1, round_deadline: new Date(Date.now() + 300_000).toISOString(), async: false, results: {}, created_at: user.created_at };
  w.failGuess = 1;
  page.on('dialog', (d) => d.accept());
  await page.goto(`${BASE}/duel/${w.duel.id}`);
  await btn(/Velc sviru/).first().waitFor({ timeout: 60_000 }); await sleep(1500);
  await guess(x); await sleep(4000);
  await x.shot('duel-after-failed-guess');
  ok(w.guessed.size === 0 && w.failGuess === 0, 'duel: the first pull failed on the network');
  await btn(/Velc sviru/).first().click({ force: true });
  ok((await until(async () => w.guessed.has('d1'), 6000)) >= 0, 'duel: the second pull in the same round is sent');
  await x.browser.close();
}
{ // 4
  const x = await world({ expired: true }); const { w, page, btn } = x;
  w.offline = true;
  await page.goto(BASE);
  const t = await until(async () => (await btn('Profils', true).count()) > 0, 45_000);
  await x.shot('offline-launch');
  console.log(`      offline launch: Home after ${t} ms`);
  ok(t >= 0 && t < 12_000, 'offline launch with an expired session opens the app quickly');
  w.offline = false;
  const back = await until(async () => (await page.getByRole('button', { name: /^SPĒLĒT/ }).count()) > 0 || (await btn(/SPĒLĒT/).count()) > 0, 45_000);
  await x.shot('offline-recovered');
  ok(back >= 0, `back online: today's set loads by itself (${back} ms)`);
  ok(w.signups === 0, 'the account is kept: no new anonymous sign-up');
  await x.browser.close();
}
{ // 5
  const x = await world(); const { w, page, btn } = x;
  rounds.forEach((r) => w.guessed.add(r.token)); // all 5 guesses are on the server, submit_daily never arrived
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); },
    [`u:${ME}:uc.daily.local`, JSON.stringify({ day, number: 359, total: 4000, grid: '🟩🟩🟩🟩🟩', outcomes: [], synced: false })]);
  w.offline = true;
  await page.goto(BASE);
  await btn('Profils', true).first().waitFor({ timeout: 60_000 });
  await sleep(1000);
  ok(!w.done, 'unsent daily result: nothing sent while offline');
  w.offline = false;
  const sent = await until(async () => w.done, 25_000);
  ok(sent >= 0, `unsent daily result: sent by itself on Home once back online (${sent} ms)`);
  await x.browser.close();
}
process.exit(failed ? 1 : 0);
