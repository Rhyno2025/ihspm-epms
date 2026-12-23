import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";

/** Register a device push subscription for the signed-in user. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string }; userAgent?: string } = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid subscription data" }, { status: 400 }); }
  const endpoint = String(body.endpoint || "");
  const p256dh = String(body.keys?.p256dh || "");
  const authKey = String(body.keys?.auth || "");
  if (!endpoint || !p256dh || !authKey) return NextResponse.json({ ok: false, error: "Subscription is incomplete." }, { status: 400 });
  if (!/^https:\/\//.test(endpoint)) return NextResponse.json({ ok: false, error: "Invalid push endpoint." }, { status: 400 });
  const db = getDb();
  // A browser endpoint belongs to one device; reassign it to the current user if the device changed account.
  db.prepare(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, active) VALUES (?,?,?,?,?,1)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, active = 1, last_error = NULL`)
    .run(user.id, endpoint, p256dh, authKey, String(body.userAgent || req.headers.get("user-agent") || "").slice(0, 300));
  audit(user, "push_subscribe", "communications", user.id, "Device registered for push notifications");
  const count = (db.prepare("SELECT COUNT(*) c FROM push_subscriptions WHERE user_id = ? AND active = 1").get(user.id) as { c: number }).c;
  return NextResponse.json({ ok: true, devices: count });
}

/** Remove/deactivate a device subscription. */
export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  let body: { endpoint?: string } = {};
  try { body = await req.json(); } catch { /* ignore */ }
  const endpoint = String(body.endpoint || "");
  const db = getDb();
  if (endpoint) db.prepare("UPDATE push_subscriptions SET active = 0 WHERE user_id = ? AND endpoint = ?").run(user.id, endpoint);
  else db.prepare("UPDATE push_subscriptions SET active = 0 WHERE user_id = ?").run(user.id);
  audit(user, "push_unsubscribe", "communications", user.id, "Device removed from push notifications");
  return NextResponse.json({ ok: true });
}
