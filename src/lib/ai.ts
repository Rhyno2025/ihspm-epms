import { getDb } from "./db";
import { tableScope, type SessionUser } from "./auth";
import { getDashboard, buildingPerformance } from "./stats";
import { formatMoney, formatDate, formatNumber, todayIso } from "./format";

export type AiAnswer = { text: string; headers?: string[]; rows?: (string | number)[][]; suggestions?: string[] };

/**
 * Read-only business assistant. Every answer is computed from the database with the
 * signed-in user's country / building / department scope. It never writes data, so
 * sensitive actions (payments, approvals, terminations, deletes) must be performed
 * in the relevant module with explicit confirmation.
 */
export async function answerQuestion(user: SessionUser, questionRaw: string): Promise<AiAnswer> {
  const q = questionRaw.toLowerCase();
  const db = getDb();
  const d = getDashboard(user);
  const k = d.kpis;
  const suggestions = ["Show today's maintenance requests", "Summarise outstanding rental balances", "Identify buildings with high vacancy rates", "Find leases expiring soon", "Summarise tenant complaints", "Identify overdue departmental tasks", "Analyse occupancy trends", "Generate a monthly management summary"];

  const has = (...words: string[]) => words.some(w => q.includes(w));

  if (has("maintenance", "repair", "plumbing", "electrical") && !has("summary", "management")) {
    const s = tableScope(user, "maintenance_requests", "m");
    const today = has("today") ? `AND date(m.submitted_at) = date('now')` : "";
    const rows = db.prepare(`SELECT m.reference, COALESCE(b.name,'—') AS building, COALESCE(u.unit_number,'—') AS unit, m.category, m.title, m.priority, m.status, m.due_date
      FROM maintenance_requests m LEFT JOIN buildings b ON b.id = m.building_id LEFT JOIN units u ON u.id = m.unit_id
      WHERE (${s.sql}) ${today} AND (${has("open", "pending") ? "m.status NOT IN ('Completed','Closed','Rejected')" : "1=1"})
      ORDER BY CASE m.priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, m.id DESC LIMIT 15`).all(...(s.params as never[])) as Record<string, unknown>[];
    const text = rows.length === 0
      ? `There are no ${has("today") ? "maintenance requests submitted today" : "matching maintenance requests"} in your scope. Open requests overall: ${k.maintenanceOpen} (${k.maintOverdue} past SLA due date).`
      : `${has("today") ? "Maintenance requests submitted today" : "Maintenance requests"} in your scope — ${rows.length} shown. Open: ${k.maintenanceOpen}, in progress: ${k.maintInProgress}, pending: ${k.maintPending}, completed: ${k.maintCompleted}, SLA overdue: ${k.maintOverdue}.`;
    return { text, headers: ["Reference", "Building", "Unit", "Category", "Title", "Priority", "Status", "Due"], rows: rows.map(r => [String(r.reference), String(r.building), String(r.unit), String(r.category), String(r.title), String(r.priority), String(r.status), r.due_date ? formatDate(String(r.due_date)) : "—"]) , suggestions };
  }

  if (has("outstanding", "balance", "arrear", "unpaid", "debt", "owe")) {
    const ls = tableScope(user, "leases", "l");
    const rows = db.prepare(`SELECT l.lease_number, (t.first_name || ' ' || t.last_name) AS tenant, b.name AS building, l.rent,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.lease_id = l.id AND p.type = 'Rent' AND p.status IN ('Recorded','Verified') AND substr(p.paid_at,1,7) = strftime('%Y-%m','now')), 0) AS paid
      FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN buildings b ON b.id = l.building_id
      WHERE (${ls.sql}) AND l.status = 'Active' AND l.start_date <= date('now') AND l.end_date >= date('now')
      ORDER BY (l.rent - paid) DESC LIMIT 15`).all(...(ls.params as never[])) as { lease_number: string; tenant: string; building: string; rent: number; paid: number }[];
    const total = Math.max(0, k.rentRoll - k.outstanding === k.rentRoll ? 0 : k.outstanding);
    const outstandingRows = rows.filter(r => r.rent - r.paid > 0);
    const text = `Outstanding rental balance for the current month is ${formatNumber(k.outstanding)} across ${outstandingRows.length} active lease(s) with a balance. Rent roll on active leases: ${formatNumber(k.rentRoll)}. ${k.rentRoll - k.outstanding > 0 ? `Collected this month: ${formatNumber(k.rentRoll - k.outstanding)}.` : ""} Figures are based on rent payments recorded this month. Total outstanding this month: ${formatNumber(total)}.`;
    return { text, headers: ["Lease", "Tenant", "Building", "Rent", "Paid this month", "Outstanding"], rows: outstandingRows.map(r => [r.lease_number, r.tenant, r.building, formatNumber(r.rent), formatNumber(r.paid), formatNumber(r.rent - r.paid)]), suggestions };
  }

  if (has("vacan", "empty", "unoccupied", "occupancy trend", "low occupancy")) {
    const perf = buildingPerformance(user, 500).filter(b => b.units > 0);
    const highVac = perf.filter(b => b.units > 0 && 100 - b.occupancy >= 20).sort((a, b) => (100 - b.occupancy) - (100 - a.occupancy)).slice(0, 12);
    const trend = d.incomeTrend.slice(-6).map(m => `${m.label}: ${formatNumber(m.income)} income`);
    const text = `Portfolio occupancy is ${k.occupancyRate}% (${formatNumber(k.occupied)} occupied, ${formatNumber(k.vacant)} vacant, ${formatNumber(k.underMaint)} under maintenance). ${highVac.length > 0 ? `${highVac.length} building(s) have a vacancy rate of 20% or more:` : "No building has a vacancy rate of 20% or more."} Recent monthly income trend (proxy for occupancy performance): ${trend.join("; ")}.`;
    return { text, headers: ["Building", "Country", "Units", "Occupied", "Vacant", "Occupancy %"], rows: (highVac.length ? highVac : perf.sort((a, b) => a.occupancy - b.occupancy).slice(0, 10)).map(b => [b.name, b.country, b.units, b.occupied, b.vacant, b.occupancy]), suggestions };
  }

  if (has("expir", "renew", "ending")) {
    const ls = tableScope(user, "leases", "l");
    const rows = db.prepare(`SELECT l.id, l.lease_number, (t.first_name || ' ' || t.last_name) AS tenant, b.name AS building, u.unit_number, l.end_date, l.rent,
        CAST(julianday(l.end_date) - julianday('now') AS INTEGER) AS days_left
      FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN buildings b ON b.id = l.building_id JOIN units u ON u.id = l.unit_id
      WHERE (${ls.sql}) AND l.status = 'Active' AND l.end_date BETWEEN date('now') AND date('now', '+90 days') ORDER BY l.end_date LIMIT 20`).all(...(ls.params as never[])) as Record<string, unknown>[];
    const text = rows.length === 0 ? "No active leases expire in the next 90 days." : `${rows.length} active lease(s) expire in the next 90 days (${k.expiringLeases} within 30 days). Start renewals in the Leases module.`;
    return { text, headers: ["Lease", "Tenant", "Building", "Unit", "Expiry", "Days left", "Monthly rent"], rows: rows.map(r => [String(r.lease_number), String(r.tenant), String(r.building), String(r.unit_number), formatDate(String(r.end_date)), Number(r.days_left), formatNumber(Number(r.rent))]), suggestions };
  }

  if (has("complaint", "customer service", "escalat")) {
    const cs = tableScope(user, "complaints", "c");
    const byCat = db.prepare(`SELECT c.category, COUNT(*) AS total, SUM(CASE WHEN c.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) AS open FROM complaints c WHERE (${cs.sql}) GROUP BY c.category ORDER BY total DESC`).all(...(cs.params as never[])) as { category: string; total: number; open: number }[];
    const text = `There are ${k.complaintsTotal} complaints in total: ${k.complaintsOpen} open (${k.complaintsEscalated} escalated) and ${k.complaintsResolved} resolved/closed. ${byCat.length ? "Breakdown by category:" : "No complaints have been logged yet."}`;
    return { text, headers: ["Category", "Total", "Open"], rows: byCat.map(r => [r.category, Number(r.total), Number(r.open || 0)]), suggestions };
  }

  if (has("overdue", "task", "workflow")) {
    const ts = tableScope(user, "tasks", "k");
    const rows = db.prepare(`SELECT k.id, k.title, COALESCE(d.name,'—') AS department, COALESCE(u.name,'Unassigned') AS assignee, k.priority, k.status, k.due_date
      FROM tasks k LEFT JOIN departments d ON d.id = k.department_id LEFT JOIN users u ON u.id = k.assigned_to
      WHERE (${ts.sql}) AND k.due_date IS NOT NULL AND k.due_date < date('now') AND k.status NOT IN ('Done','Cancelled') ORDER BY k.due_date LIMIT 20`).all(...(ts.params as never[])) as Record<string, unknown>[];
    const text = rows.length === 0 ? `No overdue tasks in your scope. Open tasks: ${k.openTasks}.` : `${rows.length} overdue task(s) in your scope. Open tasks overall: ${k.openTasks}.`;
    return { text, headers: ["Task", "Department", "Assignee", "Priority", "Status", "Due"], rows: rows.map(r => [String(r.title), String(r.department), String(r.assignee), String(r.priority), String(r.status), formatDate(String(r.due_date))]), suggestions };
  }

  if (has("payment", "income", "finance", "revenue", "collected")) {
    const ps = tableScope(user, "payments", "p");
    const rows = db.prepare(`SELECT substr(p.paid_at,1,7) AS month, COUNT(*) AS txns, COALESCE(SUM(p.amount),0) AS total FROM payments p WHERE (${ps.sql}) AND p.status IN ('Recorded','Verified') AND p.type != 'Deposit' GROUP BY month ORDER BY month DESC LIMIT 12`).all(...(ps.params as never[])) as { month: string; txns: number; total: number }[];
    const text = `Total recorded rental income is ${formatNumber(k.incomeTotal)} (${formatNumber(k.incomeMonth)} this month). Operating expenses are ${formatNumber(k.expensesTotal)}, giving a net balance of ${formatNumber(k.netBalance)}. Outstanding for this month: ${formatNumber(k.outstanding)}.`;
    return { text, headers: ["Month", "Transactions", "Income"], rows: rows.map(r => [r.month, Number(r.txns), formatNumber(Number(r.total))]), suggestions };
  }

  if (has("building", "best performing", "performance")) {
    const perf = buildingPerformance(user, 500).filter(b => b.units > 0).sort((a, b) => b.occupancy - a.occupancy || b.income - a.income).slice(0, 10);
    const text = `Top ${perf.length || 0} building(s) by occupancy in your scope:`;
    return { text: perf.length ? text : "No buildings with units have been registered yet.", headers: ["Building", "Country", "Units", "Occupancy %", "Income"], rows: perf.map(b => [b.name, b.country, b.units, b.occupancy, formatNumber(b.income)]), suggestions };
  }

  if (has("tenant", "application")) {
    const text = `Active tenants: ${formatNumber(k.activeTenants)}. Pending applications: ${formatNumber(k.pendingApplications)}. Active leases: ${formatNumber(k.activeLeases)} (pending: ${formatNumber(k.pendingLeases)}). New leases this month: ${formatNumber(k.newRentals)}.`;
    return { text, suggestions };
  }

  if (has("monthly", "management summary", "report", "summary", "overview", "executive", "today")) {
    const lines = [
      `Management summary for ${formatDate(todayIso(), "long")} (${d.isGlobal ? "group consolidated" : "your authorised scope"}):`,
      `• Portfolio: ${formatNumber(k.totalBuildings)} buildings, ${formatNumber(k.totalUnits)} units in ${k.totalCountries} countries. Occupancy ${k.occupancyRate}% (${formatNumber(k.occupied)} occupied, ${formatNumber(k.vacant)} vacant, ${formatNumber(k.underMaint)} under maintenance).`,
      `• Tenants & leasing: ${formatNumber(k.activeTenants)} active tenants, ${formatNumber(k.pendingApplications)} pending applications, ${formatNumber(k.expiringLeases)} leases expiring within 30 days.`,
      `• Finance: income ${formatNumber(k.incomeTotal)} (${formatNumber(k.incomeMonth)} this month), expenses ${formatNumber(k.expensesTotal)}, net ${formatNumber(k.netBalance)}, outstanding this month ${formatNumber(k.outstanding)}.`,
      `• Maintenance: ${formatNumber(k.maintenanceOpen)} open of ${formatNumber(k.maintenanceTotal)} requests, ${k.maintOverdue} overdue against SLA.`,
      `• Service: ${formatNumber(k.complaintsOpen)} open complaints, ${formatNumber(k.complaintsResolved)} resolved, ${formatNumber(k.complaintsEscalated)} escalated.`,
      `• People: ${formatNumber(k.employees)} employees, attendance today ${k.attendanceRate}% (${formatNumber(k.attendanceToday)} in). Open tasks ${formatNumber(k.openTasks)}, overdue tasks ${formatNumber(k.overdueTasks)}.`,
    ];
    return { text: lines.join("\n"), suggestions };
  }

  return { text: "I can answer questions about portfolio occupancy, maintenance requests, outstanding balances, lease expiries, complaints, overdue tasks, payments, building performance and management summaries — using only records you are permitted to see. Try one of the suggested questions below.", suggestions };
}
