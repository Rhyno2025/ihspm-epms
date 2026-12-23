"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";
import { Icon } from "@/components/icons";

export default function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, undefined);
  return (
    <form action={action} className="space-y-4" autoComplete="on">
      {state?.error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700" role="alert">
          <Icon.alert width={16} height={16} className="mt-0.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      )}
      <div>
        <label htmlFor="email" className="label">Email address</label>
        <input id="email" name="email" type="email" required className="input" placeholder="name@ihspm.com" defaultValue={state?.email || ""} autoComplete="username" autoFocus />
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <input id="password" name="password" type="password" required className="input" placeholder="••••••••••" autoComplete="current-password" />
      </div>
      {state?.needMfa && (
        <div>
          <label htmlFor="code" className="label">Authenticator code (6 digits)</label>
          <input id="code" name="code" inputMode="numeric" pattern="[0-9 ]*" maxLength={7} required className="input tracking-[0.3em]" placeholder="000000" autoComplete="one-time-code" autoFocus />
          <p className="mt-1 text-[11.5px] text-slate-500">Multi-factor authentication is enabled for this account.</p>
        </div>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary w-full !py-2.5 !text-[14px]">
        {pending ? "Signing in…" : state?.needMfa ? "Verify & Sign In" : "Sign In"}
      </button>
      <p className="text-center text-[11.5px] text-slate-400">
        Forgot your password? Contact your system administrator.
      </p>
    </form>
  );
}
