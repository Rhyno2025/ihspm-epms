"use client";

import { useActionState } from "react";
import { savePrefsAction, type PrefState } from "./actions";

type Prefs = {
  messages: number; department_announcements: number; task_reminders: number; urgent_notices: number;
  email_notifications: number; push_notifications: number; sms_notifications: number; general_announcements: number;
};

const FIELDS: { key: keyof Prefs; label: string; help: string }[] = [
  { key: "messages", label: "Message notifications", help: "Notify me about new internal messages and replies." },
  { key: "department_announcements", label: "Department & staff announcements", help: "Company and department announcements." },
  { key: "task_reminders", label: "Task reminders", help: "Task assignments, comments and overdue tasks." },
  { key: "urgent_notices", label: "Urgent notices", help: "Urgent and high-priority management notices." },
  { key: "email_notifications", label: "Email notifications", help: "Use email where an email gateway is configured." },
  { key: "push_notifications", label: "Mobile push notifications", help: "Send push notifications to my registered devices." },
  { key: "sms_notifications", label: "SMS notifications", help: "Use SMS where an SMS gateway is configured." },
];

export default function PrefsForm({ prefs }: { prefs: Prefs }) {
  const [state, action, pending] = useActionState<PrefState, FormData>(savePrefsAction, undefined);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>}
      {state?.success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>}
      <div className="divide-y divide-slate-100">
        {FIELDS.map(f => (
          <label key={f.key} className="flex items-start gap-3 py-3">
            <input type="checkbox" name={f.key} defaultChecked={prefs[f.key] === 1} className="mt-0.5" />
            <span>
              <span className="block text-[13px] font-semibold text-slate-700">{f.label}</span>
              <span className="block text-[12px] text-slate-500">{f.help}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[12px] text-blue-900">
        Essential notices (payment, lease, contractual and legally required communications) are always sent and cannot be switched off here.
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save notification preferences"}</button>
    </form>
  );
}
