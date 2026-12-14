// Weekly owner report: App Store sales + the app's own numbers, emailed through Resend.
// Runs every Tuesday from .github/workflows/weekly-report.yml for the previous Monday–Sunday (Riga time).
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_API_KEY, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (raw PEM) or
//      ASC_KEY_P8_BASE64, REPORT_TO (default mortukans@gmail.com).
// Local preview: node tools/report/weekly.mjs --dry [--from YYYY-MM-DD]  → writes report.html
import { createSign } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const VENDOR = '94854378';
const env = (k, d) => process.env[k] ?? d;
const args = process.argv.slice(2);
const dry = args.includes('--dry');

export async function runReport(app) {
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
  let from;
  const fi = args.indexOf('--from');
  if (fi >= 0 && args[fi + 1]) from = new Date(args[fi + 1] + 'T00:00:00Z');
  else {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Riga' }));
    const t = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    from = addDays(t, -((t.getUTCDay() + 6) % 7) - 7);
  }
  const to = addDays(from, 6);
  const days = [...Array(7)].map((_, i) => iso(addDays(from, i)));

  // ---- App Store ----
  const p8 = env('ASC_KEY_P8') || Buffer.from(env('ASC_KEY_P8_BASE64', ''), 'base64').toString();
  const token = () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const n = Math.floor(Date.now() / 1000);
    const h = b64({ alg: 'ES256', kid: env('ASC_KEY_ID'), typ: 'JWT' });
    const pl = b64({ iss: env('ASC_ISSUER_ID'), iat: n, exp: n + 900, aud: 'appstoreconnect-v1' });
    return `${h}.${pl}.` + createSign('sha256').update(`${h}.${pl}`).sign({ key: p8, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  };
  const store = { downloads: 0, redownloads: 0, updates: 0, trials: 0, paidNew: 0, renewals: 0, proceeds: {}, countries: {}, devices: {}, perDay: {}, missing: [] };
  const NEW = new Set(['1', '1F', '1T', '1E', '1EP', '1EU']), RE = new Set(['3', '3F', '3T']), UPD = new Set(['7', '7F', '7T']);
  for (const day of days) {
    const r = await fetch(`https://api.appstoreconnect.apple.com/v1/salesReports?filter[frequency]=DAILY&filter[reportSubType]=SUMMARY&filter[reportType]=SALES&filter[vendorNumber]=${VENDOR}&filter[reportDate]=${day}&filter[version]=1_1`,
      { headers: { Authorization: `Bearer ${token()}`, Accept: 'application/a-gzip' } });
    store.perDay[day] = 0;
    if (r.status === 404) continue;
    if (!r.ok) { store.missing.push(day); continue; }
    const [head, ...lines] = gunzipSync(Buffer.from(await r.arrayBuffer())).toString().trim().split('\n');
    const cols = head.split('\t');
    for (const line of lines) {
      const row = line.split('\t'), at = (n) => row[cols.indexOf(n)]?.trim();
      if (at('Apple Identifier') !== app.appId && at('Parent Identifier') !== app.sku) continue;
      const type = at('Product Type Identifier'), units = Number(at('Units')) || 0;
      if (NEW.has(type)) {
        store.downloads += units; store.perDay[day] += units;
        store.countries[at('Country Code')] = (store.countries[at('Country Code')] ?? 0) + units;
        store.devices[at('Device')] = (store.devices[at('Device')] ?? 0) + units;
      } else if (RE.has(type)) store.redownloads += units;
      else if (UPD.has(type)) store.updates += units;
      else if (type.startsWith('IA')) {
        const price = Number(at('Customer Price')) || 0;
        if (price === 0) store.trials += units; else if (at('Subscription') === 'Renewal') store.renewals += units; else store.paidNew += units;
        const amt = (Number(at('Developer Proceeds')) || 0) * units, cur = at('Currency of Proceeds');
        if (amt) store.proceeds[cur] = (store.proceeds[cur] ?? 0) + amt;
      }
    }
  }

  // ---- app numbers ----
  const sb = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/weekly_stats`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_SERVICE_KEY'), Authorization: `Bearer ${env('SUPABASE_SERVICE_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_from: iso(from), p_to: iso(to) }),
  });
  if (!sb.ok) throw new Error('weekly_stats ' + sb.status + ' ' + (await sb.text()));
  const p = await sb.json();

  // ---- email ----
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const fmt = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dmap = Object.fromEntries((p.daily ?? []).map((d) => [d.day, d]));
  const avgDaily = Math.round(days.reduce((s, d) => s + (dmap[d]?.players ?? 0), 0) / 7 * 10) / 10;
  const h = {
    esc, store, p, avgDaily,
    kpi: (label, value, note = '') => `<td style="padding:10px 14px;background:${app.tint};border-radius:8px;vertical-align:top">
  <div style="font-size:12px;color:#5b605e;text-transform:uppercase;letter-spacing:.04em">${esc(label)}</div>
  <div style="font-size:26px;font-weight:700">${esc(value)}</div>${note ? `<div style="font-size:12px;color:#5b605e">${esc(note)}</div>` : ''}</td>`,
    row: (k, v) => `<tr><td style="padding:4px 16px 4px 0;color:#5b605e;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;font-weight:600">${esc(v)}</td></tr>`,
  };
  const top = Object.entries(store.countries).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, n]) => `${c} ${n}`).join(', ') || '–';
  const proceeds = Object.entries(store.proceeds).map(([c, v]) => `${v.toFixed(2)} ${c}`).join(', ') || '0';
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d211f;max-width:640px">
<h2 style="margin:0 0 4px">${esc(app.name)} weekly report</h2>
<div style="color:#5b605e;margin-bottom:16px">${fmt(iso(from))} – ${fmt(iso(to))} ${to.getUTCFullYear()}</div>
<table style="border-collapse:separate;border-spacing:8px;margin:0 -8px"><tr>
${h.kpi('New downloads', store.downloads, store.redownloads ? `+${store.redownloads} re-downloads` : '')}
${h.kpi(`Avg daily ${app.people}`, avgDaily, `${p[app.activeKey]} active this week`)}
${h.kpi(`New ${app.people}`, p[app.newKey], `${p[app.totalKey]} in total`)}
</tr></table>
${app.sections(h)}
<h3 style="margin:20px 0 6px">Day by day</h3>
<table style="font-size:14px;border-collapse:collapse"><tr style="color:#5b605e"><td style="padding:3px 14px 3px 0">Day</td><td style="padding:3px 14px 3px 0">Downloads</td><td style="padding:3px 14px 3px 0">${esc(app.peopleCap)}</td><td>${esc(app.countLabel)}</td></tr>
${days.map((d) => `<tr><td style="padding:3px 14px 3px 0">${fmt(d)}</td><td style="padding:3px 14px 3px 0">${store.missing.includes(d) ? 'n/a' : store.perDay[d]}</td><td style="padding:3px 14px 3px 0">${dmap[d]?.players ?? 0}</td><td>${dmap[d]?.count ?? 0}</td></tr>`).join('')}</table>
<h3 style="margin:20px 0 6px">App Store</h3>
<table style="font-size:14px">${h.row('Top countries', top)}${h.row('Devices', Object.entries(store.devices).map(([k, v]) => `${k} ${v}`).join(', ') || '–')}
${h.row('Updates installed', store.updates)}${h.row('Free trials started', store.trials)}${h.row('New purchases / subscriptions', store.paidNew)}${h.row('Renewals', store.renewals)}${h.row('Proceeds (after Apple’s cut)', proceeds)}</table>
<p style="font-size:12px;color:#8a908c;margin-top:24px">${esc(app.footnote)} ${store.missing.length ? `Apple hadn't published sales for ${store.missing.map(fmt).join(', ')} yet.` : ''}</p></div>`;

  if (dry) { writeFileSync('report.html', html); console.log('wrote report.html'); return; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${app.name} <onboarding@resend.dev>`, to: [env('REPORT_TO', 'mortukans@gmail.com')],
      subject: `${app.name} weekly: ${store.downloads} downloads, ${avgDaily} daily ${app.people} (${fmt(iso(from))} – ${fmt(iso(to))})`, html }),
  });
  console.log('resend', res.status, await res.text());
  if (!res.ok) process.exit(1);
}
