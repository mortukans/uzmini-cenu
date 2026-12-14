// notify-feedback — emails the owner about each new "Ziņot par problēmu" / "Ieteikt ideju" report.
// Called by the feedback_notify trigger (pg_net) right after a feedback row is inserted:
//   POST { id }   header x-notify-secret: <NOTIFY_SECRET>
// Sends through Resend; the screenshot is linked as a signed URL valid for 7 days.
import { createClient } from "jsr:@supabase/supabase-js@2";

const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!;
const SECRET = Deno.env.get("NOTIFY_SECRET")!;
const TO = Deno.env.get("NOTIFY_EMAIL") ?? "mortukans@gmail.com";
const FROM = "Uzmini Cenu <onboarding@resend.dev>";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

Deno.serve(async (req) => {
  if (req.headers.get("x-notify-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  const { id } = await req.json();
  const { data: f, error } = await admin.from("feedback").select("*").eq("id", id).single();
  if (error || !f) return new Response("not found", { status: 404 });

  const ticket = "UC-" + String(f.id).padStart(4, "0");
  let account = "deleted";
  if (f.user_id) {
    const { data: p } = await admin.from("profiles").select("username").eq("id", f.user_id).maybeSingle();
    const { data: u } = await admin.auth.admin.getUserById(f.user_id);
    account = [p?.username, u?.user?.is_anonymous ? "guest" : u?.user?.email].filter(Boolean).join(" · ") || f.user_id;
  }
  let shot = "";
  if (f.screenshot_url) {
    const { data } = await admin.storage.from("feedback").createSignedUrl(f.screenshot_url, 7 * 24 * 3600);
    if (data?.signedUrl) shot = data.signedUrl;
  }
  const kind = f.kind === "bug" ? "Bug report" : "Idea";
  const d = f.device ?? {};
  const device = [d.model, d.os && "iOS " + d.os, d.lang].filter(Boolean).join(" · ");
  const version = [d.version, d.build && `(${d.build})`].filter(Boolean).join(" ");
  const events = Array.isArray(f.events) ? f.events.map((e: any) => e?.name ?? e?.event ?? JSON.stringify(e)).join(" → ") : "";
  const rows: [string, unknown][] = [
    ["Ticket", ticket], ["Area", f.area], ["Screen", f.screen], ["Account", account],
    ["Reply to", f.reply_email ? f.reply_email + " (asked for a reply)" : "no reply requested"],
    ["App version", version], ["Device", device], ["Last actions", events], ["Time", f.created_at],
  ];
  const html = `<h2 style="font-family:sans-serif">Uzmini Cenu · ${esc(kind)}</h2>
<p style="font-family:sans-serif;font-size:15px;white-space:pre-wrap">${esc(f.text)}</p>
<table style="font-family:sans-serif;font-size:13px">${rows.filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => `<tr><td style="color:#666;padding-right:12px;vertical-align:top">${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>
${shot ? `<p style="font-family:sans-serif"><a href="${esc(shot)}">Screenshot</a> (link valid 7 days)</p>` : ""}`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM, to: [TO], subject: `Uzmini Cenu ${kind} ${ticket}${f.area ? " · " + f.area : ""}`, html,
      ...(f.reply_email ? { reply_to: f.reply_email } : {}),
    }),
  });
  return new Response(await r.text(), { status: r.ok ? 200 : 502 });
});
