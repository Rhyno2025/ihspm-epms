"use server";

import { revalidatePath } from "next/cache";
import { requireUser, clientIp } from "@/lib/auth";
import { getDb, nextRef, notify, nowIso, audit } from "@/lib/db";

export type PortalState = { error?: string; success?: string } | undefined;

function tenantContext() {
  const db = getDb();
  return db.prepare(`SELECT l.id AS lease_id, l.building_id, l.unit_id, l.country_id, l.lease_number,
      (t.first_name || ' ' || t.last_name) AS tenant_name, t.id AS tenant_id, b.name AS building_name, u.unit_number
    FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN buildings b ON b.id = l.building_id JOIN units u ON u.id = l.unit_id
    WHERE l.tenant_id = ? AND l.status = 'Active' ORDER BY l.id DESC LIMIT 1`);
}

export async function submitMaintenanceAction(_prev: PortalState, form: FormData): Promise<PortalState> {
  const user = await requireUser();
  if (user.role !== "tenant") return { error: "Not permitted." };
  const title = String(form.get("title") || "").trim().slice(0, 180);
  const description = String(form.get("description") || "").trim().slice(0, 3000);
  const category = String(form.get("category") || "General Maintenance");
  const priority = String(form.get("priority") || "Medium");
  if (!title || !description) return { error: "Enter a title and describe the problem." };
  const allowedCat = ["Plumbing", "Electrical", "Structural", "Painting", "Cleaning", "Security", "Appliances", "Water Supply", "Electricity", "General Maintenance", "Other"];
  if (!allowedCat.includes(category)) return { error: "Invalid category." };
  if (!["Low", "Medium", "High", "Urgent"].includes(priority)) return { error: "Invalid priority." };
  const ctx = tenantContext();
  const lease = ctx.get(user.tenant_id ?? -1) as { lease_id: number; building_id: number; unit_id: number; country_id: number; lease_number: string; tenant_id: number; tenant_name: string; building_name: string; unit_number: string } | undefined;
  if (!lease) return { error: "You need an active lease to submit a maintenance request. Contact your building manager." };
  const db = getDb();
  const ref = nextRef("maintenance_requests", "reference", "MR");
  const info = db.prepare(`INSERT INTO maintenance_requests (reference, tenant_id, building_id, unit_id, country_id, category, title, description, priority, status, submitted_at, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(ref, lease.tenant_id, lease.building_id, lease.unit_id, lease.country_id, category, title, description, priority, "Submitted", nowIso(), user.id);
  const managers = db.prepare("SELECT id FROM users WHERE active = 1 AND role IN ('maintenance_manager','property_manager','building_manager')").all() as { id: number }[];
  for (const m of managers) notify(m.id, "New tenant maintenance request", `${ref} — ${title} (${lease.building_name}, Unit ${lease.unit_number})`, `/maintenance/${info.lastInsertRowid}`, "maintenance");
  audit(user, "create", "maintenance", Number(info.lastInsertRowid), `Tenant submitted maintenance request ${ref}`, await clientIp());
  revalidatePath("/portal/tenant");
  return { success: `Request ${ref} submitted. The maintenance team has been notified.` };
}

export async function submitComplaintAction(_prev: PortalState, form: FormData): Promise<PortalState> {
  const user = await requireUser();
  if (user.role !== "tenant") return { error: "Not permitted." };
  const description = String(form.get("description") || "").trim().slice(0, 3000);
  const category = String(form.get("category") || "General");
  if (!description) return { error: "Describe your complaint." };
  const allowedCat = ["Maintenance", "Billing", "Noise", "Security", "Staff Conduct", "Cleaning", "Neighbour Dispute", "Lease", "Other"];
  if (!allowedCat.includes(category)) return { error: "Invalid category." };
  const ctx = tenantContext();
  const lease = ctx.get(user.tenant_id ?? -1) as { building_id: number; unit_id: number; country_id: number; tenant_name: string } | undefined;
  if (!lease) return { error: "You need an active lease to submit a complaint. Contact reception." };
  const db = getDb();
  const dept = db.prepare("SELECT id FROM departments WHERE name = 'Customer Service'").get() as { id: number } | undefined;
  const ref = nextRef("complaints", "reference", "CP");
  const info = db.prepare(`INSERT INTO complaints (reference, submitted_by_type, submitted_by, building_id, unit_id, country_id, category, description, department_id, priority, status, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(ref, "Tenant", lease.tenant_name, lease.building_id, lease.unit_id, lease.country_id, category, description, dept?.id ?? null, "Medium", "New", nowIso());
  const officers = db.prepare("SELECT id FROM users WHERE active = 1 AND role IN ('customer_service_officer','receptionist','property_manager')").all() as { id: number }[];
  for (const o of officers) notify(o.id, "New tenant complaint", `${ref} — ${category}`, `/complaints/${info.lastInsertRowid}`, "complaint");
  audit(user, "create", "complaints", Number(info.lastInsertRowid), `Tenant submitted complaint ${ref}`, await clientIp());
  revalidatePath("/portal/tenant");
  return { success: `Complaint ${ref} logged. The customer service team will respond within 24 hours.` };
}
