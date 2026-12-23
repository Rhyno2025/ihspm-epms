import { getDb, notify } from "./db";

let lastRun = 0;
const RUN_EVERY_MS = 5 * 60 * 1000;

/**
 * Lightweight scheduled rules run when pages load (throttled to once every 5 minutes per process).
 * - Expire active leases whose end date has passed.
 * - Escalate high/urgent complaints that are overdue.
 * - Remind assignees about overdue tasks.
 * - Send a weekly digest about leases expiring within 30 days to the responsible managers.
 */
export function runAutomations() {
  if (Date.now() - lastRun < RUN_EVERY_MS) return;
  lastRun = Date.now();
  const db = getDb();
  try {
    db.transaction(() => {
      // 1. Expire leases
      db.prepare("UPDATE leases SET status = 'Expired' WHERE status = 'Active' AND end_date < date('now')").run();

      // 2. Escalate overdue high-priority complaints
      const overdue = db.prepare(`SELECT id, reference, assigned_to, escalation_level, priority FROM complaints
        WHERE status NOT IN ('Resolved','Closed','Escalated') AND priority IN ('High','Urgent')
        AND created_at < datetime('now', '-2 days') AND assigned_to IS NOT NULL`).all() as { id: number; reference: string; assigned_to: number; escalation_level: number; priority: string }[];
      const updComplaint = db.prepare("UPDATE complaints SET status = 'Escalated', escalation_level = MIN(5, escalation_level + 1) WHERE id = ?");
      for (const c of overdue) {
        updComplaint.run(c.id);
        notify(c.assigned_to, "Complaint escalated", `${c.reference} (${c.priority}) is overdue and has been escalated to level ${Math.min(5, c.escalation_level + 1)}.`, `/complaints/${c.id}`, "complaint");
      }

      // 3. Overdue task reminders (at most one reminder per task per week)
      const tasks = db.prepare(`SELECT id, title, assigned_to, due_date FROM tasks WHERE due_date IS NOT NULL AND due_date < date('now') AND status NOT IN ('Done','Cancelled') AND assigned_to IS NOT NULL`).all() as { id: number; title: string; assigned_to: number; due_date: string }[];
      const recentNotif = db.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND link = ? AND title = ? AND created_at > datetime('now','-7 days')");
      for (const t of tasks) {
        const link = `/tasks/${t.id}`;
        if (!recentNotif.get(t.assigned_to, link, "Task overdue")) notify(t.assigned_to, "Task overdue", `"${t.title}" was due on ${t.due_date}.`, link, "task");
      }

      // 4. Weekly lease-expiry digest to responsible managers (one notification per manager per week)
      const expiring = db.prepare("SELECT id, lease_number, building_id, country_id, end_date FROM leases WHERE status = 'Active' AND end_date BETWEEN date('now') AND date('now','+30 days') ORDER BY end_date").all() as { id: number; lease_number: string; building_id: number; country_id: number; end_date: string }[];
      if (expiring.length > 0) {
        const managers = db.prepare("SELECT id, role, country_id, building_id FROM users WHERE active = 1 AND role IN ('property_manager','country_director','leasing_officer','building_manager')").all() as { id: number; role: string; country_id: number | null; building_id: number | null }[];
        for (const m of managers) {
          const relevant = expiring.filter(l => m.building_id ? l.building_id === m.building_id : m.country_id ? l.country_id === m.country_id : true);
          if (relevant.length === 0) continue;
          if (recentNotif.get(m.id, "/leases?f_status=Active&sort=end_date&dir=asc", "Lease expiring soon")) continue;
          const next = relevant[0];
          notify(m.id, "Lease expiring soon", `${relevant.length} active lease(s) expire in the next 30 days. Next: ${next.lease_number} on ${next.end_date}. Start the renewal process.`, "/leases?f_status=Active&sort=end_date&dir=asc", "lease");
        }
      }
    })();
  } catch (e) {
    console.error("runAutomations", e);
  }
}
