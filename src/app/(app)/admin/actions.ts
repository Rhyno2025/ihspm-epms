"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, audit, setSetting } from "@/lib/db";
import { hashPassword } from "@/lib/crypto";
import { requireUser, clientIp } from "@/lib/auth";
import { MODULES, ROLE_LABELS } from "@/lib/permissions";

async function adminUser() {
  const user = await requireUser();
  if (!["super_admin", "it_admin"].includes(user.role)) redirect("/dashboard?denied=1");
  return user;
}

export type AdminState = { error?: string; success?: string } | undefined;

export async function createUserAction(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await adminUser();
  const ip = await clientIp();
  const name = String(form.get("name") || "").trim();
  const email = String(form.get("email") || "").trim().toLowerCase();
  const role = String(form.get("role") || "");
  const password = String(form.get("password") || "");
  const country_id = form.get("country_id") ? parseInt(String(form.get("country_id")), 10) || null : null;
  const building_id = form.get("building_id") ? parseInt(String(form.get("building_id")), 10) || null : null;
  const department_id = form.get("department_id") ? parseInt(String(form.get("department_id")), 10) || null : null;
  const landlord_id = form.get("landlord_id") ? parseInt(String(form.get("landlord_id")), 10) || null : null;
  const tenant_id = form.get("tenant_id") ? parseInt(String(form.get("tenant_id")), 10) || null : null;
  const phone = String(form.get("phone") || "").trim();

  if (!name || !email || !role || !password) return { error: "Name, email, role and password are required." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (!ROLE_LABELS[role]) return { error: "Invalid role." };
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return { error: "Password must be at least 10 characters and include letters and numbers." };
  if (role === "landlord" && !landlord_id) return { error: "Select the landlord record this portal user belongs to." };
  if (role === "tenant" && !tenant_id) return { error: "Select the tenant record this portal user belongs to." };
  const db = getDb();
  if (db.prepare("SELECT 1 FROM users WHERE lower(email) = ?").get(email)) return { error: "A user with this email already exists." };
  if (building_id && !db.prepare("SELECT 1 FROM buildings WHERE id = ?").get(building_id)) return { error: "Selected building does not exist." };
  const info = db.prepare("INSERT INTO users (email, password_hash, name, role, country_id, building_id, department_id, landlord_id, tenant_id, phone, must_change_password) VALUES (?,?,?,?,?,?,?,?,?,?,1)")
    .run(email, hashPassword(password), name, role, country_id, building_id, department_id, landlord_id, tenant_id, phone);
  audit(admin, "create", "admin", Number(info.lastInsertRowid), `User created: ${email} (${ROLE_LABELS[role]})`, ip);
  revalidatePath("/admin");
  return { success: `User ${email} created. They must change the password at first sign-in.` };
}

export async function updateUserAction(form: FormData) {
  const admin = await adminUser();
  const ip = await clientIp();
  const id = parseInt(String(form.get("id") || ""), 10);
  const back = String(form.get("back") || "/admin?tab=users");
  const db = getDb();
  const target = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as { id: number; role: string; email: string; active: number } | undefined;
  if (!target) redirect(`${back}&error=${encodeURIComponent("User not found.")}`);
  const action = String(form.get("action") || "");

  if (action === "toggle") {
    if (id === admin.id) redirect(`${back}&error=${encodeURIComponent("You cannot deactivate your own account.")}`);
    const next = target.active ? 0 : 1;
    if (!next && target.role === "super_admin") {
      const others = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'super_admin' AND active = 1 AND id != ?").get(id) as { c: number };
      if (others.c === 0) redirect(`${back}&error=${encodeURIComponent("At least one active super administrator is required.")}`);
    }
    db.prepare("UPDATE users SET active = ? WHERE id = ?").run(next, id);
    if (!next) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
    audit(admin, next ? "activate" : "deactivate", "admin", id, `User ${target.email} ${next ? "activated" : "deactivated"}`, ip);
  } else if (action === "update") {
    const name = String(form.get("name") || "").trim();
    const role = String(form.get("role") || target.role);
    const countryId = form.get("country_id") ? parseInt(String(form.get("country_id")), 10) || null : null;
    const buildingId = form.get("building_id") ? parseInt(String(form.get("building_id")), 10) || null : null;
    const deptId = form.get("department_id") ? parseInt(String(form.get("department_id")), 10) || null : null;
    const phone = String(form.get("phone") || "").trim();
    if (!name || !ROLE_LABELS[role]) redirect(`${back}&error=${encodeURIComponent("Name and a valid role are required.")}`);
    if (id === admin.id && role !== "super_admin" && admin.role === "super_admin") redirect(`${back}&error=${encodeURIComponent("You cannot remove your own super administrator role.")}`);
    db.prepare("UPDATE users SET name = ?, role = ?, country_id = ?, building_id = ?, department_id = ?, phone = ? WHERE id = ?").run(name, role, countryId, buildingId, deptId, phone, id);
    audit(admin, "update", "admin", id, `User ${target.email} updated (${ROLE_LABELS[role]})`, ip);
  } else if (action === "reset") {
    const password = String(form.get("password") || "");
    if (password.length < 10) redirect(`${back}&error=${encodeURIComponent("Temporary password must be at least 10 characters.")}`);
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 1, failed_attempts = 0, locked_until = NULL WHERE id = ?").run(hashPassword(password), id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
    audit(admin, "reset_password", "admin", id, `Password reset for ${target.email}`, ip);
  } else if (action === "delete") {
    if (id === admin.id) redirect(`${back}&error=${encodeURIComponent("You cannot delete your own account.")}`);
    if (target.role === "super_admin") {
      const others = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'super_admin' AND id != ?").get(id) as { c: number };
      if (others.c === 0) redirect(`${back}&error=${encodeURIComponent("At least one super administrator is required.")}`);
    }
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM users WHERE id = ?").run(id);
    audit(admin, "delete", "admin", id, `User ${target.email} deleted`, ip);
  }
  revalidatePath("/admin");
  redirect(`${back}&saved=1`);
}

export async function saveRolePermsAction(form: FormData) {
  const admin = await adminUser();
  const ip = await clientIp();
  const role = String(form.get("role") || "");
  const back = `/admin?tab=roles&role=${encodeURIComponent(role)}`;
  if (!ROLE_LABELS[role]) redirect(`${back}&error=${encodeURIComponent("Invalid role.")}`);
  if (role === "super_admin") redirect(`${back}&error=${encodeURIComponent("The Super Administrator role always has full access and cannot be changed.")}`);
  const db = getDb();
  for (const m of MODULES) {
    const perms = form.getAll(`p_${m.key}`).map(String).filter(p => ["V", "C", "E", "D", "A"].includes(p));
    const uniq = Array.from(new Set(perms)).join("");
    db.prepare("INSERT INTO role_permissions (role, module, perms) VALUES (?,?,?) ON CONFLICT(role, module) DO UPDATE SET perms = excluded.perms").run(role, m.key, uniq);
  }
  audit(admin, "update", "admin", null, `Permissions updated for role ${ROLE_LABELS[role]}`, ip);
  revalidatePath("/admin");
  redirect(`${back}&saved=1`);
}

export async function saveCountryAction(form: FormData) {
  const admin = await adminUser();
  const ip = await clientIp();
  const db = getDb();
  const id = parseInt(String(form.get("id") || "0"), 10) || 0;
  const name = String(form.get("name") || "").trim();
  const code = String(form.get("code") || "").trim().toUpperCase();
  const currency = String(form.get("currency") || "").trim().toUpperCase();
  const symbol = String(form.get("currency_symbol") || "").trim();
  const timezone = String(form.get("timezone") || "UTC").trim();
  const dateFormat = String(form.get("date_format") || "YYYY-MM-DD").trim();
  const taxRate = Number(String(form.get("tax_rate") || "0"));
  const taxLabel = String(form.get("tax_label") || "VAT").trim();
  const phoneCode = String(form.get("phone_code") || "").trim();
  if (!name || !code || !currency) redirect(`/admin?tab=countries&error=${encodeURIComponent("Name, code and currency are required.")}`);
  try {
    if (id) {
      db.prepare("UPDATE countries SET name = ?, code = ?, currency = ?, currency_symbol = ?, timezone = ?, date_format = ?, tax_rate = ?, tax_label = ?, phone_code = ? WHERE id = ?")
        .run(name, code, currency, symbol, timezone, dateFormat, isNaN(taxRate) ? 0 : taxRate, taxLabel, phoneCode, id);
      audit(admin, "update", "admin", id, `Country updated: ${name}`, ip);
    } else {
      const info = db.prepare("INSERT INTO countries (name, code, currency, currency_symbol, timezone, date_format, tax_rate, tax_label, phone_code) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(name, code, currency, symbol, timezone, dateFormat, isNaN(taxRate) ? 0 : taxRate, taxLabel, phoneCode);
      audit(admin, "create", "admin", Number(info.lastInsertRowid), `Country created: ${name}`, ip);
    }
  } catch (e) {
    const msg = e instanceof Error && e.message.includes("UNIQUE") ? "A country with this code already exists." : "Could not save the country.";
    redirect(`/admin?tab=countries&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/admin");
  redirect("/admin?tab=countries&saved=1");
}

export async function toggleCountryAction(form: FormData) {
  const admin = await adminUser();
  const id = parseInt(String(form.get("id") || ""), 10);
  const db = getDb();
  const c = db.prepare("SELECT active, name FROM countries WHERE id = ?").get(id) as { active: number; name: string } | undefined;
  if (c) {
    db.prepare("UPDATE countries SET active = ? WHERE id = ?").run(c.active ? 0 : 1, id);
    audit(admin, "update", "admin", id, `Country ${c.name} ${c.active ? "deactivated" : "activated"}`);
  }
  revalidatePath("/admin");
  redirect("/admin?tab=countries&saved=1");
}

export async function saveOfficeAction(form: FormData) {
  const admin = await adminUser();
  const db = getDb();
  const id = parseInt(String(form.get("id") || "0"), 10) || 0;
  const name = String(form.get("name") || "").trim();
  const countryId = parseInt(String(form.get("country_id") || ""), 10);
  const city = String(form.get("city") || "").trim();
  const address = String(form.get("address") || "").trim();
  const phone = String(form.get("phone") || "").trim();
  const email = String(form.get("email") || "").trim();
  if (!name || !countryId) redirect(`/admin?tab=offices&error=${encodeURIComponent("Office name and country are required.")}`);
  if (id) {
    db.prepare("UPDATE offices SET name = ?, country_id = ?, city = ?, address = ?, phone = ?, email = ? WHERE id = ?").run(name, countryId, city, address, phone, email, id);
    audit(admin, "update", "admin", id, `Office updated: ${name}`);
  } else {
    const info = db.prepare("INSERT INTO offices (name, country_id, city, address, phone, email) VALUES (?,?,?,?,?,?)").run(name, countryId, city, address, phone, email);
    audit(admin, "create", "admin", Number(info.lastInsertRowid), `Office created: ${name}`);
  }
  revalidatePath("/admin");
  redirect("/admin?tab=offices&saved=1");
}

export async function updateSettingsAction(form: FormData) {
  const admin = await adminUser();
  const idle = parseFloat(String(form.get("idle_timeout_hours") || "8"));
  if (isNaN(idle) || idle < 1 || idle > 72) redirect(`/admin?tab=settings&error=${encodeURIComponent("Session timeout must be between 1 and 72 hours.")}`);
  setSetting("company_name", String(form.get("company_name") || "IHS Property Management (IHSPM)").trim());
  setSetting("tagline", String(form.get("tagline") || "").trim());
  setSetting("slogan", String(form.get("slogan") || "").trim());
  setSetting("idle_timeout_hours", String(idle));
  try {
    const rates = JSON.parse(String(form.get("currency_rates") || "{}"));
    setSetting("currency_rates", JSON.stringify(rates));
  } catch {
    redirect(`/admin?tab=settings&error=${encodeURIComponent("Currency rates must be valid JSON, e.g. {\"ZAR\":1,\"NAD\":1,\"BWP\":0.74}")}`);
  }
  audit(admin, "settings_update", "admin", null, "System settings updated");
  revalidatePath("/admin");
  redirect("/admin?tab=settings&saved=1");
}


