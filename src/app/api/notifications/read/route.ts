import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";

/** Mark a notification read / acknowledged, or mark all notifications read. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  let body: { id?: number; all?: boolean; acknowledge?: boolean } = {};
  try { body = await req.json(); } catch { /* empty body */ }
  const db = getDb();
  if (body.all) {
    db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')) WHERE user_id = ? AND read_at IS NULL").run(user.id);
    audit(user, "notifications_read_all", "communications", user.id, "All notifications marked as read");
    return NextResponse.json({ ok: true });
  }
  const id = Number(body.id || 0);
  if (!id) return NextResponse.json({ ok: false, error: "Notification id is required" }, { status: 400 });
  const row = db.prepare("SELECT id FROM notifications WHERE id = ? AND user_id = ?").get(id, user.id);
  if (!row) return NextResponse.json({ ok: false, error: "Notification not found" }, { status: 404 });
  if (body.acknowledge) {
    db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')), acknowledged_at = datetime('now') WHERE id = ? AND user_id = ?").run(id, user.id);
    audit(user, "notification_acknowledge", "communications", id, "Notification acknowledged");
  } else {
    db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')) WHERE id = ? AND user_id = ?").run(id, user.id);
  }
  return NextResponse.json({ ok: true });
}
