import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

type NotifRow = { id: number; title: string; message: string | null; link: string | null; type: string | null; priority: string | null; read_at: string | null; created_at: string };

function counts(userId: number) {
  const db = getDb();
  const unread = (db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read_at IS NULL").get(userId) as { c: number }).c;
  const messages = (db.prepare(`SELECT COUNT(*) c FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id
    WHERE r.user_id = ? AND r.read_at IS NULL AND m.sender_id != ? AND m.deleted_at IS NULL`).get(userId, userId) as { c: number }).c;
  return { unread, messages };
}

/** Server-Sent Events stream for real-time in-app notifications. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const db = getDb();
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let lastId = Number((db.prepare("SELECT COALESCE(MAX(id),0) m FROM notifications WHERE user_id = ?").get(user.id) as { m: number }).m);
      let lastSignature = "";
      const send = (payload: unknown, event = "message") => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)); } catch { closed = true; }
      };
      const initialItems = db.prepare(`SELECT id, title, message, link, type, priority, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 15`).all(user.id) as NotifRow[];
      const c = counts(user.id);
      send({ ...c, items: initialItems, initial: true });
      lastSignature = `${c.unread}:${c.messages}`;

      interval = setInterval(() => {
        if (closed) return;
        try {
          const fresh = db.prepare(`SELECT id, title, message, link, type, priority, read_at, created_at FROM notifications WHERE user_id = ? AND id > ? ORDER BY id ASC LIMIT 20`).all(user.id, lastId) as NotifRow[];
          if (fresh.length > 0) lastId = Math.max(lastId, ...fresh.map(f => f.id));
          const cur = counts(user.id);
          const sig = `${cur.unread}:${cur.messages}`;
          if (fresh.length > 0 || sig !== lastSignature) {
            lastSignature = sig;
            send({ ...cur, items: fresh });
          } else {
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
          }
        } catch {
          closed = true;
        }
      }, 2500);
    },
    cancel() {
      if (interval) clearInterval(interval);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
