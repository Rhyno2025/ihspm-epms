import { getDb, getSetting, notify, audit, nowIso } from "./db";
import { channelsForCategory, renderTemplate, companyName, formatCtxMoney } from "./comm";
import { sendEmail, sendSms } from "./channels";

let running = false;
let lastRun = 0;
const MIN_GAP_MS = 25_000;

/* ------------------------------- date helpers ------------------------------- */

function ymdLocal(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function todayStr(): string { return ymdLocal(); }
function utcMs(s: string): number { return new Date(s.slice(0, 10) + "T00:00:00Z").getTime(); }
function dateDiff(a: string, b: string): number { return Math.round((utcMs(a) - utcMs(b)) / 86400000); }
function addDays(s: string, n: number): string {
  const d = new Date(utcMs(s) + n * 86400000);
  return d.toISOString().slice(0, 10);
}
function addMonthsYmd(dateTime: string, months: number): string {
  const d = new Date(dateTime.replace(" ", "T"));
  if (isNaN(d.getTime())) return dateTime;
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
}
function dueDay(): number {
  const n = parseInt(getSetting("rent_due_day", "1"), 10);
  return n >= 1 && n <= 28 ? n : 1;
}
function dueDateForMonth(year: number, month0: number, day: number): string {
  const d = new Date(year, month0, Math.min(day, 28));
  return ymdLocal(d);
}
function monthKeyOf(s: string): string { return s.slice(0, 7); }
function fmtDateDisplay(s: string): string {
  const d = new Date(s.slice(0, 10) + "T00:00:00Z");
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
function monthsDue(startDate: string, today: string): number {
  const sd = new Date(startDate.slice(0, 10) + "T00:00:00Z");
  const td = new Date(today.slice(0, 10) + "T00:00:00Z");
  if (isNaN(sd.getTime()) || isNaN(td.getTime())) return 0;
  const m = (td.getUTCFullYear() - sd.getUTCFullYear()) * 12 + (td.getUTCMonth() - sd.getUTCMonth()) + 1;
  return Math.max(0, m);
}

/* ------------------------------- rent balances ------------------------------- */

type LeaseRow = {
  lease_id: number; lease_number: string; tenant_id: number; tenant_name: string; tenant_email: string | null; tenant_phone: string | null;
  unit_id: number; unit_number: string; building_id: number; building_name: string; country_id: number; currency: string;
  rent: number; start_date: string; end_date: string;
};

function activeLeases(where = "", params: unknown[] = []): LeaseRow[] {
  return getDb().prepare(`SELECT l.id AS lease_id, l.lease_number, l.tenant_id, (t.first_name || ' ' || t.last_name) AS tenant_name,
      t.email AS tenant_email, t.phone AS tenant_phone, u.id AS unit_id, u.unit_number, b.id AS building_id, b.name AS building_name,
      b.country_id, COALESCE(c.currency,'ZAR') AS currency, l.rent, l.start_date, l.end_date
    FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN units u ON u.id = l.unit_id JOIN buildings b ON b.id = u.building_id
    LEFT JOIN countries c ON c.id = b.country_id
    WHERE l.status = 'Active' AND l.end_date >= date('now') ${where ? `AND (${where})` : ""} ORDER BY l.id`).all(...(params as never[])) as LeaseRow[];
}

function rentPaidForLease(leaseId: number, tenantId: number, monthKey?: string): number {
  const db = getDb();
  const row = monthKey
    ? db.prepare(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE tenant_id = ? AND (lease_id = ? OR lease_id IS NULL) AND type = 'Rent'
        AND status IN ('Recorded','Verified') AND substr(paid_at,1,7) = ?`).get(tenantId, leaseId, monthKey) as { v: number }
    : db.prepare(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE tenant_id = ? AND (lease_id = ? OR lease_id IS NULL) AND type = 'Rent'
        AND status IN ('Recorded','Verified')`).get(tenantId, leaseId) as { v: number };
  return Number(row.v || 0);
}

function leaseBalance(lease: LeaseRow, today = todayStr()) {
  const now = new Date();
  const day = dueDay();
  const dueDate = dueDateForMonth(now.getFullYear(), now.getMonth(), day);
  const period = monthKeyOf(today);
  const paidMonth = rentPaidForLease(lease.lease_id, lease.tenant_id, period);
  const outstandingMonth = Math.max(0, Number(lease.rent) - paidMonth);
  const totalPaid = rentPaidForLease(lease.lease_id, lease.tenant_id);
  const totalDue = monthsDue(lease.start_date, today) * Number(lease.rent);
  const outstandingTotal = Math.max(0, totalDue - totalPaid);
  return { dueDate, period, paidMonth, outstandingMonth, outstandingTotal, totalPaid, totalDue };
}

function paymentFooter(): string {
  const instructions = getSetting("payment_instructions", "Pay by bank transfer or at the IHSPM office. Always use your payment reference.");
  const contact = getSetting("support_contact", "Contact your property manager or IHSPM reception for assistance.");
  return `\n\nPayment instructions: ${instructions}\nAssistance: ${contact}`;
}

/* --------------------------------- outbox ----------------------------------- */

export type OutboxInput = {
  ruleId?: number | null; announcementId?: number | null; templateId?: number | null;
  category: string; triggerEvent?: string | null; subject: string; body: string; channels: string[];
  priority?: string; requiresAction?: boolean; responseDeadline?: string | null;
  recipientType: string; recipientKey: string; recipientUserId?: number | null; recipientName: string;
  recipientEmail?: string | null; recipientPhone?: string | null;
  buildingId?: number | null; unitId?: number | null; tenantId?: number | null; countryId?: number | null;
  relatedTable?: string | null; relatedId?: number | null; scheduledFor?: string | null; dedupeBase: string; createdBy?: number | null;
};

function enqueueOutbox(x: OutboxInput): number {
  const db = getDb();
  const ins = db.prepare(`INSERT OR IGNORE INTO comm_outbox
    (rule_id, announcement_id, template_id, category, trigger_event, subject, body, channel, priority, requires_action, response_deadline,
     recipient_type, recipient_key, recipient_user_id, recipient_name, recipient_email, recipient_phone,
     building_id, unit_id, tenant_id, country_id, related_table, related_id, status, scheduled_for, dedupe_key, created_by)
    VALUES (@rule_id,@announcement_id,@template_id,@category,@trigger_event,@subject,@body,@channel,@priority,@requires_action,@response_deadline,
     @recipient_type,@recipient_key,@recipient_user_id,@recipient_name,@recipient_email,@recipient_phone,
     @building_id,@unit_id,@tenant_id,@country_id,@related_table,@related_id,'Queued',@scheduled_for,@dedupe_key,@created_by)`);
  let count = 0;
  for (const channel of x.channels) {
    const info = ins.run({
      rule_id: x.ruleId ?? null, announcement_id: x.announcementId ?? null, template_id: x.templateId ?? null,
      category: x.category, trigger_event: x.triggerEvent ?? null, subject: x.subject.slice(0, 250), body: x.body,
      channel, priority: x.priority || "Normal", requires_action: x.requiresAction ? 1 : 0, response_deadline: x.responseDeadline ?? null,
      recipient_type: x.recipientType, recipient_key: x.recipientKey, recipient_user_id: x.recipientUserId ?? null,
      recipient_name: x.recipientName, recipient_email: x.recipientEmail ?? null, recipient_phone: x.recipientPhone ?? null,
      building_id: x.buildingId ?? null, unit_id: x.unitId ?? null, tenant_id: x.tenantId ?? null, country_id: x.countryId ?? null,
      related_table: x.relatedTable ?? null, related_id: x.relatedId ?? null,
      scheduled_for: x.scheduledFor ?? nowIso(), dedupe_key: `${x.dedupeBase}:${channel}`, created_by: x.createdBy ?? null,
    });
    if (info.changes > 0) count++;
  }
  return count;
}

const ESSENTIAL_CATEGORIES = new Set(["Payment Reminder", "Late Payment", "Payment Confirmation", "Lease & Tenancy", "Welcome"]);

function ruleChannels(rule: { channel: string; category: string }): string[] {
  if (rule.channel && rule.channel !== "default") {
    const parts = rule.channel.split(",").map(s => s.trim()).filter(s => ["in-app", "email", "sms"].includes(s));
    if (parts.length > 0) return parts;
  }
  const list = channelsForCategory(rule.category);
  return list.length > 0 ? list : ["in-app"];
}

type RuleRow = {
  id: number; name: string; description: string | null; category: string; trigger_event: string; target_audience: string; channel: string;
  subject: string; body: string; offset_days: number; repeat_interval_days: number; escalate_after_days: number; priority: string;
  requires_action: number; response_days: number | null; active: number; template_id: number | null; country_id: number | null; building_id: number | null;
};

function leaseContext(lease: LeaseRow, extra: Record<string, string> = {}) {
  const bal = leaseBalance(lease);
  return {
    company_name: companyName(),
    tenant_name: lease.tenant_name,
    recipient_name: lease.tenant_name,
    property_name: lease.building_name,
    building_name: lease.building_name,
    unit_number: lease.unit_number,
    amount_due: formatCtxMoney(lease.rent, lease.currency),
    outstanding_balance: formatCtxMoney(bal.outstandingTotal, lease.currency),
    payment_due_date: fmtDateDisplay(bal.dueDate),
    payment_reference: lease.lease_number,
    lease_expiry_date: fmtDateDisplay(lease.end_date),
    ...extra,
  };
}

function withPaymentFooter(body: string): string {
  return body.includes("Payment instructions:") ? body : body + paymentFooter();
}

function enqueueTenantRule(rule: RuleRow, lease: LeaseRow, dedupeBase: string, extraCtx: Record<string, string> = {}, subjectOverride?: string, bodyOverride?: string): number {
  const ctx = leaseContext(lease, extraCtx);
  let subject = renderTemplate(subjectOverride || rule.subject, ctx);
  let body = renderTemplate(bodyOverride || rule.body, ctx);
  if (["Payment Reminder", "Late Payment"].includes(rule.category)) body = withPaymentFooter(body);
  return enqueueOutbox({
    ruleId: rule.id, templateId: rule.template_id, category: rule.category, triggerEvent: rule.trigger_event,
    subject, body, channels: ruleChannels(rule), priority: rule.priority, requiresAction: !!rule.requires_action,
    recipientType: "tenant", recipientKey: `tenant:${lease.tenant_id}`, recipientName: lease.tenant_name,
    recipientEmail: lease.tenant_email, recipientPhone: lease.tenant_phone,
    buildingId: lease.building_id, unitId: lease.unit_id, tenantId: lease.tenant_id, countryId: lease.country_id,
    relatedTable: "leases", relatedId: lease.lease_id, dedupeBase,
  });
}

/* ------------------------ event hooks from other modules ------------------------ */

/** Queue a payment confirmation after finance verifies a payment. Never call for unverified payments. */
export function queuePaymentConfirmation(paymentId: number) {
  try {
    const db = getDb();
    const p = db.prepare(`SELECT p.id, p.reference, p.tenant_id, p.lease_id, p.amount, p.paid_at, p.status, p.type, p.currency,
        t.first_name || ' ' || t.last_name AS tenant_name, t.email AS tenant_email, t.phone AS tenant_phone,
        l.lease_number, l.rent, l.start_date, l.end_date, u.id AS unit_id, u.unit_number, b.id AS building_id, b.name AS building_name, b.country_id,
        COALESCE(c.currency,'ZAR') AS country_currency, COALESCE(c.currency_symbol,'R') AS symbol
      FROM payments p JOIN tenants t ON t.id = p.tenant_id
      LEFT JOIN leases l ON l.id = p.lease_id LEFT JOIN units u ON u.id = COALESCE(p.unit_id, l.unit_id)
      LEFT JOIN buildings b ON b.id = COALESCE(p.building_id, l.building_id) LEFT JOIN countries c ON c.id = b.country_id
      WHERE p.id = ?`).get(paymentId) as Record<string, unknown> | undefined;
    if (!p || p.status !== "Verified") return;
    const rules = db.prepare("SELECT * FROM comm_rules WHERE active = 1 AND trigger_event = 'payment_confirmed' ORDER BY id").all() as RuleRow[];
    for (const rule of rules) {
      const buildingId = p.building_id ? Number(p.building_id) : null;
      const countryId = p.country_id ? Number(p.country_id) : null;
      if (rule.building_id && rule.building_id !== buildingId) continue;
      if (rule.country_id && rule.country_id !== countryId) continue;
      const dedupe = `rule:${rule.id}:payment:${paymentId}`;
      const exists = db.prepare("SELECT 1 FROM comm_outbox WHERE dedupe_key LIKE ? LIMIT 1").get(`${dedupe}:%`);
      if (exists) continue;
      const lease: LeaseRow = {
        lease_id: Number(p.lease_id || 0), lease_number: String(p.lease_number || p.reference), tenant_id: Number(p.tenant_id),
        tenant_name: String(p.tenant_name), tenant_email: (p.tenant_email as string) || null, tenant_phone: (p.tenant_phone as string) || null,
        unit_id: Number(p.unit_id || 0), unit_number: String(p.unit_number || "—"), building_id: Number(p.building_id || 0),
        building_name: String(p.building_name || "—"), country_id: countryId || 0, currency: String(p.country_currency || "ZAR"),
        rent: Number(p.rent || 0), start_date: String(p.start_date || ymdLocal()), end_date: String(p.end_date || ymdLocal()),
      };
      const bal = leaseBalance(lease);
      const ctx = {
        ...leaseContext(lease),
        tenant_name: String(p.tenant_name || ""), recipient_name: String(p.tenant_name || ""),
        amount_paid: formatCtxMoney(Number(p.amount), String(p.country_currency || "ZAR")),
        amount_due: formatCtxMoney(Number(p.amount), String(p.country_currency || "ZAR")),
        payment_date: fmtDateDisplay(String(p.paid_at).slice(0, 10)),
        payment_reference: String(p.reference),
        outstanding_balance: formatCtxMoney(bal.outstandingTotal, String(p.country_currency || "ZAR")),
      };
      const subject = renderTemplate(rule.subject, ctx);
      const body = renderTemplate(rule.body, ctx);
      enqueueOutbox({
        ruleId: rule.id, templateId: rule.template_id, category: rule.category, triggerEvent: rule.trigger_event,
        subject, body, channels: ruleChannels(rule), priority: rule.priority,
        recipientType: "tenant", recipientKey: `tenant:${Number(p.tenant_id)}`, recipientName: String(p.tenant_name),
        recipientEmail: String(p.tenant_email || "") || null, recipientPhone: String(p.tenant_phone || "") || null,
        buildingId, unitId: p.unit_id ? Number(p.unit_id) : null, tenantId: Number(p.tenant_id), countryId,
        relatedTable: "payments", relatedId: paymentId, dedupeBase: dedupe,
      });
    }
  } catch (e) { console.error("queuePaymentConfirmation", e); }
}

/** Queue a welcome message when a lease becomes Active. */
export function queueLeaseWelcome(leaseId: number) {
  try {
    const db = getDb();
    const lease = activeLeases("l.id = ?", [leaseId])[0];
    if (!lease) return;
    const rules = db.prepare("SELECT * FROM comm_rules WHERE active = 1 AND trigger_event = 'lease_activated' ORDER BY id").all() as RuleRow[];
    for (const rule of rules) {
      if (rule.building_id && rule.building_id !== lease.building_id) continue;
      if (rule.country_id && rule.country_id !== lease.country_id) continue;
      enqueueTenantRule(rule, lease, `rule:${rule.id}:welcome:lease:${lease.lease_id}`);
    }
  } catch (e) { console.error("queueLeaseWelcome", e); }
}

/* ------------------------------- rule execution ------------------------------- */

function processRules() {
  const db = getDb();
  const rules = db.prepare("SELECT * FROM comm_rules WHERE active = 1 ORDER BY id").all() as RuleRow[];
  const today = todayStr();
  const todayDate = new Date();
  for (const rule of rules) {
    try {
      const leaseWhere: string[] = [];
      const leaseParams: unknown[] = [];
      if (rule.building_id) { leaseWhere.push("b.id = ?"); leaseParams.push(rule.building_id); }
      if (rule.country_id) { leaseWhere.push("b.country_id = ?"); leaseParams.push(rule.country_id); }
      const scopeSql = leaseWhere.join(" AND ");

      if (rule.trigger_event === "rent_due_before" || rule.trigger_event === "rent_due_on" || rule.trigger_event === "rent_overdue") {
        const leases = activeLeases(scopeSql, leaseParams);
        for (const lease of leases) {
          const bal = leaseBalance(lease, today);
          if (rule.trigger_event === "rent_due_before") {
            const target = addDays(bal.dueDate, -Math.max(0, rule.offset_days));
            if (today === target && bal.outstandingMonth > 0) {
              enqueueTenantRule(rule, lease, `rule:${rule.id}:lease:${lease.lease_id}:${bal.period}:before`, {
                amount_due: formatCtxMoney(bal.outstandingMonth, lease.currency),
              });
            }
          } else if (rule.trigger_event === "rent_due_on") {
            if (today === bal.dueDate && bal.outstandingMonth > 0) {
              enqueueTenantRule(rule, lease, `rule:${rule.id}:lease:${lease.lease_id}:${bal.period}:due`, {
                amount_due: formatCtxMoney(bal.outstandingMonth, lease.currency),
              });
            }
          } else {
            const daysPast = dateDiff(today, bal.dueDate);
            const startOffset = Math.max(1, rule.offset_days);
            if (daysPast < startOffset) continue;
            // Late notices go only to tenants whose current rent is actually unpaid.
            if (bal.outstandingMonth <= 0) continue;
            const repeat = Math.max(0, rule.repeat_interval_days);
            const isSendDay = daysPast === startOffset || (repeat > 0 && (daysPast - startOffset) % repeat === 0);
            if (isSendDay) {
              enqueueTenantRule(rule, lease, `rule:${rule.id}:lease:${lease.lease_id}:${bal.period}:overdue:${daysPast}`, {
                amount_due: formatCtxMoney(bal.outstandingMonth, lease.currency),
              });
            }
            if (rule.escalate_after_days > 0 && daysPast >= rule.escalate_after_days) {
              const dedupe = `rule:${rule.id}:escalate:lease:${lease.lease_id}:${bal.period}`;
              if (!db.prepare("SELECT 1 FROM comm_outbox WHERE dedupe_key LIKE ? LIMIT 1").get(`${dedupe}:%`)) {
                const managers = db.prepare(`SELECT id, name, email, role FROM users WHERE active = 1 AND id != ?
                  AND (role IN ('property_manager','building_manager','operations_director','group_ceo','managing_director')
                    AND (building_id = ? OR (country_id = ? AND building_id IS NULL) OR role IN ('operations_director','group_ceo','managing_director')))
                  ORDER BY CASE role WHEN 'property_manager' THEN 1 WHEN 'building_manager' THEN 2 WHEN 'operations_director' THEN 3 ELSE 4 END LIMIT 6`)
                  .all(lease.tenant_id, lease.building_id, lease.country_id) as { id: number; name: string; email: string; role: string }[];
                for (const m of managers) {
                  enqueueOutbox({
                    ruleId: rule.id, category: "Late Payment", triggerEvent: "escalation",
                    subject: `Escalation: overdue rent — ${lease.unit_number}, ${lease.building_name}`,
                    body: `Tenant ${lease.tenant_name} at unit ${lease.unit_number}, ${lease.building_name} is ${daysPast} days overdue. Amount due this month: ${formatCtxMoney(bal.outstandingMonth, lease.currency)}. Outstanding balance: ${formatCtxMoney(bal.outstandingTotal, lease.currency)}. Lease: ${lease.lease_number}. Please follow up.`,
                    channels: ["in-app"], priority: "Urgent",
                    recipientType: "user", recipientKey: `user:${m.id}`, recipientUserId: m.id, recipientName: m.name, recipientEmail: m.email,
                    buildingId: lease.building_id, unitId: lease.unit_id, tenantId: lease.tenant_id, countryId: lease.country_id,
                    relatedTable: "leases", relatedId: lease.lease_id, dedupeBase: `${dedupe}:m${m.id}`,
                  });
                }
              }
            }
          }
        }
      } else if (rule.trigger_event === "lease_expiry" || rule.trigger_event === "lease_renewal") {
        const leases = activeLeases(scopeSql, leaseParams);
        const offset = Math.max(0, rule.offset_days || 60);
        for (const lease of leases) {
          const days = dateDiff(lease.end_date, today);
          if (days >= 0 && days <= offset) {
            const subject = rule.trigger_event === "lease_renewal"
              ? renderTemplate(rule.subject, leaseContext(lease, { company_name: companyName() }))
              : renderTemplate(rule.subject, leaseContext(lease));
            const dedupe = `rule:${rule.id}:lease:${lease.lease_id}:expiry:${lease.end_date}:${rule.trigger_event}`;
            const ctx = leaseContext(lease);
            enqueueOutbox({
              ruleId: rule.id, templateId: rule.template_id, category: rule.category, triggerEvent: rule.trigger_event,
              subject, body: renderTemplate(rule.body, ctx), channels: ruleChannels(rule), priority: rule.priority,
              recipientType: "tenant", recipientKey: `tenant:${lease.tenant_id}`, recipientName: lease.tenant_name,
              recipientEmail: lease.tenant_email, recipientPhone: lease.tenant_phone,
              buildingId: lease.building_id, unitId: lease.unit_id, tenantId: lease.tenant_id, countryId: lease.country_id,
              relatedTable: "leases", relatedId: lease.lease_id, dedupeBase: dedupe,
            });
          }
        }
      } else if (rule.trigger_event === "lease_activated") {
        const leases = activeLeases(scopeSql, leaseParams);
        for (const lease of leases) {
          const days = dateDiff(lease.start_date, today);
          if (days >= -1 && days <= Math.max(0, rule.offset_days)) {
            enqueueTenantRule(rule, lease, `rule:${rule.id}:welcome:lease:${lease.lease_id}`);
          }
        }
      } else if (rule.trigger_event === "payment_confirmed") {
        const recent = db.prepare(`SELECT id FROM payments WHERE status = 'Verified' ORDER BY id DESC LIMIT 100`).all() as { id: number }[];
        for (const p of recent) queuePaymentConfirmation(p.id);
      } else if (rule.trigger_event === "inspection_upcoming") {
        const offset = Math.max(0, rule.offset_days || 7);
        const limit = addDays(today, offset);
        const rows = db.prepare(`SELECT i.id, i.reference, i.type, i.inspection_date, i.unit_id, i.building_id, i.country_id
          FROM inspections i WHERE i.unit_id IS NOT NULL AND i.inspection_date BETWEEN ? AND ?`).all(today, limit) as { id: number; reference: string; type: string; inspection_date: string; unit_id: number; building_id: number; country_id: number | null }[];
        for (const insp of rows) {
          const lease = activeLeases("l.unit_id = ?", [insp.unit_id])[0];
          if (!lease) continue;
          if (rule.building_id && rule.building_id !== lease.building_id) continue;
          if (rule.country_id && rule.country_id !== lease.country_id) continue;
          const ctx = leaseContext(lease, { inspection_date: fmtDateDisplay(insp.inspection_date), subject: insp.type, message: `${insp.type} (${insp.reference}) is scheduled for ${fmtDateDisplay(insp.inspection_date)}.` });
          enqueueOutbox({
            ruleId: rule.id, templateId: rule.template_id, category: rule.category, triggerEvent: rule.trigger_event,
            subject: renderTemplate(rule.subject, ctx), body: renderTemplate(rule.body, ctx), channels: ruleChannels(rule), priority: rule.priority,
            recipientType: "tenant", recipientKey: `tenant:${lease.tenant_id}`, recipientName: lease.tenant_name,
            recipientEmail: lease.tenant_email, recipientPhone: lease.tenant_phone,
            buildingId: lease.building_id, unitId: lease.unit_id, tenantId: lease.tenant_id, countryId: lease.country_id,
            relatedTable: "inspections", relatedId: insp.id, dedupeBase: `rule:${rule.id}:inspection:${insp.id}:${insp.inspection_date}`,
          });
        }
      } else if (rule.trigger_event === "maintenance_visit") {
        const offset = Math.max(0, rule.offset_days || 3);
        const limit = addDays(today, offset);
        const rows = db.prepare(`SELECT m.id, m.reference, m.title, m.description, m.due_date, m.tenant_id, m.building_id, m.unit_id, m.country_id
          FROM maintenance_requests m WHERE m.tenant_id IS NOT NULL AND m.status IN ('Assigned','In Progress','Awaiting Parts')
            AND m.due_date IS NOT NULL AND m.due_date BETWEEN ? AND ?`).all(today, limit) as { id: number; reference: string; title: string; description: string | null; due_date: string; tenant_id: number; building_id: number | null; unit_id: number | null; country_id: number | null }[];
        for (const m of rows) {
          const lease = activeLeases("l.tenant_id = ?" + (m.unit_id ? " AND l.unit_id = ?" : ""), m.unit_id ? [m.tenant_id, m.unit_id] : [m.tenant_id])[0];
          if (!lease) continue;
          if (rule.building_id && rule.building_id !== lease.building_id) continue;
          if (rule.country_id && rule.country_id !== lease.country_id) continue;
          const ctx = leaseContext(lease, {
            visit_date: fmtDateDisplay(m.due_date), subject: m.title, details: m.description || m.title,
            message: `${m.title} (${m.reference}) is planned for ${fmtDateDisplay(m.due_date)}.`,
          });
          enqueueOutbox({
            ruleId: rule.id, templateId: rule.template_id, category: rule.category, triggerEvent: rule.trigger_event,
            subject: renderTemplate(rule.subject, ctx), body: renderTemplate(rule.body, ctx), channels: ruleChannels(rule), priority: rule.priority,
            recipientType: "tenant", recipientKey: `tenant:${lease.tenant_id}`, recipientName: lease.tenant_name,
            recipientEmail: lease.tenant_email, recipientPhone: lease.tenant_phone,
            buildingId: lease.building_id, unitId: lease.unit_id, tenantId: lease.tenant_id, countryId: lease.country_id,
            relatedTable: "maintenance_requests", relatedId: m.id, dedupeBase: `rule:${rule.id}:maintenance:${m.id}:${m.due_date}`,
          });
        }
      }
    } catch (e) {
      console.error("processRules rule", rule.id, e);
    }
  }
  db.prepare("UPDATE comm_rules SET last_run_at = ? WHERE active = 1").run(nowIso());
}

/* ------------------------------ announcements ------------------------------ */

type AnnouncementRow = {
  id: number; title: string; body: string | null; department_id: number | null; country_id: number | null; created_by: number | null;
  created_at: string; target_type: string | null; target_id: number | null; building_id: number | null; priority: string | null;
  category: string | null; scheduled_for: string | null; recurrence: string | null; status: string | null; published_at: string | null;
  channels?: string | null;
};

type AnnouncementRecipient = { type: "user" | "tenant" | "landlord"; key: string; userId: number | null; name: string; email: string | null; phone: string | null; tenantId?: number | null; buildingId?: number | null; unitId?: number | null; countryId?: number | null };

function announcementRecipients(a: AnnouncementRow): AnnouncementRecipient[] {
  const db = getDb();
  const out: AnnouncementRecipient[] = [];
  const staff = (where: string, params: unknown[]) => {
    const rows = db.prepare(`SELECT id, name, email, phone, building_id, country_id FROM users WHERE active = 1 AND role NOT IN ('landlord','tenant') AND ${where}`).all(...(params as never[])) as { id: number; name: string; email: string | null; phone: string | null; building_id: number | null; country_id: number | null }[];
    for (const r of rows) out.push({ type: "user", key: `user:${r.id}`, userId: r.id, name: r.name, email: r.email, phone: r.phone, buildingId: r.building_id, countryId: r.country_id });
  };
  const tenantsWithLeases = (where: string, params: unknown[]) => {
    const rows = db.prepare(`SELECT DISTINCT t.id AS tenant_id, (t.first_name || ' ' || t.last_name) AS name, t.email, t.phone, l.building_id, l.unit_id, b.country_id
      FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN units u ON u.id = l.unit_id JOIN buildings b ON b.id = u.building_id
      WHERE l.status = 'Active' ${where ? `AND ${where}` : ""}`).all(...(params as never[])) as { tenant_id: number; name: string; email: string | null; phone: string | null; building_id: number; unit_id: number; country_id: number }[];
    for (const r of rows) out.push({ type: "tenant", key: `tenant:${r.tenant_id}`, userId: null, name: r.name, email: r.email, phone: r.phone, tenantId: r.tenant_id, buildingId: r.building_id, unitId: r.unit_id, countryId: r.country_id });
  };
  const landlords = (where = "", params: unknown[] = []) => {
    const rows = db.prepare(`SELECT id, name, email, phone, country_id FROM landlords WHERE 1=1 ${where ? `AND ${where}` : ""}`).all(...(params as never[])) as { id: number; name: string; email: string | null; phone: string | null; country_id: number | null }[];
    for (const r of rows) out.push({ type: "landlord", key: `landlord:${r.id}`, userId: null, name: r.name, email: r.email, phone: r.phone, countryId: r.country_id });
  };
  const target = a.target_type || "All Employees";
  switch (target) {
    case "All Employees": staff("1=1", []); break;
    case "Department": if (a.target_id) staff("department_id = ?", [a.target_id]); break;
    case "Building Team": if (a.target_id) {
      const b = db.prepare("SELECT manager_id, country_id FROM buildings WHERE id = ?").get(a.target_id) as { manager_id: number | null; country_id: number } | undefined;
      staff("id IN (SELECT user_id FROM users WHERE building_id = ?) OR id = ? OR (role IN ('property_manager','building_manager') AND building_id IS NULL AND country_id = ?)", [a.target_id, b?.manager_id ?? -1, b?.country_id ?? -1]);
    } break;
    case "Region Team": if (a.target_id) staff("country_id = ?", [a.target_id]); break;
    case "All Tenants": tenantsWithLeases("", []); break;
    case "Building Tenants": if (a.target_id) tenantsWithLeases("l.building_id = ?", [a.target_id]); break;
    case "Selected Tenants": if (a.target_id) {
      const t = db.prepare(`SELECT t.id AS tenant_id, (t.first_name || ' ' || t.last_name) AS name, t.email, t.phone,
          (SELECT l.building_id FROM leases l WHERE l.tenant_id = t.id AND l.status = 'Active' LIMIT 1) AS building_id,
          (SELECT l.unit_id FROM leases l WHERE l.tenant_id = t.id AND l.status = 'Active' LIMIT 1) AS unit_id,
          t.country_id FROM tenants t WHERE t.id = ?`).get(a.target_id) as { tenant_id: number; name: string; email: string | null; phone: string | null; building_id: number | null; unit_id: number | null; country_id: number | null } | undefined;
      if (t) out.push({ type: "tenant", key: `tenant:${t.tenant_id}`, userId: null, name: t.name, email: t.email, phone: t.phone, tenantId: t.tenant_id, buildingId: t.building_id, unitId: t.unit_id, countryId: t.country_id });
    } break;
    case "Landlords": landlords(); break;
    case "Clients": landlords(); tenantsWithLeases("", []); break;
    case "Everyone": staff("1=1", []); landlords(); tenantsWithLeases("", []); break;
    default: staff("1=1", []);
  }
  // Remove duplicates by recipient key
  const seen = new Set<string>();
  return out.filter(r => { if (seen.has(r.key)) return false; seen.add(r.key); return true; });
}

/** Publish an announcement now and enqueue delivery for its audience. */
export function publishAnnouncement(announcementId: number, occurrenceToken?: string): number {
  const db = getDb();
  const a = db.prepare("SELECT * FROM announcements WHERE id = ?").get(announcementId) as AnnouncementRow | undefined;
  if (!a) return 0;
  const author = a.created_by ? (db.prepare("SELECT name FROM users WHERE id = ?").get(a.created_by) as { name: string } | undefined)?.name : "Management";
  const channels = (a.channels ? a.channels.split(",").map(s => s.trim()).filter(s => ["in-app", "email", "sms"].includes(s)) : []);
  const useChannels = channels.length > 0 ? channels : channelsForCategory(a.category || "General Announcement");
  const token = occurrenceToken || a.scheduled_for || a.published_at || nowIso();
  const recipients = announcementRecipients(a);
  let queued = 0;
  for (const r of recipients) {
    const bName = r.buildingId ? (db.prepare("SELECT name FROM buildings WHERE id = ?").get(r.buildingId) as { name: string } | undefined)?.name || "" : "";
    const uName = r.unitId ? (db.prepare("SELECT unit_number FROM units WHERE id = ?").get(r.unitId) as { unit_number: string } | undefined)?.unit_number || "" : "";
    const lease = r.tenantId ? activeLeases("l.tenant_id = ?", [r.tenantId])[0] : undefined;
    const bal = lease ? leaseBalance(lease) : null;
    const ctx = {
      company_name: companyName(), recipient_name: r.name, tenant_name: r.name, employee_name: r.name,
      building_name: bName || (lease?.building_name || ""), property_name: bName || (lease?.building_name || ""),
      unit_number: uName || (lease?.unit_number || ""),
      lease_expiry_date: lease ? fmtDateDisplay(lease.end_date) : "",
      amount_due: lease ? formatCtxMoney(lease.rent, lease.currency) : "",
      outstanding_balance: lease && bal ? formatCtxMoney(bal.outstandingTotal, lease.currency) : "",
      payment_due_date: bal ? fmtDateDisplay(bal.dueDate) : "",
      payment_reference: lease?.lease_number || "",
      message: a.body || "", subject: a.title, company: companyName(),
    };
    const subject = renderTemplate(a.title, ctx);
    const body = renderTemplate(a.body || "", ctx);
    const isStaffRecipient = r.type === "user";
    queued += enqueueOutbox({
      announcementId: a.id, category: a.category || "General Announcement", triggerEvent: "announcement",
      subject, body, channels: useChannels, priority: a.priority || "Normal",
      recipientType: r.type, recipientKey: r.key, recipientUserId: r.userId, recipientName: r.name, recipientEmail: r.email, recipientPhone: r.phone,
      buildingId: a.building_id ?? r.buildingId ?? null, unitId: r.unitId ?? null, tenantId: r.tenantId ?? null,
      countryId: a.country_id ?? r.countryId ?? null, relatedTable: "announcements", relatedId: a.id,
      dedupeBase: `announce:${a.id}:${token}:${r.key}:${isStaffRecipient ? "staff" : r.type}`,
      createdBy: a.created_by,
    });
  }
  return queued;
}

function processAnnouncements() {
  const db = getDb();
  const now = nowIso();
  const due = db.prepare("SELECT * FROM announcements WHERE status = 'Scheduled' AND scheduled_for IS NOT NULL AND scheduled_for <= ? ORDER BY id LIMIT 50").all(now) as AnnouncementRow[];
  for (const a of due) {
    const token = a.scheduled_for || now;
    publishAnnouncement(a.id, token);
    const rec = (a.recurrence || "None").toLowerCase();
    if (rec === "daily" || rec === "weekly" || rec === "monthly") {
      const next = rec === "daily" ? addMonthsYmd(a.scheduled_for || now, 0) : a.scheduled_for || now;
      let nextAt = a.scheduled_for || now;
      if (rec === "daily") {
        const d = new Date(nextAt.replace(" ", "T")); d.setDate(d.getDate() + 1);
        nextAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
      } else if (rec === "weekly") {
        const d = new Date(nextAt.replace(" ", "T")); d.setDate(d.getDate() + 7);
        nextAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
      } else {
        nextAt = addMonthsYmd(nextAt, 1);
      }
      void next;
      db.prepare("UPDATE announcements SET scheduled_for = ?, published_at = ?, status = 'Scheduled' WHERE id = ?").run(nextAt, now, a.id);
    } else {
      db.prepare("UPDATE announcements SET status = 'Published', published_at = ? WHERE id = ?").run(now, a.id);
    }
    audit(null, "announcement_publish", "communications", a.id, `Scheduled announcement published: ${a.title}`);
  }
  // Expire old announcements
  db.prepare("UPDATE announcements SET status = 'Expired' WHERE status = 'Published' AND expires_at IS NOT NULL AND expires_at < ?").run(now);
}

/* --------------------------- overdue response workflow --------------------------- */

function processOverdueResponses() {
  const db = getDb();
  const now = nowIso();
  const today = todayStr();
  const rows = db.prepare(`SELECT r.id, r.user_id, r.message_id, r.conversation_id, r.status, r.reminder_sent_at, r.escalated_at,
      m.sender_id, m.subject, m.response_deadline, m.requires_action, u.name AS employee_name, u.department_id,
      su.name AS sender_name
    FROM message_recipients r JOIN comm_messages m ON m.id = r.message_id JOIN users u ON u.id = r.user_id
    LEFT JOIN users su ON su.id = m.sender_id
    WHERE m.requires_action = 1 AND m.deleted_at IS NULL AND r.responded_at IS NULL AND r.status NOT IN ('Responded','Closed')
      AND m.response_deadline IS NOT NULL AND m.response_deadline < ?`).all(now) as {
      id: number; user_id: number; message_id: number; conversation_id: number; status: string; reminder_sent_at: string | null; escalated_at: string | null;
      sender_id: number; subject: string | null; response_deadline: string; employee_name: string; department_id: number | null; sender_name: string | null;
    }[];
  for (const r of rows) {
    if (r.status !== "Overdue") db.prepare("UPDATE message_recipients SET status = 'Overdue' WHERE id = ?").run(r.id);
    if (!r.reminder_sent_at || r.reminder_sent_at.slice(0, 10) !== today) {
      notify(r.user_id, "Response overdue", `Your response to "${r.subject || "an instruction"}" was due ${r.response_deadline}. Please respond now.`, `/messages/${r.conversation_id}`, "message", {
        priority: "Urgent", category: "Employee Instruction", senderName: r.sender_name || "IHSPM",
      });
      db.prepare("UPDATE message_recipients SET reminder_sent_at = ? WHERE id = ?").run(now, r.id);
    }
    if (!r.escalated_at) {
      const managers = db.prepare(`SELECT DISTINCT id, name FROM users WHERE active = 1 AND id != ? AND (
          (department_id = ? AND role IN ('property_manager','building_manager','maintenance_manager','hr_manager','operations_director','managing_director','group_ceo','country_director'))
          OR id = ?
          OR role IN ('group_ceo','managing_director','operations_director','hr_manager')
        ) ORDER BY CASE WHEN id = ? THEN 0 WHEN role = 'group_ceo' THEN 1 WHEN role = 'managing_director' THEN 2 ELSE 3 END LIMIT 4`)
        .all(r.user_id, r.department_id ?? -1, r.sender_id, r.sender_id) as { id: number; name: string }[];
      for (const m of managers) {
        notify(m.id, "Overdue response escalated", `${r.employee_name} has not responded to "${r.subject || "an instruction"}" (due ${r.response_deadline}).`, `/messages`, "message", {
          priority: "Urgent", category: "Employee Instruction", senderName: "IHSPM", skipPrefs: true,
        });
      }
      db.prepare("UPDATE message_recipients SET escalated_at = ? WHERE id = ?").run(now, r.id);
      audit(null, "response_escalate", "communications", r.message_id, `Overdue response escalated for user ${r.user_id}`);
    }
  }
}

/* ------------------------------ outbox delivery ------------------------------ */

function resolveRecipient(row: Record<string, unknown>) {
  const db = getDb();
  const key = String(row.recipient_key || "");
  const [kind, idRaw] = key.split(":");
  const id = parseInt(idRaw || "0", 10);
  const type = String(row.recipient_type || kind || "");
  let userId: number | null = row.recipient_user_id ? Number(row.recipient_user_id) : null;
  let name = String(row.recipient_name || "");
  let email: string | null = (row.recipient_email as string) || null;
  let phone: string | null = (row.recipient_phone as string) || null;
  if (type === "tenant") {
    const tid = row.tenant_id ? Number(row.tenant_id) : id;
    if (!name || !email || !phone) {
      const t = db.prepare("SELECT first_name || ' ' || last_name AS name, email, phone FROM tenants WHERE id = ?").get(tid) as { name: string; email: string | null; phone: string | null } | undefined;
      if (t) { name = name || t.name; email = email || t.email; phone = phone || t.phone; }
    }
    if (!userId) userId = (db.prepare("SELECT id FROM users WHERE tenant_id = ? AND active = 1 LIMIT 1").get(tid) as { id: number } | undefined)?.id ?? null;
  } else if (type === "landlord") {
    const lid = id;
    if (!name || !email || !phone) {
      const l = db.prepare("SELECT name, email, phone FROM landlords WHERE id = ?").get(lid) as { name: string; email: string | null; phone: string | null } | undefined;
      if (l) { name = name || l.name; email = email || l.email; phone = phone || l.phone; }
    }
    if (!userId) userId = (db.prepare("SELECT id FROM users WHERE landlord_id = ? AND active = 1 LIMIT 1").get(lid) as { id: number } | undefined)?.id ?? null;
  } else if (type === "user" || type === "employee") {
    if (!userId && id) userId = id;
    if (userId) {
      const u = db.prepare("SELECT name, email, phone FROM users WHERE id = ? AND active = 1").get(userId) as { name: string; email: string | null; phone: string | null } | undefined;
      if (u) { name = name || u.name; email = email || u.email; phone = phone || u.phone; }
    }
  }
  return { userId, name, email, phone, type };
}

async function processOutbox(limit = 150) {
  const db = getDb();
  const now = nowIso();
  const rows = db.prepare(`SELECT * FROM comm_outbox WHERE (status = 'Queued' OR (status = 'Failed' AND attempts < 3))
    AND (scheduled_for IS NULL OR scheduled_for <= ?) ORDER BY id LIMIT ?`).all(now, limit) as Record<string, unknown>[];
  for (const row of rows) {
    const id = Number(row.id);
    const channel = String(row.channel);
    const category = String(row.category || "General");
    const essential = ESSENTIAL_CATEGORIES.has(category);
    const rec = resolveRecipient(row);
    const outboxId = id;
    let status = "Failed";
    let error: string | null = null;
    let detail: string | null = null;
    let notificationId: number | null = null;
    let attempts = Number(row.attempts || 0);

    try {
      if (channel === "in-app") {
        if (!rec.userId) {
          status = "Skipped"; error = "No active portal account linked to this recipient";
        } else {
          const isAnnouncement = row.recipient_type !== "user" || row.trigger_event === "announcement";
          const link = isAnnouncement ? (rec.type === "user" ? "/communications/announcements" : "/portal/notifications") : "/notifications";
          const type = row.trigger_event === "announcement" || category === "General Announcement" || category === "Property Update" ? "announcement" : "comm";
          const sender = row.created_by ? (db.prepare("SELECT name FROM users WHERE id = ?").get(Number(row.created_by)) as { name: string } | undefined)?.name : null;
          const nid = notify(rec.userId, String(row.subject), String(row.body), link, type, {
            priority: String(row.priority || "Normal"), category, senderName: sender || companyName(), essential,
          });
          if (nid == null) {
            status = "Skipped"; error = "Suppressed by the recipient's notification preferences";
          } else {
            notificationId = nid; status = "Delivered"; detail = "In-app notification created";
          }
        }
      } else if (channel === "email") {
        const res = await sendEmail(rec.email, String(row.subject), String(row.body));
        if (res.ok) { status = "Delivered"; detail = res.detail || "Sent via SMTP"; }
        else if (res.queued) { status = "Queued"; error = res.error || "Email gateway not configured"; }
        else { status = "Failed"; error = res.error || "Email send failed"; attempts += 1; }
      } else if (channel === "sms") {
        const text = `${row.subject}\n${row.body}`.slice(0, 480);
        const res = await sendSms(rec.phone, text);
        if (res.ok) { status = "Delivered"; detail = res.detail || "Sent via SMS gateway"; }
        else if (res.queued) { status = "Queued"; error = res.error || "SMS gateway not configured"; }
        else { status = "Failed"; error = res.error || "SMS send failed"; attempts += 1; }
      } else {
        status = "Failed"; error = `Unsupported channel: ${channel}`;
      }
    } catch (e) {
      status = "Failed"; error = e instanceof Error ? e.message.slice(0, 300) : "Delivery error"; attempts += 1;
    }

    const sentAt = status === "Delivered" ? nowIso() : null;
    db.prepare("UPDATE comm_outbox SET status = ?, error = ?, detail = ?, attempts = ?, sent_at = COALESCE(?, sent_at) WHERE id = ?")
      .run(status, error, detail, attempts, sentAt, outboxId);
    try {
      // Keep the "detail" column optional in older databases.
      db.prepare("UPDATE comm_outbox SET status = ? WHERE id = ?").run(status, outboxId);
    } catch { /* ignore */ }
    try {
      db.prepare("INSERT INTO comm_delivery_log (outbox_id, notification_id, user_id, channel, status, detail) VALUES (?,?,?,?,?,?)")
        .run(outboxId, notificationId, rec.userId, channel, status, detail || error || null);
    } catch { /* ignore */ }
  }
}

/** Main background engine: announcements, automation rules, overdue responses, delivery queue. */
export async function runCommunicationEngine(force = false): Promise<void> {
  if (running) return;
  const now = Date.now();
  if (!force && now - lastRun < MIN_GAP_MS) return;
  running = true;
  lastRun = now;
  try {
    processAnnouncements();
    processRules();
    processOverdueResponses();
    await processOutbox();
  } catch (e) {
    console.error("runCommunicationEngine", e);
  } finally {
    running = false;
  }
}

/** Run a single rule's scan only when testing preview messages. */
export function placeholderPreview(body: string): string {
  return renderTemplate(body, {
    tenant_name: "Jane Doe", employee_name: "John Smith", property_name: "IHSPM Building", building_name: "IHSPM Building",
    unit_number: "A101", amount_due: "R7 500.00", outstanding_balance: "R7 500.00", payment_due_date: fmtDateDisplay(todayStr()),
    payment_reference: "LN-2026-0001", lease_expiry_date: fmtDateDisplay(addDays(todayStr(), 60)), company_name: companyName(),
    recipient_name: "Jane Doe", message: "Example message content.", subject: "Example subject", response_deadline: "3 working days",
    inspection_date: fmtDateDisplay(addDays(todayStr(), 7)), visit_date: fmtDateDisplay(addDays(todayStr(), 2)), meeting_date: fmtDateDisplay(addDays(todayStr(), 1)),
    amount_paid: "R7 500.00", payment_date: fmtDateDisplay(todayStr()),
  });
}

/** Test-send: deliver a preview of a template/rule to the requesting user only. */
export function testSendToUser(userId: number, subject: string, body: string, priority = "Normal"): boolean {
  const id = notify(userId, `[TEST] ${subject}`, body, "/messages", "comm", { priority, category: "Employee Message", senderName: "IHSPM Test", skipPrefs: true });
  return id != null;
}
