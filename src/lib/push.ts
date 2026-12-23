import * as webpushNs from "web-push";
import { getDb, getSetting, setSetting } from "./db";
import { getPrefs } from "./comm";

// Handle CommonJS/ESM interop in both Next.js and direct script runners.
type WebPush = { generateVAPIDKeys: () => { publicKey: string; privateKey: string }; setVapidDetails: (s: string, p: string, k: string) => void; sendNotification: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, opts?: { TTL?: number; urgency?: string }) => Promise<unknown> };
const wpNs = webpushNs as unknown as WebPush & { default?: WebPush };
const webpush: WebPush = wpNs.default ?? wpNs;

export type PushPayload = {
  id?: number; title: string; message: string; link?: string | null; type?: string; priority?: string; category?: string;
  essential?: boolean; sender?: string | null;
};

/** Get the VAPID key pair. Keys are created once and stored in system settings. */
export function ensureVapid(): { publicKey: string; privateKey: string; subject: string } {
  let publicKey = getSetting("vapid_public_key");
  let privateKey = getSetting("vapid_private_key");
  if (!publicKey || !privateKey) {
    const keys = webpush.generateVAPIDKeys();
    publicKey = keys.publicKey;
    privateKey = keys.privateKey;
    setSetting("vapid_public_key", publicKey);
    setSetting("vapid_private_key", privateKey);
  }
  const subject = getSetting("vapid_subject", "mailto:admin@ihspm.com");
  return { publicKey, privateKey, subject };
}

export function hasVapid(): boolean {
  return !!(getSetting("vapid_public_key") && getSetting("vapid_private_key"));
}

type SubRow = { id: number; endpoint: string; p256dh: string; auth: string };

function recordDelivery(notificationId: number | undefined, userId: number, channel: string, status: string, provider: string, error?: string) {
  try {
    getDb().prepare("INSERT INTO notification_deliveries (notification_id, user_id, channel, status, provider, error, sent_at) VALUES (?,?,?,?,?,?, CASE WHEN ? = 'Delivered' THEN datetime('now') ELSE NULL END)")
      .run(notificationId ?? null, userId, channel, status, provider, error?.slice(0, 400) ?? null, status);
  } catch { /* ignore */ }
}

/** Send a push notification to every active device registered by the user. Records real delivery results only. */
export async function pushNotificationToUser(userId: number, payload: PushPayload): Promise<{ devices: number; sent: number; failed: number }> {
  const db = getDb();
  const subs = db.prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? AND active = 1").all(userId) as SubRow[];
  if (subs.length === 0) return { devices: 0, sent: 0, failed: 0 };
  const pref = getPrefs(userId);
  if (!payload.essential && pref.push_notifications === 0) return { devices: subs.length, sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  try {
    const vapid = ensureVapid();
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  } catch (e) {
    recordDelivery(payload.id, userId, "push", "Failed", "Web Push", e instanceof Error ? e.message : "Push not configured");
    return { devices: subs.length, sent: 0, failed: subs.length };
  }
  const link = payload.link || "/notifications";
  const body = JSON.stringify({
    title: payload.title,
    body: (payload.message || "").slice(0, 180),
    sender: payload.sender || "IHSPM",
    priority: payload.priority || "Normal",
    url: link,
    tag: `ihspm-${payload.id ?? Date.now()}`,
  });
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 3600, urgency: payload.priority === "Urgent" ? "high" : "normal" });
      sent++;
      db.prepare("UPDATE push_subscriptions SET last_success_at = datetime('now'), last_error = NULL WHERE id = ?").run(s.id);
      recordDelivery(payload.id, userId, "push", "Delivered", "Web Push");
    } catch (e: unknown) {
      failed++;
      const err = e as { statusCode?: number; message?: string };
      const msg = err?.message || "Push failed";
      db.prepare("UPDATE push_subscriptions SET last_error = ? WHERE id = ?").run(msg.slice(0, 300), s.id);
      // 404 / 410 means the browser subscription is gone. Deactivate it so status stays accurate.
      if (err?.statusCode === 404 || err?.statusCode === 410) db.prepare("UPDATE push_subscriptions SET active = 0 WHERE id = ?").run(s.id);
      recordDelivery(payload.id, userId, "push", "Failed", "Web Push", msg);
    }
  }
  return { devices: subs.length, sent, failed };
}

export async function pushTestToUser(userId: number): Promise<{ devices: number; sent: number; failed: number }> {
  const res = await pushNotificationToUser(userId, {
    title: "IHSPM test notification",
    message: "This is a test push notification from the IHSPM Communication Centre.",
    link: "/notifications",
    priority: "Normal",
    sender: "IHSPM",
    essential: true,
  });
  return res;
}

export function subscriptionStatus(userId: number) {
  const db = getDb();
  const rows = db.prepare("SELECT id, endpoint, user_agent, active, created_at, last_success_at, last_error FROM push_subscriptions WHERE user_id = ? ORDER BY id DESC").all(userId) as { id: number; endpoint: string; user_agent: string | null; active: number; created_at: string; last_success_at: string | null; last_error: string | null }[];
  const active = rows.filter(r => r.active === 1).length;
  const deliveries = db.prepare("SELECT channel, status, COUNT(*) c FROM notification_deliveries WHERE user_id = ? GROUP BY channel, status").all(userId) as { channel: string; status: string; c: number }[];
  return { devices: rows, active, deliveries, vapidReady: hasVapid() };
}
