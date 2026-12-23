"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, audit, getSetting } from "@/lib/db";
import { verifyPassword, verifyTotp } from "@/lib/crypto";
import { createSession, SESSION_COOKIE, clientIp, homeFor, type SessionUser } from "@/lib/auth";

export type LoginState = { error?: string; needMfa?: boolean; email?: string } | undefined;

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") || "").trim().toLowerCase();
  const password = String(form.get("password") || "");
  const code = String(form.get("code") || "").trim();
  const ip = await clientIp();
  const h = await headers();

  if (!email || !password) return { error: "Enter your email and password.", email, needMfa: false };

  const db = getDb();
  const user = db.prepare("SELECT * FROM users WHERE lower(email) = ?").get(email) as (SessionUser & { password_hash: string; active: number; failed_attempts: number; locked_until: string | null; mfa_secret: string | null; mfa_enabled: number }) | undefined;

  if (!user) {
    audit({ name: email }, "login_failed", "auth", null, "Unknown email", ip);
    return { error: "Invalid email or password.", email };
  }
  if (!user.active) {
    audit(user, "login_failed", "auth", user.id, "Account deactivated", ip);
    return { error: "This account has been deactivated. Contact your administrator.", email };
  }
  if (user.locked_until && new Date(user.locked_until.replace(" ", "T") + "Z").getTime() > Date.now()) {
    return { error: "Too many failed attempts. This account is temporarily locked. Try again in 15 minutes.", email };
  }
  if (!verifyPassword(password, user.password_hash)) {
    const attempts = (user.failed_attempts || 0) + 1;
    const lock = attempts >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null;
    db.prepare("UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?").run(attempts, lock, user.id);
    audit(user, "login_failed", "auth", user.id, `Wrong password (attempt ${attempts})`, ip);
    return { error: lock ? "Too many failed attempts. The account is locked for 15 minutes." : "Invalid email or password.", email };
  }
  if (user.mfa_enabled) {
    if (!code) return { needMfa: true, email };
    if (!user.mfa_secret || !verifyTotp(user.mfa_secret, code)) {
      audit(user, "login_failed", "auth", user.id, "Invalid MFA code", ip);
      return { needMfa: true, email, error: "Invalid authentication code." };
    }
  }

  const sid = await createSession(user.id, ip, h.get("user-agent") || "unknown");
  const store = await cookies();
  const hours = parseFloat(getSetting("idle_timeout_hours", "8")) || 8;
  store.set(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: (h.get("x-forwarded-proto") || "").split(",")[0].trim() === "https" || process.env.COOKIE_SECURE === "1",
    path: "/",
    maxAge: hours * 3600,
  });
  audit(user, "login", "auth", user.id, "Signed in", ip);
  redirect(homeFor(user));
}
