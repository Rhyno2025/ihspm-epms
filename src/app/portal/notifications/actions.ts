"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";

export async function markPortalReadAction() {
  const user = await requireUser();
  getDb().prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')) WHERE user_id = ? AND read_at IS NULL").run(user.id);
  revalidatePath("/portal/notifications");
  redirect("/portal/notifications?read=1");
}

export async function ackPortalNotificationAction(form: FormData) {
  const user = await requireUser();
  const id = parseInt(String(form.get("id") || ""), 10);
  const db = getDb();
  if (id) {
    const row = db.prepare("SELECT id FROM notifications WHERE id = ? AND user_id = ?").get(id, user.id);
    if (row) {
      db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')), acknowledged_at = datetime('now') WHERE id = ? AND user_id = ?").run(id, user.id);
      audit(user, "notification_acknowledge", "communications", id, "Portal notification acknowledged");
    }
  }
  revalidatePath("/portal/notifications");
  redirect("/portal/notifications?ack=1");
}

export async function savePortalPrefsAction(form: FormData) {
  const user = await requireUser();
  const db = getDb();
  db.prepare("INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)").run(user.id);
  db.prepare("UPDATE notification_preferences SET general_announcements = ?, updated_at = datetime('now') WHERE user_id = ?").run(form.get("general_announcements") === "on" ? 1 : 0, user.id);
  audit(user, "notification_prefs", "communications", user.id, "Portal notification preferences updated");
  revalidatePath("/portal/notifications");
  redirect("/portal/notifications?saved=1#prefs");
}
