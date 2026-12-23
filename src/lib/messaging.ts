import { getDb, audit, notify, nowIso } from "./db";
import { canAccessRow, type SessionUser } from "./auth";
import { saveUpload } from "./crud";
import { canBroadcast, canManageComms, canRequireAction, isStaff } from "./comm";

export type RecipientUser = { id: number; name: string; email: string; role: string; department_id: number | null };

const RATE_BUCKETS = new Map<string, { start: number; count: number; recipients: number }>();

/** Simple in-process rate limit for message sending and bulk messaging. */
export function checkMessageRate(user: SessionUser, recipientCount: number, broadcast: boolean): string | null {
  const key = `u:${user.id}`;
  const now = Date.now();
  const b = RATE_BUCKETS.get(key);
  const windowMs = 60_000;
  const fresh = !b || now - b.start > windowMs;
  const cur = fresh ? { start: now, count: 0, recipients: 0 } : b!;
  if (cur.count >= 20) return "Rate limit reached: you can send at most 20 messages per minute. Try again shortly.";
  if (!broadcast && cur.recipients + recipientCount > 200) return "Rate limit reached: too many recipients in one minute. Wait before sending again.";
  if (broadcast && recipientCount > 2500) return "This message has more than 2,500 recipients. Split it into smaller groups.";
  cur.count += 1;
  cur.recipients += recipientCount;
  RATE_BUCKETS.set(key, cur);
  return null;
}

export type TargetInput = { targetType: string; targetId?: string | number | null; recipientIds?: number[] };

/** Resolve the target audience to active staff users. Enforces scope rules and permissions. */
export function resolveStaffRecipients(user: SessionUser, input: TargetInput): { users: RecipientUser[]; error?: string; broadcast: boolean } {
  const db = getDb();
  const staffWhere = "active = 1 AND role NOT IN ('landlord','tenant')";
  const type = input.targetType || "individual";
  const tid = input.targetId != null && input.targetId !== "" ? Number(input.targetId) : null;

  if (type === "individual") {
    const list = (input.recipientIds || []).map(Number).filter(n => n > 0);
    if (list.length !== 1) return { users: [], error: "Select one employee.", broadcast: false };
    const u = db.prepare(`SELECT id, name, email, role, department_id FROM users WHERE id = ? AND ${staffWhere}`).get(list[0]) as RecipientUser | undefined;
    if (!u) return { users: [], error: "Selected employee is not an active staff user.", broadcast: false };
    if (u.id === user.id) return { users: [], error: "You cannot send a message to yourself.", broadcast: false };
    return { users: [u], broadcast: false };
  }
  if (type === "selected") {
    const ids = [...new Set((input.recipientIds || []).map(Number).filter(n => n > 0))];
    if (ids.length === 0) return { users: [], error: "Select at least one employee.", broadcast: false };
    const cap = canBroadcast(user) ? 500 : 50;
    if (ids.length > cap) return { users: [], error: `You can send to at most ${cap} selected employees in one message.`, broadcast: false };
    const rows = db.prepare(`SELECT id, name, email, role, department_id FROM users WHERE id IN (${ids.map(() => "?").join(",")}) AND ${staffWhere}`).all(...ids) as RecipientUser[];
    const filtered = rows.filter(r => r.id !== user.id);
    if (filtered.length === 0) return { users: [], error: "No valid staff recipients were selected.", broadcast: false };
    return { users: filtered, broadcast: filtered.length > 10 };
  }
  if (type === "department") {
    if (!tid) return { users: [], error: "Select a department.", broadcast: true };
    const dept = db.prepare("SELECT id, name FROM departments WHERE id = ?").get(tid) as { id: number; name: string } | undefined;
    if (!dept) return { users: [], error: "Department not found.", broadcast: true };
    const allowed = canBroadcast(user) || user.department_id === tid || /_(manager|director)$/.test(user.role);
    if (!allowed) return { users: [], error: "You can send to your own department only.", broadcast: true };
    const rows = db.prepare(`SELECT id, name, email, role, department_id FROM users WHERE department_id = ? AND ${staffWhere} AND id != ?`).all(tid, user.id) as RecipientUser[];
    return { users: rows, broadcast: true };
  }
  if (type === "building") {
    if (!tid) return { users: [], error: "Select a building.", broadcast: true };
    const b = db.prepare("SELECT id, country_id, manager_id FROM buildings WHERE id = ?").get(tid) as { id: number; country_id: number; manager_id: number | null } | undefined;
    if (!b) return { users: [], error: "Building not found.", broadcast: true };
    if (!canBroadcast(user) && !["property_manager", "building_manager"].includes(user.role) && user.building_id !== tid) {
      return { users: [], error: "You do not have permission to message this building team.", broadcast: true };
    }
    if (["property_manager", "building_manager"].includes(user.role) && !canAccessRow(user, "buildings", tid)) {
      return { users: [], error: "This building is outside your access scope.", broadcast: true };
    }
    const rows = db.prepare(`SELECT id, name, email, role, department_id FROM users WHERE ${staffWhere} AND id != ? AND (building_id = ? OR id = ?
      OR (role IN ('property_manager','building_manager') AND building_id IS NULL AND country_id = ?))`).all(user.id, tid, b.manager_id ?? -1, b.country_id) as RecipientUser[];
    return { users: rows, broadcast: true };
  }
  if (type === "region") {
    if (!tid) return { users: [], error: "Select a country / region.", broadcast: true };
    if (!canBroadcast(user)) return { users: [], error: "Only management can message a whole regional team.", broadcast: true };
    if (user.role === "country_director" && user.country_id && user.country_id !== tid) return { users: [], error: "You can message your own country only.", broadcast: true };
    const rows = db.prepare(`SELECT id, name, email, role, department_id FROM users WHERE country_id = ? AND ${staffWhere} AND id != ?`).all(tid, user.id) as RecipientUser[];
    return { users: rows, broadcast: true };
  }
  if (type === "all") {
    if (!canBroadcast(user)) return { users: [], error: "Only authorised management can send a message to all employees.", broadcast: true };
    const rows = db.prepare(`SELECT id, name, email, role, department_id FROM users WHERE ${staffWhere} AND id != ?`).all(user.id) as RecipientUser[];
    return { users: rows, broadcast: true };
  }
  return { users: [], error: "Invalid recipient group.", broadcast: false };
}

async function saveAttachments(files: File[], userId: number): Promise<{ files: { stored: string; name: string; mime: string; size: number }[]; error?: string }> {
  const list = files.filter(f => f && f.size > 0);
  if (list.length > 5) return { files: [], error: "You can attach at most 5 files to one message." };
  const out: { stored: string; name: string; mime: string; size: number }[] = [];
  for (const f of list) {
    const up = await saveUpload(f);
    if (up.error) return { files: [], error: up.error };
    out.push({ stored: up.stored!, name: up.name!, mime: up.mime!, size: up.size! });
  }
  return { files: out };
}

export type ComposeInput = {
  targetType: string; targetId?: string | number | null; recipientIds?: number[];
  subject: string; body: string; priority?: string; requiresAction?: boolean; responseDeadline?: string | null;
};

export async function createThread(user: SessionUser, input: ComposeInput, files: File[] = [], extra?: { forwardedFrom?: number; copyAttachmentsFrom?: number; ip?: string }): Promise<{ ok: boolean; conversationId?: number; error?: string; recipients?: number }> {
  const db = getDb();
  if (!isStaff(user)) return { ok: false, error: "Portal users cannot use internal staff messaging." };
  const subject = String(input.subject || "").trim().slice(0, 200) || "(No subject)";
  const body = String(input.body || "").trim().slice(0, 8000);
  if (!body) return { ok: false, error: "Write a message body." };
  const priority = ["Normal", "Important", "Urgent"].includes(input.priority || "") ? input.priority! : "Normal";
  const target = resolveStaffRecipients(user, input);
  if (target.error) return { ok: false, error: target.error };
  if (target.users.length === 0) return { ok: false, error: "No active recipients match this audience." };
  let requiresAction = !!input.requiresAction;
  if (requiresAction && !canRequireAction(user)) return { ok: false, error: "You do not have permission to send messages that require a response." };
  let deadline: string | null = null;
  if (requiresAction) {
    const raw = String(input.responseDeadline || "").trim();
    if (raw) {
      const d = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
      if (isNaN(d.getTime())) return { ok: false, error: "Response deadline is not a valid date and time." };
      deadline = d.toISOString().slice(0, 19).replace("T", " ");
    } else {
      // Default: 3 working days from now.
      const d = new Date(Date.now() + 3 * 86400000);
      deadline = d.toISOString().slice(0, 19).replace("T", " ");
    }
  }
  const rateErr = checkMessageRate(user, target.users.length, target.broadcast);
  if (rateErr) return { ok: false, error: rateErr };
  const saved = await saveAttachments(files, user.id);
  if (saved.error) return { ok: false, error: saved.error };

  try {
    const convId = db.transaction(() => {
      const now = nowIso();
      const conv = db.prepare("INSERT INTO conversations (subject, type, created_by, created_at, updated_at) VALUES (?,?,?,?,?)")
        .run(subject, target.users.length > 1 ? "group" : "direct", user.id, now, now);
      const cid = Number(conv.lastInsertRowid);
      const addPart = db.prepare("INSERT OR IGNORE INTO conversation_participants (conversation_id, user_id, last_read_at) VALUES (?,?,?)");
      addPart.run(cid, user.id, now);
      for (const r of target.users) addPart.run(cid, r.id, null);
      const msg = db.prepare(`INSERT INTO comm_messages (conversation_id, sender_id, subject, body, priority, requires_action, response_deadline, forwarded_from, created_at)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(cid, user.id, subject, body, priority, requiresAction ? 1 : 0, deadline, extra?.forwardedFrom ?? null, now);
      const mid = Number(msg.lastInsertRowid);
      const addRcpt = db.prepare("INSERT OR IGNORE INTO message_recipients (message_id, conversation_id, user_id, status, delivered_at) VALUES (?,?,?,?,?)");
      for (const r of target.users) addRcpt.run(mid, cid, r.id, "Delivered", now);
      const addAtt = db.prepare("INSERT INTO comm_attachments (message_id, file_name, stored_name, mime, size, uploaded_by) VALUES (?,?,?,?,?,?)");
      for (const f of saved.files) addAtt.run(mid, f.name, f.stored, f.mime, f.size, user.id);
      if (extra?.copyAttachmentsFrom) {
        const src = db.prepare("SELECT file_name, stored_name, mime, size FROM comm_attachments WHERE message_id = ?").all(extra.copyAttachmentsFrom) as { file_name: string; stored_name: string; mime: string; size: number }[];
        for (const s of src) addAtt.run(mid, s.file_name, s.stored_name, s.mime, s.size, user.id);
      }
      return cid;
    })();

    for (const r of target.users) {
      notify(r.id, `${requiresAction ? "Action required" : "New message"} from ${user.name}: ${subject}`.slice(0, 180), body.slice(0, 180), `/messages/${convId}`, "message", {
        priority: priority === "Urgent" ? "Urgent" : priority === "Important" ? "Important" : "Normal",
        category: "Employee Message", senderName: user.name,
      });
    }
    audit(user, "message_send", "communications", convId, `Message "${subject}" sent to ${target.users.length} recipient(s) via ${input.targetType}`, extra?.ip);
    return { ok: true, conversationId: convId, recipients: target.users.length };
  } catch (e) {
    return { ok: false, error: `Could not send the message: ${e instanceof Error ? e.message.slice(0, 120) : "unknown error"}` };
  }
}

export function isParticipant(userId: number, convId: number): boolean {
  return !!getDb().prepare("SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ? AND deleted_at IS NULL").get(convId, userId);
}

export function markThreadRead(userId: number, convId: number) {
  if (!isParticipant(userId, convId)) return;
  const db = getDb();
  const now = nowIso();
  db.prepare(`UPDATE message_recipients SET status = 'Read', read_at = COALESCE(read_at, ?)
    WHERE user_id = ? AND conversation_id = ? AND status IN ('Sent','Delivered') AND message_id IN (SELECT id FROM comm_messages WHERE sender_id != ?)`)
    .run(now, userId, convId, userId);
  db.prepare("UPDATE conversation_participants SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?").run(now, convId, userId);
}

export type ThreadMessage = {
  id: number; conversation_id: number; sender_id: number; sender_name: string; sender_role: string; subject: string | null; body: string;
  priority: string; requires_action: number; response_deadline: string | null; closed_at: string | null; edited_at: string | null;
  deleted_at: string | null; created_at: string; recipients: RecipientStatus[]; attachments: AttachmentRow[];
};

export type RecipientStatus = { id: number; user_id: number; name: string; status: string; delivered_at: string | null; read_at: string | null; acknowledged_at: string | null; responded_at: string | null; response_text: string | null; response_attachment_id: number | null; escalated_at: string | null; reminder_sent_at: string | null };
export type AttachmentRow = { id: number; message_id: number; file_name: string; stored_name: string; mime: string; size: number };

/** Load a conversation only for its participants. Other users get null. */
export function getThread(user: SessionUser, convId: number) {
  const db = getDb();
  if (!isParticipant(user.id, convId)) return null;
  markThreadRead(user.id, convId);
  const conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(convId) as { id: number; subject: string | null; type: string; created_by: number; created_at: string; updated_at: string } | undefined;
  if (!conv) return null;
  const participants = db.prepare(`SELECT u.id, u.name, u.role, p.archived, p.important, p.last_read_at FROM conversation_participants p JOIN users u ON u.id = p.user_id WHERE p.conversation_id = ? ORDER BY u.name`).all(convId) as { id: number; name: string; role: string; archived: number; important: number; last_read_at: string | null }[];
  const msgs = db.prepare(`SELECT m.*, u.name AS sender_name, u.role AS sender_role FROM comm_messages m JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = ? ORDER BY m.id ASC`).all(convId) as (Omit<ThreadMessage, "recipients" | "attachments">)[];
  const rcptStmt = db.prepare(`SELECT r.*, u.name FROM message_recipients r JOIN users u ON u.id = r.user_id WHERE r.message_id = ? ORDER BY u.name`);
  const attStmt = db.prepare("SELECT id, message_id, file_name, stored_name, mime, size FROM comm_attachments WHERE message_id = ? ORDER BY id");
  const messages: ThreadMessage[] = msgs.map(m => ({
    ...m,
    recipients: rcptStmt.all(m.id) as RecipientStatus[],
    attachments: attStmt.all(m.id) as AttachmentRow[],
  }));
  const me = participants.find(p => p.id === user.id);
  return { conv, participants, messages, me };
}

export async function replyToThread(user: SessionUser, convId: number, input: { body: string; priority?: string }, files: File[] = [], ip?: string): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!isParticipant(user.id, convId)) return { ok: false, error: "You do not have access to this conversation." };
  const body = String(input.body || "").trim().slice(0, 8000);
  if (!body) return { ok: false, error: "Write a reply first." };
  const rateErr = checkMessageRate(user, 1, false);
  if (rateErr) return { ok: false, error: rateErr };
  const saved = await saveAttachments(files, user.id);
  if (saved.error) return { ok: false, error: saved.error };
  const priority = ["Normal", "Important", "Urgent"].includes(input.priority || "") ? input.priority! : "Normal";
  const others = db.prepare("SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ? AND deleted_at IS NULL").all(convId, user.id) as { user_id: number }[];
  const conv = db.prepare("SELECT subject FROM conversations WHERE id = ?").get(convId) as { subject: string | null } | undefined;
  const now = nowIso();
  const mid = db.transaction(() => {
    const info = db.prepare("INSERT INTO comm_messages (conversation_id, sender_id, subject, body, priority, created_at) VALUES (?,?,?,?,?,?)")
      .run(convId, user.id, conv ? `Re: ${conv.subject || "(No subject)"}`.slice(0, 200) : null, body, priority, now);
    const id = Number(info.lastInsertRowid);
    for (const o of others) db.prepare("INSERT OR IGNORE INTO message_recipients (message_id, conversation_id, user_id, status, delivered_at) VALUES (?,?,?,?,?)").run(id, convId, o.user_id, "Delivered", now);
    for (const f of saved.files) db.prepare("INSERT INTO comm_attachments (message_id, file_name, stored_name, mime, size, uploaded_by) VALUES (?,?,?,?,?,?)").run(id, f.name, f.stored, f.mime, f.size, user.id);
    db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(now, convId);
    db.prepare("UPDATE conversation_participants SET archived = 0, deleted_at = NULL WHERE conversation_id = ? AND user_id = ?").run(convId, user.id);
    return id;
  })();
  for (const o of others) {
    notify(o.user_id, `New reply from ${user.name}`, body.slice(0, 150), `/messages/${convId}`, "message", { priority: priority === "Urgent" ? "Urgent" : priority === "Important" ? "Important" : "Normal", category: "Employee Message", senderName: user.name });
  }
  audit(user, "message_reply", "communications", mid, `Reply in conversation ${convId}`, ip);
  return { ok: true };
}

export async function forwardMessage(user: SessionUser, messageId: number, input: ComposeInput, files: File[] = [], ip?: string) {
  const db = getDb();
  const msg = db.prepare(`SELECT m.*, u.name AS sender_name FROM comm_messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ? AND m.deleted_at IS NULL`).get(messageId) as { id: number; conversation_id: number; subject: string | null; body: string; sender_name: string; created_at: string; priority: string } | undefined;
  if (!msg) return { ok: false, error: "Message not found." };
  if (!isParticipant(user.id, msg.conversation_id)) return { ok: false, error: "You do not have access to this message." };
  const body = `---------- Forwarded message ----------\nFrom: ${msg.sender_name}\nDate: ${msg.created_at}\nSubject: ${msg.subject || "(No subject)"}\n\n${msg.body}\n\n--------------------\n\n${String(input.body || "").trim()}`;
  return createThread(user, { ...input, body, priority: input.priority || msg.priority }, files, { forwardedFrom: msg.id, copyAttachmentsFrom: msg.id, ip });
}

export async function respondToMessage(user: SessionUser, recipientRowId: number, responseText: string, file?: File | null, ip?: string): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  const row = db.prepare("SELECT * FROM message_recipients WHERE id = ? AND user_id = ?").get(recipientRowId, user.id) as { id: number; message_id: number; conversation_id: number; status: string } | undefined;
  if (!row) return { ok: false, error: "Message not found or not assigned to you." };
  const text = String(responseText || "").trim().slice(0, 6000);
  if (!text) return { ok: false, error: "Write your response before submitting." };
  const msg = db.prepare("SELECT id, conversation_id, sender_id, subject FROM comm_messages WHERE id = ?").get(row.message_id) as { id: number; conversation_id: number; sender_id: number; subject: string | null } | undefined;
  if (!msg) return { ok: false, error: "Message not found." };
  let attachmentId: number | null = null;
  if (file && file.size > 0) {
    const saved = await saveAttachments([file], user.id);
    if (saved.error) return { ok: false, error: saved.error };
    if (saved.files[0]) {
      const att = db.prepare("INSERT INTO comm_attachments (message_id, file_name, stored_name, mime, size, uploaded_by) VALUES (?,?,?,?,?,?)")
        .run(msg.id, saved.files[0].name, saved.files[0].stored, saved.files[0].mime, saved.files[0].size, user.id);
      attachmentId = Number(att.lastInsertRowid);
    }
  }
  const now = nowIso();
  db.prepare("UPDATE message_recipients SET status = 'Responded', read_at = COALESCE(read_at, ?), responded_at = ?, response_text = ?, response_attachment_id = ? WHERE id = ?")
    .run(now, now, text, attachmentId, row.id);
  if (msg.sender_id !== user.id) {
    notify(msg.sender_id, `Response received from ${user.name}`, `${msg.subject || "Your message"} — ${text.slice(0, 120)}`, `/messages/${msg.conversation_id}`, "message", { category: "Employee Message", senderName: user.name });
  }
  audit(user, "message_response", "communications", row.message_id, `Response submitted to message ${row.message_id}`, ip);
  return { ok: true };
}

export function acknowledgeMessage(user: SessionUser, recipientRowId: number, ip?: string): { ok: boolean; error?: string } {
  const db = getDb();
  const row = db.prepare("SELECT r.*, m.sender_id, m.subject, m.conversation_id FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id WHERE r.id = ? AND r.user_id = ?").get(recipientRowId, user.id) as { id: number; message_id: number; sender_id: number; status: string; subject: string | null; conversation_id: number } | undefined;
  if (!row) return { ok: false, error: "Message not found or not assigned to you." };
  const now = nowIso();
  db.prepare("UPDATE message_recipients SET status = 'Acknowledged', read_at = COALESCE(read_at, ?), acknowledged_at = ? WHERE id = ?").run(now, now, row.id);
  if (row.sender_id !== user.id) {
    notify(row.sender_id, `${user.name} acknowledged your message`, row.subject || "Message acknowledged", `/messages/${row.conversation_id}`, "message", { category: "Employee Message", senderName: user.name });
  }
  audit(user, "message_acknowledge", "communications", row.message_id, `Message ${row.message_id} acknowledged`, ip);
  return { ok: true };
}

export function editMessage(user: SessionUser, messageId: number, body: string, subject?: string): { ok: boolean; error?: string } {
  const db = getDb();
  const msg = db.prepare("SELECT * FROM comm_messages WHERE id = ?").get(messageId) as { id: number; conversation_id: number; sender_id: number; created_at: string; deleted_at: string | null } | undefined;
  if (!msg || msg.deleted_at) return { ok: false, error: "Message not found." };
  if (!isParticipant(user.id, msg.conversation_id)) return { ok: false, error: "You do not have access to this message." };
  if (msg.sender_id !== user.id) return { ok: false, error: "Only the sender can edit this message." };
  const created = new Date(msg.created_at.replace(" ", "T") + "Z").getTime();
  if (Date.now() - created > 15 * 60_000) return { ok: false, error: "Messages can only be edited within 15 minutes of sending." };
  const text = String(body || "").trim().slice(0, 8000);
  if (!text) return { ok: false, error: "Message body cannot be empty." };
  db.prepare("UPDATE comm_messages SET body = ?, subject = COALESCE(?, subject), edited_at = ? WHERE id = ?").run(text, subject ? subject.trim().slice(0, 200) : null, nowIso(), messageId);
  audit(user, "message_edit", "communications", messageId, "Message edited");
  return { ok: true };
}

export function deleteMessage(user: SessionUser, messageId: number): { ok: boolean; error?: string } {
  const db = getDb();
  const msg = db.prepare("SELECT * FROM comm_messages WHERE id = ?").get(messageId) as { id: number; conversation_id: number; sender_id: number } | undefined;
  if (!msg) return { ok: false, error: "Message not found." };
  if (!isParticipant(user.id, msg.conversation_id)) return { ok: false, error: "You do not have access to this message." };
  if (msg.sender_id !== user.id && user.role !== "super_admin") return { ok: false, error: "You can delete only your own messages." };
  db.prepare("UPDATE comm_messages SET deleted_at = ?, deleted_by = ?, body = '[Message deleted]' WHERE id = ?").run(nowIso(), user.id, messageId);
  audit(user, "message_delete", "communications", messageId, "Message deleted");
  return { ok: true };
}

export function setThreadFlag(userId: number, convId: number, field: "archived" | "important", value: boolean) {
  if (!isParticipant(userId, convId)) return;
  getDb().prepare(`UPDATE conversation_participants SET ${field === "archived" ? "archived" : "important"} = ? WHERE conversation_id = ? AND user_id = ?`).run(value ? 1 : 0, convId, userId);
}

export function closeThread(user: SessionUser, convId: number): { ok: boolean; error?: string } {
  if (!isParticipant(user.id, convId)) return { ok: false, error: "You do not have access to this conversation." };
  const db = getDb();
  const first = db.prepare("SELECT sender_id FROM comm_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 1").get(convId) as { sender_id: number } | undefined;
  if (!first || (first.sender_id !== user.id && !canManageComms(user))) return { ok: false, error: "Only the sender or communication management can close this thread." };
  const now = nowIso();
  db.prepare("UPDATE message_recipients SET status = 'Closed' WHERE conversation_id = ? AND status IN ('Delivered','Read','Acknowledged','Overdue')").run(convId);
  db.prepare("UPDATE comm_messages SET closed_at = ? WHERE conversation_id = ? AND requires_action = 1").run(now, convId);
  audit(user, "message_close", "communications", convId, "Conversation closed", "");
  return { ok: true };
}

export function unreadCounts(userId: number) {
  const db = getDb();
  const notif = (db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read_at IS NULL").get(userId) as { c: number }).c;
  const msgs = (db.prepare(`SELECT COUNT(*) c FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id
    WHERE r.user_id = ? AND r.read_at IS NULL AND m.sender_id != ? AND m.deleted_at IS NULL`).get(userId, userId) as { c: number }).c;
  return { notifications: notif, messages: msgs };
}

export type ThreadListRow = {
  id: number; subject: string | null; updated_at: string; archived: number; important: number; unread: number;
  last_body: string; last_sender: string; last_priority: string; last_requires_action: number; last_deadline: string | null;
  my_status: string | null; participants: string; sent_by_me: number;
};

export function listThreads(userId: number, opts: { folder?: string; q?: string; priority?: string; status?: string } = {}): ThreadListRow[] {
  const db = getDb();
  const where: string[] = ["p.user_id = ?", "p.deleted_at IS NULL"];
  const params: unknown[] = [userId];
  const folder = opts.folder || "inbox";
  if (folder === "archived") where.push("p.archived = 1");
  else if (folder === "inbox") where.push("p.archived = 0");
  else if (folder === "sent") where.push("p.archived = 0 AND EXISTS (SELECT 1 FROM comm_messages sm WHERE sm.conversation_id = c.id AND sm.sender_id = ?)"), params.push(userId);
  else if (folder === "important") where.push("(p.important = 1 OR EXISTS (SELECT 1 FROM comm_messages im WHERE im.conversation_id = c.id AND im.priority IN ('Important','Urgent')))");
  if (opts.q && opts.q.trim()) {
    const like = `%${opts.q.trim().replace(/[\\%_]/g, m => "\\" + m)}%`;
    where.push(`(c.subject LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM comm_messages qm WHERE qm.conversation_id = c.id AND (qm.body LIKE ? ESCAPE '\\' OR qm.subject LIKE ? ESCAPE '\\')))`);
    params.push(like, like, like);
  }
  if (opts.priority && ["Normal", "Important", "Urgent"].includes(opts.priority)) {
    where.push("EXISTS (SELECT 1 FROM comm_messages pm WHERE pm.conversation_id = c.id AND pm.priority = ?)");
    params.push(opts.priority);
  }
  const rows = db.prepare(`
    SELECT c.id, c.subject, c.updated_at, p.archived, p.important,
      (SELECT COUNT(*) FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id WHERE m.conversation_id = c.id AND r.user_id = p.user_id AND r.read_at IS NULL AND m.sender_id != p.user_id AND m.deleted_at IS NULL) AS unread,
      (SELECT m.body FROM comm_messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT u.name FROM comm_messages m JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_sender,
      (SELECT m.priority FROM comm_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_priority,
      (SELECT m.requires_action FROM comm_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_requires_action,
      (SELECT m.response_deadline FROM comm_messages m WHERE m.conversation_id = c.id AND m.requires_action = 1 ORDER BY m.id DESC LIMIT 1) AS last_deadline,
      (SELECT r.status FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id WHERE m.conversation_id = c.id AND r.user_id = p.user_id ORDER BY m.id DESC LIMIT 1) AS my_status,
      (SELECT COUNT(*) FROM comm_messages m WHERE m.conversation_id = c.id AND m.sender_id = p.user_id) AS sent_by_me,
      (SELECT GROUP_CONCAT(u.name, ', ') FROM conversation_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = c.id AND cp.user_id != p.user_id) AS participants
    FROM conversation_participants p JOIN conversations c ON c.id = p.conversation_id
    WHERE ${where.join(" AND ")}
    ORDER BY c.updated_at DESC, c.id DESC LIMIT 200
  `).all(...(params as never[])) as ThreadListRow[];
  if (opts.status && ["Overdue", "Responded", "Read", "Acknowledged", "Closed"].includes(opts.status)) {
    return rows.filter(r => r.my_status === opts.status);
  }
  return rows;
}
