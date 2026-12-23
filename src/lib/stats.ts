import { getDb } from "./db";
import { tableScope, type SessionUser } from "./auth";

function scopeOf(user: SessionUser, table: string, alias = "t") {
  return tableScope(user, table, alias);
}

function scalar(user: SessionUser, table: string, expr: string, where = "", params: unknown[] = [], alias = "t"): number {
  const s = scopeOf(user, table, alias);
  const row = getDb().prepare(`SELECT ${expr} AS v FROM ${table} ${alias} WHERE (${s.sql}) ${where ? `AND ${where}` : ""}`).get(...(s.params as never[]), ...(params as never[])) as { v: number | null } | undefined;
  return Number(row?.v ?? 0);
}

function rows<T = Record<string, unknown>>(user: SessionUser, table: string, cols: string, where = "", params: unknown[] = [], tail = "", alias = "t", join = ""): T[] {
  const s = scopeOf(user, table, alias);
  return getDb().prepare(`SELECT ${cols} FROM ${table} ${alias} ${join} WHERE (${s.sql}) ${where ? `AND ${where}` : ""} ${tail}`).all(...(s.params as never[]), ...(params as never[])) as T[];
}

export function monthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function lastMonths(n: number): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ key: monthKey(d), label: d.toLocaleDateString("en-US", { month: "short" }) });
  }
  return out;
}

export type BuildingPerf = { id: number; name: string; code: string; country: string; country_code: string; city: string | null; photo: string | null; units: number; occupied: number; vacant: number; maintenance: number; occupancy: number; income: number; outstanding: number };

export function buildingPerformance(user: SessionUser, limit = 50): BuildingPerf[] {
  const db = getDb();
  const s = scopeOf(user, "buildings", "b");
  const mk = monthKey();
  const list = db.prepare(`SELECT b.id, b.name, b.code, b.city, b.photo, c.name AS country, c.code AS country_code
    FROM buildings b LEFT JOIN countries c ON c.id = b.country_id WHERE (${s.sql}) ORDER BY b.name LIMIT ?`).all(...(s.params as never[]), limit) as { id: number; name: string; code: string; city: string | null; photo: string | null; country: string; country_code: string }[];
  const out: BuildingPerf[] = [];
  const unitStmt = db.prepare(`SELECT COUNT(*) AS units, SUM(CASE WHEN status='Occupied' THEN 1 ELSE 0 END) AS occupied, SUM(CASE WHEN status='Available' THEN 1 ELSE 0 END) AS vacant, SUM(CASE WHEN status='Under Maintenance' THEN 1 ELSE 0 END) AS maintenance, COALESCE(SUM(CASE WHEN status='Occupied' THEN rent ELSE 0 END),0) AS rent_roll FROM units WHERE building_id = ?`);
  const payStmt = db.prepare(`SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE building_id = ? AND status IN ('Recorded','Verified') AND type != 'Deposit'`);
  const paidMonthStmt = db.prepare(`SELECT COALESCE(SUM(p.amount),0) AS v FROM payments p JOIN leases l ON l.id = p.lease_id WHERE l.building_id = ? AND p.type = 'Rent' AND p.status IN ('Recorded','Verified') AND substr(p.paid_at,1,7) = ?`);
  for (const b of list) {
    const u = unitStmt.get(b.id) as { units: number; occupied: number; vacant: number; maintenance: number; rent_roll: number };
    const income = Number((payStmt.get(b.id) as { v: number }).v);
    const paid = Number((paidMonthStmt.get(b.id, mk) as { v: number }).v);
    out.push({
      ...b, units: Number(u.units), occupied: Number(u.occupied || 0), vacant: Number(u.vacant || 0), maintenance: Number(u.maintenance || 0),
      occupancy: u.units > 0 ? Math.round((Number(u.occupied || 0) / Number(u.units)) * 100) : 0,
      income, outstanding: Math.max(0, Number(u.rent_roll || 0) - paid),
    });
  }
  return out;
}

export function getDashboard(user: SessionUser) {
  const db = getDb();
  const mk = monthKey();
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const global = ["super_admin", "group_ceo", "managing_director", "operations_director", "finance_director", "hr_manager", "it_admin"].includes(user.role);

  const totalUnits = scalar(user, "units", "COUNT(*)");
  const occupied = scalar(user, "units", "COUNT(*)", "t.status = 'Occupied'");
  const vacant = scalar(user, "units", "COUNT(*)", "t.status = 'Available'");
  const underMaint = scalar(user, "units", "COUNT(*)", "t.status = 'Under Maintenance'");
  const reserved = scalar(user, "units", "COUNT(*)", "t.status = 'Reserved'");
  const totalBuildings = scalar(user, "buildings", "COUNT(*)");
  const totalCountries = global ? Number((db.prepare("SELECT COUNT(*) c FROM countries WHERE active = 1").get() as { c: number }).c) : (user.country_id ? 1 : 0);
  const activeTenants = scalar(user, "tenants", "COUNT(*)", "t.status = 'Active'");
  const pendingApplications = scalar(user, "applications", "COUNT(*)", "t.status = 'Pending'");
  const expiringLeases = scalar(user, "leases", "COUNT(*)", "t.status = 'Active' AND t.end_date BETWEEN date('now') AND ?", [in30]);
  const newRentals = scalar(user, "leases", "COUNT(*)", "t.start_date >= ?", [`${mk}-01`]);
  const incomeTotal = scalar(user, "payments", "COALESCE(SUM(t.amount),0)", "t.status IN ('Recorded','Verified') AND t.type != 'Deposit'");
  const incomeMonth = scalar(user, "payments", "COALESCE(SUM(t.amount),0)", "t.status IN ('Recorded','Verified') AND t.type != 'Deposit' AND substr(t.paid_at,1,7) = ?", [mk]);
  const expensesTotal = scalar(user, "expenses", "COALESCE(SUM(t.amount),0)", "t.status != 'Reversed'");
  const expensesMonth = scalar(user, "expenses", "COALESCE(SUM(t.amount),0)", "t.status != 'Reversed' AND substr(t.expense_date,1,7) = ?", [mk]);

  // Outstanding rental payments for the current month: rent due on active leases minus rent recorded this month.
  const ls = scopeOf(user, "leases", "l");
  const leaseActive = `(${ls.sql}) AND l.status = 'Active' AND l.start_date <= date('now') AND l.end_date >= date('now')`;
  const rentRoll = Number((db.prepare(`SELECT COALESCE(SUM(l.rent),0) v FROM leases l WHERE ${leaseActive}`).get(...(ls.params as never[])) as { v: number }).v);
  const paidMonthLeases = Number((db.prepare(`SELECT COALESCE(SUM(p.amount),0) v FROM payments p JOIN leases l ON l.id = p.lease_id WHERE ${leaseActive} AND p.type = 'Rent' AND p.status IN ('Recorded','Verified') AND substr(p.paid_at,1,7) = ?`).get(...(ls.params as never[]), mk) as { v: number }).v);
  const outstanding = Math.max(0, rentRoll - paidMonthLeases);

  const maintenanceTotal = scalar(user, "maintenance_requests", "COUNT(*)");
  const maintenanceOpen = scalar(user, "maintenance_requests", "COUNT(*)", "t.status NOT IN ('Completed','Closed','Rejected')");
  const maintCompleted = scalar(user, "maintenance_requests", "COUNT(*)", "t.status IN ('Completed','Closed')");
  const maintInProgress = scalar(user, "maintenance_requests", "COUNT(*)", "t.status IN ('Assigned','In Progress','Awaiting Parts')");
  const maintPending = scalar(user, "maintenance_requests", "COUNT(*)", "t.status IN ('Submitted','Pending Approval')");
  const maintRejected = scalar(user, "maintenance_requests", "COUNT(*)", "t.status = 'Rejected'");
  const maintOverdue = scalar(user, "maintenance_requests", "COUNT(*)", "t.due_date IS NOT NULL AND t.due_date < date('now') AND t.status NOT IN ('Completed','Closed','Rejected')");
  const complaintsTotal = scalar(user, "complaints", "COUNT(*)");
  const complaintsOpen = scalar(user, "complaints", "COUNT(*)", "t.status NOT IN ('Resolved','Closed')");
  const complaintsResolved = scalar(user, "complaints", "COUNT(*)", "t.status IN ('Resolved','Closed')");
  const complaintsEscalated = scalar(user, "complaints", "COUNT(*)", "t.status = 'Escalated'");
  const landlords = scalar(user, "landlords", "COUNT(*)");
  const employees = scalar(user, "employees", "COUNT(*)", "t.status NOT IN ('Resigned','Terminated')");
  const attendanceToday = scalar(user, "attendance", "COUNT(*)", "t.date = ? AND t.status IN ('Present','Remote','Late')", [today]);
  const attendanceRate = employees > 0 ? Math.round((attendanceToday / employees) * 100) : 0;
  const openTasks = scalar(user, "tasks", "COUNT(*)", "t.status NOT IN ('Done','Cancelled')");
  const overdueTasks = scalar(user, "tasks", "COUNT(*)", "t.due_date IS NOT NULL AND t.due_date < date('now') AND t.status NOT IN ('Done','Cancelled')");
  const activeLeases = scalar(user, "leases", "COUNT(*)", "t.status = 'Active'");
  const pendingLeases = scalar(user, "leases", "COUNT(*)", "t.status = 'Pending'");
  const activeListings = scalar(user, "listings", "COUNT(*)", "t.status = 'Active'");
  const openLeads = scalar(user, "leads", "COUNT(*)", "t.status NOT IN ('Won','Lost')");
  const purchasePending = scalar(user, "purchase_orders", "COUNT(*)", "t.status = 'Pending Approval'");

  const months = lastMonths(12);
  const incomeByMonth = rows<{ m: string; v: number }>(user, "payments", "substr(t.paid_at,1,7) AS m, SUM(t.amount) AS v", "t.status IN ('Recorded','Verified') AND t.type != 'Deposit' AND substr(t.paid_at,1,7) >= ?", [months[0].key], "GROUP BY m", "t");
  const incomeMap = new Map(incomeByMonth.map(r => [r.m, Number(r.v)]));
  const expenseByMonth = rows<{ m: string; v: number }>(user, "expenses", "substr(t.expense_date,1,7) AS m, SUM(t.amount) AS v", "t.status != 'Reversed' AND substr(t.expense_date,1,7) >= ?", [months[0].key], "GROUP BY m", "t");
  const expenseMap = new Map(expenseByMonth.map(r => [r.m, Number(r.v)]));
  const incomeTrend = months.map(m => ({ ...m, income: incomeMap.get(m.key) || 0, expenses: expenseMap.get(m.key) || 0, target: rentRoll }));

  const byCountry = rows<{ id: number; name: string; code: string; currency: string; currency_symbol: string }>(user, "countries", "t.id, t.name, t.code, t.currency, t.currency_symbol", global ? "t.active = 1" : (user.country_id ? "t.id = ?" : "1=0"), user.country_id && !global ? [user.country_id] : []);
  const countryPerf = byCountry.map(c => {
    const units = Number((db.prepare("SELECT COUNT(*) c FROM units u JOIN buildings b ON b.id = u.building_id WHERE b.country_id = ?").get(c.id) as { c: number }).c);
    const occ = Number((db.prepare("SELECT COUNT(*) c FROM units u JOIN buildings b ON b.id = u.building_id WHERE b.country_id = ? AND u.status = 'Occupied'").get(c.id) as { c: number }).c);
    const bld = Number((db.prepare("SELECT COUNT(*) c FROM buildings WHERE country_id = ?").get(c.id) as { c: number }).c);
    const inc = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE country_id = ? AND status IN ('Recorded','Verified') AND type != 'Deposit'").get(c.id) as { v: number }).v);
    return { ...c, units, occupied: occ, buildings: bld, occupancy: units > 0 ? Math.round((occ / units) * 100) : 0, income: inc };
  });

  const perf = buildingPerformance(user, 200);
  const topBuildings = [...perf].sort((a, b) => b.occupancy - a.occupancy || b.income - a.income).slice(0, 5);
  const vacanciesByBuilding = [...perf].filter(b => b.vacant > 0).sort((a, b) => b.vacant - a.vacant).slice(0, 6);

  // Recent activity from real records
  const activity: { icon: string; color: string; text: string; time: string; link: string }[] = [];
  for (const r of rows<{ id: number; reference: string; title: string; status: string; created_at: string }>(user, "maintenance_requests", "t.id, t.reference, t.title, t.status, t.created_at", "", [], "ORDER BY t.id DESC LIMIT 5")) {
    activity.push({ icon: "wrench", color: "emerald", text: `Maintenance request ${r.reference} — ${r.title} (${r.status})`, time: r.created_at, link: `/maintenance/${r.id}` });
  }
  for (const r of rows<{ id: number; first_name: string; last_name: string; status: string; created_at: string }>(user, "applications", "a.id, tn.first_name, tn.last_name, a.status, a.created_at", "", [], "ORDER BY a.id DESC LIMIT 5", "a", "JOIN tenants tn ON tn.id = a.tenant_id")) {
    activity.push({ icon: "user", color: "blue", text: `Tenant application — ${r.first_name} ${r.last_name} (${r.status})`, time: r.created_at, link: `/applications/${r.id}` });
  }
  for (const r of rows<{ id: number; reference: string; amount: number; status: string; created_at: string; currency: string | null }>(user, "payments", "t.id, t.reference, t.amount, t.status, t.created_at, t.currency", "", [], "ORDER BY t.id DESC LIMIT 5")) {
    activity.push({ icon: "card", color: "red", text: `Payment ${r.reference} — ${r.currency || ""} ${Number(r.amount).toLocaleString("en-US")} (${r.status})`, time: r.created_at, link: `/payments/${r.id}` });
  }
  for (const r of rows<{ id: number; lease_number: string; status: string; created_at: string }>(user, "leases", "t.id, t.lease_number, t.status, t.created_at", "", [], "ORDER BY t.id DESC LIMIT 5")) {
    activity.push({ icon: "doc", color: "navy", text: `Lease ${r.lease_number} generated (${r.status})`, time: r.created_at, link: `/leases/${r.id}` });
  }
  for (const r of rows<{ id: number; reference: string; status: string; department: string | null; created_at: string }>(user, "complaints", "t.id, t.reference, t.status, (SELECT name FROM departments WHERE id = t.department_id) AS department, t.created_at", "", [], "ORDER BY t.id DESC LIMIT 5")) {
    activity.push({ icon: "alert", color: "orange", text: `Complaint ${r.reference} — ${r.status}${r.department ? ` (${r.department})` : ""}`, time: r.created_at, link: `/complaints/${r.id}` });
  }
  activity.sort((a, b) => (b.time || "").localeCompare(a.time || ""));

  return {
    kpis: {
      totalUnits, occupied, vacant, underMaint, reserved, totalBuildings, totalCountries, activeTenants, pendingApplications, expiringLeases,
      newRentals, incomeTotal, incomeMonth, expensesTotal, expensesMonth, netBalance: incomeTotal - expensesTotal, outstanding, rentRoll,
      maintenanceTotal, maintenanceOpen, maintCompleted, maintInProgress, maintPending, maintRejected, maintOverdue,
      complaintsTotal, complaintsOpen, complaintsResolved, complaintsEscalated, landlords, employees, attendanceToday, attendanceRate,
      openTasks, overdueTasks, activeLeases, pendingLeases, activeListings, openLeads, purchasePending,
      occupancyRate: totalUnits > 0 ? Math.round((occupied / totalUnits) * 100) : 0,
      vacancyRate: totalUnits > 0 ? Math.round((vacant / totalUnits) * 100) : 0,
      maintenanceRate: totalUnits > 0 ? Math.round((underMaint / totalUnits) * 100) : 0,
    },
    incomeTrend, countryPerf, topBuildings, vacanciesByBuilding, activity: activity.slice(0, 8), perf,
    months, isGlobal: global,
  };
}

export type DashboardData = ReturnType<typeof getDashboard>;

export function getFinanceOverview(user: SessionUser) {
  const db = getDb();
  const mk = monthKey();
  const months = lastMonths(12);
  const incomeByMonth = rows<{ m: string; v: number }>(user, "payments", "substr(t.paid_at,1,7) AS m, SUM(t.amount) AS v", "t.status IN ('Recorded','Verified') AND t.type != 'Deposit' AND substr(t.paid_at,1,7) >= ?", [months[0].key], "GROUP BY m");
  const expenseByMonth = rows<{ m: string; v: number }>(user, "expenses", "substr(t.expense_date,1,7) AS m, SUM(t.amount) AS v", "t.status != 'Reversed' AND substr(t.expense_date,1,7) >= ?", [months[0].key], "GROUP BY m");
  const iMap = new Map(incomeByMonth.map(r => [r.m, Number(r.v)]));
  const eMap = new Map(expenseByMonth.map(r => [r.m, Number(r.v)]));
  const trend = months.map(m => ({ ...m, income: iMap.get(m.key) || 0, expenses: eMap.get(m.key) || 0 }));
  const byCategory = rows<{ category: string; v: number }>(user, "expenses", "t.category, SUM(t.amount) AS v", "t.status != 'Reversed'", [], "GROUP BY t.category ORDER BY v DESC");
  const byMethod = rows<{ method: string; v: number }>(user, "payments", "t.method, SUM(t.amount) AS v", "t.status IN ('Recorded','Verified')", [], "GROUP BY t.method ORDER BY v DESC");
  const incomeTotal = scalar(user, "payments", "COALESCE(SUM(t.amount),0)", "t.status IN ('Recorded','Verified') AND t.type != 'Deposit'");
  const incomeMonth = scalar(user, "payments", "COALESCE(SUM(t.amount),0)", "t.status IN ('Recorded','Verified') AND t.type != 'Deposit' AND substr(t.paid_at,1,7) = ?", [mk]);
  const depositsHeld = scalar(user, "payments", "COALESCE(SUM(t.amount),0)", "t.type = 'Deposit' AND t.status IN ('Recorded','Verified')");
  const pendingVerify = scalar(user, "payments", "COALESCE(SUM(t.amount),0)", "t.status = 'Recorded'");
  const expensesTotal = scalar(user, "expenses", "COALESCE(SUM(t.amount),0)", "t.status != 'Reversed'");
  const expensesMonth = scalar(user, "expenses", "COALESCE(SUM(t.amount),0)", "t.status != 'Reversed' AND substr(t.expense_date,1,7) = ?", [mk]);
  const landlordPayouts = scalar(user, "expenses", "COALESCE(SUM(t.amount),0)", "t.category = 'Landlord Payment' AND t.status != 'Reversed'");
  const maintSpend = scalar(user, "expenses", "COALESCE(SUM(t.amount),0)", "t.category = 'Maintenance' AND t.status != 'Reversed'");
  const ls = scopeOf(user, "leases", "l");
  const leaseActive = `(${ls.sql}) AND l.status = 'Active' AND l.start_date <= date('now') AND l.end_date >= date('now')`;
  const rentRoll = Number((db.prepare(`SELECT COALESCE(SUM(l.rent),0) v FROM leases l WHERE ${leaseActive}`).get(...(ls.params as never[])) as { v: number }).v);
  const paidMonthLeases = Number((db.prepare(`SELECT COALESCE(SUM(p.amount),0) v FROM payments p JOIN leases l ON l.id = p.lease_id WHERE ${leaseActive} AND p.type = 'Rent' AND p.status IN ('Recorded','Verified') AND substr(p.paid_at,1,7) = ?`).get(...(ls.params as never[]), mk) as { v: number }).v);
  return {
    trend, byCategory, byMethod, incomeTotal, incomeMonth, depositsHeld, pendingVerify, expensesTotal, expensesMonth, landlordPayouts, maintSpend,
    net: incomeTotal - expensesTotal, rentRoll, collectedMonth: paidMonthLeases, outstanding: Math.max(0, rentRoll - paidMonthLeases),
    collectionRate: rentRoll > 0 ? Math.min(100, Math.round((paidMonthLeases / rentRoll) * 100)) : 0,
  };
}

export function getBuildingDetail(user: SessionUser, id: number) {
  const db = getDb();
  const s = scopeOf(user, "buildings", "b");
  const building = db.prepare(`SELECT b.*, c.name AS country, c.currency, c.currency_symbol, o.name AS office, l.name AS landlord_name, u.name AS manager_name, u.email AS manager_email
    FROM buildings b LEFT JOIN countries c ON c.id = b.country_id LEFT JOIN offices o ON o.id = b.office_id
    LEFT JOIN landlords l ON l.id = b.landlord_id LEFT JOIN users u ON u.id = b.manager_id
    WHERE b.id = ? AND (${s.sql})`).get(id, ...(s.params as never[])) as Record<string, unknown> | undefined;
  if (!building) return null;
  const units = db.prepare(`SELECT u.*, (SELECT (tn.first_name || ' ' || tn.last_name) FROM leases le JOIN tenants tn ON tn.id = le.tenant_id WHERE le.unit_id = u.id AND le.status = 'Active' LIMIT 1) AS tenant_name,
    (SELECT le.end_date FROM leases le WHERE le.unit_id = u.id AND le.status = 'Active' LIMIT 1) AS lease_end
    FROM units u WHERE u.building_id = ? ORDER BY u.floor_no, u.unit_number LIMIT 500`).all(id) as Record<string, unknown>[];
  const leases = db.prepare(`SELECT le.*, (t.first_name || ' ' || t.last_name) AS tenant_name, un.unit_number FROM leases le JOIN tenants t ON t.id = le.tenant_id JOIN units un ON un.id = le.unit_id WHERE le.building_id = ? ORDER BY le.id DESC LIMIT 50`).all(id) as Record<string, unknown>[];
  const maint = db.prepare(`SELECT m.*, un.unit_number FROM maintenance_requests m LEFT JOIN units un ON un.id = m.unit_id WHERE m.building_id = ? ORDER BY m.id DESC LIMIT 50`).all(id) as Record<string, unknown>[];
  const complaints = db.prepare(`SELECT c.*, un.unit_number FROM complaints c LEFT JOIN units un ON un.id = c.unit_id WHERE c.building_id = ? ORDER BY c.id DESC LIMIT 50`).all(id) as Record<string, unknown>[];
  const inspections = db.prepare(`SELECT * FROM inspections WHERE building_id = ? ORDER BY id DESC LIMIT 30`).all(id) as Record<string, unknown>[];
  const documents = db.prepare(`SELECT id, title, category, file_name, created_at FROM documents WHERE building_id = ? ORDER BY id DESC LIMIT 30`).all(id) as Record<string, unknown>[];
  const unitsCount = Number((db.prepare("SELECT COUNT(*) c FROM units WHERE building_id = ?").get(id) as { c: number }).c);
  const occupied = Number((db.prepare("SELECT COUNT(*) c FROM units WHERE building_id = ? AND status = 'Occupied'").get(id) as { c: number }).c);
  const vacant = Number((db.prepare("SELECT COUNT(*) c FROM units WHERE building_id = ? AND status = 'Available'").get(id) as { c: number }).c);
  const maintUnits = Number((db.prepare("SELECT COUNT(*) c FROM units WHERE building_id = ? AND status = 'Under Maintenance'").get(id) as { c: number }).c);
  const tenants = Number((db.prepare("SELECT COUNT(DISTINCT tenant_id) c FROM leases WHERE building_id = ? AND status = 'Active'").get(id) as { c: number }).c);
  const income = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE building_id = ? AND status IN ('Recorded','Verified') AND type != 'Deposit'").get(id) as { v: number }).v);
  const expenses = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE building_id = ? AND status != 'Reversed'").get(id) as { v: number }).v);
  const openMaint = Number((db.prepare("SELECT COUNT(*) c FROM maintenance_requests WHERE building_id = ? AND status NOT IN ('Completed','Closed','Rejected')").get(id) as { c: number }).c);
  const openComplaints = Number((db.prepare("SELECT COUNT(*) c FROM complaints WHERE building_id = ? AND status NOT IN ('Resolved','Closed')").get(id) as { c: number }).c);
  const rentRoll = Number((db.prepare("SELECT COALESCE(SUM(rent),0) v FROM units WHERE building_id = ? AND status = 'Occupied'").get(id) as { v: number }).v);
  return {
    building, units, leases, maint, complaints, inspections, documents,
    stats: { unitsCount, occupied, vacant, maintUnits, tenants, income, expenses, openMaint, openComplaints, rentRoll, occupancy: unitsCount > 0 ? Math.round((occupied / unitsCount) * 100) : 0 },
  };
}
