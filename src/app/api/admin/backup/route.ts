import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getSessionUser, clientIp } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (user.role !== "super_admin" && user.role !== "it_admin") return new Response("Forbidden", { status: 403 });
  const tmp = path.join(os.tmpdir(), `ihspm-backup-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
  try {
    getDb().prepare("VACUUM INTO ?").run(tmp);
    const data = fs.readFileSync(tmp);
    audit(user, "backup", "admin", null, "Database backup downloaded", await clientIp());
    const name = `ihspm-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.db`;
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": "application/vnd.sqlite3", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.error("backup failed", e);
    return new Response("Backup could not be created.", { status: 500 });
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}
