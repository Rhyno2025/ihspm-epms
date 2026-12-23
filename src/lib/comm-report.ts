import { getDb } from "./db";

export type CommFilters = {
  from?: string; to?: string; countryId?: number | null; buildingId?: number | null; departmentId?: number | null;
  employeeId?: number | null; tenantId?: number | null; category?: string; status?: string; channel?: string;
};

function outboxWhere(f: CommFilters): { sql: string; params: unknown[] } {
  const parts: string[] = ["1=1"];
  const params: unknown[] = [];
  if (f.from) { parts.push("date(o.created_at) >= ?"); params.push(f.from); }
  if (f.to) { parts.push("date(o.created_at) <= ?"); params.push(f.to); }
  if (f.countryId) { parts.push("o.country_id = ?"); params.push(f.countryId); }
  if (f.buildingId) { parts.push("o.building_id = ?"); params.push(f.buildingId); }
  if (f.category) { parts.push("o.category = ?"); params.push(f.category); }
  if (f.status) { parts.push("o.status = ?"); params.push(f.status); }
  if (f.channel) { parts.push("o.channel = ?"); params.push(f.channel); }
  if (f.tenantId) { parts.push("o.tenant_id = ?"); params.push(f.tenantId); }
  if (f.employeeId) { parts.push("(o.recipient_user_id = ? OR o.created_by = ?)"); params.push(f.employeeId, f.employeeId); }
  if (f.departmentId) {
    parts.push("(o.recipient_user_id IN (SELECT id FROM users WHERE department_id = ?) OR o.created_by IN (SELECT id FROM users WHERE department_id = ?))");
    params.push(f.departmentId, f.departmentId);
  }
  return { sql: parts.join(" AND "), params };
}

function internalWhere(f: CommFilters, alias = "m"): { sql: string; params: unknown[] } {
  const parts: string[] = [`${alias}.deleted_at IS NULL`];
  const params: unknown[] = [];
  if (f.from) { parts.push(`date(${alias}.created_at) >= ?`); params.push(f.from); }
  if (f.to) { parts.push(`date(${alias}.created_at) <= ?`); params.push(f.to); }
  if (f.tenantId) { parts.push("1=0"); }
  if (f.employeeId) {
    parts.push(`(${alias}.sender_id = ? OR EXISTS (SELECT 1 FROM message_recipients r WHERE r.message_id = ${alias}.id AND r.user_id = ?))`);
    params.push(f.employeeId, f.employeeId);
  }
  if (f.departmentId) {
    parts.push(`(${alias}.sender_id IN (SELECT id FROM users WHERE department_id = ?) OR EXISTS (SELECT 1 FROM message_recipients r JOIN users u ON u.id = r.user_id WHERE r.message_id = ${alias}.id AND u.department_id = ?))`);
    params.push(f.departmentId, f.departmentId);
  }
  if (f.category && f.category !== "Employee Message" && f.category !== "Employee Instruction" && f.category !== "Urgent Notice" && f.category !== "General") parts.push("1=0");
  return { sql: parts.join(" AND "), params };
}

function announcementWhere(f: CommFilters): { sql: string; params: unknown[] } {
  const parts: string[] = ["1=1"];
  const params: unknown[] = [];
  if (f.from) { parts.push("date(a.created_at) >= ?"); params.push(f.from); }
  if (f.to) { parts.push("date(a.created_at) <= ?"); params.push(f.to); }
  if (f.countryId) { parts.push("(a.country_id = ? OR a.country_id IS NULL)"); params.push(f.countryId); }
  if (f.buildingId) { parts.push("(a.building_id = ? OR a.building_id IS NULL)"); params.push(f.buildingId); }
  if (f.category) { parts.push("a.category = ?"); params.push(f.category); }
  if (f.departmentId) { parts.push("(a.department_id = ? OR a.department_id IS NULL)"); params.push(f.departmentId); }
  if (f.employeeId) { parts.push("a.created_by = ?"); params.push(f.employeeId); }
  if (f.tenantId) { parts.push("a.target_type IN ('All Tenants','Building Tenants','Selected Tenants','Landlords','Clients','Everyone')"); }
  if (f.status && !["Queued", "Delivered", "Failed", "Skipped"].includes(f.status)) { parts.push("a.status = ?"); params.push(f.status); }
  return { sql: parts.join(" AND "), params };
}

export type HistoryRow = {
  id: string; sender: string; recipient: string; date: string; category: string; content: string; channel: string; status: string;
  readStatus: string; ackStatus: string; response: string; related: string; trigger: string; priority: string; error: string; link: string;
};

export function getCommHistory(f: CommFilters, limit = 200): HistoryRow[] {
  const db = getDb();
  const ow = outboxWhere(f);
  const iw = internalWhere(f);
  const outbox = db.prepare(`
    SELECT o.id, o.created_at, o.sent_at, o.subject, o.body, o.priority, o.category, o.channel, o.status, o.error, o.trigger_event,
      o.recipient_type, o.recipient_name, o.recipient_user_id, o.tenant_id, o.building_id, o.rule_id, o.announcement_id, o.dedupe_key,
      (SELECT name FROM buildings WHERE id = o.building_id) AS building_name,
      (SELECT first_name || ' ' || last_name FROM tenants WHERE id = o.tenant_id) AS tenant_name,
      (SELECT name FROM users WHERE id = o.created_by) AS creator_name,
      (SELECT name FROM comm_rules WHERE id = o.rule_id) AS rule_name,
      (SELECT title FROM announcements WHERE id = o.announcement_id) AS announcement_title,
      (SELECT n.read_at FROM notification_deliveries d JOIN notifications n ON n.id = d.notification_id
        WHERE d.notification_id IS NOT NULL AND d.user_id = o.recipient_user_id AND n.user_id = o.recipient_user_id ORDER BY d.id DESC LIMIT 1) AS notif_read_at,
      (SELECT n.acknowledged_at FROM notification_deliveries d JOIN notifications n ON n.id = d.notification_id
        WHERE d.notification_id IS NOT NULL AND d.user_id = o.recipient_user_id AND n.user_id = o.recipient_user_id ORDER BY d.id DESC LIMIT 1) AS notif_ack_at
    FROM comm_outbox o WHERE ${ow.sql} ORDER BY o.id DESC LIMIT ?
  `).all(...(ow.params as never[]), Math.min(limit, 5000)) as Record<string, unknown>[];

  const internal = db.prepare(`
    SELECT m.id, m.created_at, m.subject, m.body, m.priority, m.requires_action, m.response_deadline,
      s.name AS sender_name,
      (SELECT GROUP_CONCAT(u.name, ', ') FROM message_recipients r JOIN users u ON u.id = r.user_id WHERE r.message_id = m.id) AS recipients,
      (SELECT COUNT(*) FROM message_recipients r WHERE r.message_id = m.id) AS total_recipients,
      (SELECT COUNT(*) FROM message_recipients r WHERE r.message_id = m.id AND r.read_at IS NOT NULL) AS read_count,
      (SELECT COUNT(*) FROM message_recipients r WHERE r.message_id = m.id AND r.responded_at IS NOT NULL) AS responded_count,
      (SELECT COUNT(*) FROM message_recipients r WHERE r.message_id = m.id AND r.acknowledged_at IS NOT NULL) AS ack_count,
      (SELECT COUNT(*) FROM message_recipients r WHERE r.message_id = m.id AND r.status = 'Overdue') AS overdue_count,
      (SELECT r2.response_text FROM message_recipients r2 WHERE r2.message_id = m.id AND r2.response_text IS NOT NULL ORDER BY r2.id DESC LIMIT 1) AS response_text
    FROM comm_messages m JOIN users s ON s.id = m.sender_id WHERE ${iw.sql} ORDER BY m.id DESC LIMIT ?
  `).all(...(iw.params as never[]), Math.min(limit, 5000)) as Record<string, unknown>[];

  const rows: (HistoryRow & { sortKey: string })[] = [];
  for (const o of outbox) {
    const sender = String(o.creator_name || (o.announcement_id ? "Management" : o.rule_id ? "Automation" : "System"));
    const relatedBits: string[] = [];
    if (o.building_name) relatedBits.push(`Building: ${o.building_name}`);
    if (o.tenant_name) relatedBits.push(`Tenant: ${o.tenant_name}`);
    if (o.recipient_type === "user" || o.recipient_type === "employee") relatedBits.push(`Employee: ${o.recipient_name}`);
    const trigger: string = o.announcement_id ? `Announcement: ${String(o.announcement_title || "Scheduled notice")}` : o.rule_id ? `Automation: ${String(o.rule_name || "Rule")} (${String(o.trigger_event || "")})` : String(o.trigger_event || "Manual");
    rows.push({
      id: `o-${o.id}`, sender, recipient: String(o.recipient_name || "—"), date: String(o.sent_at || o.created_at), category: String(o.category || "General"),
      content: `${o.subject || ""}\n${String(o.body || "").slice(0, 400)}`, channel: String(o.channel), status: String(o.status),
      readStatus: o.notif_read_at ? `Read ${String(o.notif_read_at).slice(0, 16)}` : (o.status === "Delivered" && o.channel === "in-app" ? "Unread" : "—"),
      ackStatus: o.notif_ack_at ? `Acknowledged ${String(o.notif_ack_at).slice(0, 16)}` : "—",
      response: "—", related: relatedBits.join(" · ") || "—", trigger, priority: String(o.priority || "Normal"), error: String(o.error || ""),
      link: o.announcement_id ? "/communications/announcements" : (o.recipient_type === "tenant" || o.recipient_type === "landlord") ? "/portal/notifications" : "/notifications",
      sortKey: String(o.sent_at || o.created_at),
    });
  }
  for (const m of internal) {
    const total = Number(m.total_recipients || 0);
    const read = Number(m.read_count || 0);
    const overdue = Number(m.overdue_count || 0);
    const status = overdue > 0 ? "Overdue" : Number(m.responded_count || 0) >= total && total > 0 ? "Responded" : read === total && total > 0 ? "Read" : read > 0 ? "Partially read" : "Delivered";
    rows.push({
      id: `m-${m.id}`, sender: String(m.sender_name), recipient: String(m.recipients || "—"), date: String(m.created_at), category: "Employee Message",
      content: `${m.subject || "(No subject)"}\n${String(m.body || "").slice(0, 400)}`, channel: "in-app + push", status,
      readStatus: `${read}/${total} read`, ackStatus: `${Number(m.ack_count || 0)}/${total} acknowledged`,
      response: m.response_text ? String(m.response_text).slice(0, 300) : (Number(m.requires_action) ? (m.response_deadline ? `Awaiting response (due ${String(m.response_deadline).slice(0, 16)})` : "Awaiting response") : "—"),
      related: `Employees: ${String(m.recipients || "—")}`, trigger: m.requires_action ? "Employee instruction (response required)" : "Internal message",
      priority: String(m.priority || "Normal"), error: "", link: `/messages/${String(m.id)}`, sortKey: String(m.created_at),
    });
  }
  rows.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  return rows.slice(0, limit).map(({ sortKey: _s, ...r }) => r);
}

export function getCommDashboard(f: CommFilters) {
  const db = getDb();
  const ow = outboxWhere(f);
  const iw = internalWhere(f);
  const aw = announcementWhere(f);

  const out = db.prepare(`SELECT COUNT(*) total,
      SUM(CASE WHEN o.status = 'Delivered' THEN 1 ELSE 0 END) delivered,
      SUM(CASE WHEN o.status = 'Failed' THEN 1 ELSE 0 END) failed,
      SUM(CASE WHEN o.status = 'Queued' THEN 1 ELSE 0 END) queued,
      SUM(CASE WHEN o.status = 'Skipped' THEN 1 ELSE 0 END) skipped,
      SUM(CASE WHEN o.category = 'Payment Reminder' AND o.status = 'Delivered' THEN 1 ELSE 0 END) payment_reminders,
      SUM(CASE WHEN o.category = 'Late Payment' AND o.trigger_event = 'rent_overdue' AND o.status = 'Delivered' THEN 1 ELSE 0 END) late_notices,
      SUM(CASE WHEN o.recipient_type IN ('tenant','landlord') THEN 1 ELSE 0 END) tenant_notifications
    FROM comm_outbox o WHERE ${ow.sql}`).get(...(ow.params as never[])) as Record<string, number | null>;

  const internal = db.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN m.requires_action = 1 THEN 1 ELSE 0 END) requiring
    FROM comm_messages m WHERE ${iw.sql}`).get(...(iw.params as never[])) as { total: number; requiring: number | null };

  const rcptWhere = internalWhere(f);
  const rcpt = db.prepare(`SELECT COUNT(*) total,
      SUM(CASE WHEN r.read_at IS NULL THEN 1 ELSE 0 END) unread,
      SUM(CASE WHEN m.requires_action = 1 AND r.status IN ('Delivered','Read','Acknowledged') THEN 1 ELSE 0 END) pending,
      SUM(CASE WHEN m.requires_action = 1 AND r.status = 'Overdue' THEN 1 ELSE 0 END) overdue,
      SUM(CASE WHEN r.status = 'Responded' THEN 1 ELSE 0 END) responded,
      SUM(CASE WHEN r.acknowledged_at IS NOT NULL THEN 1 ELSE 0 END) acknowledged
    FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id WHERE ${rcptWhere.sql}`)
    .get(...(rcptWhere.params as never[])) as Record<string, number | null>;

  const announcements = db.prepare(`SELECT COUNT(*) total,
      SUM(CASE WHEN a.status = 'Scheduled' THEN 1 ELSE 0 END) scheduled,
      SUM(CASE WHEN a.target_type IN ('All Employees','Department','Building Team','Region Team','Everyone') OR a.target_type IS NULL THEN 1 ELSE 0 END) employee_announcements,
      SUM(CASE WHEN a.target_type IN ('All Tenants','Building Tenants','Selected Tenants','Landlords','Clients','Everyone') THEN 1 ELSE 0 END) tenant_announcements
    FROM announcements a WHERE ${aw.sql}`).get(...(aw.params as never[])) as Record<string, number | null>;

  const byCategory = db.prepare(`SELECT o.category AS label, COUNT(*) AS value FROM comm_outbox o WHERE ${ow.sql} GROUP BY o.category ORDER BY value DESC LIMIT 10`).all(...(ow.params as never[])) as { label: string; value: number }[];
  const byChannel = db.prepare(`SELECT o.channel AS label, COUNT(*) AS value FROM comm_outbox o WHERE ${ow.sql} GROUP BY o.channel ORDER BY value DESC`).all(...(ow.params as never[])) as { label: string; value: number }[];
  const byStatus = db.prepare(`SELECT o.status AS label, COUNT(*) AS value FROM comm_outbox o WHERE ${ow.sql} GROUP BY o.status`).all(...(ow.params as never[])) as { label: string; value: number }[];

  // 14-day activity trend
  const trend: { day: string; label: string; automated: number; internal: number }[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    trend.push({ day: key, label: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), automated: 0, internal: 0 });
  }
  const startDay = trend[0].day;
  const outTrend = db.prepare(`SELECT substr(COALESCE(o.sent_at, o.created_at),1,10) AS d, COUNT(*) AS c FROM comm_outbox o
    WHERE date(o.created_at) >= ? ${ow.sql !== "1=1" ? `AND ${ow.sql}` : ""} GROUP BY d`).all(startDay, ...(ow.params as never[])) as { d: string; c: number }[];
  const intTrend = db.prepare(`SELECT substr(m.created_at,1,10) AS d, COUNT(*) AS c FROM comm_messages m
    WHERE date(m.created_at) >= ? AND ${iw.sql} GROUP BY d`).all(startDay, ...(iw.params as never[])) as { d: string; c: number }[];
  for (const r of outTrend) { const t = trend.find(x => x.day === r.d); if (t) t.automated = Number(r.c); }
  for (const r of intTrend) { const t = trend.find(x => x.day === r.d); if (t) t.internal = Number(r.c); }

  const history = getCommHistory(f, 100);

  // Filter option lists (real records only)
  const countries = db.prepare("SELECT id, name FROM countries ORDER BY name").all() as { id: number; name: string }[];
  const buildings = db.prepare("SELECT id, name FROM buildings ORDER BY name").all() as { id: number; name: string }[];
  const departments = db.prepare("SELECT id, name FROM departments ORDER BY name").all() as { id: number; name: string }[];
  const employees = db.prepare("SELECT id, name FROM users WHERE role NOT IN ('landlord','tenant') ORDER BY name").all() as { id: number; name: string }[];
  const tenants = db.prepare("SELECT id, first_name || ' ' || last_name AS name FROM tenants ORDER BY first_name").all() as { id: number; name: string }[];

  const pushStats = db.prepare(`SELECT status, COUNT(*) c FROM notification_deliveries WHERE channel = 'push' GROUP BY status`).all() as { status: string; c: number }[];
  const pushSent = pushStats.find(s => s.status === "Delivered")?.c || 0;
  const pushFailed = pushStats.find(s => s.status === "Failed")?.c || 0;
  const deviceStats = db.prepare("SELECT COUNT(*) total, SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) active FROM push_subscriptions").get() as { total: number; active: number | null };

  return {
    stats: {
      totalMessagesSent: Number(internal.total || 0) + Number(out.total || 0),
      internalSent: Number(internal.total || 0),
      outboxTotal: Number(out.total || 0),
      messagesReceived: Number(rcpt.total || 0),
      unreadMessages: Number(rcpt.unread || 0),
      requiringResponse: Number(internal.requiring || 0),
      pendingResponses: Number(rcpt.pending || 0),
      overdueResponses: Number(rcpt.overdue || 0),
      responded: Number(rcpt.responded || 0),
      acknowledged: Number(rcpt.acknowledged || 0),
      employeeAnnouncements: Number(announcements.employee_announcements || 0),
      tenantAnnouncements: Number(announcements.tenant_announcements || 0),
      announcements: Number(announcements.total || 0),
      paymentRemindersSent: Number(out.payment_reminders || 0),
      latePaymentNotifications: Number(out.late_notices || 0),
      tenantNotifications: Number(out.tenant_notifications || 0),
      successfulDeliveries: Number(out.delivered || 0),
      failedDeliveries: Number(out.failed || 0),
      queued: Number(out.queued || 0),
      skipped: Number(out.skipped || 0),
      scheduledMessages: Number(announcements.scheduled || 0) + Number(out.queued || 0),
      pushDelivered: pushSent,
      pushFailed,
      activeDevices: Number(deviceStats.active || 0),
      totalDevices: Number(deviceStats.total || 0),
    },
    byCategory, byChannel, byStatus, trend, history,
    options: { countries, buildings, departments, employees, tenants },
  };
}

export type CommDashboardData = ReturnType<typeof getCommDashboard>;

export function commExportTable(f: CommFilters) {
  const rows = getCommHistory(f, 5000);
  const headers = ["Sender", "Recipient", "Date & time", "Category", "Content", "Channel", "Delivery status", "Read status", "Acknowledgement", "Response", "Related property / tenant / employee", "Trigger", "Priority", "Error"];
  const data = rows.map(r => [
    r.sender, r.recipient, r.date, r.category, r.content, r.channel, r.status, r.readStatus, r.ackStatus, r.response, r.related, r.trigger, r.priority, r.error,
  ]);
  return { headers, data, rows };
}
