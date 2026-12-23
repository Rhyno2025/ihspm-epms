import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { getSessionUser, canAccessRow, GLOBAL_ROLES } from "@/lib/auth";
import { getDb, UPLOAD_DIR } from "@/lib/db";

const MIME: Record<string, string> = {
  ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".doc": "application/msword", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv", ".txt": "text/plain", ".ppt": "application/vnd.ms-powerpoint", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const name = url.searchParams.get("name");
  const doc = url.searchParams.get("doc");
  let stored: string | null = null;
  let download = false;
  let fileName = "file";

  if (doc) {
    const id = parseInt(doc, 10);
    if (isNaN(id)) return new Response("Not found", { status: 404 });
    const row = getDb().prepare("SELECT id, title, stored_name, file_name, building_id FROM documents WHERE id = ?").get(id) as { id: number; title: string; stored_name: string | null; file_name: string | null; building_id: number | null } | undefined;
    if (!row || !row.stored_name) return new Response("Not found", { status: 404 });
    if (!GLOBAL_ROLES.has(user.role) && user.role !== "super_admin") {
      let allowed = false;
      try { allowed = canAccessRow(user, "documents", id); } catch { allowed = false; }
      if (user.role === "landlord" && row.building_id) {
        const owns = getDb().prepare("SELECT 1 FROM buildings WHERE id = ? AND landlord_id = ?").get(row.building_id, user.landlord_id ?? -1);
        if (owns) allowed = true;
      }
      if (!allowed) return new Response("Forbidden", { status: 403 });
    }
    stored = row.stored_name;
    download = true;
    fileName = row.file_name || row.title || "document";
  } else if (name) {
    stored = path.basename(name);
  }
  if (!stored) return new Response("Not found", { status: 404 });
  const full = path.join(UPLOAD_DIR, path.basename(stored));
  if (!fs.existsSync(full)) return new Response("File is missing from storage", { status: 404 });
  const ext = path.extname(full).toLowerCase();
  const data = fs.readFileSync(full);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName.replace(/[^\w.\- ]+/g, "_")}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
