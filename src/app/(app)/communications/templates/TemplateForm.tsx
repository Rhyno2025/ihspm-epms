"use client";

import { useActionState, useState } from "react";
import { saveTemplateAction, type ActionState } from "../actions";

const SAMPLE: Record<string, string> = {
  tenant_name: "Jane Doe", employee_name: "John Smith", property_name: "IHSPM Building", building_name: "IHSPM Building",
  unit_number: "A101", amount_due: "R7 500.00", outstanding_balance: "R7 500.00", payment_due_date: "01 Jan 2027",
  payment_reference: "LN-2026-0001", lease_expiry_date: "28 Feb 2027", company_name: "IHS Property Management (IHSPM)",
  recipient_name: "Jane Doe", message: "Example message content.", subject: "Example subject", response_deadline: "3 working days",
  inspection_date: "05 Jan 2027", visit_date: "03 Jan 2027", meeting_date: "02 Jan 2027", amount_paid: "R7 500.00", payment_date: "01 Jan 2027",
};
function render(text: string) { return String(text || "").replace(/\{([a-z_]+)\}/g, (m, k: string) => SAMPLE[k] ?? m); }

type Template = {
  id?: number; name?: string; category?: string; description?: string | null; subject?: string; body?: string;
  channel?: string; active?: number; is_system?: number;
};

export default function TemplateForm({ template, categories, placeholders }: { template?: Template; categories: string[]; placeholders: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveTemplateAction, undefined);
  const [subject, setSubject] = useState(template?.subject || "");
  const [body, setBody] = useState(template?.body || "");

  return (
    <form action={action} className="space-y-3">
      {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>}
      {state?.success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>}
      {template?.id && <input type="hidden" name="id" value={template.id} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor={`t_name_${template?.id || "new"}`}>Template name</label><input id={`t_name_${template?.id || "new"}`} name="name" required className="input" defaultValue={template?.name || ""} placeholder="e.g. Rent reminder — friendly" /></div>
        <div>
          <label className="label" htmlFor={`t_cat_${template?.id || "new"}`}>Category</label>
          <select id={`t_cat_${template?.id || "new"}`} name="category" className="select" defaultValue={template?.category || "Payment Reminder"}>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2"><label className="label" htmlFor={`t_desc_${template?.id || "new"}`}>Description</label><input id={`t_desc_${template?.id || "new"}`} name="description" className="input" defaultValue={template?.description || ""} /></div>
        <div>
          <label className="label" htmlFor={`t_ch_${template?.id || "new"}`}>Default channel</label>
          <select id={`t_ch_${template?.id || "new"}`} name="channel" className="select" defaultValue={template?.channel || "default"}>
            <option value="default">Use category default</option>
            <option value="in-app">In-app</option><option value="email">Email</option><option value="sms">SMS</option>
            <option value="in-app,email">In-app + Email</option><option value="in-app,email,sms">In-app + Email + SMS</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`t_active_${template?.id || "new"}`}>Status</label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13px] font-medium text-slate-700">
            <input type="checkbox" id={`t_active_${template?.id || "new"}`} name="active" defaultChecked={template?.active !== 0} /> Active and available
          </label>
        </div>
      </div>
      <div><label className="label" htmlFor={`t_subject_${template?.id || "new"}`}>Subject / title</label><input id={`t_subject_${template?.id || "new"}`} name="subject" required className="input" value={subject} onChange={e => setSubject(e.target.value)} /></div>
      <div>
        <label className="label" htmlFor={`t_body_${template?.id || "new"}`}>Message body</label>
        <textarea id={`t_body_${template?.id || "new"}`} name="body" required rows={8} className="textarea" value={body} onChange={e => setBody(e.target.value)} />
      </div>
      <div>
        <div className="label">Insert placeholder</div>
        <div className="flex flex-wrap gap-1.5">
          {placeholders.map(p => (
            <button type="button" key={p.key} title={p.label} onClick={() => setBody(b => `${b}${b && !b.endsWith(" ") && !b.endsWith("\n") ? " " : ""}${p.key}`)} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-blue-50 hover:text-[#1668b3]">{p.key}</button>
          ))}
        </div>
      </div>
      <div>
        <div className="label">Preview (sample data)</div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="text-[13.5px] font-bold text-[#0b2a5b]">{render(subject) || "(Subject)"}</div>
          <p className="mt-2 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-600">{render(body) || "(Body)"}</p>
        </div>
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : template?.id ? "Save template" : "Create template"}</button>
    </form>
  );
}
