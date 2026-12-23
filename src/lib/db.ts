import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { hashPassword } from "./crypto";
import { DEFAULT_ROLE_PERMISSIONS, MODULES } from "./permissions";

const DATA_DIR = process.env.IHSPM_DATA_DIR ? path.resolve(process.env.IHSPM_DATA_DIR) : path.join(process.cwd(), "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS countries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL DEFAULT 'USD', currency_symbol TEXT NOT NULL DEFAULT '$',
  timezone TEXT NOT NULL DEFAULT 'UTC', date_format TEXT NOT NULL DEFAULT 'YYYY-MM-DD',
  tax_rate REAL NOT NULL DEFAULT 0, tax_label TEXT DEFAULT 'VAT', phone_code TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS offices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, country_id INTEGER REFERENCES countries(id), name TEXT NOT NULL,
  city TEXT, address TEXT, phone TEXT, email TEXT
);
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT
);
CREATE TABLE IF NOT EXISTS roles (key TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, is_system INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS role_permissions (
  role TEXT NOT NULL, module TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (role, module)
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, name TEXT NOT NULL,
  role TEXT NOT NULL, country_id INTEGER, building_id INTEGER, department_id INTEGER, landlord_id INTEGER, tenant_id INTEGER,
  phone TEXT, active INTEGER NOT NULL DEFAULT 1, mfa_enabled INTEGER NOT NULL DEFAULT 0, mfa_secret TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT, last_login TEXT, must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL,
  ip TEXT, user_agent TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS landlords (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'Individual', id_number TEXT, email TEXT, phone TEXT,
  address TEXT, country_id INTEGER REFERENCES countries(id), bank_name TEXT, bank_account TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS buildings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, country_id INTEGER REFERENCES countries(id), office_id INTEGER REFERENCES offices(id),
  name TEXT NOT NULL, code TEXT UNIQUE, address TEXT, city TEXT, gps_lat REAL, gps_lng REAL, floors_count INTEGER DEFAULT 0,
  description TEXT, photo TEXT, amenities TEXT, insurance_provider TEXT, insurance_policy TEXT, insurance_expiry TEXT,
  compliance_notes TEXT, condition TEXT DEFAULT 'Good', manager_id INTEGER, caretaker_name TEXT, landlord_id INTEGER REFERENCES landlords(id),
  status TEXT NOT NULL DEFAULT 'Active', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS floors (
  id INTEGER PRIMARY KEY AUTOINCREMENT, building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE, name TEXT NOT NULL, level_number INTEGER
);
CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT, building_id INTEGER NOT NULL REFERENCES buildings(id), floor_id INTEGER REFERENCES floors(id),
  unit_number TEXT NOT NULL, unit_type TEXT NOT NULL DEFAULT 'Apartment', bedrooms INTEGER DEFAULT 0, bathrooms INTEGER DEFAULT 0, floor_no INTEGER DEFAULT 0,
  rooms INTEGER DEFAULT 0, beds INTEGER DEFAULT 0, rent REAL NOT NULL DEFAULT 0, currency TEXT, status TEXT NOT NULL DEFAULT 'Available', country_id INTEGER,
  condition TEXT DEFAULT 'Good', notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT,
  UNIQUE(building_id, unit_number)
);
CREATE INDEX IF NOT EXISTS idx_units_building ON units(building_id, status);
CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT NOT NULL, last_name TEXT NOT NULL, id_number TEXT, email TEXT, phone TEXT,
  nationality TEXT, dob TEXT, gender TEXT, emergency_name TEXT, emergency_phone TEXT, employer TEXT, job_title TEXT,
  monthly_income REAL, country_id INTEGER REFERENCES countries(id), status TEXT NOT NULL DEFAULT 'Active', notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL REFERENCES tenants(id), building_id INTEGER, unit_id INTEGER,
  country_id INTEGER, status TEXT NOT NULL DEFAULT 'Pending', desired_move_in TEXT, notes TEXT, assigned_to INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS leases (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lease_number TEXT NOT NULL UNIQUE, tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  unit_id INTEGER NOT NULL REFERENCES units(id), building_id INTEGER, country_id INTEGER, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  rent REAL NOT NULL DEFAULT 0, deposit REAL NOT NULL DEFAULT 0, escalation_pct REAL DEFAULT 0, status TEXT NOT NULL DEFAULT 'Pending',
  signed_at TEXT, terminated_at TEXT, document_id INTEGER, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_leases_status ON leases(status, end_date);
CREATE INDEX IF NOT EXISTS idx_leases_unit ON leases(unit_id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL UNIQUE, tenant_id INTEGER REFERENCES tenants(id), lease_id INTEGER REFERENCES leases(id),
  unit_id INTEGER, building_id INTEGER, country_id INTEGER, type TEXT NOT NULL DEFAULT 'Rent', amount REAL NOT NULL, currency TEXT,
  method TEXT DEFAULT 'Bank Transfer', status TEXT NOT NULL DEFAULT 'Recorded', paid_at TEXT NOT NULL, period TEXT, notes TEXT,
  recorded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments(tenant_id);
CREATE INDEX IF NOT EXISTS idx_payments_building ON payments(building_id);
CREATE INDEX IF NOT EXISTS idx_payments_lease ON payments(lease_id);
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT, contact_person TEXT, email TEXT, phone TEXT, address TEXT,
  country_id INTEGER, contract_start TEXT, contract_end TEXT, contract_value REAL, rating INTEGER, status TEXT NOT NULL DEFAULT 'Active', notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL UNIQUE, building_id INTEGER, country_id INTEGER, category TEXT NOT NULL DEFAULT 'General',
  description TEXT, amount REAL NOT NULL, currency TEXT, supplier_id INTEGER REFERENCES suppliers(id), landlord_id INTEGER,
  maintenance_id INTEGER, status TEXT NOT NULL DEFAULT 'Recorded', expense_date TEXT NOT NULL, recorded_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_no TEXT NOT NULL UNIQUE, first_name TEXT NOT NULL, last_name TEXT NOT NULL, email TEXT,
  phone TEXT, country_id INTEGER, department_id INTEGER REFERENCES departments(id), job_title TEXT, manager_id INTEGER, hire_date TEXT,
  contract_type TEXT DEFAULT 'Permanent', salary REAL, currency TEXT, status TEXT NOT NULL DEFAULT 'Active', address TEXT,
  emergency_name TEXT, emergency_phone TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS maintenance_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL UNIQUE, tenant_id INTEGER, building_id INTEGER, unit_id INTEGER, country_id INTEGER,
  category TEXT NOT NULL DEFAULT 'General', title TEXT NOT NULL, description TEXT, priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Submitted', assigned_to INTEGER REFERENCES suppliers(id), technician TEXT, submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  due_date TEXT, approved_by INTEGER, approved_at TEXT, estimated_cost REAL, actual_cost REAL, completion_notes TEXT, photos TEXT,
  created_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_maint_status ON maintenance_requests(status, building_id);
CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL UNIQUE, submitted_by_type TEXT NOT NULL DEFAULT 'Tenant', submitted_by TEXT,
  building_id INTEGER, unit_id INTEGER, country_id INTEGER, category TEXT NOT NULL DEFAULT 'General', description TEXT NOT NULL,
  department_id INTEGER, assigned_to INTEGER, priority TEXT NOT NULL DEFAULT 'Medium', escalation_level INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New', resolution_notes TEXT, satisfaction_rating INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, building_id);
CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, po_number TEXT NOT NULL UNIQUE, supplier_id INTEGER REFERENCES suppliers(id), building_id INTEGER, country_id INTEGER,
  description TEXT, amount REAL NOT NULL DEFAULT 0, currency TEXT, status TEXT NOT NULL DEFAULT 'Pending Approval', requested_by INTEGER,
  approved_by INTEGER, requested_at TEXT NOT NULL DEFAULT (datetime('now')), approved_at TEXT, received_at TEXT, invoice_ref TEXT,
  payment_status TEXT DEFAULT 'Unpaid', notes TEXT
);
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, asset_ref TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Furniture',
  building_id INTEGER, country_id INTEGER, location TEXT, assigned_to TEXT, purchase_date TEXT, purchase_cost REAL, warranty_expiry TEXT,
  condition TEXT DEFAULT 'Good', status TEXT NOT NULL DEFAULT 'In Use', notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'General', folder TEXT NOT NULL DEFAULT 'Root',
  building_id INTEGER, tenant_id INTEGER, landlord_id INTEGER, employee_id INTEGER, country_id INTEGER, file_name TEXT, stored_name TEXT,
  mime TEXT, size INTEGER, expiry_date TEXT, version INTEGER NOT NULL DEFAULT 1, uploaded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS document_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, version INTEGER NOT NULL,
  file_name TEXT, stored_name TEXT, size INTEGER, uploaded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT, department_id INTEGER, assigned_to INTEGER, created_by INTEGER,
  building_id INTEGER, country_id INTEGER, priority TEXT NOT NULL DEFAULT 'Medium', status TEXT NOT NULL DEFAULT 'To Do', due_date TEXT,
  completed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS task_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, user_id INTEGER, comment TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS inspections (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL UNIQUE, type TEXT NOT NULL DEFAULT 'Unit Inspection', building_id INTEGER, unit_id INTEGER,
  country_id INTEGER, inspector_id INTEGER, inspection_date TEXT NOT NULL, checklist TEXT, findings TEXT, defects TEXT,
  signature_name TEXT, follow_up TEXT, status TEXT NOT NULL DEFAULT 'Completed', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, message TEXT, type TEXT DEFAULT 'info', link TEXT,
  read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT, department_id INTEGER, country_id INTEGER, created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL, subject TEXT, body TEXT,
  read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, building_id INTEGER, unit_id INTEGER, country_id INTEGER, listing_type TEXT NOT NULL DEFAULT 'Rental',
  title TEXT NOT NULL, description TEXT, price REAL NOT NULL DEFAULT 0, currency TEXT, status TEXT NOT NULL DEFAULT 'Active',
  agent_id INTEGER, photos TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL DEFAULT 'Prospective Tenant', name TEXT NOT NULL, email TEXT, phone TEXT,
  country_id INTEGER, building_id INTEGER, unit_id INTEGER, interest TEXT DEFAULT 'Rental', source TEXT, status TEXT NOT NULL DEFAULT 'New',
  assigned_to INTEGER, notes TEXT, next_follow_up TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS viewings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER REFERENCES leads(id), listing_id INTEGER REFERENCES listings(id), scheduled_at TEXT NOT NULL,
  agent_id INTEGER, status TEXT NOT NULL DEFAULT 'Scheduled', notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, channel TEXT DEFAULT 'Digital', budget REAL DEFAULT 0, spent REAL DEFAULT 0,
  start_date TEXT, end_date TEXT, status TEXT NOT NULL DEFAULT 'Planned', leads_generated INTEGER DEFAULT 0, notes TEXT
);
CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_id INTEGER NOT NULL REFERENCES employees(id), type TEXT NOT NULL DEFAULT 'Annual',
  start_date TEXT NOT NULL, end_date TEXT NOT NULL, reason TEXT, status TEXT NOT NULL DEFAULT 'Pending', approved_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_id INTEGER NOT NULL REFERENCES employees(id), date TEXT NOT NULL, check_in TEXT, check_out TEXT,
  status TEXT NOT NULL DEFAULT 'Present', notes TEXT, UNIQUE(employee_id, date)
);
CREATE TABLE IF NOT EXISTS performance_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_id INTEGER NOT NULL REFERENCES employees(id), period TEXT NOT NULL, rating REAL,
  strengths TEXT, improvements TEXT, reviewer_id INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS disciplinary (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_id INTEGER NOT NULL REFERENCES employees(id), incident_date TEXT, category TEXT,
  description TEXT, action_taken TEXT, status TEXT DEFAULT 'Open', recorded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS trainings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_id INTEGER REFERENCES employees(id), course TEXT NOT NULL, provider TEXT,
  completion_date TEXT, status TEXT DEFAULT 'Enrolled', notes TEXT
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, user_name TEXT, action TEXT NOT NULL, module TEXT, entity_id TEXT,
  details TEXT, ip TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

/* --------------------- Communication & notification centre --------------------- */
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT, type TEXT NOT NULL DEFAULT 'direct', created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, user_id INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0, important INTEGER NOT NULL DEFAULT 0, last_read_at TEXT, deleted_at TEXT,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_convpart_user ON conversation_participants(user_id, archived);
CREATE TABLE IF NOT EXISTS comm_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL, subject TEXT, body TEXT NOT NULL, priority TEXT NOT NULL DEFAULT 'Normal',
  requires_action INTEGER NOT NULL DEFAULT 0, response_deadline TEXT, parent_id INTEGER, forwarded_from INTEGER,
  closed_at TEXT, edited_at TEXT, deleted_at TEXT, deleted_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_commmsg_conv ON comm_messages(conversation_id, id);
CREATE TABLE IF NOT EXISTS message_recipients (
  id INTEGER PRIMARY KEY AUTOINCREMENT, message_id INTEGER NOT NULL REFERENCES comm_messages(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL, user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Delivered',
  delivered_at TEXT, read_at TEXT, acknowledged_at TEXT, responded_at TEXT, response_text TEXT, response_attachment_id INTEGER,
  reminder_sent_at TEXT, escalated_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(message_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_msgrcpt_user ON message_recipients(user_id, status);
CREATE TABLE IF NOT EXISTS comm_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, message_id INTEGER NOT NULL REFERENCES comm_messages(id) ON DELETE CASCADE,
  file_name TEXT, stored_name TEXT NOT NULL, mime TEXT, size INTEGER, uploaded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notification_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, notification_id INTEGER, user_id INTEGER, channel TEXT NOT NULL, status TEXT NOT NULL,
  provider TEXT, detail TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ndel_user ON notification_deliveries(user_id, created_at);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  user_agent TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_success_at TEXT, last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_pushsub_user ON push_subscriptions(user_id, active);
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id INTEGER PRIMARY KEY, messages INTEGER NOT NULL DEFAULT 1, department_announcements INTEGER NOT NULL DEFAULT 1,
  task_reminders INTEGER NOT NULL DEFAULT 1, urgent_notices INTEGER NOT NULL DEFAULT 1, email_notifications INTEGER NOT NULL DEFAULT 1,
  push_notifications INTEGER NOT NULL DEFAULT 1, sms_notifications INTEGER NOT NULL DEFAULT 1, general_announcements INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS comm_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, category TEXT NOT NULL, description TEXT, subject TEXT NOT NULL, body TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'default', active INTEGER NOT NULL DEFAULT 1, is_system INTEGER NOT NULL DEFAULT 0, created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS comm_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT, category TEXT NOT NULL,
  trigger_event TEXT NOT NULL, target_audience TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'default', subject TEXT NOT NULL, body TEXT NOT NULL,
  offset_days INTEGER NOT NULL DEFAULT 0, repeat_interval_days INTEGER NOT NULL DEFAULT 0, escalate_after_days INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'Normal', requires_action INTEGER NOT NULL DEFAULT 0, response_days INTEGER,
  active INTEGER NOT NULL DEFAULT 1, template_id INTEGER, country_id INTEGER, building_id INTEGER, created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT, last_run_at TEXT
);
CREATE TABLE IF NOT EXISTS comm_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, rule_id INTEGER, announcement_id INTEGER, template_id INTEGER,
  category TEXT NOT NULL DEFAULT 'General', trigger_event TEXT, subject TEXT NOT NULL, body TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'in-app',
  priority TEXT NOT NULL DEFAULT 'Normal', requires_action INTEGER NOT NULL DEFAULT 0, response_deadline TEXT,
  recipient_type TEXT, recipient_key TEXT, recipient_user_id INTEGER, recipient_name TEXT, recipient_email TEXT, recipient_phone TEXT,
  building_id INTEGER, unit_id INTEGER, tenant_id INTEGER, country_id INTEGER, related_table TEXT, related_id INTEGER,
  status TEXT NOT NULL DEFAULT 'Queued', error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
  scheduled_for TEXT, sent_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), dedupe_key TEXT UNIQUE, created_by INTEGER
);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON comm_outbox(status, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_outbox_created ON comm_outbox(created_at);
CREATE TABLE IF NOT EXISTS comm_delivery_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, outbox_id INTEGER, notification_id INTEGER, user_id INTEGER, channel TEXT, status TEXT, detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_commlog_outbox ON comm_delivery_log(outbox_id);
`;

/** Add new columns to existing tables without touching existing records. */
function migrate(db: DB) {
  const addCol = (table: string, col: string, def: string) => {
    try {
      const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!cols.some(c => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    } catch { /* keep going */ }
  };
  addCol("notifications", "priority", "TEXT NOT NULL DEFAULT 'Normal'");
  addCol("notifications", "acknowledged_at", "TEXT");
  addCol("notifications", "category", "TEXT");
  addCol("notifications", "sender_name", "TEXT");
  addCol("announcements", "target_type", "TEXT DEFAULT 'All Employees'");
  addCol("announcements", "target_id", "INTEGER");
  addCol("announcements", "building_id", "INTEGER");
  addCol("announcements", "priority", "TEXT NOT NULL DEFAULT 'Normal'");
  addCol("announcements", "category", "TEXT NOT NULL DEFAULT 'General'");
  addCol("announcements", "scheduled_for", "TEXT");
  addCol("announcements", "recurrence", "TEXT NOT NULL DEFAULT 'None'");
  addCol("announcements", "status", "TEXT NOT NULL DEFAULT 'Published'");
  addCol("announcements", "published_at", "TEXT");
  addCol("announcements", "expires_at", "TEXT");
  addCol("announcements", "channels", "TEXT");
  addCol("comm_outbox", "detail", "TEXT");
  // Ensure finance director can open the communication centre (messaging is available to all staff).
  try {
    const exists = db.prepare("SELECT 1 FROM role_permissions WHERE role = 'finance_director' AND module = 'communications'").get();
    if (!exists) db.prepare("INSERT INTO role_permissions (role, module, perms) VALUES ('finance_director','communications','V')").run();
  } catch { /* ignore */ }
}

const COUNTRIES = [
  { name: "South Africa", code: "ZA", currency: "ZAR", currency_symbol: "R", timezone: "Africa/Johannesburg", date_format: "DD MMM YYYY", tax_rate: 15, tax_label: "VAT", phone_code: "+27" },
  { name: "Namibia", code: "NA", currency: "NAD", currency_symbol: "N$", timezone: "Africa/Windhoek", date_format: "DD/MM/YYYY", tax_rate: 15, tax_label: "VAT", phone_code: "+264" },
  { name: "Botswana", code: "BW", currency: "BWP", currency_symbol: "P", timezone: "Africa/Gaborone", date_format: "DD/MM/YYYY", tax_rate: 14, tax_label: "VAT", phone_code: "+267" },
];

/** Locations, cities and regions where IHSPM operates. */
const OFFICES: { country: string; name: string; city: string }[] = [
  { country: "ZA", name: "Johannesburg Office", city: "Johannesburg" },
  { country: "ZA", name: "Pretoria Office", city: "Pretoria" },
  { country: "ZA", name: "Cape Town Office", city: "Cape Town" },
  { country: "ZA", name: "Western Cape Office", city: "Western Cape" },
  { country: "ZA", name: "Gauteng Office", city: "Gauteng" },
  { country: "ZA", name: "Kwa-Zulu Natal Office", city: "Kwa-Zulu Natal" },
  { country: "ZA", name: "Mpumalanga Office", city: "Mpumalanga" },
  { country: "NA", name: "Khomas Region Office", city: "Khomas Region" },
  { country: "NA", name: "Erongo Region Office", city: "Erongo Region" },
  { country: "NA", name: "Okahandja Office", city: "Okahandja" },
  { country: "NA", name: "Oshana Region Office", city: "Oshana Region" },
  { country: "BW", name: "South Eastern District Office", city: "South Eastern District" },
];

const DEPARTMENTS = [
  "Executive Management", "Property Management", "Residential Sales", "Leasing and Rentals", "Finance and Accounting",
  "Human Resources", "Marketing", "Maintenance and Facilities", "Customer Service", "Administration", "Procurement",
  "Compliance and Risk", "Information Technology",
];

function seed(db: DB) {
  const hasCountries = db.prepare("SELECT COUNT(*) c FROM countries").get() as { c: number };
  if (hasCountries.c === 0) {
    const insC = db.prepare("INSERT INTO countries (name, code, currency, currency_symbol, timezone, date_format, tax_rate, tax_label, phone_code) VALUES (@name,@code,@currency,@currency_symbol,@timezone,@date_format,@tax_rate,@tax_label,@phone_code)");
    const insO = db.prepare("INSERT INTO offices (country_id, name, city) VALUES (?,?,?)");
    const idByCode = new Map<string, number | bigint>();
    for (const c of COUNTRIES) {
      const r = insC.run(c);
      idByCode.set(c.code, r.lastInsertRowid);
    }
    for (const o of OFFICES) {
      insO.run(idByCode.get(o.country)!, o.name, o.city);
    }
  }
  const hasDept = db.prepare("SELECT COUNT(*) c FROM departments").get() as { c: number };
  if (hasDept.c === 0) {
    const ins = db.prepare("INSERT INTO departments (name) VALUES (?)");
    for (const d of DEPARTMENTS) ins.run(d);
  }
  const hasRoles = db.prepare("SELECT COUNT(*) c FROM roles").get() as { c: number };
  if (hasRoles.c === 0) {
    const insR = db.prepare("INSERT OR IGNORE INTO roles (key, name) VALUES (?,?)");
    const insP = db.prepare("INSERT OR IGNORE INTO role_permissions (role, module, perms) VALUES (?,?,?)");
    for (const [role, def] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
      insR.run(role, def.name);
      for (const m of MODULES) insP.run(role, m.key, def.perms[m.key] ?? "");
    }
  }
  const hasUsers = db.prepare("SELECT COUNT(*) c FROM users").get() as { c: number };
  if (hasUsers.c === 0) {
    const email = (process.env.ADMIN_EMAIL || "admin@ihspm.com").toLowerCase();
    const password = process.env.ADMIN_PASSWORD || "Ihspm@2026!";
    db.prepare("INSERT INTO users (email, password_hash, name, role, must_change_password) VALUES (?,?,?,?,1)")
      .run(email, hashPassword(password), "System Administrator", "super_admin");
  }
  const set = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?,?)");
  set.run("company_name", "IHS Property Management (IHSPM)");
  set.run("tagline", "Integrity | Innovation | Service");
  set.run("slogan", "More than a home... a lifestyle");
  set.run("currency_rates", JSON.stringify({ ZAR: 1, NAD: 1, BWP: 0.74 }));
  set.run("idle_timeout_hours", "8");
  set.run("rent_due_day", "1");
  const defaultChannels: Record<string, string> = {
    "Payment Reminder": "in-app,email", "Late Payment": "in-app,email", "Payment Confirmation": "in-app,email",
    "Lease & Tenancy": "in-app,email", "Inspection": "in-app", "Maintenance": "in-app", "Property Update": "in-app",
    "General Announcement": "in-app", "Employee Instruction": "in-app", "Urgent Notice": "in-app",
  };
  const hasMap = db.prepare("SELECT value FROM settings WHERE key = 'comm_channel_map'").get();
  if (!hasMap) set.run("comm_channel_map", JSON.stringify(defaultChannels));

  const hasTpl = db.prepare("SELECT COUNT(*) c FROM comm_templates").get() as { c: number };
  if (hasTpl.c === 0) {
    const insT = db.prepare("INSERT INTO comm_templates (name, category, description, subject, body, channel, is_system) VALUES (?,?,?,?,?,?,1)");
    const templates: [string, string, string, string, string, string][] = [
      ["Welcome Message", "Welcome", "Sent to new tenants when a lease becomes active.", "Welcome to {property_name} — {unit_number}",
        "Dear {tenant_name},\n\nWelcome to {building_name}, unit {unit_number}. We are pleased to confirm your tenancy with {company_name}.\n\nMonthly rent: {amount_due}\nLease expiry: {lease_expiry_date}\n\nPlease keep this message for your records. Contact us if you need help with your unit.\n\nKind regards,\n{company_name}", "default"],
      ["Rental Payment Reminder", "Payment Reminder", "Reminder before or on the rent due date.", "Rent payment reminder — {unit_number}, {building_name}",
        "Dear {tenant_name},\n\nThis is a friendly reminder that your rent for unit {unit_number} at {building_name} is due on {payment_due_date}.\n\nAmount due: {amount_due}\nOutstanding balance: {outstanding_balance}\nPayment reference: {payment_reference}\n\nPlease use your payment reference when you pay. Contact {company_name} if you need help.\n\nKind regards,\n{company_name}", "default"],
      ["Late Payment Notice", "Late Payment", "Sent when rent is past the due date and unpaid.", "Important: overdue rent — {unit_number}, {building_name}",
        "Dear {tenant_name},\n\nOur records show that rent for unit {unit_number} at {building_name} was due on {payment_due_date} and has not been received.\n\nAmount due: {amount_due}\nOutstanding balance: {outstanding_balance}\nPayment reference: {payment_reference}\n\nPlease pay the outstanding amount as soon as possible, or contact {company_name} to arrange payment.\n\nKind regards,\n{company_name}", "default"],
      ["Payment Confirmation", "Payment Confirmation", "Sent after a payment is verified.", "Payment received — {payment_reference}",
        "Dear {tenant_name},\n\nWe confirm receipt of your payment.\n\nAmount received: {amount_paid}\nPayment date: {payment_date}\nReference: {payment_reference}\nProperty: {building_name}, unit {unit_number}\nOutstanding balance: {outstanding_balance}\n\nThank you.\n{company_name}", "default"],
      ["Lease Expiry Notice", "Lease & Tenancy", "Reminder before a lease expires.", "Your lease at {unit_number} expires on {lease_expiry_date}",
        "Dear {tenant_name},\n\nYour lease for unit {unit_number} at {building_name} expires on {lease_expiry_date}.\n\nPlease contact {company_name} to discuss renewal or move-out arrangements.\n\nKind regards,\n{company_name}", "default"],
      ["Lease Renewal Offer", "Lease & Tenancy", "Renewal opportunity before lease expiry.", "Renew your lease at {building_name}, unit {unit_number}",
        "Dear {tenant_name},\n\nYour lease for unit {unit_number} at {building_name} expires on {lease_expiry_date}. We invite you to renew.\n\nPlease reply to {company_name} to start the renewal process and confirm any documents we need from you.\n\nKind regards,\n{company_name}", "default"],
      ["Maintenance Visit Notice", "Maintenance", "Notice of a planned maintenance visit.", "Planned maintenance visit — {unit_number}, {building_name}",
        "Dear {tenant_name},\n\nA maintenance visit is planned for unit {unit_number} at {building_name} on {visit_date}.\n\nDetails: {details}\n\nPlease make sure the unit is accessible. Contact {company_name} to change the time.\n\nKind regards,\n{company_name}", "default"],
      ["Inspection Notice", "Inspection", "Notice of a scheduled inspection.", "Inspection appointment — {unit_number}, {building_name}",
        "Dear {tenant_name},\n\nAn inspection of unit {unit_number} at {building_name} is scheduled for {inspection_date}.\n\nPlease contact {company_name} if you need to change the appointment.\n\nKind regards,\n{company_name}", "default"],
      ["General Announcement", "General Announcement", "General message to tenants or staff.", "{company_name} announcement",
        "Dear {recipient_name},\n\n{message}\n\nKind regards,\n{company_name}", "default"],
      ["Employee Instruction", "Employee Instruction", "Instruction to an employee or department.", "Action required: {subject}",
        "Dear {employee_name},\n\n{message}\n\nDeadline: {response_deadline}\n\nKind regards,\n{company_name}", "default"],
      ["Urgent Management Notice", "Urgent Notice", "Urgent notice requiring attention.", "URGENT: {subject}",
        "Dear {recipient_name},\n\n{message}\n\nPlease act on this notice now.\n\n{company_name}", "default"],
      ["Meeting Notification", "Meeting", "Notice of a meeting.", "Meeting notice: {subject}",
        "Dear {recipient_name},\n\nYou are invited to a meeting on {meeting_date}.\n\nAgenda: {message}\n\nKind regards,\n{company_name}", "default"],
    ];
    for (const t of templates) insT.run(...t);
  }

  const hasRules = db.prepare("SELECT COUNT(*) c FROM comm_rules").get() as { c: number };
  if (hasRules.c === 0) {
    const tplId = (name: string) => (db.prepare("SELECT id FROM comm_templates WHERE name = ?").get(name) as { id: number } | undefined)?.id ?? null;
    const insR = db.prepare(`INSERT INTO comm_rules (name, description, category, trigger_event, target_audience, channel, subject, body, offset_days, repeat_interval_days, escalate_after_days, priority, requires_action, active, template_id)
      VALUES (@name,@description,@category,@trigger_event,@target_audience,@channel,@subject,@body,@offset_days,@repeat_interval_days,@escalate_after_days,@priority,@requires_action,1,@template_id)`);
    const rules = [
      { name: "Rent reminder — before due date", description: "Send a payment reminder 3 days before the due date to tenants with an unpaid balance.", category: "Payment Reminder", trigger_event: "rent_due_before", target_audience: "Tenants with active leases", channel: "default", offset_days: 3, repeat_interval_days: 0, escalate_after_days: 0, priority: "Normal", requires_action: 0, template_id: tplId("Rental Payment Reminder") },
      { name: "Rent reminder — on due date", description: "Send a payment reminder on the due date when rent is not recorded.", category: "Payment Reminder", trigger_event: "rent_due_on", target_audience: "Tenants with active leases", channel: "default", offset_days: 0, repeat_interval_days: 0, escalate_after_days: 0, priority: "Normal", requires_action: 0, template_id: tplId("Rental Payment Reminder") },
      { name: "Late payment notice", description: "Send late-payment notices after the due date, repeat weekly, and escalate after 14 days.", category: "Late Payment", trigger_event: "rent_overdue", target_audience: "Tenants with overdue rent", channel: "default", offset_days: 1, repeat_interval_days: 7, escalate_after_days: 14, priority: "Urgent", requires_action: 0, template_id: tplId("Late Payment Notice") },
      { name: "Payment confirmation", description: "Send a confirmation after finance verifies a payment.", category: "Payment Confirmation", trigger_event: "payment_confirmed", target_audience: "Tenant of the payment", channel: "default", offset_days: 0, repeat_interval_days: 0, escalate_after_days: 0, priority: "Normal", requires_action: 0, template_id: tplId("Payment Confirmation") },
      { name: "Lease expiry reminder", description: "Notify tenants 60 days before their lease expires.", category: "Lease & Tenancy", trigger_event: "lease_expiry", target_audience: "Tenants with expiring leases", channel: "default", offset_days: 60, repeat_interval_days: 0, escalate_after_days: 0, priority: "Normal", requires_action: 0, template_id: tplId("Lease Expiry Notice") },
      { name: "Welcome message", description: "Welcome a tenant when a lease becomes active.", category: "Welcome", trigger_event: "lease_activated", target_audience: "New tenant", channel: "default", offset_days: 0, repeat_interval_days: 0, escalate_after_days: 0, priority: "Normal", requires_action: 0, template_id: tplId("Welcome Message") },
    ];
    for (const r of rules) {
      const tpl = db.prepare("SELECT subject, body FROM comm_templates WHERE id = ?").get(r.template_id) as { subject: string; body: string } | undefined;
      insR.run({ ...r, subject: tpl?.subject ?? "IHSPM notification", body: tpl?.body ?? "{message}" });
    }
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __ihspm_db: DB | undefined;
}

export function getDb(): DB {
  if (!global.__ihspm_db) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const db = new Database(path.join(DATA_DIR, "ihspm.db"));
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.exec(SCHEMA);
    migrate(db);
    seed(db);
    global.__ihspm_db = db;
  }
  return global.__ihspm_db;
}

export function getSetting(key: string, fallback = ""): string {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? fallback;
}

export function setSetting(key: string, value: string) {
  getDb().prepare("INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export function nowIso(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

export function audit(user: { id?: number; name?: string } | null, action: string, module: string, entityId?: string | number | null, details?: string, ip?: string) {
  try {
    getDb().prepare("INSERT INTO audit_logs (user_id, user_name, action, module, entity_id, details, ip) VALUES (?,?,?,?,?,?,?)")
      .run(user?.id ?? null, user?.name ?? "system", action, module, entityId != null ? String(entityId) : null, details ?? null, ip ?? null);
  } catch { /* audit must never break the request */ }
}

export function nextRef(table: string, column: string, prefix: string, pad = 4): string {
  const year = new Date().getFullYear();
  const like = `${prefix}-${year}-%`;
  const row = getDb().prepare(`SELECT ${column} AS v FROM ${table} WHERE ${column} LIKE ? ORDER BY ${column} DESC LIMIT 1`).get(like) as { v: string } | undefined;
  let n = 1;
  if (row?.v) {
    const tail = parseInt(row.v.split("-").pop() || "0", 10);
    if (!isNaN(tail)) n = tail + 1;
  }
  return `${prefix}-${year}-${String(n).padStart(pad, "0")}`;
}

export type NotifyOptions = { priority?: string; category?: string; senderName?: string; essential?: boolean; skipPrefs?: boolean };

/**
 * Create an in-app notification and attempt mobile push delivery.
 * Returns the notification id, or null when the user's preferences suppress it.
 * Push delivery result is recorded only when a device is registered and the push service answers.
 */
export function notify(userId: number | null | undefined, title: string, message: string, link?: string, type = "info", opts: NotifyOptions = {}): number | null {
  if (!userId) return null;
  try {
    const db = getDb();
    const priority = opts.priority || "Normal";
    const category = opts.category || "";
    if (!opts.skipPrefs && !opts.essential) {
      const pref = db.prepare("SELECT * FROM notification_preferences WHERE user_id = ?").get(userId) as Record<string, number> | undefined;
      if (pref) {
        if (priority === "Urgent" && pref.urgent_notices === 0) return null;
        if (type === "message" && pref.messages === 0 && priority !== "Urgent") return null;
        if (type === "task" && pref.task_reminders === 0) return null;
        if (type === "announcement") {
          const u = db.prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: string } | undefined;
          if (u?.role === "tenant" || u?.role === "landlord") { if (pref.general_announcements === 0) return null; }
          else if (pref.department_announcements === 0) return null;
        }
      }
    }
    const info = db.prepare("INSERT INTO notifications (user_id, title, message, link, type, priority, category, sender_name) VALUES (?,?,?,?,?,?,?,?)")
      .run(userId, title, message, link ?? null, type, priority, category || null, opts.senderName ?? null);
    const id = Number(info.lastInsertRowid);
    try {
      db.prepare("INSERT INTO notification_deliveries (notification_id, user_id, channel, status, provider, sent_at) VALUES (?,?,?,?,?,datetime('now'))")
        .run(id, userId, "in-app", "Delivered", "IHSPM in-app");
    } catch { /* ignore */ }
    // Mobile push runs in the background. Delivery is recorded only for real push-service responses.
    void (async () => {
      try {
        const mod = await import("./push");
        await mod.pushNotificationToUser(userId, { id, title, message, link, type, priority, category, essential: !!opts.essential });
      } catch { /* push is optional */ }
    })();
    return id;
  } catch { return null; }
}

export function randomId(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("hex");
}
