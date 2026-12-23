import { getDb, getSetting } from "./db";
import type { SessionUser } from "./auth";

export const CHANNELS = ["in-app", "email", "sms"] as const;
export type Channel = typeof CHANNELS[number];

export const CHANNEL_LABELS: Record<string, string> = { "in-app": "In-app", email: "Email", sms: "SMS" };

export const COMM_CATEGORIES = [
  "Payment Reminder", "Late Payment", "Payment Confirmation", "Welcome", "Lease & Tenancy", "Inspection", "Maintenance",
  "Property Update", "General Announcement", "Employee Instruction", "Urgent Notice", "Meeting", "Employee Message", "General",
];

export const MESSAGE_PRIORITIES = ["Normal", "Important", "Urgent"];

export const TRIGGERS: { key: string; label: string; description: string; audience: string }[] = [
  { key: "rent_due_before", label: "Rent due — before due date", description: "Send before the monthly due date to tenants with an unpaid balance.", audience: "Tenants with active leases" },
  { key: "rent_due_on", label: "Rent due — on due date", description: "Send on the monthly due date when rent has not been recorded.", audience: "Tenants with active leases" },
  { key: "rent_overdue", label: "Rent overdue — late payment", description: "Send after the due date while rent is unpaid. Supports repeat intervals and escalation.", audience: "Tenants with overdue rent" },
  { key: "payment_confirmed", label: "Payment verified", description: "Send a confirmation after finance verifies a payment against bank records.", audience: "Tenant of the payment" },
  { key: "lease_expiry", label: "Lease expiry reminder", description: "Notify before the lease end date.", audience: "Tenants with expiring leases" },
  { key: "lease_renewal", label: "Lease renewal opportunity", description: "Invite tenants to renew before expiry.", audience: "Tenants with expiring leases" },
  { key: "lease_activated", label: "Lease activated — welcome", description: "Welcome a tenant when a lease becomes active.", audience: "New tenant" },
  { key: "inspection_upcoming", label: "Inspection appointment", description: "Notify tenants about upcoming inspections.", audience: "Tenants of the inspected unit" },
  { key: "maintenance_visit", label: "Maintenance visit", description: "Notify tenants about scheduled maintenance visits.", audience: "Tenant of the maintenance request" },
];

export const TARGET_AUDIENCES = [
  { key: "All Employees", label: "All employees", group: "Employee" },
  { key: "Department", label: "A department", group: "Employee" },
  { key: "Building Team", label: "A building team", group: "Employee" },
  { key: "Region Team", label: "A regional team", group: "Employee" },
  { key: "All Tenants", label: "All tenants", group: "Tenant / client" },
  { key: "Building Tenants", label: "Tenants of a building", group: "Tenant / client" },
  { key: "Selected Tenants", label: "Selected tenants", group: "Tenant / client" },
  { key: "Landlords", label: "All landlords / property owners", group: "Tenant / client" },
  { key: "Clients", label: "Landlords and tenants (clients)", group: "Tenant / client" },
  { key: "Everyone", label: "Everyone (employees, tenants, landlords)", group: "All" },
];

export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "{tenant_name}", label: "Tenant full name" },
  { key: "{employee_name}", label: "Employee name" },
  { key: "{property_name}", label: "Property / building name" },
  { key: "{building_name}", label: "Building name" },
  { key: "{unit_number}", label: "Unit number" },
  { key: "{amount_due}", label: "Amount due" },
  { key: "{amount_paid}", label: "Amount received" },
  { key: "{outstanding_balance}", label: "Outstanding balance" },
  { key: "{payment_due_date}", label: "Payment due date" },
  { key: "{payment_date}", label: "Payment date" },
  { key: "{payment_reference}", label: "Payment reference" },
  { key: "{lease_expiry_date}", label: "Lease expiry date" },
  { key: "{company_name}", label: "Company name" },
  { key: "{recipient_name}", label: "Recipient name" },
  { key: "{message}", label: "Message body" },
  { key: "{subject}", label: "Message subject" },
  { key: "{response_deadline}", label: "Response deadline" },
  { key: "{inspection_date}", label: "Inspection date" },
  { key: "{visit_date}", label: "Maintenance visit date" },
  { key: "{meeting_date}", label: "Meeting date" },
];

export type PlaceholderContext = Record<string, string | number | null | undefined>;

/** Replace {placeholders} with verified database values. Unknown placeholders are left as-is. */
export function renderTemplate(text: string, ctx: PlaceholderContext): string {
  return String(text || "").replace(/\{([a-z_]+)\}/g, (match, key: string) => {
    const v = ctx[key];
    if (v == null || v === "") return match;
    return String(v);
  });
}

export function companyName(): string {
  return getSetting("company_name", "IHS Property Management (IHSPM)");
}

export function isStaff(user: Pick<SessionUser, "role">): boolean {
  return user.role !== "landlord" && user.role !== "tenant";
}

const BROADCAST_ROLES = new Set(["super_admin", "group_ceo", "managing_director", "operations_director", "finance_director", "hr_manager", "it_admin", "country_director"]);

/** Roles that may send messages to all staff, regions, departments or large groups. */
export function canBroadcast(user: SessionUser): boolean {
  return BROADCAST_ROLES.has(user.role);
}

/** Roles that may send messages that require a response / acknowledgement. */
export function canRequireAction(user: SessionUser): boolean {
  return canBroadcast(user) || /_(manager|director|officer)$/.test(user.role) || ["hr_manager", "operations_director"].includes(user.role);
}

/** Full communication management dashboard. */
export function canManageComms(user: SessionUser): boolean {
  return ["super_admin", "it_admin", "group_ceo", "managing_director", "operations_director", "hr_manager"].includes(user.role) || canBroadcast(user);
}

/** Channel and automation administration. */
export function canAdminChannels(user: SessionUser): boolean {
  return ["super_admin", "it_admin", "group_ceo", "managing_director"].includes(user.role);
}

export function channelMap(): Record<string, string> {
  try {
    const parsed = JSON.parse(getSetting("comm_channel_map", "{}"));
    return typeof parsed === "object" && parsed ? parsed as Record<string, string> : {};
  } catch { return {}; }
}

export function channelsForCategory(category: string): string[] {
  const map = channelMap();
  const raw = map[category] || "in-app";
  return raw.split(",").map(s => s.trim()).filter(s => (CHANNELS as readonly string[]).includes(s));
}

export function smtpConfig() {
  const host = getSetting("smtp_host");
  const port = getSetting("smtp_port", "587");
  const user = getSetting("smtp_user");
  const pass = getSetting("smtp_pass");
  const from = getSetting("smtp_from") || user;
  const secure = getSetting("smtp_secure", "0") === "1";
  return { host, port: parseInt(port, 10) || 587, user, pass, from, secure, configured: !!(host && from) };
}

export function smsConfig() {
  const url = getSetting("sms_gateway_url");
  const key = getSetting("sms_gateway_key");
  const sender = getSetting("sms_sender", "IHSPM");
  return { url, key, sender, configured: !!url };
}

export function channelStatuses() {
  const smtp = smtpConfig();
  const sms = smsConfig();
  return [
    { channel: "in-app", configured: true, detail: "Always available for signed-in users with an account." },
    { channel: "email", configured: smtp.configured, detail: smtp.configured ? `SMTP host ${smtp.host}:${smtp.port}` : "SMTP gateway is not configured. Email is kept in the queue." },
    { channel: "sms", configured: sms.configured, detail: sms.configured ? `SMS gateway ${sms.url}` : "SMS gateway is not configured. SMS is kept in the queue." },
    { channel: "push", configured: true, detail: "Mobile push uses the device's browser push service. A device must subscribe first." },
  ];
}

export type Prefs = {
  user_id: number; messages: number; department_announcements: number; task_reminders: number; urgent_notices: number;
  email_notifications: number; push_notifications: number; sms_notifications: number; general_announcements: number;
};

export function getPrefs(userId: number): Prefs {
  const db = getDb();
  let row = db.prepare("SELECT * FROM notification_preferences WHERE user_id = ?").get(userId) as Prefs | undefined;
  if (!row) {
    db.prepare("INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)").run(userId);
    row = db.prepare("SELECT * FROM notification_preferences WHERE user_id = ?").get(userId) as Prefs;
  }
  return row;
}

export function formatCtxMoney(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(n || 0));
  } catch { return `${currency} ${Number(n || 0).toFixed(2)}`; }
}
