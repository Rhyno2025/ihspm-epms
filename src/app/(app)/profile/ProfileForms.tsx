"use client";

import { useActionState } from "react";
import { changePasswordAction, disableMfaAction, startMfaAction, updateProfileAction, type FormState } from "@/app/actions";

function Msg({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>;
  if (state.success) return <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>;
  return null;
}

export function ProfileForm({ name, email, phone }: { name: string; email: string; phone: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfileAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Msg state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="p_name">Full name</label><input id="p_name" name="name" defaultValue={name} required className="input" /></div>
        <div><label className="label" htmlFor="p_email">Email (login)</label><input id="p_email" name="email" type="email" defaultValue={email} required className="input" /></div>
        <div><label className="label" htmlFor="p_phone">Phone</label><input id="p_phone" name="phone" defaultValue={phone} className="input" /></div>
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save Profile"}</button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Msg state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div><label className="label" htmlFor="c_current">Current password</label><input id="c_current" name="current" type="password" required className="input" autoComplete="current-password" /></div>
        <div><label className="label" htmlFor="c_next">New password</label><input id="c_next" name="next" type="password" required minLength={10} className="input" autoComplete="new-password" /></div>
        <div><label className="label" htmlFor="c_confirm">Confirm new password</label><input id="c_confirm" name="confirm" type="password" required minLength={10} className="input" autoComplete="new-password" /></div>
      </div>
      <p className="text-[11.5px] text-slate-400">Minimum 10 characters with a letter, a number and a symbol.</p>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Updating…" : "Change Password"}</button>
    </form>
  );
}

export function MfaVerifyForm({ secret }: { secret: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(startMfaAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <Msg state={state} />
      <input type="hidden" name="secret" value={secret} />
      <div className="max-w-xs">
        <label className="label" htmlFor="mfa_code">6-digit code from your authenticator app</label>
        <input id="mfa_code" name="code" inputMode="numeric" maxLength={7} required className="input tracking-[0.3em]" placeholder="000000" autoComplete="one-time-code" />
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Verifying…" : "Enable MFA"}</button>
    </form>
  );
}

export function DisableMfaForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(disableMfaAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <Msg state={state} />
      <div className="max-w-xs">
        <label className="label" htmlFor="mfa_pw">Confirm password to disable MFA</label>
        <input id="mfa_pw" name="password" type="password" required className="input" autoComplete="current-password" />
      </div>
      <button className="btn btn-danger" disabled={pending}>{pending ? "Disabling…" : "Disable MFA"}</button>
    </form>
  );
}
