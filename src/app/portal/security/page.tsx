import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/permissions";
import { generateTotpSecret } from "@/lib/crypto";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PasswordForm, MfaVerifyForm, DisableMfaForm } from "@/app/(app)/profile/ProfileForms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Account Security — IHSPM Portal" };

export default async function PortalSecurityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as Record<string, unknown>;
  const setup = sp.mfa === "setup" && !row.mfa_enabled;
  let secret = "";
  if (setup) {
    secret = String(row.mfa_secret || "");
    if (!secret) { secret = generateTotpSecret(); db.prepare("UPDATE users SET mfa_secret = ? WHERE id = ?").run(secret, user.id); }
  }
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Account Security" subtitle={`${user.name} · ${ROLE_LABELS[user.role] || user.role} · ${user.email}`} />
      <div className="space-y-4">
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Change password</h2>{row.must_change_password ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">Temporary password in use</span> : null}</div>
          <div className="p-5"><PasswordForm /></div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Multi-factor authentication</h2><span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${row.mfa_enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{row.mfa_enabled ? "Enabled" : "Not enabled"}</span></div>
          <div className="p-5 text-[13px] text-slate-600">
            {row.mfa_enabled ? (
              <div className="space-y-3"><p>Your account is protected with an authenticator app.</p><DisableMfaForm /></div>
            ) : !setup ? (
              <div className="space-y-3"><p>Protect your account with a 6-digit authenticator code at sign-in.</p><a href="/portal/security?mfa=setup" className="btn btn-primary">Set up MFA</a></div>
            ) : (
              <div className="space-y-4">
                <p>Add this key to your authenticator app (time-based, 6 digits):</p>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-[15px] font-bold tracking-[0.2em] text-[#0b2a5b]">{secret}</div>
                <MfaVerifyForm secret={secret} />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
