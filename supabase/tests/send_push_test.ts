/**
 * send-push against a fake database and a fake Expo (every fetch is answered here, nothing leaves the machine).
 *   cd supabase/functions && deno run --allow-env --allow-net=127.0.0.1,0.0.0.0 ../tests/send_push_test.ts
 */
Deno.env.set('SUPABASE_URL', 'http://db.test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-key');

const N = 250;
const uid = (i: number) => `0000${String(i).padStart(4, '0')}-0000-4000-8000-000000000000`;
const w = { expo: [] as number[], expoStatus: [] as number[], tickets: 0, sent: [] as string[], maxUrl: 0, failTokens: false, throwExpo: false };
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init); const u = new URL(req.url);
  if (u.host === 'exp.host') {
    if (w.throwExpo) { w.expo.push(-1); throw new TypeError('connection reset'); }
    const status = w.expoStatus.shift() ?? 200; w.expo.push(status);
    if (status !== 200) return reply({ errors: [] }, status);
    const msgs = await req.json() as { to: string }[]; w.sent.push(...msgs.map((m) => m.to));
    return reply({ data: msgs.map((m) => ({ status: 'ok', id: `t-${m.to}` })) });
  }
  if (u.host !== 'db.test') throw new Error(`unexpected request to ${u.host}`);
  w.maxUrl = Math.max(w.maxUrl, req.url.length);
  if (u.pathname.endsWith('/rpc/daily_reminder_recipients')) return reply(Array.from({ length: N }, (_, i) => uid(i)));
  const ids = [...(u.searchParams.get('user_id') ?? u.searchParams.get('id') ?? '').matchAll(/[0-9a-f-]{36}/g)].map((m) => m[0]);
  if (u.pathname.endsWith('/profiles')) return reply(ids.map((id) => ({ id, username: 'x', lang: 'lv' })));
  if (u.pathname.endsWith('/push_tokens')) return w.failTokens ? reply({ message: 'boom' }, 500) : reply(ids.map((id) => ({ user_id: id, token: `ExponentPushToken[${id}]`, platform: 'ios' })));
  if (u.pathname.endsWith('/push_tickets')) { w.tickets += (await req.json() as unknown[]).length; return reply([], 201); }
  throw new Error(`unexpected ${u.pathname}`);
};

let handler!: (r: Request) => Promise<Response>;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };
await import('../functions/send-push/index.ts');

const run = async (set: Partial<typeof w>) => {
  Object.assign(w, { expo: [], expoStatus: [], tickets: 0, sent: [], failTokens: false, throwExpo: false }, set);
  const quiet = console.error; console.error = () => {};
  try {
    const r = await handler(new Request('http://x/', { method: 'POST', headers: { authorization: 'Bearer test-key', 'content-type': 'application/json' }, body: JSON.stringify({ event: 'daily_reminder', payload: { day: '2026-12-25' } }) }));
    return r.status;
  } catch { return 'threw'; } finally { console.error = quiet; }
};
let bad = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };

ok(await run({}) === 200 && w.sent.length === N && new Set(w.sent).size === N && w.tickets === N, `${N} players: each phone gets one reminder, every ticket is stored`);
ok(w.maxUrl < 8000, `request addresses stay short (${w.maxUrl})`);
await run({ expoStatus: [503] });
ok(w.expo.length === 4 && new Set(w.sent).size === N && w.sent.length === N, 'Expo busy once: that batch is sent again, nobody twice');
await run({ expoStatus: [503, 503] });
ok(w.expo.length === 4 && w.sent.length === N - 100, 'Expo busy twice: gives up on that batch, the others still go');
await run({ throwExpo: true });
ok(w.expo.length === 1, 'network error: never repeated (no double notifications)');
ok(await run({ failTokens: true }) !== 200 && w.sent.length === 0, 'database error: reported, not a silent "sent 0"');
Deno.exit(bad ? 1 : 0);
