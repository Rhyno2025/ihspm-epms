"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser, requirePerm, clientIp, canAccessRow, can } from "@/lib/auth";
import { getDb, audit, notify } from "@/lib/db";
import { getModule } from "@/lib/modules";
import { saveRecord, deleteRecord } from "@/lib/crud";

export type SaveState = { error?: string } | undefined;

export async function saveModuleAction(_prev: SaveState, form: FormData): Promise<SaveState> {
  const user = await requireUser();
  const key = String(form.get("__module") || "");
  const idRaw = String(form.get("__id") || "");
  const mod = getModule(key);
  if (!mod) return { error: "Unknown module." };
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) return { error: "You do not have access to this module." };
  if (idRaw) {
    await requirePerm(mod.perm, "edit");
  } else {
    await requirePerm(mod.perm, "create");
  }
  const ip = await clientIp();
  const id = idRaw ? parseInt(idRaw, 10) : null;
  const result = await saveRecord(user, mod, id, form, ip);
  if (!result.ok) return { error: result.error || "Could not save the record." };
  revalidatePath(`/${key}`);
  revalidatePath("/dashboard");
  const back = String(form.get("__back") || `/${key}`);
  redirect(`${back}${back.includes("?") ? "&" : "?"}saved=1`);
}

export async function deleteModuleAction(form: FormData) {
  const user = await requireUser();
  const key = String(form.get("__module") || "");
  const id = parseInt(String(form.get("__id") || ""), 10);
  const back = String(form.get("__back") || `/${key}`);
  const mod = getModule(key);
  if (!mod || !id) redirect(`${back}?error=${encodeURIComponent("Invalid delete request.")}`);
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) redirect(`${back}?error=${encodeURIComponent("You do not have access to this module.")}`);
  if (!can(user, mod.perm, "delete")) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("You do not have permission to delete records in this module.")}`);
  const ip = await clientIp();
  const res = deleteRecord(user, mod, id, ip);
  revalidatePath(`/${key}`);
  if (!res.ok) redirect(`${back}?error=${encodeURIComponent(res.error || "Could not delete the record.")}`);
  redirect(`${back}${back.includes("?") ? "&" : "?"}deleted=1`);
}

export async function addTaskCommentAction(form: FormData) {
  const user = await requireUser();
  const taskId = parseInt(String(form.get("taskId") || ""), 10);
  const comment = String(form.get("comment") || "").trim().slice(0, 3000);
  if (!taskId || !comment) redirect(`/tasks/${taskId || ""}?error=${encodeURIComponent("Write a comment first.")}`);
  if (!canAccessRow(user, "tasks", taskId)) redirect(`/tasks/${taskId}?error=${encodeURIComponent("You do not have access to this task.")}`);
  const db = getDb();
  const task = db.prepare("SELECT id, title, assigned_to, created_by FROM tasks WHERE id = ?").get(taskId) as { id: number; title: string; assigned_to: number | null; created_by: number | null } | undefined;
  if (!task) redirect("/tasks?error=" + encodeURIComponent("Task not found."));
  db.prepare("INSERT INTO task_comments (task_id, user_id, comment) VALUES (?,?,?)").run(taskId, user.id, comment);
  audit(user, "comment", "tasks", taskId, "Task comment added");
  for (const uid of new Set([task.assigned_to, task.created_by])) {
    if (uid && uid !== user.id) notify(uid, "New comment on task", `${user.name} commented on "${task.title}"`, `/tasks/${taskId}`, "task");
  }
  revalidatePath(`/tasks/${taskId}`);
  redirect(`/tasks/${taskId}?saved=1`);
}
