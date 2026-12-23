import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/permissions";
import { generateTotpSecret } from "@/lib/crypto";
import { formatDate, timeAgo } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ProfileForm, PasswordForm, MfaVerifyForm, DisableMfaForm } from "./ProfileForms";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Profile & Security — IHSPM" };

type SP = Record<string, string | string[] | undefined>;

export default async function ProfilePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const db = getDb();
  const row = db.prepare("SELECT u.*, c.name AS country, b.name AS building, d.name AS dept FROM users u LEFT JOIN countries c ON c.id = u.country_id LEFT JOIN buildings b ON b.id = u.building_id LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?").get(user.id) as Record<string, unknown>;
  const setupMfa = sp.mfa === "setup" && !row.mfa_enabled;
  let secret = "";
  if (setupMfa) {
    secret = String(row.mfa_secret || "");
    if (!secret) {
      secret = generateTotpSecret();
      db.prepare("UPDATE users SET mfa_secret = ? WHERE id = ?").run(secret, user.id);
    }
  }
  const otpauth = secret ? `otpauth://totp/IHSPM:${encodeURIComponent(String(row.email))}?secret=${secret}&issuer=IHSPM&algorithm=SHA1&digits=6&period=30` : "";
  const sessions = db.prepare("SELECT id, ip, user_agent, created_at, last_seen FROM sessions WHERE user_id = ? ORDER BY last_seen DESC LIMIT 8").all(user.id) as Record<string, unknown>[];

  return (
    <div>
      <PageHeader
        title="My Profile & Security"
        subtitle="Manage your personal details, password, multi-factor authentication and review active sessions."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profile" }]}
        actions={["super_admin", "it_admin"].includes(user.role) ? <Link href="/admin" className="btn btn-ghost btn-sm"><Icon.shield width={14} height={14} /> Admin console</Link> : undefined}
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.hr width={16} height={16} /> Profile details</h2></div>
            <div className="p-5"><ProfileForm name={String(row.name)} email={String(row.email)} phone={String(row.phone || "")} /></div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Change password</h2>{row.must_change_password ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">Temporary password in use</span> : null}</div>
            <div className="p-5"><PasswordForm /></div>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title"><Icon.shield width={16} height={16} /> Multi-factor authentication (TOTP)</h2>
              <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${row.mfa_enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{row.mfa_enabled ? "Enabled" : "Not enabled"}</span>
            </div>
            <div className="p-5 text-[13px] text-slate-600">
              {row.mfa_enabled ? (
                <div className="space-y-3">
                  <p>Your account is protected with an authenticator app. You will be asked for a 6-digit code each time you sign in.</p>
                  <DisableMfaForm />
                </div>
              ) : !setupMfa ? (
                <div className="space-y-3">
                  <p>Add a second layer of protection. Use any TOTP authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password).</p>
                  <Link href="/profile?mfa=setup" className="btn btn-primary">Set up MFA</Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <ol className="list-decimal space-y-2 pl-5">
                    <li>Add a new account in your authenticator app and enter this key (time-based, 6 digits):</li>
                  </ol>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-[15px] font-bold tracking-[0.2em] text-[#0b2a5b]">{secret}</div>
                  <p className="text-[11.5px] break-all text-slate-400">Advanced (otpauth URI): {otpauth}</p>
                  <MfaVerifyForm secret={secret} />
                </div>
              )}
            </div>
          </section>
        </div>
        <div className="space-y-4 xl:col-span-5">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.users width={16} height={16} /> Account</h2></div>
            <dl className="space-y-3 p-5 text-[13px]">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Role</dt><dd className="font-semibold text-[#0b2a5b]">{ROLE_LABELS[user.role] || user.role}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Country scope</dt><dd className="font-medium text-slate-700">{String(row.country || "All countries")}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Building scope</dt><dd className="font-medium text-slate-700">{String(row.building || "Not restricted")}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Department</dt><dd className="font-medium text-slate-700">{String(row.dept || "—")}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Last sign-in</dt><dd className="font-medium text-slate-700">{row.last_login ? formatDate(String(row.last_login), "datetime") : "—"}</dd></div>
            </dl>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Active sessions</h2></div>
            <ul className="divide-y divide-slate-100">
              {sessions.map(s => (
                <li key={String(s.id)} className="px-4 py-2.5 text-[12px] text-slate-600">
                  <div className="font-semibold text-slate-700">{String(s.ip || "unknown IP")}</div>
                  <div className="truncate text-slate-400">{String(s.user_agent || "").slice(0, 70)}</div>
                  <div className="text-slate-400">Signed in {formatDate(String(s.created_at), "datetime")} · last active {timeAgo(String(s.last_seen || s.created_at))}</div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
