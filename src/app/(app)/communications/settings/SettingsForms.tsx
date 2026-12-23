"use client";

import { useActionState } from "react";
import { saveChannelSettingsAction, saveChannelMapAction, type ActionState } from "../actions";

type ChannelValues = {
  smtp_host: string; smtp_port: string; smtp_user: string; smtp_from: string; smtp_secure: boolean; smtp_pass_set: boolean;
  sms_gateway_url: string; sms_sender: string; sms_key_set: boolean; vapid_subject: string;
  rent_due_day: string; payment_instructions: string; support_contact: string;
};

function Msg({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>;
  if (state.success) return <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>;
  return null;
}

export function ChannelSettingsForm({ values, canEdit }: { values: ChannelValues; canEdit: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveChannelSettingsAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Msg state={state} />
      <fieldset disabled={!canEdit} className="space-y-4">
        <div>
          <h3 className="mb-2 text-[13px] font-bold text-[#0b2a5b]">Email gateway (SMTP) — used for email notifications</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="label" htmlFor="s_smtp_host">SMTP host</label><input id="s_smtp_host" name="smtp_host" className="input" defaultValue={values.smtp_host} placeholder="smtp.example.com" /></div>
            <div><label className="label" htmlFor="s_smtp_port">SMTP port</label><input id="s_smtp_port" name="smtp_port" type="number" className="input" defaultValue={values.smtp_port} /></div>
            <div><label className="label" htmlFor="s_smtp_user">SMTP username</label><input id="s_smtp_user" name="smtp_user" className="input" defaultValue={values.smtp_user} autoComplete="off" /></div>
            <div><label className="label" htmlFor="s_smtp_from">From address</label><input id="s_smtp_from" name="smtp_from" className="input" defaultValue={values.smtp_from} placeholder="notifications@ihspm.com" /></div>
            <div><label className="label" htmlFor="s_smtp_pass">SMTP password {values.smtp_pass_set ? <span className="font-normal text-slate-400">(saved — leave empty to keep)</span> : null}</label><input id="s_smtp_pass" name="smtp_pass" type="password" className="input" autoComplete="new-password" /></div>
            <div className="flex items-end"><label className="flex items-center gap-2 pb-2 text-[13px] font-medium text-slate-700"><input type="checkbox" name="smtp_secure" defaultChecked={values.smtp_secure} /> Use TLS (port 465)</label></div>
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-bold text-[#0b2a5b]">SMS gateway — HTTP API that receives {"{to, message, sender}"}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="label" htmlFor="s_sms_url">SMS gateway URL</label><input id="s_sms_url" name="sms_gateway_url" className="input" defaultValue={values.sms_gateway_url} placeholder="https://sms-provider.example/send" /></div>
            <div><label className="label" htmlFor="s_sms_key">API key / token {values.sms_key_set ? <span className="font-normal text-slate-400">(saved — leave empty to clear)</span> : null}</label><input id="s_sms_key" name="sms_gateway_key" type="password" className="input" autoComplete="off" /></div>
            <div><label className="label" htmlFor="s_sms_sender">Sender name</label><input id="s_sms_sender" name="sms_sender" className="input" defaultValue={values.sms_sender} /></div>
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-bold text-[#0b2a5b]">Mobile push &amp; rental settings</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="label" htmlFor="s_vapid_sub">Push contact (VAPID subject)</label><input id="s_vapid_sub" name="vapid_subject" className="input" defaultValue={values.vapid_subject} placeholder="mailto:admin@ihspm.com" /></div>
            <div><label className="label" htmlFor="s_due_day">Rent due day of month (1–28)</label><input id="s_due_day" name="rent_due_day" type="number" min={1} max={28} className="input" defaultValue={values.rent_due_day} /></div>
            <div className="sm:col-span-2 lg:col-span-1"><label className="label" htmlFor="s_support">Support contact for messages</label><input id="s_support" name="support_contact" className="input" defaultValue={values.support_contact} /></div>
            <div className="sm:col-span-2 lg:col-span-3"><label className="label" htmlFor="s_pay_inst">Approved payment instructions (included in payment reminders)</label><input id="s_pay_inst" name="payment_instructions" className="input" defaultValue={values.payment_instructions} /></div>
          </div>
        </div>
        <button className="btn btn-primary" disabled={pending || !canEdit}>{pending ? "Saving…" : "Save communication settings"}</button>
        {!canEdit && <p className="text-[12px] text-amber-700">Only Super Admin, IT Admin, Group CEO and Managing Director can change channel settings.</p>}
      </fieldset>
      <p className="text-[11.5px] text-slate-500">If SMTP or the SMS gateway is not configured, those messages stay queued and are clearly marked “Queued — gateway not configured”. The system never fakes a delivery.</p>
    </form>
  );
}

export function ChannelMapForm({ map, categories, canEdit }: { map: Record<string, string>; categories: string[]; canEdit: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveChannelMapAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <Msg state={state} />
      <fieldset disabled={!canEdit}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px]">
            <thead><tr><th className="th">Message category</th><th className="th text-center">In-app</th><th className="th text-center">Email</th><th className="th text-center">SMS</th></tr></thead>
            <tbody>
              {categories.map(cat => {
                const cur = (map[cat] || (cat === "General" ? "in-app" : "in-app")).split(",").map(s => s.trim());
                return (
                  <tr key={cat} className="tr-body">
                    <td className="td text-[12.5px] font-medium text-slate-700">{cat}</td>
                    {["in-app", "email", "sms"].map(ch => (
                      <td key={ch} className="td text-center">
                        <input type="checkbox" name={`cat_${cat}`} value={ch} defaultChecked={cur.includes(ch)} aria-label={`${cat} via ${ch}`} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button className="btn btn-primary mt-3" disabled={pending || !canEdit}>{pending ? "Saving…" : "Save category channel preferences"}</button>
      </fieldset>
      <p className="text-[11.5px] text-slate-500">These channel choices apply to automation rules and templates that use “Category default”. Essential categories such as payment confirmations should always include at least one working channel.</p>
    </form>
  );
}
