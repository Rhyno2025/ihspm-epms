import fs from "node:fs";
import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { uploadPath } from "@/lib/crud";

/** Secure attachment download: only participants of the conversation may open the file. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const attId = parseInt(id, 10);
  const db = getDb();
  const row = db.prepare(`SELECT a.id, a.message_id, a.file_name, a.stored_name, a.mime, m.conversation_id
    FROM comm_attachments a JOIN comm_messages m ON m.id = a.message_id WHERE a.id = ?`).get(attId) as
    { id: number; message_id: number; file_name: string; stored_name: string; mime: string | null; conversation_id: number } | undefined;
  if (!row) return new Response("Not found", { status: 404 });
  const allowed = db.prepare("SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ? AND deleted_at IS NULL").get(row.conversation_id, user.id);
  if (!allowed) return new Response("Forbidden", { status: 403 });
  const p = uploadPath(row.stored_name);
  if (!fs.existsSync(p)) return new Response("File missing", { status: 404 });
  const buf = fs.readFileSync(p);
  const safeName = (row.file_name || "attachment").replace(/["\r\n]/g, "_");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": row.mime || "application/octet-stream",
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
