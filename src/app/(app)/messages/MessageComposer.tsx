"use client";

import { useActionState, useState } from "react";
import { composeMessageAction, type ComposeState } from "./actions";

type Option = { id: number; name: string; extra?: string };
type Props = {
  users: Option[]; departments: Option[]; buildings: Option[]; countries: Option[];
  canBroadcast: boolean; canRequireAction: boolean;
};

export default function MessageComposer({ users, departments, buildings, countries, canBroadcast, canRequireAction }: Props) {
  const [state, action, pending] = useActionState<ComposeState, FormData>(composeMessageAction, undefined);
  const [target, setTarget] = useState("individual");
  const [requires, setRequires] = useState(false);

  return (
    <form action={action} className="space-y-3">
      {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>}
      <div>
        <label className="label" htmlFor="target_type">Send to</label>
        <select id="target_type" name="target_type" className="select" value={target} onChange={e => setTarget(e.target.value)}>
          <option value="individual">One employee</option>
          <option value="selected">Selected employees</option>
          <option value="department">A whole department</option>
          <option value="building">A building team</option>
          <option value="region">A regional team (country)</option>
          <option value="all">All employees{canBroadcast ? "" : " (management only)"}</option>
        </select>
      </div>

      {target === "individual" && (
        <div>
          <label className="label" htmlFor="recipient_ids">Employee</label>
          <select id="recipient_ids" name="recipient_ids" required className="select" defaultValue="">
            <option value="">— Select employee —</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}{u.extra ? ` · ${u.extra}` : ""}</option>)}
          </select>
        </div>
      )}
      {target === "selected" && (
        <div>
          <label className="label" htmlFor="recipient_ids_multi">Employees (hold Ctrl / Cmd to select several)</label>
          <select id="recipient_ids_multi" name="recipient_ids" multiple required size={6} className="select">
            {users.map(u => <option key={u.id} value={u.id}>{u.name}{u.extra ? ` · ${u.extra}` : ""}</option>)}
          </select>
        </div>
      )}
      {target === "department" && (
        <div>
          <label className="label" htmlFor="target_id">Department</label>
          <select id="target_id" name="target_id" required className="select" defaultValue="">
            <option value="">— Select department —</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      )}
      {target === "building" && (
        <div>
          <label className="label" htmlFor="target_id">Building</label>
          <select id="target_id" name="target_id" required className="select" defaultValue="">
            <option value="">— Select building —</option>
            {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      )}
      {target === "region" && (
        <div>
          <label className="label" htmlFor="target_id">Region / country</label>
          <select id="target_id" name="target_id" required className="select" defaultValue="">
            <option value="">— Select region —</option>
            {countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}

      <div><label className="label" htmlFor="c_subject">Subject</label><input id="c_subject" name="subject" className="input" maxLength={200} placeholder="Short, clear subject" /></div>
      <div><label className="label" htmlFor="c_body">Message</label><textarea id="c_body" name="body" required rows={5} className="textarea" maxLength={8000} placeholder="Write your message or instruction…" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="c_priority">Priority</label>
          <select id="c_priority" name="priority" className="select" defaultValue="Normal">
            <option value="Normal">Normal</option>
            <option value="Important">Important</option>
            <option value="Urgent">Urgent</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="c_files">Attachments</label>
          <input id="c_files" name="attachments" type="file" multiple className="input text-[12px]" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx" />
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <label className="flex items-center gap-2 text-[13px] font-medium text-slate-700">
          <input type="checkbox" name="requires_action" checked={requires} onChange={e => setRequires(e.target.checked)} disabled={!canRequireAction} />
          Response required {canRequireAction ? "" : "(management / managers only)"}
        </label>
        {requires && (
          <div className="mt-2">
            <label className="label" htmlFor="c_deadline">Response deadline (optional, default 3 days)</label>
            <input id="c_deadline" name="response_deadline" type="datetime-local" className="input" />
          </div>
        )}
        <p className="mt-1.5 text-[11.5px] text-slate-500">Recipients get an immediate in-app notification and a mobile push notification when their device is registered. Messages requiring a response show read, acknowledged, responded and overdue status for the sender.</p>
      </div>
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Sending…" : "Send Message"}</button>
      <p className="text-[11px] text-slate-400">Up to 5 attachments, 15 MB each. Allowed: PDF, images, Office documents, CSV and text.</p>
    </form>
  );
}
