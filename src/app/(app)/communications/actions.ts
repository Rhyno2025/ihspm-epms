"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, clientIp, canAccessRow, can } from "@/lib/auth";
import { getDb, setSetting, getSetting, audit, nowIso } from "@/lib/db";
import {
  COMM_CATEGORIES, TRIGGERS, TARGET_AUDIENCES, canManageComms, canBroadcast, canAdminChannels, isStaff,
} from "@/lib/comm";
import { publishAnnouncement, runCommunicationEngine, placeholderPreview, testSendToUser } from "@/lib/comm-engine";

export type ActionState = { error?: string; success?: string } | undefined;

function intOrNull(v: FormDataEntryValue | null): number | null {
  if (v == null || String(v).trim() === "") return null;
  const n = parseInt(String(v), 10);
  return isNaN(n) ? null : n;
}

/* --------------------------------- rules --------------------------------- */

export async function saveRuleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canManageComms(user)) return { error: "You do not have permission to manage automations." };
  const db = getDb();
  const id = intOrNull(form.get("id"));
  const name = String(form.get("name") || "").trim().slice(0, 160);
  const trigger = String(form.get("trigger_event") || "");
  const category = String(form.get("category") || "");
  const subject = String(form.get("subject") || "").trim().slice(0, 250);
  const body = String(form.get("body") || "").trim().slice(0, 8000);
  if (!name) return { error: "Rule name is required." };
  if (!TRIGGERS.some(t => t.key === trigger)) return { error: "Select a valid trigger event." };
  if (!COMM_CATEGORIES.includes(category)) return { error: "Select a valid message category." };
  if (!subject || !body) return { error: "Message subject and body are required." };
  const channel = String(form.get("channel") || "default");
  if (!["default", "in-app", "email", "sms", "in-app,email", "in-app,sms", "email,sms", "in-app,email,sms"].includes(channel)) return { error: "Invalid delivery channel." };
  const priority = ["Normal", "Important", "Urgent"].includes(String(form.get("priority"))) ? String(form.get("priority")) : "Normal";
  const audience = TRIGGERS.find(t => t.key === trigger)?.audience || "Tenants";
  const templateId = intOrNull(form.get("template_id"));
  const countryId = intOrNull(form.get("country_id"));
  const buildingId = intOrNull(form.get("building_id"));
  const offset = Math.max(0, Math.min(365, parseInt(String(form.get("offset_days") || "0"), 10) || 0));
  const repeat = Math.max(0, Math.min(365, parseInt(String(form.get("repeat_interval_days") || "0"), 10) || 0));
  const escalate = Math.max(0, Math.min(365, parseInt(String(form.get("escalate_after_days") || "0"), 10) || 0));
  const requiresAction = form.get("requires_action") === "on" ? 1 : 0;
  const responseDays = intOrNull(form.get("response_days"));
  const active = form.get("active") === "on" ? 1 : 0;
  const description = String(form.get("description") || "").trim().slice(0, 600);

  if (countryId && !db.prepare("SELECT 1 FROM countries WHERE id = ?").get(countryId)) return { error: "Selected country does not exist." };
  if (buildingId && !db.prepare("SELECT 1 FROM buildings WHERE id = ?").get(buildingId)) return { error: "Selected building does not exist." };
  if (templateId && !db.prepare("SELECT 1 FROM comm_templates WHERE id = ?").get(templateId)) return { error: "Selected template does not exist." };

  if (id) {
    const existing = db.prepare("SELECT id FROM comm_rules WHERE id = ?").get(id);
    if (!existing) return { error: "Automation rule not found." };
    db.prepare(`UPDATE comm_rules SET name = ?, description = ?, category = ?, trigger_event = ?, target_audience = ?, channel = ?, subject = ?, body = ?,
      offset_days = ?, repeat_interval_days = ?, escalate_after_days = ?, priority = ?, requires_action = ?, response_days = ?, active = ?,
      template_id = ?, country_id = ?, building_id = ?, updated_at = ? WHERE id = ?`)
      .run(name, description || null, category, trigger, audience, channel, subject, body, offset, repeat, escalate, priority, requiresAction, responseDays, active, templateId, countryId, buildingId, nowIso(), id);
    audit(user, "automation_update", "communications", id, `Automation rule "${name}" updated`, await clientIp());
  } else {
    const info = db.prepare(`INSERT INTO comm_rules (name, description, category, trigger_event, target_audience, channel, subject, body,
      offset_days, repeat_interval_days, escalate_after_days, priority, requires_action, response_days, active, template_id, country_id, building_id, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(name, description || null, category, trigger, audience, channel, subject, body, offset, repeat, escalate, priority, requiresAction, responseDays, active, templateId, countryId, buildingId, user.id);
    audit(user, "automation_create", "communications", Number(info.lastInsertRowid), `Automation rule "${name}" created`, await clientIp());
  }
  revalidatePath("/communications/automations");
  redirect(`/communications/automations?saved=1`);
}

export async function toggleRuleAction(form: FormData) {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/automations?error=" + encodeURIComponent("Not permitted."));
  const id = intOrNull(form.get("id"));
  if (!id) redirect("/communications/automations");
  const db = getDb();
  const row = db.prepare("SELECT active FROM comm_rules WHERE id = ?").get(id) as { active: number } | undefined;
  if (row) {
    db.prepare("UPDATE comm_rules SET active = ?, updated_at = ? WHERE id = ?").run(row.active ? 0 : 1, nowIso(), id);
    audit(user, "automation_toggle", "communications", id, `Automation rule ${row.active ? "deactivated" : "activated"}`);
  }
  revalidatePath("/communications/automations");
  redirect("/communications/automations?toggled=1");
}

export async function deleteRuleAction(form: FormData) {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/automations?error=" + encodeURIComponent("Not permitted."));
  const id = intOrNull(form.get("id"));
  if (id) {
    const row = getDb().prepare("SELECT name FROM comm_rules WHERE id = ?").get(id) as { name: string } | undefined;
    getDb().prepare("DELETE FROM comm_rules WHERE id = ?").run(id);
    audit(user, "automation_delete", "communications", id, `Automation rule "${row?.name || id}" deleted`);
  }
  revalidatePath("/communications/automations");
  redirect("/communications/automations?deleted=1");
}

/** Test-send the current draft rule content to the signed-in user only. */
export async function testSendDraftAction(payload: { subject: string; body: string; priority?: string }): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!isStaff(user)) return { ok: false, message: "Only staff users can send test messages." };
  const subject = placeholderPreview(String(payload.subject || "Test message"));
  const body = placeholderPreview(String(payload.body || ""));
  if (!body.trim()) return { ok: false, message: "Write the message body before testing." };
  const ok = testSendToUser(user.id, subject.slice(0, 200), body, payload.priority || "Normal");
  return { ok, message: ok ? "Test notification sent to your account (in-app and registered mobile devices)." : "Could not create the test notification." };
}

/* -------------------------------- templates -------------------------------- */

export async function saveTemplateAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canManageComms(user)) return { error: "You do not have permission to edit templates." };
  const db = getDb();
  const id = intOrNull(form.get("id"));
  const name = String(form.get("name") || "").trim().slice(0, 120);
  const category = String(form.get("category") || "").trim();
  const subject = String(form.get("subject") || "").trim().slice(0, 250);
  const body = String(form.get("body") || "").trim().slice(0, 8000);
  const description = String(form.get("description") || "").trim().slice(0, 400);
  const channel = String(form.get("channel") || "default");
  const active = form.get("active") === "on" ? 1 : 0;
  if (!name || !category || !subject || !body) return { error: "Name, category, subject and body are required." };
  if (!COMM_CATEGORIES.includes(category)) return { error: "Select a valid category." };
  if (!["default", "in-app", "email", "sms", "in-app,email", "in-app,sms", "email,sms", "in-app,email,sms"].includes(channel)) return { error: "Invalid channel." };
  try {
    if (id) {
      const existing = db.prepare("SELECT id FROM comm_templates WHERE id = ?").get(id);
      if (!existing) return { error: "Template not found." };
      db.prepare("UPDATE comm_templates SET name = ?, category = ?, description = ?, subject = ?, body = ?, channel = ?, active = ?, updated_at = ? WHERE id = ?")
        .run(name, category, description || null, subject, body, channel, active, nowIso(), id);
      audit(user, "template_update", "communications", id, `Template "${name}" updated`, await clientIp());
    } else {
      const info = db.prepare("INSERT INTO comm_templates (name, category, description, subject, body, channel, active, is_system, created_by) VALUES (?,?,?,?,?,?,?,0,?)")
        .run(name, category, description || null, subject, body, channel, active, user.id);
      audit(user, "template_create", "communications", Number(info.lastInsertRowid), `Template "${name}" created`, await clientIp());
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("UNIQUE")) return { error: "A template with this name already exists." };
    return { error: "Could not save the template." };
  }
  revalidatePath("/communications/templates");
  return { success: `Template "${name}" saved.` };
}

export async function toggleTemplateAction(form: FormData) {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/templates?error=" + encodeURIComponent("Not permitted."));
  const id = intOrNull(form.get("id"));
  if (id) {
    const row = getDb().prepare("SELECT active FROM comm_templates WHERE id = ?").get(id) as { active: number } | undefined;
    if (row) {
      getDb().prepare("UPDATE comm_templates SET active = ?, updated_at = ? WHERE id = ?").run(row.active ? 0 : 1, nowIso(), id);
      audit(user, "template_toggle", "communications", id, `Template ${row.active ? "deactivated" : "activated"}`);
    }
  }
  revalidatePath("/communications/templates");
  redirect("/communications/templates?toggled=1");
}

export async function deleteTemplateAction(form: FormData) {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/templates?error=" + encodeURIComponent("Not permitted."));
  const id = intOrNull(form.get("id"));
  if (id) {
    const row = getDb().prepare("SELECT name, is_system FROM comm_templates WHERE id = ?").get(id) as { name: string; is_system: number } | undefined;
    if (row && !row.is_system) {
      getDb().prepare("UPDATE comm_rules SET template_id = NULL WHERE template_id = ?").run(id);
      getDb().prepare("DELETE FROM comm_templates WHERE id = ?").run(id);
      audit(user, "template_delete", "communications", id, `Template "${row.name}" deleted`);
    }
  }
  revalidatePath("/communications/templates");
  redirect("/communications/templates?deleted=1");
}

/* ------------------------------- announcements ------------------------------- */

export async function saveAnnouncementAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!isStaff(user) || !can(user, "communications", "create")) return { error: "You do not have permission to publish announcements." };
  const db = getDb();
  const title = String(form.get("title") || "").trim().slice(0, 200);
  const body = String(form.get("body") || "").trim().slice(0, 6000);
  const category = COMM_CATEGORIES.includes(String(form.get("category"))) ? String(form.get("category")) : "General Announcement";
  const targetType = String(form.get("target_type") || "");
  const targetId = intOrNull(form.get("target_id"));
  const priority = ["Normal", "Important", "Urgent"].includes(String(form.get("priority"))) ? String(form.get("priority")) : "Normal";
  const recurrence = ["None", "Daily", "Weekly", "Monthly"].includes(String(form.get("recurrence"))) ? String(form.get("recurrence")) : "None";
  const channels = form.getAll("channels").map(String).filter(c => ["in-app", "email", "sms"].includes(c));
  if (!title || !body) return { error: "Title and message body are required." };
  if (!TARGET_AUDIENCES.some(t => t.key === targetType)) return { error: "Select a valid target audience." };
  if (channels.length === 0) return { error: "Select at least one delivery channel." };
  const needsTarget = ["Department", "Building Team", "Region Team", "Building Tenants", "Selected Tenants"].includes(targetType);
  if (needsTarget && !targetId) return { error: "Select the department, building, region or tenant for this audience." };

  let departmentId: number | null = null;
  let countryId: number | null = null;
  let buildingId: number | null = null;
  if (targetType === "Department") {
    const d = db.prepare("SELECT id FROM departments WHERE id = ?").get(targetId) as { id: number } | undefined;
    if (!d) return { error: "Department not found." };
    departmentId = d.id;
  } else if (["Building Team", "Building Tenants"].includes(targetType)) {
    const b = db.prepare("SELECT id, country_id FROM buildings WHERE id = ?").get(targetId) as { id: number; country_id: number } | undefined;
    if (!b) return { error: "Building not found." };
    buildingId = b.id; countryId = b.country_id;
  } else if (targetType === "Region Team") {
    const c = db.prepare("SELECT id FROM countries WHERE id = ?").get(targetId) as { id: number } | undefined;
    if (!c) return { error: "Country / region not found." };
    countryId = c.id;
  } else if (targetType === "Selected Tenants") {
    const t = db.prepare("SELECT id, country_id FROM tenants WHERE id = ?").get(targetId) as { id: number; country_id: number | null } | undefined;
    if (!t) return { error: "Tenant not found." };
    countryId = t.country_id;
  }

  // Permission: management can broadcast. Other staff can target their own department / building / tenant.
  if (!canBroadcast(user)) {
    const allowed = targetType === "Department" && departmentId === user.department_id
      || targetType === "Building Tenants" && buildingId != null && canAccessRow(user, "buildings", buildingId)
      || targetType === "Selected Tenants" && targetId != null && !!db.prepare(`SELECT 1 FROM leases l WHERE l.tenant_id = ? AND l.status = 'Active' AND l.building_id IN (SELECT id FROM buildings WHERE id = ?)`).get(targetId, buildingId ?? user.building_id ?? -1);
    if (!allowed) return { error: "Only authorised management can publish to this audience. You can target your own department or building tenants." };
  }

  const schedRaw = String(form.get("scheduled_for") || "").trim();
  let scheduledFor: string | null = null;
  if (schedRaw) {
    const d = new Date(schedRaw);
    if (isNaN(d.getTime())) return { error: "Scheduled date and time is not valid." };
    scheduledFor = d.toISOString().slice(0, 19).replace("T", " ");
  }
  const expiresRaw = String(form.get("expires_at") || "").trim();
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw) ? `${expiresRaw} 23:59:59` : null;
  const now = nowIso();
  const startNow = !scheduledFor || scheduledFor <= now;
  const status = startNow ? "Published" : "Scheduled";

  const info = db.prepare(`INSERT INTO announcements (title, body, department_id, country_id, created_by, created_at, target_type, target_id, building_id,
      priority, category, scheduled_for, recurrence, status, published_at, expires_at, channels)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(title, body, departmentId, countryId, user.id, now, targetType, targetId, buildingId, priority, category, scheduledFor, recurrence, status, startNow ? now : null, expiresAt, channels.join(","));
  const annId = Number(info.lastInsertRowid);
  let queued = 0;
  if (startNow) queued = publishAnnouncement(annId, `manual:${annId}`);
  audit(user, "announcement_create", "communications", annId, `Announcement "${title}" ${startNow ? "published" : "scheduled"} for ${targetType}`, await clientIp());
  revalidatePath("/communications/announcements");
  revalidatePath("/communications");
  return {
    success: startNow
      ? `Announcement published to ${targetType}. ${queued} delivery item(s) queued. Delivery status shows on this page.`
      : `Announcement scheduled for ${(scheduledFor || "").replace("T", " ")} UTC. It will be delivered by the background engine for ${targetType}.`,
  };
}

export async function publishAnnouncementNowAction(form: FormData) {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/announcements?error=" + encodeURIComponent("Not permitted."));
  const id = intOrNull(form.get("id"));
  if (id) {
    const a = getDb().prepare("SELECT id, title, status FROM announcements WHERE id = ?").get(id) as { id: number; title: string; status: string } | undefined;
    if (a && a.status !== "Published") {
      const now = nowIso();
      getDb().prepare("UPDATE announcements SET status = 'Published', published_at = ? WHERE id = ?").run(now, id);
      publishAnnouncement(id, `now:${id}:${now}`);
      audit(user, "announcement_publish", "communications", id, `Announcement "${a.title}" published now`);
    }
  }
  revalidatePath("/communications/announcements");
  redirect("/communications/announcements?published=1");
}

export async function cancelAnnouncementAction(form: FormData) {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/announcements?error=" + encodeURIComponent("Not permitted."));
  const id = intOrNull(form.get("id"));
  if (id) {
    getDb().prepare("UPDATE announcements SET status = 'Cancelled' WHERE id = ? AND status = 'Scheduled'").run(id);
    audit(user, "announcement_cancel", "communications", id, "Scheduled announcement cancelled");
  }
  revalidatePath("/communications/announcements");
  redirect("/communications/announcements?cancelled=1");
}

/* --------------------------------- settings --------------------------------- */

export async function saveChannelSettingsAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminChannels(user)) return { error: "Only Super Admin, IT Admin, CEO or Managing Director can change channel settings." };
  const keys = ["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from", "smtp_secure", "sms_gateway_url", "sms_gateway_key", "sms_sender", "vapid_subject", "rent_due_day", "payment_instructions", "support_contact"];
  for (const k of keys) {
    if (!form.has(k)) continue;
    let v = String(form.get(k) || "").trim();
    if (k === "rent_due_day") {
      const n = parseInt(v, 10);
      if (isNaN(n) || n < 1 || n > 28) return { error: "Rent due day must be between 1 and 28." };
      v = String(n);
    }
    if (k === "smtp_port") {
      const n = parseInt(v, 10);
      if (isNaN(n) || n < 1 || n > 65535) return { error: "SMTP port is not valid." };
      v = String(n);
    }
    if (k === "smtp_secure") v = form.get(k) === "on" ? "1" : "0";
    if (k === "smtp_pass" && v === "") continue; // keep existing password when field is left blank
    setSetting(k, v);
  }
  audit(user, "comm_settings_update", "communications", null, "Communication channel settings updated", await clientIp());
  revalidatePath("/communications/settings");
  return { success: "Communication settings saved. Channel status values now reflect the new configuration." };
}

export async function saveChannelMapAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canAdminChannels(user)) return { error: "Not permitted." };
  const map: Record<string, string> = {};
  for (const cat of COMM_CATEGORIES) {
    const list = form.getAll(`cat_${cat}`).map(String).filter(c => ["in-app", "email", "sms"].includes(c));
    map[cat] = list.length > 0 ? list.join(",") : "";
  }
  setSetting("comm_channel_map", JSON.stringify(map));
  audit(user, "comm_channel_map_update", "communications", null, "Category channel preferences updated", await clientIp());
  revalidatePath("/communications/settings");
  return { success: "Category channel preferences saved. Rules using “Category default” now use these channels." };
}

export async function runEngineNowAction() {
  const user = await requireUser();
  if (!canManageComms(user)) redirect("/communications/settings?error=" + encodeURIComponent("Not permitted."));
  await runCommunicationEngine(true);
  audit(user, "comm_engine_run", "communications", null, "Communication engine run manually", await clientIp());
  revalidatePath("/communications");
  revalidatePath("/communications/settings");
  redirect("/communications/settings?ran=1");
}

export async function clearSmtpPasswordAction(): Promise<void> {
  const user = await requireUser();
  if (!canAdminChannels(user)) return;
  setSetting("smtp_pass", "");
  audit(user, "comm_settings_update", "communications", null, "SMTP password cleared");
  revalidatePath("/communications/settings");
}
