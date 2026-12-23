"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, getSetting, audit, setSetting } from "@/lib/db";
import { hashPassword, verifyPassword, generateTotpSecret, verifyTotp } from "@/lib/crypto";
import { requireUser, destroyCurrentSession, clientIp, getSessionUser } from "@/lib/auth";

export type FormState = { error?: string; success?: string } | undefined;

export async function logoutAction() {
  const user = await getSessionUser();
  await destroyCurrentSession();
  if (user) audit(user, "logout", "auth", user.id, "User signed out");
  redirect("/login");
}

export async function markAllReadAction() {
  const user = await requireUser();
  getDb().prepare("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL").run(user.id);
  revalidatePath("/notifications");
  redirect("/notifications");
}

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const ip = await clientIp();
  const current = String(form.get("current") || "");
  const next = String(form.get("next") || "");
  const confirm = String(form.get("confirm") || "");
  if (!current || !next) return { error: "All fields are required." };
  if (next.length < 10 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next) || !/[^A-Za-z0-9]/.test(next)) {
    return { error: "New password must be at least 10 characters and include a letter, a number and a symbol." };
  }
  if (next !== confirm) return { error: "New password and confirmation do not match." };
  const row = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string };
  if (!verifyPassword(current, row.password_hash)) return { error: "Current password is incorrect." };
  getDb().prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?").run(hashPassword(next), user.id);
  audit(user, "password_change", "auth", user.id, "Password changed", ip);
  revalidatePath("/profile");
  return { success: "Password updated successfully." };
}

export async function startMfaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const ip = await clientIp();
  const code = String(form.get("code") || "").trim();
  const secret = String(form.get("secret") || "");
  if (!secret || !verifyTotp(secret, code)) return { error: "The authentication code is not valid. Check your authenticator app and try again." };
  getDb().prepare("UPDATE users SET mfa_enabled = 1, mfa_secret = ? WHERE id = ?").run(secret, user.id);
  audit(user, "mfa_enabled", "auth", user.id, "Multi-factor authentication enabled", ip);
  revalidatePath("/profile");
  return { success: "Multi-factor authentication is now enabled for your account." };
}

export async function disableMfaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const ip = await clientIp();
  const password = String(form.get("password") || "");
  const row = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string };
  if (!verifyPassword(password, row.password_hash)) return { error: "Password is incorrect." };
  getDb().prepare("UPDATE users SET mfa_enabled = 0, mfa_secret = NULL WHERE id = ?").run(user.id);
  audit(user, "mfa_disabled", "auth", user.id, "Multi-factor authentication disabled", ip);
  revalidatePath("/profile");
  return { success: "Multi-factor authentication disabled." };
}

export async function generateMfaSecretAction(): Promise<string> {
  const user = await requireUser();
  const existing = getDb().prepare("SELECT mfa_secret FROM users WHERE id = ?").get(user.id) as { mfa_secret: string | null };
  if (existing.mfa_secret) return existing.mfa_secret;
  const secret = generateTotpSecret();
  getDb().prepare("UPDATE users SET mfa_secret = ? WHERE id = ?").run(secret, user.id);
  return secret;
}

export async function updateProfileAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(form.get("name") || "").trim();
  const phone = String(form.get("phone") || "").trim();
  const email = String(form.get("email") || "").trim().toLowerCase();
  if (!name) return { error: "Name is required." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  const clash = getDb().prepare("SELECT id FROM users WHERE lower(email) = ? AND id != ?").get(email, user.id);
  if (clash) return { error: "This email is already used by another account." };
  getDb().prepare("UPDATE users SET name = ?, phone = ?, email = ? WHERE id = ?").run(name, phone, email, user.id);
  audit(user, "profile_update", "auth", user.id, "Profile updated");
  revalidatePath("/profile");
  return { success: "Profile updated." };
}

export async function saveSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.role !== "super_admin" && user.role !== "it_admin") return { error: "Not permitted." };
  for (const key of ["company_name", "tagline", "slogan", "idle_timeout_hours", "currency_rates"]) {
    if (form.has(key)) setSetting(key, String(form.get(key) || ""));
  }
  audit(user, "settings_update", "admin", null, "System settings updated");
  revalidatePath("/admin");
  return { success: "System settings saved." };
}

export async function updateCompanyAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(form.get("company_name") || "IHS Property Management").trim();
  setSetting("company_name", name);
  audit(user, "settings_update", "admin", null, "Company name updated");
  revalidatePath("/admin");
  return { success: "Saved." };
}

export { getSetting };
