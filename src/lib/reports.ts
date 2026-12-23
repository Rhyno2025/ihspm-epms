import { getDb } from "./db";
import { tableScope, type SessionUser } from "./auth";
import { buildingPerformance, getDashboard } from "./stats";

export const REPORTS: { key: string; title: string; description: string }[] = [
  { key: "executive", title: "Executive Summary", description: "Country performance comparison and group KPIs." },
  { key: "building", title: "Building Performance", description: "Occupancy, income and outstanding balances per building." },
  { key: "occupancy", title: "Occupancy & Vacancy", description: "Unit status counts and occupancy rate per building." },
  { key: "leases", title: "Lease Register", description: "Active, pending, expired and terminated leases." },
  { key: "income", title: "Rental Income", description: "Payments received in the selected date range." },
  { key: "outstanding", title: "Outstanding Payments", description: "Rent due this month versus rent recorded, per active lease." },
  { key: "maintenance", title: "Maintenance Performance", description: "Requests by status, priority, SLA and cost." },
  { key: "complaints", title: "Complaints & Service", description: "Complaint volumes, status, escalation and resolution." },
  { key: "satisfaction", title: "Customer Satisfaction", description: "Satisfaction ratings from resolved complaints." },
  { key: "hr", title: "HR & Workforce", description: "Employees by department, country, contract and status." },
  { key: "sales", title: "Sales & Marketing", description: "Listings, leads pipeline and campaigns." },
  { key: "procurement", title: "Procurement", description: "Suppliers, purchase orders and payment status." },
  { key: "assets", title: "Asset Register", description: "Assets by category, location, condition and value." },
];

export type ReportResult = { title: string; subtitle: string; headers: string[]; rows: (string | number)[][]; summary: { label: string; value: string }[] };

const fmtDate = (v: unknown) => (v ? String(v).slice(0, 10) : "");
const n2 = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;

export function buildReport(user: SessionUser, key: string, from: string, to: string): ReportResult {
  const db = getDb();
  const range = from || to ? `in the selected period` : "to date";
  const base = { title: "", subtitle: "", headers: [] as string[], rows: [] as (string | number)[][], summary: [] as { label: string; value: string }[] };

  if (key === "executive") {
    const d = getDashboard(user);
    const k = d.kpis;
    return {
      ...base, title: "Executive Summary", subtitle: `Group KPIs ${range}`,
      headers: ["Country", "Buildings", "Units", "Occupied", "Occupancy %", "Recorded Income", "Open Maintenance"],
      rows: d.countryPerf.map(c => {
        const cs = tableScope(user, "buildings", "b");
        const openM = Number((db.prepare(`SELECT COUNT(*) c FROM maintenance_requests m JOIN buildings b ON b.id = m.building_id WHERE b.country_id = ? AND m.status NOT IN ('Completed','Closed','Rejected') AND (${cs.sql})`).get(c.id, ...(cs.params as never[])) as { c: number }).c);
        return [c.name, c.buildings, c.units, c.occupied, c.occupancy, Math.round(c.income), openM];
      }),
      summary: [
        { label: "Total units", value: String(k.totalUnits) }, { label: "Occupancy rate", value: `${k.occupancyRate}%` },
        { label: "Active tenants", value: String(k.activeTenants) }, { label: "Rental income", value: String(Math.round(k.incomeTotal)) },
        { label: "Outstanding (month)", value: String(Math.round(k.outstanding)) }, { label: "Open complaints", value: String(k.complaintsOpen) },
      ],
    };
  }
  if (key === "building") {
    const perf = buildingPerformance(user, 500);
    return {
      ...base, title: "Building Performance", subtitle: `Occupancy, income and outstanding balances per building ${range}`,
      headers: ["Building", "Country", "Units", "Occupied", "Vacant", "Occupancy %", "Recorded Income", "Outstanding (month)"],
      rows: perf.map(b => [b.name, b.country, b.units, b.occupied, b.vacant, b.occupancy, Math.round(b.income), Math.round(b.outstanding)]),
      summary: [
        { label: "Buildings", value: String(perf.length) }, { label: "Total units", value: String(perf.reduce((s, b) => s + b.units, 0)) },
        { label: "Occupied units", value: String(perf.reduce((s, b) => s + b.occupied, 0)) },
        { label: "Recorded income", value: String(Math.round(perf.reduce((s, b) => s + b.income, 0))) },
      ],
    };
  }

  const dateFrom = from || "0000-01-01";
  const dateTo = to || "9999-12-31";

  if (key === "occupancy" || key === "occupancy-vacancy") {
    const s = tableScope(user, "buildings", "b");
    const rows = db.prepare(`SELECT b.name, c.name AS country,
        (SELECT COUNT(*) FROM units u WHERE u.building_id = b.id) AS units,
        (SELECT COUNT(*) FROM units u WHERE u.building_id = b.id AND u.status = 'Occupied') AS occ,
        (SELECT COUNT(*) FROM units u WHERE u.building_id = b.id AND u.status = 'Available') AS vac,
        (SELECT COUNT(*) FROM units u WHERE u.building_id = b.id AND u.status = 'Reserved') AS res,
        (SELECT COUNT(*) FROM units u WHERE u.building_id = b.id AND u.status = 'Under Maintenance') AS mnt,
        (SELECT COUNT(*) FROM units u WHERE u.building_id = b.id AND u.status = 'Unavailable') AS un
      FROM buildings b LEFT JOIN countries c ON c.id = b.country_id WHERE (${s.sql}) ORDER BY b.name`).all(...(s.params as never[])) as Record<string, number | string>[];
    return {
      ...base, title: "Occupancy & Vacancy Report", subtitle: `Unit status per building ${range}`,
      headers: ["Building", "Country", "Units", "Occupied", "Vacant", "Reserved", "Under Maintenance", "Unavailable", "Occupancy %"],
      rows: rows.map(r => [r.name as string, (r.country as string) || "—", r.units, r.occ, r.vac, r.res, r.mnt, r.un, r.units ? Math.round((Number(r.occ) / Number(r.units)) * 100) : 0]),
      summary: (() => { const t = rows.reduce<{ u: number; o: number; v: number }>((a, r) => ({ u: a.u + Number(r.units), o: a.o + Number(r.occ), v: a.v + Number(r.vac) }), { u: 0, o: 0, v: 0 }); return [{ label: "Total units", value: String(t.u) }, { label: "Occupied", value: String(t.o) }, { label: "Vacant", value: String(t.v) }, { label: "Occupancy rate", value: `${t.u ? Math.round((t.o / t.u) * 100) : 0}%` }]; })(),
    };
  }

  if (key === "leases") {
    const s = tableScope(user, "leases", "l");
    const where = `(${s.sql}) AND COALESCE(l.start_date, '0000-01-01') <= ? AND COALESCE(l.end_date, '9999-12-31') >= ?`;
    const rows = db.prepare(`SELECT l.lease_number, (t.first_name || ' ' || t.last_name) AS tenant, b.name AS building, u.unit_number, l.start_date, l.end_date, l.rent, l.deposit, l.status
      FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN buildings b ON b.id = l.building_id JOIN units u ON u.id = l.unit_id
      WHERE ${where} ORDER BY l.end_date`).all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const countStatus = (st: string) => rows.filter(r => r.status === st).length;
    return {
      ...base, title: "Lease Register", subtitle: `Leases overlapping the selected period ${range}`,
      headers: ["Lease No", "Tenant", "Building", "Unit", "Start", "Expiry", "Monthly Rent", "Deposit", "Status"],
      rows: rows.map(r => [String(r.lease_number), String(r.tenant), String(r.building), String(r.unit_number), fmtDate(r.start_date), fmtDate(r.end_date), n2(r.rent), n2(r.deposit), String(r.status)]),
      summary: [{ label: "Total leases", value: String(rows.length) }, { label: "Active", value: String(countStatus("Active")) }, { label: "Pending", value: String(countStatus("Pending")) }, { label: "Expired", value: String(countStatus("Expired")) }, { label: "Terminated", value: String(countStatus("Terminated")) }],
    };
  }

  if (key === "income") {
    const s = tableScope(user, "payments", "p");
    const rows = db.prepare(`SELECT p.paid_at, p.reference, COALESCE((t.first_name || ' ' || t.last_name), '—') AS tenant, COALESCE(b.name, '—') AS building, p.type, p.method, p.status, p.amount, COALESCE(p.currency, '') AS currency
      FROM payments p LEFT JOIN tenants t ON t.id = p.tenant_id LEFT JOIN buildings b ON b.id = p.building_id
      WHERE (${s.sql}) AND date(p.paid_at) BETWEEN ? AND ? ORDER BY p.paid_at DESC`).all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const total = rows.filter(r => ["Recorded", "Verified"].includes(String(r.status)) && r.type !== "Deposit").reduce((a, r) => a + Number(r.amount), 0);
    const verified = rows.filter(r => r.status === "Verified").reduce((a, r) => a + Number(r.amount), 0);
    return {
      ...base, title: "Rental Income Report", subtitle: `Payments received ${range}`,
      headers: ["Date", "Reference", "Tenant", "Building", "Type", "Method", "Status", "Amount", "Currency"],
      rows: rows.map(r => [fmtDate(r.paid_at), String(r.reference), String(r.tenant), String(r.building), String(r.type), String(r.method || ""), String(r.status), n2(r.amount), String(r.currency)]),
      summary: [{ label: "Transactions", value: String(rows.length) }, { label: "Income (recorded + verified)", value: String(Math.round(total)) }, { label: "Bank verified", value: String(Math.round(verified)) }],
    };
  }

  if (key === "outstanding") {
    const s = tableScope(user, "leases", "l");
    const mk = new Date().toISOString().slice(0, 7);
    const rows = db.prepare(`SELECT l.id, l.lease_number, (t.first_name || ' ' || t.last_name) AS tenant, b.name AS building, u.unit_number, l.rent, l.end_date,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.lease_id = l.id AND p.type = 'Rent' AND p.status IN ('Recorded','Verified') AND substr(p.paid_at,1,7) = ?), 0) AS paid
      FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN buildings b ON b.id = l.building_id JOIN units u ON u.id = l.unit_id
      WHERE (${s.sql}) AND l.status = 'Active' ORDER BY l.end_date`).all(mk, ...(s.params as never[])) as Record<string, unknown>[];
    const total = rows.reduce((a, r) => a + Math.max(0, Number(r.rent) - Number(r.paid)), 0);
    return {
      ...base, title: "Outstanding Payments Report", subtitle: "Active leases: monthly rent versus rent recorded this month",
      headers: ["Lease No", "Tenant", "Building", "Unit", "Monthly Rent", "Paid This Month", "Outstanding", "Expiry"],
      rows: rows.map(r => [String(r.lease_number), String(r.tenant), String(r.building), String(r.unit_number), n2(r.rent), n2(r.paid), Math.max(0, n2(Number(r.rent) - Number(r.paid))), fmtDate(r.end_date)]),
      summary: [{ label: "Active leases", value: String(rows.length) }, { label: "Total outstanding", value: String(Math.round(total)) }],
    };
  }

  if (key === "maintenance") {
    const s = tableScope(user, "maintenance_requests", "m");
    const rows = db.prepare(`SELECT m.reference, COALESCE(b.name, '—') AS building, m.category, m.title, m.priority, m.status, m.submitted_at, m.due_date, COALESCE(sp.name, m.technician, '—') AS assigned, m.estimated_cost, m.actual_cost
      FROM maintenance_requests m LEFT JOIN buildings b ON b.id = m.building_id LEFT JOIN suppliers sp ON sp.id = m.assigned_to
      WHERE (${s.sql}) AND date(m.submitted_at) BETWEEN ? AND ? ORDER BY m.submitted_at DESC`).all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const cnt = (st: string[]) => rows.filter(r => st.includes(String(r.status))).length;
    const spend = rows.reduce((a, r) => a + Number(r.actual_cost || 0), 0);
    const today = new Date().toISOString().slice(0, 10);
    const overdue = rows.filter(r => r.due_date && String(r.due_date) < today && !["Completed", "Closed", "Rejected"].includes(String(r.status))).length;
    return {
      ...base, title: "Maintenance Performance Report", subtitle: `Requests submitted ${range}`,
      headers: ["Reference", "Building", "Category", "Title", "Priority", "Status", "Submitted", "Due", "Assigned To", "Estimated Cost", "Actual Cost"],
      rows: rows.map(r => [String(r.reference), String(r.building), String(r.category), String(r.title), String(r.priority), String(r.status), fmtDate(r.submitted_at), fmtDate(r.due_date), String(r.assigned), n2(r.estimated_cost), n2(r.actual_cost)]),
      summary: [{ label: "Total requests", value: String(rows.length) }, { label: "Completed / closed", value: String(cnt(["Completed", "Closed"])) }, { label: "Open", value: String(cnt(["Submitted", "Pending Approval", "Assigned", "In Progress", "Awaiting Parts"])) }, { label: "SLA overdue", value: String(overdue) }, { label: "Actual spend", value: String(Math.round(spend)) }],
    };
  }

  if (key === "complaints") {
    const s = tableScope(user, "complaints", "c");
    const rows = db.prepare(`SELECT c.reference, COALESCE(b.name, '—') AS building, c.category, c.submitted_by_type, COALESCE(c.submitted_by, '—') AS submitted_by, COALESCE(d.name, '—') AS department, c.priority, c.status, c.escalation_level, c.created_at, c.resolved_at, c.satisfaction_rating
      FROM complaints c LEFT JOIN buildings b ON b.id = c.building_id LEFT JOIN departments d ON d.id = c.department_id
      WHERE (${s.sql}) AND date(c.created_at) BETWEEN ? AND ? ORDER BY c.created_at DESC`).all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const open = rows.filter(r => !["Resolved", "Closed"].includes(String(r.status))).length;
    const resolved = rows.filter(r => ["Resolved", "Closed"].includes(String(r.status)));
    const avgDays = resolved.length ? (resolved.reduce((a, r) => {
      const d1 = new Date(String(r.created_at).replace(" ", "T") + "Z").getTime();
      const d2 = r.resolved_at ? new Date(String(r.resolved_at).replace(" ", "T") + (String(r.resolved_at).includes("Z") ? "" : "Z")).getTime() : Date.now();
      return a + Math.max(0, (d2 - d1) / 86400000);
    }, 0) / resolved.length).toFixed(1) : "—";
    return {
      ...base, title: "Complaints & Customer Service Report", subtitle: `Complaints logged ${range}`,
      headers: ["Reference", "Building", "Category", "Submitted By", "Submitter", "Department", "Priority", "Status", "Escalation", "Logged", "Resolved", "Rating"],
      rows: rows.map(r => [String(r.reference), String(r.building), String(r.category), String(r.submitted_by_type), String(r.submitted_by), String(r.department), String(r.priority), String(r.status), Number(r.escalation_level || 0), fmtDate(r.created_at), fmtDate(r.resolved_at), r.satisfaction_rating != null ? Number(r.satisfaction_rating) : ""]),
      summary: [{ label: "Total complaints", value: String(rows.length) }, { label: "Open", value: String(open) }, { label: "Resolved / closed", value: String(resolved.length) }, { label: "Avg resolution (days)", value: String(avgDays) }],
    };
  }

  if (key === "satisfaction") {
    const s = tableScope(user, "complaints", "c");
    const rows = db.prepare(`SELECT c.reference, c.category, COALESCE(b.name, '—') AS building, c.satisfaction_rating, c.resolved_at
      FROM complaints c LEFT JOIN buildings b ON b.id = c.building_id WHERE (${s.sql}) AND c.satisfaction_rating IS NOT NULL AND date(COALESCE(c.resolved_at, c.created_at)) BETWEEN ? AND ? ORDER BY c.resolved_at DESC`)
      .all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const avg = rows.length ? (rows.reduce((a, r) => a + Number(r.satisfaction_rating), 0) / rows.length).toFixed(2) : "—";
    return {
      ...base, title: "Customer Satisfaction Report", subtitle: `Rated complaints ${range}`,
      headers: ["Reference", "Category", "Building", "Satisfaction Rating (1-5)", "Resolved"],
      rows: rows.map(r => [String(r.reference), String(r.category), String(r.building), Number(r.satisfaction_rating), fmtDate(r.resolved_at)]),
      summary: [{ label: "Rated complaints", value: String(rows.length) }, { label: "Average rating", value: String(avg) }],
    };
  }

  if (key === "hr") {
    const s = tableScope(user, "employees", "e");
    const rows = db.prepare(`SELECT e.employee_no, e.first_name, e.last_name, COALESCE(d.name, '—') AS department, COALESCE(c.name, '—') AS country, COALESCE(e.job_title, '—') AS job_title, e.status, COALESCE(e.contract_type, '—') AS contract_type, e.hire_date
      FROM employees e LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN countries c ON c.id = e.country_id
      WHERE (${s.sql}) AND COALESCE(e.hire_date, '0000-01-01') <= ? ORDER BY d.name, e.last_name`).all(...(s.params as never[]), dateTo) as Record<string, unknown>[];
    const active = rows.filter(r => !["Resigned", "Terminated"].includes(String(r.status))).length;
    return {
      ...base, title: "HR & Workforce Report", subtitle: "Employees by department, country and status",
      headers: ["Employee No", "First Name", "Last Name", "Department", "Country", "Job Title", "Status", "Contract", "Hire Date"],
      rows: rows.map(r => [String(r.employee_no), String(r.first_name), String(r.last_name), String(r.department), String(r.country), String(r.job_title), String(r.status), String(r.contract_type), fmtDate(r.hire_date)]),
      summary: [{ label: "Total employees", value: String(rows.length) }, { label: "Active workforce", value: String(active) }, { label: "Departments", value: String(new Set(rows.map(r => r.department)).size) }],
    };
  }

  if (key === "sales") {
    const s = tableScope(user, "listings", "l");
    const rows = db.prepare(`SELECT l.title, l.listing_type, COALESCE(b.name, '—') AS building, l.price, l.status, COALESCE(u.name, '—') AS agent, l.created_at
      FROM listings l LEFT JOIN buildings b ON b.id = l.building_id LEFT JOIN users u ON u.id = l.agent_id WHERE (${s.sql}) AND date(l.created_at) BETWEEN ? AND ? ORDER BY l.created_at DESC`)
      .all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const ls = tableScope(user, "leads", "ld");
    const leads = db.prepare(`SELECT COUNT(*) c, SUM(CASE WHEN status = 'Won' THEN 1 ELSE 0 END) won FROM leads ld WHERE (${ls.sql})`).get(...(ls.params as never[])) as { c: number; won: number | null };
    const cs = tableScope(user, "campaigns", "cp");
    const campaigns = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(budget),0) b, COALESCE(SUM(spent),0) s, COALESCE(SUM(leads_generated),0) l FROM campaigns cp WHERE (${cs.sql})`).get(...(cs.params as never[])) as { c: number; b: number; s: number; l: number };
    return {
      ...base, title: "Sales & Marketing Report", subtitle: `Listings created ${range}`,
      headers: ["Listing", "Type", "Building", "Price", "Status", "Agent", "Created"],
      rows: rows.map(r => [String(r.title), String(r.listing_type), String(r.building), n2(r.price), String(r.status), String(r.agent), fmtDate(r.created_at)]),
      summary: [{ label: "Listings", value: String(rows.length) }, { label: "Leads", value: String(leads.c) }, { label: "Leads won", value: String(leads.won || 0) }, { label: `Campaigns (${campaigns.c})`, value: `Budget ${Math.round(campaigns.b)} / Spent ${Math.round(campaigns.s)}` }],
    };
  }

  if (key === "procurement") {
    const s = tableScope(user, "purchase_orders", "p");
    const rows = db.prepare(`SELECT p.po_number, COALESCE(sp.name, '—') AS supplier, COALESCE(b.name, '—') AS building, p.description, p.amount, COALESCE(p.currency,'') AS currency, p.status, COALESCE(p.payment_status,'—') AS payment_status, p.requested_at, p.approved_at, p.received_at
      FROM purchase_orders p LEFT JOIN suppliers sp ON sp.id = p.supplier_id LEFT JOIN buildings b ON b.id = p.building_id
      WHERE (${s.sql}) AND date(p.requested_at) BETWEEN ? AND ? ORDER BY p.requested_at DESC`).all(...(s.params as never[]), dateFrom, dateTo) as Record<string, unknown>[];
    const total = rows.reduce((a, r) => a + Number(r.amount || 0), 0);
    const ss = tableScope(user, "suppliers", "sp");
    const sup = (db.prepare(`SELECT COUNT(*) c FROM suppliers sp WHERE (${ss.sql})`).get(...(ss.params as never[])) as { c: number }).c;
    return {
      ...base, title: "Procurement Report", subtitle: `Purchase orders requested ${range}`,
      headers: ["PO Number", "Supplier", "Building", "Description", "Amount", "Status", "Payment", "Requested", "Approved", "Received"],
      rows: rows.map(r => [String(r.po_number), String(r.supplier), String(r.building), String(r.description), n2(r.amount), String(r.status), String(r.payment_status), fmtDate(r.requested_at), fmtDate(r.approved_at), fmtDate(r.received_at)]),
      summary: [{ label: "Registered suppliers", value: String(sup) }, { label: "Purchase orders", value: String(rows.length) }, { label: "Total PO value", value: String(Math.round(total)) }, { label: "Pending approval", value: String(rows.filter(r => r.status === "Pending Approval").length) }],
    };
  }

  if (key === "assets") {
    const s = tableScope(user, "assets", "a");
    const rows = db.prepare(`SELECT a.asset_ref, a.name, a.category, COALESCE(b.name, '—') AS building, COALESCE(a.location, '—') AS location, COALESCE(a.assigned_to, '—') AS assigned_to, COALESCE(a.condition,'—') AS condition, a.status, a.purchase_cost, a.warranty_expiry
      FROM assets a LEFT JOIN buildings b ON b.id = a.building_id WHERE (${s.sql}) ORDER BY a.category, a.name`).all(...(s.params as never[])) as Record<string, unknown>[];
    return {
      ...base, title: "Asset Register", subtitle: "Assets by category, location and condition",
      headers: ["Asset Ref", "Name", "Category", "Building", "Location", "Assigned To", "Condition", "Status", "Purchase Cost", "Warranty Expiry"],
      rows: rows.map(r => [String(r.asset_ref), String(r.name), String(r.category), String(r.building), String(r.location), String(r.assigned_to), String(r.condition), String(r.status), n2(r.purchase_cost), fmtDate(r.warranty_expiry)]),
      summary: [{ label: "Total assets", value: String(rows.length) }, { label: "Purchase value", value: String(Math.round(rows.reduce((a, r) => a + Number(r.purchase_cost || 0), 0))) }, { label: "Under repair", value: String(rows.filter(r => r.status === "Under Repair").length) }],
    };
  }

  return { ...base, title: "Report", subtitle: "", headers: [], rows: [], summary: [] };
}
