import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, getSetting, randomId, nowIso } from "./db";
import { GLOBAL_ROLES, type Perm } from "./permissions";
export { GLOBAL_ROLES };

export const SESSION_COOKIE = "ihspm_session";

export type SessionUser = {
  id: number;
  email: string;
  name: string;
  role: string;
  country_id: number | null;
  building_id: number | null;
  department_id: number | null;
  landlord_id: number | null;
  tenant_id: number | null;
  phone: string | null;
  must_change_password: number;
  mfa_enabled: number;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const sid = store.get(SESSION_COOKIE)?.value;
  if (!sid) return null;
  const db = getDb();
  const row = db.prepare(`SELECT s.id AS sid, s.expires_at, s.last_seen, u.id, u.email, u.name, u.role, u.country_id, u.building_id,
      u.department_id, u.landlord_id, u.tenant_id, u.phone, u.must_change_password, u.mfa_enabled, u.active
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).get(sid) as (SessionUser & { sid: string; expires_at: string; last_seen: string | null; active: number }) | undefined;
  if (!row || !row.active) return null;
  const now = Date.now();
  const idleHours = parseFloat(getSetting("idle_timeout_hours", "8")) || 8;
  const last = row.last_seen ? new Date(row.last_seen.replace(" ", "T") + "Z").getTime() : 0;
  if (new Date(row.expires_at).getTime() < now || now - last > idleHours * 3600_000) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sid);
    return null;
  }
  if (now - last > 60_000) db.prepare("UPDATE sessions SET last_seen = ? WHERE id = ?").run(new Date(now).toISOString(), sid);
  return {
    id: row.id, email: row.email, name: row.name, role: row.role, country_id: row.country_id, building_id: row.building_id,
    department_id: row.department_id, landlord_id: row.landlord_id, tenant_id: row.tenant_id, phone: row.phone,
    must_change_password: row.must_change_password, mfa_enabled: row.mfa_enabled,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export function can(user: SessionUser | null, module: string, perm: Perm): boolean {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  if (user.role === "landlord" || user.role === "tenant") return false;
  const row = getDb().prepare("SELECT perms FROM role_permissions WHERE role = ? AND module = ?").get(user.role, module) as { perms: string } | undefined;
  const map: Record<Perm, string> = { view: "V", create: "C", edit: "E", delete: "D", approve: "A" };
  return (row?.perms || "").includes(map[perm]);
}

export async function requirePerm(module: string, perm: Perm): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, module, perm)) redirect("/dashboard?denied=1");
  return user;
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export async function createSession(userId: number, ip: string, userAgent: string): Promise<string> {
  const db = getDb();
  const hours = parseFloat(getSetting("idle_timeout_hours", "8")) || 8;
  const sid = randomId(32);
  const expires = new Date(Date.now() + hours * 3600_000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at, ip, user_agent, last_seen) VALUES (?,?,?,?,?,?)")
    .run(sid, userId, expires, ip, userAgent.slice(0, 300), new Date().toISOString());
  db.prepare("UPDATE users SET last_login = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?").run(nowIso(), userId);
  // housekeeping: remove expired sessions
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());
  return sid;
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const sid = store.get(SESSION_COOKIE)?.value;
  if (sid) getDb().prepare("DELETE FROM sessions WHERE id = ?").run(sid);
  store.delete(SESSION_COOKIE);
}

/* ------------------------------------------------------------------ */
/* Data scoping: country / building / department / owner / self        */
/* ------------------------------------------------------------------ */

type Cols = { country?: string; building?: string; tenant?: string; landlord?: string; dept?: string };

function colsFor(table: string, a: string): Cols {
  const c: Cols = {};
  const withBuilding = ["buildings", "units", "leases", "payments", "maintenance_requests", "complaints", "expenses", "purchase_orders", "assets", "inspections", "listings", "leads", "documents", "applications"];
  const withCountry = ["buildings", "units", "leases", "payments", "maintenance_requests", "complaints", "expenses", "purchase_orders", "assets", "inspections", "listings", "leads", "documents", "applications", "tenants", "landlords", "suppliers", "employees", "tasks", "announcements"];
  if (withBuilding.includes(table)) c.building = `${a}.building_id`;
  if (withCountry.includes(table)) c.country = `${a}.country_id`;
  switch (table) {
    case "landlords":
      c.landlord = `${a}.id`;
      break;
    case "buildings":
      c.building = `${a}.id`;
      c.landlord = `${a}.landlord_id`;
      break;
    case "tenants":
      c.tenant = `${a}.id`;
      c.building = `${a}.id IN (SELECT tenant_id FROM leases WHERE building_id = ?)`;
      break;
    case "documents":
      c.landlord = `${a}.landlord_id`;
      c.tenant = `${a}.tenant_id`;
      break;
    case "tasks":
      c.dept = `${a}.department_id`;
      c.building = `${a}.building_id`;
      break;
    case "employees":
      c.dept = `${a}.department_id`;
      break;
    case "payments":
      c.building = `${a}.building_id`;
      break;
  }
  return c;
}

/** Returns an SQL condition and params limiting rows to what the user may access. */
export function tableScope(user: SessionUser, table: string, alias = "t"): { sql: string; params: unknown[] } {
  if (GLOBAL_ROLES.has(user.role) || user.role === "super_admin") return { sql: "1=1", params: [] };
  const c = colsFor(table, alias);

  if (user.role === "landlord") {
    if (c.landlord) return { sql: c.landlord, params: [user.landlord_id ?? -1] };
    if (c.building && !c.building.includes("?")) return { sql: `${c.building} IN (SELECT id FROM buildings WHERE landlord_id = ?)`, params: [user.landlord_id ?? -1] };
    return { sql: "1=0", params: [] };
  }
  if (user.role === "tenant") {
    if (c.tenant && !c.tenant.includes("?")) return { sql: `${c.tenant} = ?`, params: [user.tenant_id ?? -1] };
    if (c.building && !c.building.includes("SELECT")) {
      return { sql: `${c.building} IN (SELECT building_id FROM leases WHERE tenant_id = ? AND status = 'Active')`, params: [user.tenant_id ?? -1] };
    }
    return { sql: "1=0", params: [] };
  }

  const parts: string[] = [];
  const params: unknown[] = [];
  // A user with an assigned building is restricted to that building where the table supports it.
  if (user.building_id && c.building && !c.building.includes("?")) {
    parts.push(`${c.building} = ?`);
    params.push(user.building_id);
  } else if (user.country_id && c.country) {
    parts.push(`${c.country} = ?`);
    params.push(user.country_id);
  }
  // Department-scoped roles (HR manager is global) with a department are limited on department tables.
  if (user.department_id && c.dept) {
    parts.push(`${c.dept} = ?`);
    params.push(user.department_id);
  }
  if (parts.length === 0) return { sql: "1=1", params: [] };
  return { sql: parts.join(" AND "), params };
}

/** Check whether a specific row is inside the user's scope. */
export function canAccessRow(user: SessionUser, table: string, id: number | string): boolean {
  if (GLOBAL_ROLES.has(user.role) || user.role === "super_admin") return true;
  const s = tableScope(user, table, "t");
  const row = getDb().prepare(`SELECT 1 AS ok FROM ${table} t WHERE t.id = ? AND (${s.sql})`).get(id, ...(s.params as never[]));
  return !!row;
}

export function isPortalUser(user: SessionUser): boolean {
  return user.role === "landlord" || user.role === "tenant";
}

export function homeFor(user: SessionUser): string {
  if (user.role === "landlord") return "/portal/landlord";
  if (user.role === "tenant") return "/portal/tenant";
  return "/dashboard";
}
