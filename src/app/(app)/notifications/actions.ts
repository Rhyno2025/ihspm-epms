"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, clientIp } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";

export type PrefState = { error?: string; success?: string } | undefined;

export async function savePrefsAction(_prev: PrefState, form: FormData): Promise<PrefState> {
  const user = await requireUser();
  const db = getDb();
  const on = (k: string) => (form.get(k) === "on" ? 1 : 0);
  const existing = db.prepare("SELECT * FROM notification_preferences WHERE user_id = ?").get(user.id) as Record<string, number> | undefined;
  if (!existing) db.prepare("INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)").run(user.id);
  if (user.role === "tenant" || user.role === "landlord") {
    // Portal users can only manage non-essential announcement preferences.
    db.prepare("UPDATE notification_preferences SET general_announcements = ?, updated_at = datetime('now') WHERE user_id = ?").run(on("general_announcements"), user.id);
  } else {
    db.prepare(`UPDATE notification_preferences SET messages = ?, department_announcements = ?, task_reminders = ?, urgent_notices = ?,
      email_notifications = ?, push_notifications = ?, sms_notifications = ?, updated_at = datetime('now') WHERE user_id = ?`)
      .run(on("messages"), on("department_announcements"), on("task_reminders"), on("urgent_notices"), on("email_notifications"), on("push_notifications"), on("sms_notifications"), user.id);
  }
  audit(user, "notification_prefs", "communications", user.id, "Notification preferences updated", await clientIp());
  revalidatePath("/notifications/preferences");
  revalidatePath("/portal/notifications");
  return { success: "Notification preferences saved." };
}

export async function ackNotificationAction(form: FormData) {
  const user = await requireUser();
  const id = parseInt(String(form.get("id") || ""), 10);
  const back = String(form.get("back") || "/notifications");
  if (id) {
    const db = getDb();
    const row = db.prepare("SELECT id FROM notifications WHERE id = ? AND user_id = ?").get(id, user.id);
    if (row) {
      db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')), acknowledged_at = datetime('now') WHERE id = ? AND user_id = ?").run(id, user.id);
      audit(user, "notification_acknowledge", "communications", id, "Notification acknowledged");
    }
  }
  revalidatePath("/notifications");
  redirect(back.startsWith("/notifications") ? back : "/notifications");
}
